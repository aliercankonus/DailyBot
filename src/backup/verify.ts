// Integrity facts of one database, read inside the backup's snapshot and again after a restore.
// Row counts alone do not prove a usable restore (owner 2026-12-03), so the restore test also compares:
//   - the schema: every column with its type and nullability, every constraint (PK, FK, unique, check), every index;
//   - a content digest of the critical engine tables (every row, in a fixed order and text format);
// and checks on the restored copy alone:
//   - every index is valid and every constraint validated;
//   - every owned sequence is at or above the max of its column (new inserts cannot collide with restored keys);
//   - the application can read it: the current schema.sql applies cleanly (rolled back) and PgRepo's read paths work.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { PgRepo } from "../db/pgRepo.js";

/** Engine tables whose full content is digested (small; the large liquidations feed is compared by count). */
export const CRITICAL_TABLES = ["public.positions", "public.events", "public.bot_state", "public.engine_accounts", "public.pnl_corrections", "public.equity", "public.signals"];

export interface DbFacts {
  columns: string[]; constraints: string[]; indexes: string[];
  /** table -> order-independent content digest (critical tables present in this database only), see tableDigest. */
  digests: Record<string, string>;
}

/** Fixed session formats so row text (timestamps, floats) is identical at backup and at restore. */
export async function fixFormats(c: pg.ClientBase): Promise<void> {
  await c.query("SET TimeZone = 'UTC'; SET DateStyle = 'ISO, YMD'; SET IntervalStyle = 'postgres'; SET extra_float_digits = 3; SET bytea_output = 'hex'");
}

const USER_NS = "n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%'";

export async function readFacts(c: pg.ClientBase): Promise<DbFacts> {
  const col = await c.query<{ x: string }>(
    `SELECT n.nspname || '.' || t.relname || '.' || a.attname || ':' || format_type(a.atttypid, a.atttypmod) || CASE WHEN a.attnotnull THEN ' not null' ELSE '' END AS x
       FROM pg_attribute a JOIN pg_class t ON t.oid = a.attrelid JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE t.relkind IN ('r', 'p') AND a.attnum > 0 AND NOT a.attisdropped AND ${USER_NS} ORDER BY 1`);
  const con = await c.query<{ x: string }>(
    `SELECT n.nspname || '.' || t.relname || ' ' || co.contype::text || ' ' || co.conname || ' ' || pg_get_constraintdef(co.oid) AS x
       FROM pg_constraint co JOIN pg_class t ON t.oid = co.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE ${USER_NS} ORDER BY 1`);
  const idx = await c.query<{ x: string }>(
    `SELECT n.nspname || '.' || i.relname || ' ' || pg_get_indexdef(i.oid) AS x
       FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_namespace n ON n.oid = i.relnamespace
      WHERE ${USER_NS} ORDER BY 1`);
  const present = new Set((await c.query<{ x: string }>(
    `SELECT n.nspname || '.' || c.relname AS x FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind IN ('r', 'p') AND ${USER_NS}`)).rows.map((r) => r.x));
  const digests: Record<string, string> = {};
  for (const t of CRITICAL_TABLES) if (present.has(t)) digests[t] = await tableDigest(c, t);
  return { columns: col.rows.map((r) => r.x), constraints: con.rows.map((r) => r.x), indexes: idx.rows.map((r) => r.x), digests };
}

/**
 * Content digest of a table in constant memory (review 2026-12-03: the earlier sorted string_agg held the
 * whole table text in the server backend, a risk for the 512 MB live db container).
 * Each row's text (fixed formats, see fixFormats) is hashed to its own 32-hex md5; the two 64-bit halves of
 * those row hashes are summed as exact numerics. The sum is commutative, so row order cannot change it, the
 * plan is a plain aggregate (no sort, no buffered text), and memory does not grow with the table.
 * Format: rows:sumHigh:sumLow. It detects accidental differences (added, removed, duplicated or changed
 * rows); it is not a defence against deliberate forgery: the dump checksums and the signed manifest are.
 */
export const DIGEST_SQL = (table: string) =>
  `SELECT count(*)::text || ':' || coalesce(sum(('x' || substr(h, 1, 16))::bit(64)::bigint::numeric), 0)::text
          || ':' || coalesce(sum(('x' || substr(h, 17, 16))::bit(64)::bigint::numeric), 0)::text AS d
     FROM (SELECT md5(r::text) AS h FROM ${table} r) q`;

export async function tableDigest(c: pg.ClientBase, qualified: string): Promise<string> {
  const [s, n] = qualified.split(".");
  return (await c.query<{ d: string }>(DIGEST_SQL(`${pg.escapeIdentifier(s!)}.${pg.escapeIdentifier(n!)}`))).rows[0]!.d;
}

/** Differences between two sorted lists, as "missing: x" / "extra: x" (at most `max` lines). */
export function listDiff(what: string, want: string[], got: string[], max = 10): string[] {
  const g = new Set(got), w = new Set(want);
  const out = [...want.filter((x) => !g.has(x)).map((x) => `${what} missing after restore: ${x}`), ...got.filter((x) => !w.has(x)).map((x) => `${what} not in backup: ${x}`)];
  return out.length > max ? [...out.slice(0, max), `${what}: ${out.length - max} more differences`] : out;
}

