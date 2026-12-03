// Review finding 1 (2026-12-03): the content digest must use bounded memory, be deterministic, ignore row
// order, and give the same equal/different verdict as the earlier sorted string_agg method on the same data.
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DIGEST_SQL, fixFormats, tableDigest } from "../src/backup/verify.js";
import { withDb } from "../src/backup/run.js";

const url = process.env.TEST_DATABASE_URL;
/** The method used before the fix (kept here only to compare verdicts). */
const legacy = async (c: pg.ClientBase, t: string) =>
  (await c.query<{ d: string }>(`SELECT md5(coalesce(string_agg(r::text, E'\\n' ORDER BY r::text), '')) AS d FROM ${t} r`)).rows[0]!.d;

describe.skipIf(!url)("table content digest (postgres)", () => {
  const db = `bk_digest_${process.pid}`;
  let admin: pg.Client, c: pg.Client;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS "${db}"`);
    await admin.query(`CREATE DATABASE "${db}"`);
    c = new pg.Client({ connectionString: withDb(url!, db) });
    await c.connect();
    await fixFormats(c);
  });
  afterAll(async () => {
    await c?.end();
    await admin.query(`DROP DATABASE IF EXISTS "${db}"`).catch(() => {});
    await admin.end();
  });

  const fill = async (t: string, order: "asc" | "desc") => {
    await c.query(`DROP TABLE IF EXISTS ${t}; CREATE TABLE ${t} (id int, symbol text, qty double precision, at timestamptz, data jsonb, note text)`);
    await c.query(`INSERT INTO ${t} SELECT g, CASE WHEN g % 2 = 0 THEN 'BTCUSDT' ELSE 'ETHUSDT' END, g * 0.1 + 1e-9, timestamptz '2026-12-03 16:00:00+00' + g * interval '1 minute',
                     jsonb_build_object('n', g, 'side', 'SHORT', 'x', g / 3.0), CASE WHEN g % 7 = 0 THEN NULL ELSE 'n' || g END
                     FROM generate_series(1, 2000) g ORDER BY g ${order}`);
  };

  it("is deterministic and ignores physical row order", async () => {
    await fill("a", "asc");
    await fill("b", "desc");
    const d = await tableDigest(c, "public.a");
    expect(d).toMatch(/^2000:-?\d+:-?\d+$/);
    expect(await tableDigest(c, "public.a")).toBe(d);
    expect(await tableDigest(c, "public.b")).toBe(d);
    await c.query("UPDATE a SET note = note WHERE id % 3 = 0"); // rewrites rows, moves them physically
    await c.query("CLUSTER a USING a_pkey").catch(() => {}); // no index: harmless
    expect(await tableDigest(c, "public.a")).toBe(d);
  });

  it("gives the same equal/different verdict as the earlier method on every case", async () => {
    const cases: [string, string][] = [
      ["identical data, other insertion order", ""],
      ["one value changed", "UPDATE b SET qty = qty + 1e-9 WHERE id = 1000"],
      ["NULL to empty string", "UPDATE b SET note = '' WHERE id = 7"],
      ["jsonb value changed", `UPDATE b SET data = jsonb_set(data, '{side}', '"LONG"') WHERE id = 5`],
      ["timestamp changed by 1 microsecond", "UPDATE b SET at = at + interval '1 microsecond' WHERE id = 9"],
      ["row deleted", "DELETE FROM b WHERE id = 1"],
      ["row added", "INSERT INTO b VALUES (2001, 'BTCUSDT', 1, now(), '{}', 'x')"],
      ["row duplicated, another removed", "DELETE FROM b WHERE id = 3; INSERT INTO b SELECT * FROM b WHERE id = 4"],
      ["two rows swapped entirely (same multiset)", "UPDATE b SET id = CASE id WHEN 10 THEN 11 ELSE 10 END, symbol = CASE id WHEN 10 THEN 'ETHUSDT' ELSE 'BTCUSDT' END, qty = CASE id WHEN 10 THEN 11 * 0.1 + 1e-9 ELSE 10 * 0.1 + 1e-9 END, at = CASE id WHEN 10 THEN timestamptz '2026-12-03 16:11:00+00' ELSE timestamptz '2026-12-03 16:10:00+00' END, data = CASE id WHEN 10 THEN jsonb_build_object('n', 11, 'side', 'SHORT', 'x', 11 / 3.0) ELSE jsonb_build_object('n', 10, 'side', 'SHORT', 'x', 10 / 3.0) END, note = CASE id WHEN 10 THEN 'n11' ELSE 'n10' END WHERE id IN (10, 11)"],
      ["all rows deleted", "DELETE FROM b"],
    ];
    const verdicts: string[] = [];
    for (const [name, change] of cases) {
      await fill("a", "asc");
      await fill("b", "desc");
      if (change) await c.query(change);
      const sameNew = (await tableDigest(c, "public.a")) === (await tableDigest(c, "public.b"));
      const sameOld = (await legacy(c, "a")) === (await legacy(c, "b"));
      expect({ name, sameNew }).toEqual({ name, sameNew: sameOld });
      verdicts.push(`${name}: ${sameNew ? "equal" : "different"}`);
    }
    expect(verdicts.filter((v) => v.endsWith("equal"))).toEqual(["identical data, other insertion order: equal", "two rows swapped entirely (same multiset): equal"]);
  });

  it("edge cases: NULL vs empty text, column and row boundaries, duplicates, defined arithmetic", async () => {
    const d = async (rows: string) => {
      await c.query(`DROP TABLE IF EXISTS e; CREATE TABLE e (x text, y text); ${rows ? `INSERT INTO e VALUES ${rows}` : ""}`);
      return tableDigest(c, "public.e");
    };
    // NULL, empty string and the literal text NULL are three different row texts: (,) ("","") (NULL,NULL)
    const nul = await d("(NULL, NULL)"), empty = await d("('', '')"), word = await d("('NULL', 'NULL')");
    expect(new Set([nul, empty, word]).size).toBe(3);
    // Column boundaries: a comma or quote inside a value is quoted in the row text, so splits cannot collide.
    expect(await d("('a,b', 'c')")).not.toBe(await d("('a', 'b,c')"));
    expect(await d(`('a"', 'b')`)).not.toBe(await d(`('a', '"b')`));
    // Row boundaries: one row is hashed at a time, so a newline inside a value cannot fake two rows.
    expect(await d("(E'a\\nb', 'c')")).not.toBe(await d("('a', NULL), ('b', 'c')"));
    // Duplicates count: one, two and three identical rows all differ; the row count is part of the digest.
    const one = await d("('x', 'y')"), two = await d("('x', 'y'), ('x', 'y')"), three = await d("('x', 'y'), ('x', 'y'), ('x', 'y')");
    expect(new Set([one, two, three]).size).toBe(3);
    expect([one, two, three].map((v) => v.split(":")[0])).toEqual(["1", "2", "3"]);
    expect(await d("")).toBe("0:0:0");
    // Arithmetic: each 16-hex half is reinterpreted as a signed 64-bit integer (two's complement, never an
    // overflow error) and summed as an exact numeric, which cannot overflow.
    const r = (await c.query(`SELECT ('x' || 'ffffffffffffffff')::bit(64)::bigint::text AS a, ('x' || '7fffffffffffffff')::bit(64)::bigint::text AS b,
                                     (SELECT sum(('x' || '7fffffffffffffff')::bit(64)::bigint::numeric) FROM generate_series(1, 100000))::text AS s`)).rows[0];
    expect(r).toEqual({ a: "-1", b: "9223372036854775807", s: "922337203685477580700000" });
  });

  it("is a plain aggregate: no sort and no buffered text in the plan", async () => {
    await fill("a", "asc");
    const plan = JSON.stringify((await c.query(`EXPLAIN (FORMAT JSON) ${DIGEST_SQL("public.a")}`)).rows[0]["QUERY PLAN"]);
    expect(plan).toContain('"Node Type":"Aggregate"');
    expect(plan).toContain('"Strategy":"Plain"');
    expect(plan).not.toContain("Sort");
    expect(DIGEST_SQL("t")).not.toContain("string_agg");
  });

  // Private peak memory of the server backend: peak RSS growth (VmHWM) minus the growth of shared memory
  // it touched (RssShmem: table pages read into shared_buffers, which is bounded by its own setting).
  // Needs the backend's /proc entry, so it runs where the database is local; elsewhere it is skipped.
  it("keeps the server backend's peak memory flat on a large table, unlike the earlier method", async () => {
    // Two sizes of the same shape (~75 and ~150 MB of row text): bounded memory means the peak does not grow with the table.
    for (const [t, n] of [["big1", 25_000], ["big2", 50_000]] as const) {
      await c.query(`DROP TABLE IF EXISTS ${t}; CREATE TABLE ${t} (id bigint, data jsonb, msg text)`);
      await c.query(`INSERT INTO ${t} SELECT g, jsonb_build_object('n', g, 'pad', md5(g::text)), repeat(md5(g::text), 90) FROM generate_series(1, ${n}) g`);
    }
    const peak = async (q: string) => {
      const k = new pg.Client({ connectionString: withDb(url!, db) });
      await k.connect();
      try {
        await fixFormats(k);
        const pid = (await k.query("SELECT pg_backend_pid() AS p")).rows[0].p;
        const mb = (f: string) => Number(new RegExp(`${f}:\\s+(\\d+) kB`).exec(readFileSync(`/proc/${pid}/status`, "utf8"))![1]) / 1024;
        const hwm0 = mb("VmHWM"), shm0 = mb("RssShmem");
        await k.query(q);
        return (mb("VmHWM") - hwm0) - (mb("RssShmem") - shm0);
      } finally { await k.end(); }
    };
    try { await peak("SELECT 1"); } catch { console.log("SKIPPED: database backend /proc not readable here"); return; }
    const new1 = await peak(DIGEST_SQL("public.big1")), new2 = await peak(DIGEST_SQL("public.big2"));
    const old1 = await peak(`SELECT md5(coalesce(string_agg(r::text, E'\\n' ORDER BY r::text), '')) FROM big1 r`);
    const old2 = await peak(`SELECT md5(coalesce(string_agg(r::text, E'\\n' ORDER BY r::text), '')) FROM big2 r`);
    console.log(`backend private peak growth (MB), ~75 MB vs ~150 MB of row text: new ${new1.toFixed(1)} -> ${new2.toFixed(1)}, earlier method ${old1.toFixed(1)} -> ${old2.toFixed(1)}`);
    expect(new2 - new1).toBeLessThan(4); // flat: does not grow with the table
    expect(new2).toBeLessThan(16); // a few MB, against the 512 MB db container limit
    expect(old2 - old1).toBeGreaterThan(60); // the earlier method grew with the table
  }, 120_000);
});
