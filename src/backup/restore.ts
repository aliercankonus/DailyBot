// Restore test / disaster restore (plan P0 exit criterion: a backup only counts once it restores).
// Fetches a signed manifest, checks its signature, downloads each encrypted dump, checks the sha256 of
// the encrypted and the decrypted bytes against the manifest, restores into `restore_<db>` databases on
// an ISOLATED server (never the live `db` host) and compares every table's row count with the manifest.
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { decryptFile, sha256File, verifyManifest } from "./crypto.js";
import type { Manifest, SignedManifest } from "./run.js";
import { countTables, DB_NAME, pgEnv, run, sweepWorkDir, withDb } from "./run.js";
import type { S3 } from "./s3.js";

export interface RestoreResult { stamp: string; seconds: number; databases: { name: string; target: string; tables: number; rows: number; mismatches: string[] }[] }

/** Refuses a target that could be the live database server (by name; restoreAll also checks its contents). */
export function assertIsolatedTarget(url: string, liveUrl?: string): void {
  const t = new URL(url);
  const h = t.hostname.replace(/\.$/, "").toLowerCase();
  if (h === "db" || h.startsWith("db.")) throw new Error("refusing to restore into host 'db' (the live database); use a separate PostgreSQL");
  if (liveUrl) {
    const l = new URL(liveUrl);
    if (l.hostname.replace(/\.$/, "").toLowerCase() === h && (l.port || "5432") === (t.port || "5432")) {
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
 * re-uploaded old (validly signed) latest.json cannot pass as the current backup.
 */
export function parseManifest(text: string, key: Buffer, o: { now?: Date; requireFresh?: boolean } = {}): Manifest {
  const s = JSON.parse(text) as SignedManifest;
  if (typeof s?.body !== "string" || typeof s?.sig !== "string" || !verifyManifest(s.body, s.sig, key)) {
    throw new Error("manifest signature invalid: wrong key or modified manifest");
  }
  const m = JSON.parse(s.body) as Manifest;
  if (m.version !== 1) throw new Error(`unsupported manifest version ${m.version}`);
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
  const clock = o.clock ?? Date.now;
  const t0 = clock();
  const log = o.log ?? (() => {});
  const m = parseManifest(await o.s3.getText(o.s3.key(o.stamp ? `${o.stamp}/manifest.json` : "latest.json")), o.key, { now: o.now, requireFresh: !o.stamp });
  await sweepWorkDir(o.workDir);
  const dir = await mkdtemp(join(o.workDir, "restore-"));
  const admin = new pg.Client({ connectionString: o.targetUrl });
  await admin.connect();
  const out: RestoreResult["databases"] = [];
  try {
    if (!o.allowNonEmptyTarget) await assertEmptyServer(admin, o.targetUrl);
    for (const d of m.databases) {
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
      try { got = await countTables(c); } finally { await c.end().catch(() => {}); }
      const mismatches: string[] = [];
      for (const t of new Set([...Object.keys(d.tables), ...Object.keys(got)])) {
        if (d.tables[t] !== got[t]) mismatches.push(`${t}: manifest ${d.tables[t] ?? "missing"}, restored ${got[t] ?? "missing"}`);
      }
      const rows = Object.values(got).reduce((a, b) => a + b, 0);
      out.push({ name: d.name, target, tables: Object.keys(got).length, rows, mismatches });
      log("database restored", { database: d.name, target, rows, mismatches: mismatches.length });
    }
  } finally {
    await admin.end().catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
  return { stamp: m.stamp, seconds: Math.round((clock() - t0) / 1000), databases: out };
}