export function compareFacts(want: DbFacts, got: DbFacts): string[] {
  const out = [...listDiff("column", want.columns, got.columns), ...listDiff("constraint", want.constraints, got.constraints), ...listDiff("index", want.indexes, got.indexes)];
  for (const t of new Set([...Object.keys(want.digests), ...Object.keys(got.digests)])) {
    if (want.digests[t] !== got.digests[t]) out.push(`content of ${t} differs from the backup (digest ${want.digests[t] ?? "missing"} vs ${got.digests[t] ?? "missing"})`);
  }
  return out;
}

/** Checks on the restored copy alone: valid indexes, validated constraints, sequences ahead of their keys. */
export async function healthChecks(c: pg.ClientBase): Promise<string[]> {
  const out: string[] = [];
  const badIdx = await c.query<{ x: string }>(`SELECT i.relname AS x FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_namespace n ON n.oid = i.relnamespace WHERE ${USER_NS} AND NOT (x.indisvalid AND x.indisready)`);
  for (const r of badIdx.rows) out.push(`index not valid: ${r.x}`);
  const badCon = await c.query<{ x: string }>(`SELECT co.conname AS x FROM pg_constraint co JOIN pg_namespace n ON n.oid = co.connamespace WHERE ${USER_NS} AND NOT co.convalidated`);
  for (const r of badCon.rows) out.push(`constraint not validated: ${r.x}`);
  const seqs = await c.query<{ seq: string; tbl: string; col: string; last: string | null }>(
    `SELECT format('%I.%I', sn.nspname, s.relname) AS seq, format('%I.%I', tn.nspname, t.relname) AS tbl, format('%I', a.attname) AS col, ps.last_value::text AS last
       FROM pg_depend d
       JOIN pg_class s ON s.oid = d.objid AND s.relkind = 'S' JOIN pg_namespace sn ON sn.oid = s.relnamespace
       JOIN pg_class t ON t.oid = d.refobjid JOIN pg_namespace tn ON tn.oid = t.relnamespace
       JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
       JOIN pg_sequences ps ON ps.schemaname = sn.nspname AND ps.sequencename = s.relname
      WHERE d.deptype IN ('a', 'i') AND d.classid = 'pg_class'::regclass AND d.refclassid = 'pg_class'::regclass`);
  for (const s of seqs.rows) {
    const max = (await c.query<{ m: string | null }>(`SELECT max(${s.col})::text AS m FROM ${s.tbl}`)).rows[0]!.m;
    if (max !== null && (s.last === null || BigInt(s.last) < BigInt(max))) out.push(`sequence ${s.seq} is at ${s.last ?? "unset"}, below max(${s.tbl}.${s.col}) = ${max}: new rows would collide`);
  }
  return out;
}

async function schemaSql(): Promise<string> {
  for (const u of [new URL("../db/schema.sql", import.meta.url), new URL("../../src/db/schema.sql", import.meta.url)]) {
    try { return await readFile(fileURLToPath(u), "utf8"); } catch {}
  }
  throw new Error("schema.sql not found");
}

/**
 * The application can use the restored engine database: today's schema.sql applies (inside a
 * rolled-back transaction, so the copy is unchanged) and the read paths of PgRepo return rows.
 * Databases without the engine tables only get a read of every table.
 */
export async function appSmoke(url: string): Promise<{ problems: string[]; kind: "engine" | "generic"; detail: Record<string, number> }> {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    const has = async (t: string) => Boolean((await pool.query("SELECT to_regclass($1) AS r", [t])).rows[0]!.r);
    if (!(await has("public.positions")) || !(await has("public.bot_state"))) {
      const tables = (await pool.query<{ q: string }>(`SELECT format('%I.%I', n.nspname, c.relname) AS q FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind IN ('r', 'p') AND ${USER_NS}`)).rows;
      for (const t of tables) await pool.query(`SELECT * FROM ${t.q} LIMIT 1`);
      return { problems: [], kind: "generic", detail: { tablesRead: tables.length } };
    }
    // As the engine starts: migrate (today's schema.sql), then read. Both inside one transaction that is
    // rolled back, so the restored copy stays byte-for-byte what the backup held.
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      try { await client.query(await schemaSql()); } catch (e) {
        return { problems: [`current schema.sql does not apply to the restored copy: ${(e as Error).message}`], kind: "engine", detail: {} };
      }
      const repo = new PgRepo({ query: client.query.bind(client) } as unknown as pg.Pool);
      const open = await repo.listOpenPositions();
      const closed = await repo.listClosed(100_000);
      const corrections = await repo.listPnlCorrections();
      await repo.firstEquity();
      await repo.getState("killSwitch");
      return { problems: [], kind: "engine", detail: { openPositions: open.length, closedPositions: closed.length, pnlCorrections: corrections.length } };
    } finally {
      await client.query("ROLLBACK").catch(() => {});
      client.release();
    }
  } catch (e) {
    return { problems: [`application read failed: ${(e as Error).message}`], kind: "engine", detail: {} };
  } finally {
    await pool.end().catch(() => {});
  }
}
