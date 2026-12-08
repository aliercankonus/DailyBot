// Review findings 2–4 and 10 (2026-12-03): retention documentation, failure visibility in the daily
// report, controlled handling of a missing or invalid configuration, and the 60 s snapshot-spread warning.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadBackupConfig, spreadWarning } from "../src/backup/config.js";
import { withDb } from "../src/backup/run.js";
import { backupHealthLines, readBackupRuns, type BackupRunRow } from "../src/report/backupHealth.js";

const SECRET = "SUPERSECRETvalue123";
const KEY_TOO_SHORT = Buffer.from("short-key-material").toString("base64");

describe("backup configuration", () => {
  it("is a controlled state when missing or invalid, and the reason never contains a value", () => {
    expect(loadBackupConfig({})).toEqual({ state: "not configured", reason: "missing BACKUP_S3_URL and BACKUP_KEY" });
    expect(loadBackupConfig({ BACKUP_KEY: "x" })).toEqual({ state: "not configured", reason: "missing BACKUP_S3_URL" });
    const okEnv = { BACKUP_KEY: Buffer.alloc(32, 7).toString("base64"), BACKUP_S3_URL: `https://AKID:${SECRET}@s3.example.com/b` };
    expect(loadBackupConfig({ ...okEnv, BACKUP_AT: "2:17" })).toEqual({ state: "misconfigured", reason: "BACKUP_AT must be HH:MM in UTC, e.g. 02:17" });
    expect(loadBackupConfig({ ...okEnv, BACKUP_AT: "23:59" })).toMatchObject({ state: "ok", at: "23:59" });
    expect(loadBackupConfig(okEnv)).toMatchObject({ state: "ok", at: "02:17" });
    const bad = loadBackupConfig({ BACKUP_KEY: KEY_TOO_SHORT, BACKUP_S3_URL: `http://AKID:${SECRET}@example.com/bucket` });
    expect(bad.state).toBe("misconfigured");
    const reason = (bad as { reason: string }).reason;
    expect(reason).toContain("BACKUP_KEY is not 32 random bytes");
    expect(reason).toContain("BACKUP_S3_URL is invalid");
    for (const leak of [SECRET, "AKID", KEY_TOO_SHORT, "example.com"]) expect(reason).not.toContain(leak);
    const good = loadBackupConfig({ BACKUP_KEY: Buffer.alloc(32, 7).toString("base64"), BACKUP_S3_URL: `https://AKID:${SECRET}@s3.example.com/b?prefix=p` });
    expect(good.state).toBe("ok");
  });

  it("warns above a 60 s snapshot spread without failing", () => {
    expect(spreadWarning(386)).toBeNull();
    expect(spreadWarning(60_000)).toBeNull();
    expect(spreadWarning(61_500)).toBe("snapshot spread 61.5 s exceeds 60 s (each database is still consistent in itself)");
  });
});

describe("daily report: backup health", () => {
  const now = new Date("2026-12-04T08:43:00Z");
  const row = (o: Partial<BackupRunRow>): BackupRunRow => ({ started_at: new Date("2026-12-04T02:17:00Z"), finished_at: new Date("2026-12-04T02:17:05Z"), ok: true, stamp: "20261204T021700Z", databases: 8, bytes: 5_400_000, snapshot_spread_ms: 386, warning: null, error: null, ...o });

  it("shows a fresh success without a CHECK", () => {
    expect(backupHealthLines([row({})], now)).toEqual(["backup: last success 2026-12-04T02:17:05Z (6.4 h ago) stamp 20261204T021700Z | 8 databases, 5.4 MB encrypted | snapshot spread 386 ms"]);
  });
  it("flags a failed last run, a stale backup, a missing table or no run, and shows a spread warning", () => {
    const failed = backupHealthLines([row({ ok: false, finished_at: new Date("2026-12-04T03:17:00Z"), error: "trader_a: S3 PUT failed: HTTP 403 AccessDenied" }), row({})], now);
    expect(failed[1]).toBe("backup: CHECK: last run FAILED at 2026-12-04T03:17:00Z: trader_a: S3 PUT failed: HTTP 403 AccessDenied");
    const stale = backupHealthLines([row({ finished_at: new Date("2026-12-03T02:17:05Z") })], now);
    expect(stale).toContain("backup: CHECK: BACKUP STALE, no successful backup for 30.4 h (limit 26 h)");
    expect(backupHealthLines([row({ ok: false, error: "misconfigured: BACKUP_KEY is not 32 random bytes in base64 (openssl rand -base64 32)" })], now)).toEqual([
      "backup: CHECK: no successful backup recorded",
      "backup: CHECK: last run FAILED at 2026-12-04T02:17:05Z: misconfigured: BACKUP_KEY is not 32 random bytes in base64 (openssl rand -base64 32)",
    ]);
    expect(backupHealthLines([], now)).toEqual(["backup: CHECK: no backup run recorded (service not deployed, not configured, or not run yet)"]);
    expect(backupHealthLines(null, now)[0]).toMatch(/CHECK: no backup_runs table/);
    expect(backupHealthLines([row({ snapshot_spread_ms: 75_000, warning: spreadWarning(75_000) })], now)[1]).toBe("backup: WARNING snapshot spread 75.0 s exceeds 60 s (each database is still consistent in itself)");
  });
});

