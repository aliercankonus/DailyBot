// Database URL with special characters in the password (owner 2026-12-09, before the first backup).
// The one-shot backup takes the live URL exactly as the running services use it (compose writes the
// password raw into postgres://trader:<password>@db:5432/trader). The backup reads that URL on two
// paths: node-postgres (connections, snapshots, advisory lock) and pgEnv() -> pg_dump. This proves
// the two paths never disagree for any password: either both reach the server or both are refused
// (so the read-only preflight in deploy/backup-once.sh catches a bad URL before any backup work),
// and a percent-encoded URL always works. The role used here is read-only (pg_read_all_data).
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pgEnv, run, withDb } from "../src/backup/run.js";

const url = process.env.TEST_DATABASE_URL;
const ROLE = "bk_url_test_ro";
const PASSWORDS = [
  "p@ss:w0rd", "two@at@signs", "a+b=c&d!e~f*", "with space", "quote'and\"dq", "back\\slash", "unicodé-ß",
  "dollar$var", "semi;colon", "pct%41literal", "pct%zz", "has#hash", "has/slash", "has?query", "brackets[]{}",
  "Pa@ss:w0rd+=&!~*$x pct%zz", // combined: raw '%zz' plus characters new URL() would re-encode (CI found withDb broke this)
];

async function reach(u: string): Promise<boolean> {
  const c = new pg.Client({ connectionString: u, connectionTimeoutMillis: 5000 });
  c.on("error", () => {});
  try { await c.connect(); await c.query("SELECT 1"); return true; } catch { return false; } finally { await c.end().catch(() => {}); }
}
async function dumps(u: string): Promise<boolean> {
  try { await run("pg_dump", ["--schema-only", "--file=/dev/null"], pgEnv(u)); return true; } catch { return false; }
}

describe.skipIf(!url)("backup database URL with special characters (postgres)", () => {
  let admin: pg.Client;
  const base = new URL(url ?? "postgres://x@localhost/x");
  const raw = (pw: string) => `postgres://${ROLE}:${pw}@${base.host}${base.pathname}`; // what compose produces
  const enc = (pw: string) => `postgres://${ROLE}:${encodeURIComponent(pw)}@${base.host}${base.pathname}`;
  const setPw = (pw: string) => admin.query(`SELECT format('ALTER ROLE %I PASSWORD %L', $1::text, $2::text) AS q`, [ROLE, pw]).then((r) => admin.query(r.rows[0].q));

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`DROP ROLE IF EXISTS ${ROLE}`);
    await admin.query(`CREATE ROLE ${ROLE} LOGIN PASSWORD 'initial-pw-123'`);
    await admin.query(`GRANT pg_read_all_data TO ${ROLE}`);
  });
  afterAll(async () => {
    await admin.query(`DROP ROLE IF EXISTS ${ROLE}`).catch(() => {});
    await admin.end();
  });

  it("the server really checks passwords here (a wrong one is refused), so the results below mean something", async () => {
    await setPw("right-password-1");
    expect(await reach(enc("right-password-1"))).toBe(true);
    expect(await reach(enc("wrong-password-1"))).toBe(false);
  });

  it("a percent-encoded URL works on both paths for every password", async () => {
    for (const pw of PASSWORDS) {
      await setPw(pw);
      expect(await reach(enc(pw)), pw).toBe(true);
      expect(await dumps(enc(pw)), pw).toBe(true);
      expect(pgEnv(enc(pw)).PGPASSWORD, pw).toBe(pw);
    }
  }, 60_000);

  it("a raw URL (as compose writes it): node-postgres and pg_dump never disagree", async () => {
    const outcome: Record<string, string> = {};
    for (const pw of PASSWORDS) {
      await setPw(pw);
      let a: boolean, b: boolean;
      try { a = await reach(raw(pw)); } catch { a = false; }
      try { b = await dumps(raw(pw)); } catch { b = false; }
      expect(b, `password ${JSON.stringify(pw)}: node-postgres ${a}, pg_dump ${b}`).toBe(a);
      // the per-database URLs the backup derives (withDb) behave the same way
      let w: boolean; try { w = await reach(withDb(raw(pw), base.pathname.slice(1))); } catch { w = false; }
      expect(w, `password ${JSON.stringify(pw)}: withDb ${w}, node-postgres ${a}`).toBe(a);
      outcome[pw] = a ? "ok" : "refused";
    }
    // Characters that are safe raw (the live engines would fail with the others, so the live URL can't hold them).
    for (const pw of ["p@ss:w0rd", "two@at@signs", "a+b=c&d!e~f*", "dollar$var", "semi;colon", "pct%zz", "with space", "Pa@ss:w0rd+=&!~*$x pct%zz"]) expect(outcome[pw], pw).toBe("ok");
    for (const pw of ["has#hash", "has/slash", "has?query", "pct%41literal"]) expect(outcome[pw], pw).toBe("refused");
  }, 60_000);

  it("the read-only role can take the dump but cannot write", async () => {
    await setPw("ro-password-123");
    expect(await dumps(enc("ro-password-123"))).toBe(true);
    const c = new pg.Client({ connectionString: enc("ro-password-123") });
    await c.connect();
    try {
      await expect(c.query("CREATE TABLE bk_ro_probe (x int)")).rejects.toThrow(/permission denied/);
    } finally { await c.end(); }
  });
});
