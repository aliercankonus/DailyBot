// Backup service entry point.
//   node dist/cli/backup.js            long-running: one backup at start, then daily at BACKUP_AT (UTC, default 02:17)
//   node dist/cli/backup.js --once     one backup, exit code 0/1
//   node dist/cli/backup.js --health   container healthcheck: last success younger than 26 h
//   node dist/cli/backup.js --restore [--stamp S]   restore test into restore_* on an isolated, empty server (RESTORE_DATABASE_URL)
// Environment: DATABASE_URL, BACKUP_S3_URL, BACKUP_KEY (never logged).
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseKey } from "../backup/crypto.js";
import { RESTORE_CHECKS, restoreAll } from "../backup/restore.js";
import { backupAll, markSuccess, msUntil } from "../backup/run.js";
import { parseS3Url, S3 } from "../backup/s3.js";

const MARK = process.env.BACKUP_MARK ?? join(tmpdir(), "backup-ok.json");
const MAX_AGE_MS = 26 * 3600_000;
const log = (level: string, msg: string, data: object = {}) => console.log(JSON.stringify({ level, msg, ...data, time: new Date().toISOString() }));
const argv = process.argv.slice(2);
const arg = (name: string) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };

if (argv.includes("--health")) {
  try {
    const at = Date.parse(JSON.parse(await readFile(MARK, "utf8")).at);
    process.exit(Date.now() - at < MAX_AGE_MS ? 0 : 1);
  } catch { process.exit(1); }
}

if (!process.env.BACKUP_KEY || !process.env.BACKUP_S3_URL) {
  // Not configured yet: stay up and unhealthy (visible in the daily report) instead of a restart loop.
  for (;;) {
    log("error", "BACKUP NOT CONFIGURED: set BACKUP_S3_URL and BACKUP_KEY");
    if (argv.includes("--once") || argv.includes("--restore")) process.exit(1);
    await new Promise((r) => setTimeout(r, 6 * 3600_000));
  }
}
const key = parseKey(process.env.BACKUP_KEY);
const s3 = new S3(parseS3Url(process.env.BACKUP_S3_URL));
// In the container /data is the bkwork volume (disk, not the RAM-backed /tmp).
const workDir = process.env.BACKUP_DIR ?? (existsSync("/data") ? "/data" : join(tmpdir(), "dailybot-backup"));

if (argv.includes("--restore")) {
  const target = process.env.RESTORE_DATABASE_URL; // env, not argv: argv shows in ps / docker inspect
  if (!target) throw new Error("--restore needs RESTORE_DATABASE_URL (the isolated target PostgreSQL)");
  const r = await restoreAll({ s3, key, targetUrl: target, liveUrl: process.env.DATABASE_URL, workDir, stamp: arg("--stamp") ?? (process.env.BACKUP_STAMP || undefined), log: (m, d) => log("info", m, d) });
  const bad = r.databases.filter((d) => d.mismatches.length);
  log(bad.length ? "error" : "info", bad.length ? "RESTORE TEST FAILED" : "RESTORE TEST PASSED", { stamp: r.stamp, rtoSeconds: r.seconds, snapshotSpreadMs: r.snapshotSpreadMs, checks: RESTORE_CHECKS, databases: r.databases });
  process.exit(bad.length ? 1 : 0);
}

async function once(): Promise<boolean> {
  try {
    const m = await backupAll({ databaseUrl: process.env.DATABASE_URL ?? "", s3, key, workDir, log: (msg, d) => log("info", msg, d) });
    await markSuccess(MARK, m);
    log("info", "BACKUP OK", { stamp: m.stamp, snapshotSpreadMs: m.snapshotSpreadMs, databases: m.databases.map((d) => ({ name: d.name, bytes: d.encBytes, rows: Object.values(d.tables).reduce((a, b) => a + b, 0), startedAt: d.startedAt, snapshotAt: d.snapshotAt, finishedAt: d.finishedAt })) });
    return true;
  } catch (e) {
    log("error", "BACKUP FAILED", { error: (e as Error).message });
    return false;
  }
}

if (argv.includes("--once")) process.exit((await once()) ? 0 : 1);

const at = process.env.BACKUP_AT ?? "02:17";
if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) throw new Error("BACKUP_AT must be HH:MM (UTC)");
let ok = await once();
for (;;) {
  // After a failure, retry in an hour (the healthcheck turns unhealthy only after 26 h without success).
  const wait = ok ? msUntil(at, new Date()) : 3600_000;
  await new Promise((r) => setTimeout(r, wait));
  ok = await once();
}