describe("retention documentation (finding 2)", () => {
  const doc = readFileSync(new URL("../docs/BACKUP.md", import.meta.url), "utf8");
  it("keeps non-current versions 35 days when there is no object lock, and allows 1 day only with a lock", () => {
    expect(doc).toMatch(/\| B\. versioning only \|[^\n]*\*\*kept 35 days\*\*[^\n]*daysFromHidingToDeleting: 35/);
    expect(doc).toMatch(/\| A\. object lock 35 d \|[^\n]*daysFromHidingToDeleting: 1`\), never before the 35-day lock expires/);
    expect(doc).toContain("Do not combine B with a 1-day rule");
    expect(doc).not.toContain("Versioning alone is the minimum where object lock is missing");
  });
  it("states the scope: postgres database, roles and globals, ownership", () => {
    for (const s of ["**The `postgres` database.**", "POSTGRES_DB=trader", "**Roles and other cluster-wide (\"global\") objects**", "--no-owner --no-privileges", "**Roles on a new server:**"]) expect(doc).toContain(s);
  });
});

const url = process.env.TEST_DATABASE_URL;

/** Runs the backup CLI; resolves with exit code (null if killed) and combined output. */
function cli(args: string[], env: Record<string, string>, killAfterMs?: number): Promise<{ code: number | null; out: string; alive: boolean }> {
  return new Promise((resolve) => {
    const p = spawn("npx", ["tsx", "src/cli/backup.ts", ...args], { env: { PATH: process.env.PATH!, HOME: process.env.HOME ?? "/tmp", ...env }, stdio: ["ignore", "pipe", "pipe"], detached: true });
    let out = "", alive = false;
    p.stdout.on("data", (c) => { out += c; });
    p.stderr.on("data", (c) => { out += c; });
    const t = killAfterMs ? setTimeout(() => { alive = p.exitCode === null; try { process.kill(-p.pid!, "SIGTERM"); } catch {} }, killAfterMs) : undefined; // kills the whole group: npx, tsx, node
    p.on("close", (code) => { if (t) clearTimeout(t); resolve({ code, out, alive }); });
  });
}

describe.skipIf(!url)("backup CLI records failures for the daily report (postgres)", () => {
  const db = `bk_ops_${process.pid}`;
  let admin: pg.Client, pool: pg.Pool;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS "${db}"`);
    await admin.query(`CREATE DATABASE "${db}"`);
    pool = new pg.Pool({ connectionString: withDb(url!, db), max: 1 });
    await pool.query(readFileSync(new URL("../src/db/schema.sql", import.meta.url), "utf8"));
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS "${db}"`).catch(() => {});
    await admin.end();
  });

  it("an invalid configuration exits cleanly with --once, is recorded, and leaks no value", async () => {
    const r = await cli(["--once"], { DATABASE_URL: withDb(url!, db), BACKUP_KEY: KEY_TOO_SHORT, BACKUP_S3_URL: `https://AKID:${SECRET}@s3.example.com/b` });
    expect(r.code).toBe(1);
    expect(r.out).toContain("BACKUP MISCONFIGURED: BACKUP_KEY is not 32 random bytes");
    for (const leak of [SECRET, KEY_TOO_SHORT, "AKID"]) expect(r.out).not.toContain(leak);
    expect(r.out).not.toMatch(/at .*\.ts:\d+/); // no stack trace
    const rows = await readBackupRuns(pool);
    expect(rows![0]).toMatchObject({ ok: false, error: expect.stringMatching(/^misconfigured: BACKUP_KEY is not 32/) });
    expect(JSON.stringify(rows)).not.toContain(SECRET);
  }, 60_000);

  it("the long-running service stays up on an invalid configuration (no restart loop)", async () => {
    const r = await cli([], { DATABASE_URL: withDb(url!, db), BACKUP_KEY: KEY_TOO_SHORT, BACKUP_S3_URL: "not a url" }, 8000);
    expect(r.alive).toBe(true);
    expect(r.out.match(/BACKUP MISCONFIGURED/g)?.length).toBe(1);
  }, 60_000);

  it("the report keeps the last success visible behind many failed retries", async () => {
    await pool.query("DELETE FROM backup_runs"); // rows of the tests above
    await pool.query("INSERT INTO backup_runs (started_at, finished_at, ok, stamp, databases, bytes, snapshot_spread_ms) VALUES (now() - interval '12 hours', now() - interval '12 hours', true, '20261203T021700Z', 8, 1000000, 400)");
    for (let i = 11; i >= 1; i--) await pool.query(`INSERT INTO backup_runs (started_at, finished_at, ok, error) VALUES (now() - interval '${i} hours', now() - interval '${i} hours', false, 'S3 PUT failed: HTTP 503')`);
    const lines = backupHealthLines(await readBackupRuns(pool), new Date());
    expect(lines[0]).toMatch(/^backup: last success .* \(12\.0 h ago\) stamp 20261203T021700Z/);
    expect(lines.some((l) => l.startsWith("backup: CHECK: last run FAILED") && l.endsWith("S3 PUT failed: HTTP 503"))).toBe(true);
    expect(lines.some((l) => l.includes("BACKUP STALE"))).toBe(false);
    await pool.query("DELETE FROM backup_runs");
  });

  it("an unreachable database: the failure is logged, the missing status row is logged, and nothing waits long", async () => {
    const t0 = Date.now();
    const r = await cli(["--once"], { DATABASE_URL: "postgres://trader:pw@127.0.0.1:9/trader", BACKUP_KEY: Buffer.alloc(32, 9).toString("base64"), BACKUP_S3_URL: "http://AK:SK@127.0.0.1:9/bucket", BACKUP_DIR: `/tmp/bk-ops2-${process.pid}` });
    expect(r.code).toBe(1);
    expect(r.out).toContain('"msg":"BACKUP FAILED"');
    expect(r.out).toContain('"msg":"backup status not recorded"'); // the report then shows no new row: STALE after 26 h, and the container is unhealthy
    expect(r.out).not.toContain(":pw@");
    expect(Date.now() - t0).toBeLessThan(40_000); // connect 10 s + query 15 s bounds; refused connections fail at once
  }, 60_000);

  it("recordRun is bounded by its timeouts", async () => {
    const { recordRun } = await import("../src/backup/status.js");
    const t0 = Date.now();
    await expect(recordRun("postgres://trader:pw@10.255.255.1:5432/trader", { startedAt: new Date(), finishedAt: new Date(), ok: true })).rejects.toThrow();
    expect(Date.now() - t0).toBeLessThan(12_000); // unroutable host: the 10 s connect timeout ends it
  }, 30_000);

  it("a failed backup run is recorded with its reason and shows as a CHECK in the report", async () => {
    // Valid configuration, unreachable storage: the run fails at the first upload.
    const r = await cli(["--once"], { DATABASE_URL: withDb(url!, db), BACKUP_KEY: Buffer.alloc(32, 9).toString("base64"), BACKUP_S3_URL: "http://AK:SK@127.0.0.1:9/bucket", BACKUP_DIR: `/tmp/bk-ops-${process.pid}` });
    expect(r.code).toBe(1);
    expect(r.out).toContain('"msg":"BACKUP FAILED"');
    const rows = await readBackupRuns(pool);
    expect(rows![0]).toMatchObject({ ok: false, error: expect.stringMatching(/ECONNREFUSED/) });
    expect(backupHealthLines(rows, new Date()).some((l) => l.startsWith("backup: CHECK: last run FAILED"))).toBe(true);
  }, 120_000);
});
