// Restore test / disaster restore (plan P0 exit criterion: a backup only counts once it restores).
// Fetches a signed manifest, checks its signature, downloads each encrypted dump, checks the sha256 of
// the encrypted and the decrypted bytes against the manifest, restores into `restore_<db>` databases on
// an ISOLATED server (never the live `db` host) and compares every table's row count with the manifest.
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { decryptFile, sha256File, verifyManifest } from "./crypto.js";
import type { Manifest, SignedManifest } from "./run.js";
import { parse as parseConnectionString } from "pg-connection-string";
import { countTables, DB_NAME, lockWorkDir, pgEnv, run, sweepWorkDir, withDb } from "./run.js";
import { appSmoke, compareFacts, fixFormats, healthChecks, readFacts } from "./verify.js";
import type { S3 } from "./s3.js";

export interface RestoreResult {
  stamp: string; seconds: number; snapshotSpreadMs: number;
  databases: { name: string; target: string; tables: number; rows: number; seconds: number; smoke: string; mismatches: string[] }[];
}

/** Checks each restored database must pass (reported with the result). */
export const RESTORE_CHECKS = [
  "encrypted sha256", "decrypted sha256", "pg_restore --exit-on-error", "row count of every table", "columns/types/nullability",
  "constraints (PK, FK, unique, check)", "indexes", "critical table contents (digest)", "indexes valid, constraints validated",
  "sequences ahead of their keys", "application read (schema.sql applies, PgRepo reads)",
];

/** Refuses a target that could be the live database server (by name; restoreAll also checks its contents). */
export function assertIsolatedTarget(url: string, liveUrl?: string): void {
  // Read host/port with node-postgres's parser, as pg and pgEnv do (it lets ?host= / ?port= override the authority).
  const hostOf = (u: string) => (parseConnectionString(u).host ?? "").replace(/\.$/, "").toLowerCase();
  const portOf = (u: string) => String(parseConnectionString(u).port || "5432");
  const h = hostOf(url);
  if (h === "db" || h.startsWith("db.")) throw new Error("refusing to restore into host 'db' (the live database); use a separate PostgreSQL");
  if (liveUrl) {
    if (hostOf(liveUrl) === h && portOf(liveUrl) === portOf(url)) {
      throw new Error("refusing to restore into the server in DATABASE_URL (the live database)");
    }
  }
}

/** The target must be an empty server: nothing but the maintenance db(s) and earlier restore_* copies. */
export async function assertEmptyServer(admin: pg.ClientBase, targetUrl: string): Promise<void> {
  const own = decodeURIComponent(new URL(targetUrl).pathname.slice(1));
  const r = await admin.query<{ datname: string }>("SELECT datname FROM pg_database WHERE NOT datistemplate AND datname <> 'postgres' AND datname <> $1 AND datname NOT LIKE 'restore\\_%'", [own]);
  if (r.rowCount) throw new Error(`refusing to restore: the target server holds other databases (${r.rows.map((x) => x.datname).join(", ")}); use an empty PostgreSQL`);
}

export const MAX_MANIFEST_AGE_H = 26;

/**
 * Verifies the signature and contents. Without an explicit stamp the manifest must be fresh, so a
 * re-uploaded or replayed old (validly signed) manifest cannot pass as the current backup.
 */
export function parseManifest(text: string, key: Buffer, o: { now?: Date; requireFresh?: boolean } = {}): Manifest {
  const s = JSON.parse(text) as SignedManifest;
  if (typeof s?.body !== "string" || typeof s?.sig !== "string" || !verifyManifest(s.body, s.sig, key)) {
    throw new Error("manifest signature invalid: wrong key or modified manifest");
  }
  const m = JSON.parse(s.body) as Manifest;
  if (m.version !== 2) throw new Error(`unsupported manifest version ${m.version}`);
  if (!Array.isArray(m.databases) || !m.databases.length) throw new Error("manifest lists no database");
  for (const d of m.databases) if (!DB_NAME.test(d.name)) throw new Error(`unexpected database name in manifest: ${d.name}`);
  if (o.requireFresh) {
    const age = ((o.now ?? new Date()).getTime() - Date.parse(m.createdAt)) / 3600_000;
    if (!(age <= MAX_MANIFEST_AGE_H)) throw new Error(`latest backup is ${Number.isFinite(age) ? age.toFixed(1) : "?"} h old (max ${MAX_MANIFEST_AGE_H} h); pass a stamp to restore an older one`);
  }
  return m;
}

export interface RestoreOpts {
  s3: S3; key: Buffer; targetUrl: string; workDir: string; stamp?: string; liveUrl?: string; now?: Date;
  /** Tests only: the test server also holds the source database. */
  allowNonEmptyTarget?: boolean;
  bin?: { pgRestore: string }; log?: (msg: string, data?: object) => void; clock?: () => number;
}

