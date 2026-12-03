// Off-host database backup (plan P0, owner 2026-12-03). For every database on the server:
//   1. a REPEATABLE READ transaction exports a snapshot and counts every table's rows in it;
//   2. pg_dump -Fc dumps that same snapshot (counts and dump describe the same instant);
//   3. pg_restore --list proves the dump is readable;
//   4. AES-256-GCM encryption, then a decrypt round trip proves the encrypted file restores to the same bytes;
//   5. upload, then HEAD proves the object landed whole.
// A signed manifest (sha256 of plain and encrypted files, sizes, row counts) is uploaded last, so a
// manifest only exists for a complete set. Credentials go to child processes through PG* env, never argv.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { decryptFile, encryptFile, hashFile, signManifest } from "./crypto.js";
import { type DbFacts, fixFormats, readFacts } from "./verify.js";
import type { S3 } from "./s3.js";

export interface DbEntry {
  name: string; object: string; plainSha256: string; encSha256: string; plainBytes: number; encBytes: number;
  tables: Record<string, number>; facts: DbFacts;
  /** startedAt: dump of this database began; snapshotAt: the instant its data reflects; finishedAt: uploaded and verified. */
  startedAt: string; snapshotAt: string; finishedAt: string;
}
/**
 * Each database is consistent in itself (one snapshot), but the databases are dumped one after another:
 * there is no single atomic instant across databases. snapshotSpreadMs states how far apart they are.
 */
export interface Manifest { version: 2; stamp: string; createdAt: string; serverVersion: string; image: string; snapshotSpreadMs: number; databases: DbEntry[] }
export interface SignedManifest { body: string; sig: string }

/** PG* environment for pg_dump / pg_restore / psql from a connection URL (the password never appears in argv). */
export function pgEnv(url: string, database?: string): NodeJS.ProcessEnv {
  const u = new URL(url);
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, PGHOST: u.hostname, PGPORT: u.port || "5432", PGUSER: decodeURIComponent(u.username), PGDATABASE: database ?? decodeURIComponent(u.pathname.slice(1)) };
  if (u.password) env.PGPASSWORD = decodeURIComponent(u.password);
  const ssl = u.searchParams.get("sslmode");
  if (ssl) env.PGSSLMODE = ssl;
  return env;
}

