// Backup service entry point.
//   node dist/cli/backup.js            long-running: one backup at start, then daily at BACKUP_AT (UTC, default 02:17)
//   node dist/cli/backup.js --once     one backup, exit code 0/1
//   node dist/cli/backup.js --health   container healthcheck: last success younger than 26 h
//   node dist/cli/backup.js --restore [--stamp S]   restore test into restore_* on an isolated, empty server (RESTORE_DATABASE_URL)
// Environment: DATABASE_URL, BACKUP_S3_URL, BACKUP_KEY, optional BACKUP_PING_URL (heartbeat; never logged).
// Every run, including a missing or invalid configuration, is recorded in backup_runs for the daily report.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBackupConfig, spreadWarning } from "../backup/config.js";
import { RESTORE_CHECKS, restoreAll } from "../backup/restore.js";
import { ping, parsePingUrl } from "../backup/ping.js";
import { backupAll, markSuccess, msUntil } from "../backup/run.js";
import { S3 } from "../backup/s3.js";
import { recordRun, type RunStatus } from "../backup/status.js";

const MARK = process.env.BACKUP_MARK ?? join(tmpdir(), "backup-ok.json");
const MAX_AGE_MS = 26 * 3600_000;
const log = (level: string, msg: string, data: object = {}) => console.log(JSON.stringify({ level, msg, ...data, time: new Date().toISOString() }));
const argv = process.argv.slice(2);
const arg = (name: string) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const databaseUrl = process.env.DATABASE_URL ?? "";

if (argv.includes("--health")) {
  try {
    const at = Date.parse(JSON.parse(await readFile(MARK, "utf8")).at);
    process.exit(Date.now() - at < MAX_AGE_MS ? 0 : 1);
  } catch { process.exit(1); }
}

/** Stored errors carry no credentials even if a tool ever prints a connection URL. */
const redact = (s: string) => s.replace(/:\/\/[^@\s/]+@/g, "://***@").replace(/\s+/g, " ").trim().slice(0, 300);

async function record(r: RunStatus): Promise<void> {
  if (!databaseUrl) return;
  try { await recordRun(databaseUrl, r); } catch (e) { log("error", "backup status not recorded", { error: (e as Error).message }); }
}

const parsedPing = parsePingUrl(process.env.BACKUP_PING_URL);
if (parsedPing === "invalid") log("warn", "BACKUP_PING_URL is not a plain https URL; heartbeat disabled");
const hb = parsedPing === "invalid" ? null : parsedPing;

const cfg = loadBackupConfig(process.env);
if (cfg.state !== "ok") {
  // Controlled failure, no restart loop: stay up and unhealthy, record it for the daily report every 6 h.
  for (;;) {
    const at = new Date();
    log("error", `BACKUP ${cfg.state.toUpperCase()}: ${cfg.reason}`);
    if (argv.includes("--restore")) process.exit(1);
    await record({ startedAt: at, finishedAt: at, ok: false, error: `${cfg.state}: ${cfg.reason}` });
    await ping(hb, "fail", log);
    if (argv.includes("--once")) process.exit(1);
    await new Promise((r) => setTimeout(r, 6 * 3600_000));
  }
}
const { key } = cfg;
const s3 = new S3(cfg.s3);
// In the container /data is the bkwork volume (disk, not the RAM-backed /tmp).
const workDir = process.env.BACKUP_DIR ?? (existsSync("/data") ? "/data" : join(tmpdir(), "dailybot-backup"));

if (argv.includes("--restore")) {
  const target = process.env.RESTORE_DATABASE_URL; // env, not argv: argv shows in ps / docker inspect
  if (!target) { log("error", "--restore needs RESTORE_DATABASE_URL (the isolated target PostgreSQL)"); process.exit(1); }
  const r = await restoreAll({ s3, key, targetUrl: target, liveUrl: databaseUrl || undefined, workDir, stamp: arg("--stamp") ?? (process.env.BACKUP_STAMP || undefined), log: (m, d) => log("info", m, d) });
  const bad = r.databases.filter((d) => d.mismatches.length);
  log(bad.length ? "error" : "info", bad.length ? "RESTORE TEST FAILED" : "RESTORE TEST PASSED", { stamp: r.stamp, rtoSeconds: r.seconds, snapshotSpreadMs: r.snapshotSpreadMs, checks: RESTORE_CHECKS, databases: r.databases });
  process.exit(bad.length ? 1 : 0);
}

async function once(): Promise<boolean> {
  const startedAt = new Date();
  try {
    const m = await backupAll({ databaseUrl, s3, key, workDir, log: (msg, d) => log("info", msg, d) });
    await markSuccess(MARK, m);
    const warning = spreadWarning(m.snapshotSpreadMs);
    if (warning) log("warn", `BACKUP WARNING: ${warning}`, { snapshotSpreadMs: m.snapshotSpreadMs }); // a warning, not a failure
    log("info", "BACKUP OK", { stamp: m.stamp, snapshotSpreadMs: m.snapshotSpreadMs, databases: m.databases.map((d) => ({ name: d.name, bytes: d.encBytes, rows: Object.values(d.tables).reduce((a, b) => a + b, 0), startedAt: d.startedAt, snapshotAt: d.snapshotAt, finishedAt: d.finishedAt })) });
    await record({ startedAt, finishedAt: new Date(), ok: true, stamp: m.stamp, databases: m.databases.length, bytes: m.databases.reduce((a, d) => a + d.encBytes, 0), snapshotSpreadMs: m.snapshotSpreadMs, warning });
    await ping(hb, "success", log);
    return true;
  } catch (e) {
    log("error", "BACKUP FAILED", { error: redact((e as Error).message) });
    await record({ startedAt, finishedAt: new Date(), ok: false, error: redact((e as Error).message) });
    await ping(hb, "fail", log);
    return false;
  }
}

if (argv.includes("--once")) process.exit((await once()) ? 0 : 1);

const { at } = cfg; // validated in loadBackupConfig
let ok = await once();
for (;;) {
  // After a failure, retry in an hour (the healthcheck turns unhealthy only after 26 h without success).
  const wait = ok ? msUntil(at, new Date()) : 3600_000;
  await new Promise((r) => setTimeout(r, wait));
  ok = await once();
}