export async function restoreAll(o: RestoreOpts): Promise<RestoreResult> {
  assertIsolatedTarget(o.targetUrl, o.liveUrl);
  if (o.stamp !== undefined && !/^\d{8}T\d{6}Z$/.test(o.stamp)) throw new Error("stamp must look like 20261203T021700Z");
  const clock = o.clock ?? Date.now;
  const t0 = clock();
  const log = o.log ?? (() => {});
  const m = parseManifest(await o.s3.getText(o.s3.key(`${o.stamp ?? (await latestStamp(o.s3))}/manifest.json`)), o.key, { now: o.now, requireFresh: !o.stamp });
  // Work-directory lock (review D4) on the live server when known (the backup service shares the
  // directory with it and locks there), else on the isolated target; taken before anything in the
  // directory is touched. If live is unreachable (disaster restore with DATABASE_URL still set), no
  // backup can be running against it, so the target lock is enough (review D4 S1-02).
  const lock = await lockWorkDir(o.liveUrl ?? o.targetUrl, o.workDir, log).catch(async (e: unknown) => {
    if (!o.liveUrl || /work-directory lock held/.test(String(e))) throw e;
    log("live database unreachable for the work-directory lock; locking on the restore target", { error: String(e) });
    return lockWorkDir(o.targetUrl, o.workDir, log);
  });
  try {
    return await restoreLocked(o, m, clock, t0, log);
  } finally {
    await lock.release();
  }
}

async function restoreLocked(o: RestoreOpts, m: Manifest, clock: () => number, t0: number, log: (msg: string, data?: object) => void): Promise<RestoreResult> {
  await sweepWorkDir(o.workDir);
  const dir = await mkdtemp(join(o.workDir, "restore-"));
  const admin = new pg.Client({ connectionString: o.targetUrl });
  await admin.connect();
  const out: RestoreResult["databases"] = [];
  try {
    if (!o.allowNonEmptyTarget) await assertEmptyServer(admin, o.targetUrl);
    const serverMajor = Math.floor(Number((await admin.query<{ v: string }>("SHOW server_version_num")).rows[0]!.v) / 10000);
    checkRestoreClient(await run(o.bin?.pgRestore ?? "pg_restore", ["--version"], { PATH: process.env.PATH }), serverMajor);
    for (const d of m.databases) {
      const td = clock();
      const enc = join(dir, `${d.name}.dump.enc`), plain = join(dir, `${d.name}.dump`);
      await o.s3.getFile(d.object, enc);
      if ((await sha256File(enc)) !== d.encSha256) throw new Error(`${d.name}: downloaded file does not match the manifest checksum`);
      if ((await decryptFile(enc, plain, o.key)) !== d.plainSha256) throw new Error(`${d.name}: decrypted dump does not match the manifest checksum`);
      await rm(enc);
      const target = `restore_${d.name}`;
      if ((await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [target])).rowCount) {
        throw new Error(`${target} already exists on the target; drop it first (a restore never overwrites)`);
      }
      await admin.query(`CREATE DATABASE "${target}"`);
      await run(o.bin?.pgRestore ?? "pg_restore", ["--no-owner", "--no-privileges", "--exit-on-error", "-d", target, plain], pgEnv(o.targetUrl, target));
      await rm(plain);
      const c = new pg.Client({ connectionString: withDb(o.targetUrl, target) });
      await c.connect();
      let got: Record<string, number>;
      const mismatches: string[] = [];
      try {
        await fixFormats(c);
        got = await countTables(c);
        for (const t of new Set([...Object.keys(d.tables), ...Object.keys(got)])) {
          if (d.tables[t] !== got[t]) mismatches.push(`${t}: manifest ${d.tables[t] ?? "missing"}, restored ${got[t] ?? "missing"}`);
        }
        mismatches.push(...compareFacts(d.facts, await readFacts(c)), ...(await healthChecks(c)));
      } finally { await c.end().catch(() => {}); }
      const smoke = await appSmoke(withDb(o.targetUrl, target));
      mismatches.push(...smoke.problems);
      const rows = Object.values(got).reduce((a, b) => a + b, 0);
      const smokeText = `${smoke.kind}: ${Object.entries(smoke.detail).map(([k, v]) => `${k}=${v}`).join(" ")}`;
      out.push({ name: d.name, target, tables: Object.keys(got).length, rows, seconds: Math.round((clock() - td) / 100) / 10, smoke: smokeText, mismatches });
      log("database restored", { database: d.name, target, rows, smoke: smokeText, mismatches: mismatches.length });
    }
  } finally {
    await admin.end().catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
  if (out.length !== m.databases.length) throw new Error("not every database in the manifest was restored");
  return { stamp: m.stamp, seconds: Math.round((clock() - t0) / 1000), snapshotSpreadMs: m.snapshotSpreadMs, databases: out };
}

/**
 * A newer pg_restore writes settings an older server rejects (pg 17 emits SET transaction_timeout,
 * unknown to 16), so the client must not be newer than the target. Fails before anything is created.
 */
export function checkRestoreClient(versionOutput: string, serverMajor: number): void {
  const m = /\(PostgreSQL\)\s+(\d+)/.exec(versionOutput);
  if (!m) throw new Error(`cannot read the pg_restore version from: ${versionOutput.trim().slice(0, 80)}`);
  const client = Number(m[1]);
  if (client > serverMajor) throw new Error(`pg_restore ${client} is newer than the target server (${serverMajor}); use pg_restore ${serverMajor}`);
}

/** Newest backup folder (stamps sort as text). Incomplete runs have no manifest and are skipped by the caller's GET. */
export async function latestStamp(s3: S3): Promise<string> {
  const stamps = (await s3.listPrefixes(s3.prefix)).filter((x) => /^\d{8}T\d{6}Z$/.test(x)).sort().reverse();
  for (const st of stamps.slice(0, 5)) {
    try { await s3.size(s3.key(`${st}/manifest.json`)); return st; } catch {}
  }
  throw new Error("no complete backup found under the prefix");
}