export function withDb(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

/** Runs a client tool; rejects with its exit code and the last stderr lines (stderr carries no secrets: they are in env). */
export function run(cmd: string, args: string[], env: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (c) => { if (out.length < 1_000_000) out += c; });
    p.stderr.on("data", (c) => { err = (err + c).slice(-2000); });
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}: ${err.trim().split("\n").slice(-3).join(" | ")}`))));
  });
}

/** Names a backup can be restored under (restore_<name> must stay a valid 63-char identifier). */
export const DB_NAME = /^[a-z_][a-z0-9_]{0,55}$/;

/**
 * Every database a backup must cover: all connectable, non-template databases except the empty
 * maintenance db and restore_* copies. A name that could not be restored fails the backup now, not at restore time.
 */
export async function listDatabases(client: pg.ClientBase): Promise<string[]> {
  const r = await client.query<{ datname: string }>("SELECT datname FROM pg_database WHERE datallowconn AND NOT datistemplate AND datname <> 'postgres' AND datname NOT LIKE 'restore\\_%' ORDER BY datname");
  const names = r.rows.map((x) => x.datname);
  for (const n of names) if (!DB_NAME.test(n)) throw new Error(`database name ${JSON.stringify(n)} cannot be backed up (expected ${DB_NAME})`);
  return names;
}

/** Removes work directories a killed run left behind (they can hold unencrypted dumps). */
export async function sweepWorkDir(workDir: string): Promise<void> {
  await mkdir(workDir, { recursive: true, mode: 0o700 });
  for (const e of await readdir(workDir)) if (/^(run|restore)-/.test(e)) await rm(join(workDir, e), { recursive: true, force: true });
}

/** Row count of every user table, inside the caller's transaction (so in its snapshot). */
export async function countTables(client: pg.ClientBase): Promise<Record<string, number>> {
  const t = await client.query<{ q: string; n: string }>(
    `SELECT format('%I.%I', n.nspname, c.relname) AS q, n.nspname || '.' || c.relname AS n
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%'
      ORDER BY 2`,
  );
  const out: Record<string, number> = {};
  for (const row of t.rows) out[row.n] = Number((await client.query<{ c: string }>(`SELECT count(*) AS c FROM ${row.q}`)).rows[0]!.c);
  return out;
}

export interface BackupOpts {
  databaseUrl: string; s3: S3; key: Buffer; workDir: string; now?: Date; image?: string;
  bin?: { pgDump: string; pgRestore: string }; include?: string[]; log?: (msg: string, data?: object) => void;
}

const stampOf = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, ""); // 20261203T021700Z

export async function backupAll(o: BackupOpts): Promise<Manifest> {
  const now = o.now ?? new Date();
  const stamp = stampOf(now);
  const bin = o.bin ?? { pgDump: "pg_dump", pgRestore: "pg_restore" };
  const log = o.log ?? (() => {});
  await sweepWorkDir(o.workDir);
  const dir = await mkdtemp(join(o.workDir, "run-"));
  const admin = new pg.Client({ connectionString: o.databaseUrl });
  await admin.connect();
  const databases: DbEntry[] = [];
  let serverVersion = "";
  try {
    serverVersion = (await admin.query<{ v: string }>("SHOW server_version")).rows[0]!.v;
    const names = (await listDatabases(admin)).filter((n) => !o.include || o.include.includes(n)); // include: tests only
    if (!names.length) throw new Error("no database to back up");
    for (const name of names) {
      try {
        const plain = join(dir, `${name}.dump`), enc = `${plain}.enc`;
        const c = new pg.Client({ connectionString: withDb(o.databaseUrl, name) });
        await c.connect();
        const startedAt = new Date().toISOString();
        let tables: Record<string, number>, facts: DbFacts, snapshotAt: string;
        try {
          await fixFormats(c);
          await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
          const snap = (await c.query<{ s: string; t: Date }>("SELECT pg_export_snapshot() AS s, clock_timestamp() AS t")).rows[0]!;
          snapshotAt = snap.t.toISOString();
          tables = await countTables(c);
          facts = await readFacts(c);
          await run(bin.pgDump, ["-Fc", "--no-owner", "--no-privileges", `--snapshot=${snap.s}`, "-f", plain], pgEnv(o.databaseUrl, name));
          await c.query("COMMIT");
        } finally { await c.end().catch(() => {}); }
        await run(bin.pgRestore, ["--list", plain], { PATH: process.env.PATH });
        const plainSha256 = await encryptFile(plain, enc, o.key);
        if ((await decryptFile(enc, null, o.key)) !== plainSha256) throw new Error(`${name}: decrypt round trip does not match the dump`);
        const { sha256: encSha256, md5b64 } = await hashFile(enc);
        const plainBytes = (await stat(plain)).size, encBytes = (await stat(enc)).size;
        await rm(plain);
        const object = o.s3.key(`${stamp}/${name}.dump.enc`);
        await o.s3.putFile(object, enc, encSha256, md5b64);
        const landed = await o.s3.size(object);
        if (landed !== encBytes) throw new Error(`${name}: uploaded object is ${landed} bytes, expected ${encBytes}`);
        await rm(enc);
        const finishedAt = new Date().toISOString();
        databases.push({ name, object, plainSha256, encSha256, plainBytes, encBytes, tables, facts, startedAt, snapshotAt, finishedAt });
        log("database backed up", { database: name, bytes: encBytes, tables: Object.keys(tables).length, startedAt, snapshotAt, finishedAt });
      } catch (e) {
        log("database backup failed", { database: name, at: new Date().toISOString(), done: databases.map((d) => d.name) });
        throw new Error(`${name}: ${(e as Error).message}`);
      }
    }
  } finally {
    await admin.end().catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
  const snaps = databases.map((d) => Date.parse(d.snapshotAt));
  const manifest: Manifest = { version: 2, stamp, createdAt: now.toISOString(), serverVersion, image: o.image ?? "", snapshotSpreadMs: Math.max(...snaps) - Math.min(...snaps), databases };
  const body = JSON.stringify(manifest);
  const signed = JSON.stringify({ body, sig: signManifest(body, o.key) } satisfies SignedManifest);
  // Written last, so a manifest means a complete set. Every object is written once and never
  // overwritten (no "latest" pointer), so the bucket can use object lock; restore lists the stamps.
  await o.s3.putText(o.s3.key(`${stamp}/manifest.json`), signed);
  return manifest;
}

/** Health marker read by the container healthcheck (`--health`). */
export async function markSuccess(path: string, m: Manifest): Promise<void> {
  await writeFile(path, JSON.stringify({ at: m.createdAt, stamp: m.stamp, databases: m.databases.length }), { mode: 0o600 });
}

/** Milliseconds until the next HH:MM UTC. */
export function msUntil(hhmm: string, now: Date): number {
  const [h, m] = hhmm.split(":").map(Number);
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h, m));
  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime() - now.getTime();
}
