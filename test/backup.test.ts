// Backup / restore (plan P0). Crypto and SigV4 always run; the dump -> S3 -> restore round trip runs
// when TEST_DATABASE_URL points at a disposable PostgreSQL with pg_dump / pg_restore on PATH.
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decryptFile, encryptFile, hashFile, MAGIC, parseKey, sha256File } from "../src/backup/crypto.js";
import { assertIsolatedTarget, checkRestoreClient, latestStamp, parseManifest, restoreAll } from "../src/backup/restore.js";
import { compareFacts, fixFormats, healthChecks, readFacts } from "../src/backup/verify.js";
import { signManifest } from "../src/backup/crypto.js";
import { backupAll, lockWorkDir, msUntil, pgEnv, WORK_LOCK_CLASS, withDb, workLockKey } from "../src/backup/run.js";
import { parseS3Url, S3, signV4 } from "../src/backup/s3.js";

const KEY = randomBytes(32);
let tmp: string;
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "bk-test-")); });
afterAll(async () => { await rm(tmp, { recursive: true, force: true }); });

describe("backup crypto", () => {
  it("round-trips and reports the plaintext sha256 on both sides", async () => {
    const src = join(tmp, "a"), enc = join(tmp, "a.enc"), out = join(tmp, "a.out");
    const data = randomBytes(300_000);
    await writeFile(src, data);
    const sha = await encryptFile(src, enc, KEY);
    expect(sha).toBe(createHash("sha256").update(data).digest("hex"));
    const raw = await readFile(enc);
    expect(raw.subarray(0, MAGIC.length).equals(MAGIC)).toBe(true);
    expect(raw.includes(data.subarray(0, 64))).toBe(false);
    expect(await decryptFile(enc, out, KEY)).toBe(sha);
    expect((await readFile(out)).equals(data)).toBe(true);
    expect(await sha256File(out)).toBe(sha);
  });

  it("refuses a wrong key and any modified byte", async () => {
    const src = join(tmp, "b"), enc = join(tmp, "b.enc");
    await writeFile(src, randomBytes(5000));
    await encryptFile(src, enc, KEY);
    await expect(decryptFile(enc, join(tmp, "b.1"), randomBytes(32))).rejects.toThrow(/wrong key or modified/);
    const raw = await readFile(enc);
    raw[MAGIC.length + 12 + 100]! ^= 1;
    await writeFile(enc, raw);
    await expect(decryptFile(enc, join(tmp, "b.2"), KEY)).rejects.toThrow(/wrong key or modified/);
  });

  it("accepts only a 32-byte base64 key", () => {
    expect(parseKey(KEY.toString("base64")).equals(KEY)).toBe(true);
    expect(() => parseKey(undefined)).toThrow(/32 random bytes/);
    expect(() => parseKey(randomBytes(16).toString("base64"))).toThrow(/32 random bytes/);
  });
});

describe("S3 config and signing", () => {
  it("matches the AWS Signature V4 GET Object example", () => {
    const auth = signV4({
      method: "GET", host: "examplebucket.s3.amazonaws.com", path: "/test.txt",
      headers: { range: "bytes=0-9", "x-amz-content-sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "x-amz-date": "20130524T000000Z" },
      payloadHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", amzDate: "20130524T000000Z",
      region: "us-east-1", accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    });
    expect(auth).toBe("AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
  });

  it("parses BACKUP_S3_URL and refuses plain http to a remote host", () => {
    const c = parseS3Url("https://KEY%2Fid:se%2Bcret@s3.eu-central-003.backblazeb2.com/my-bucket?region=eu-central-003&prefix=/dailybot/");
    expect(c).toEqual({ endpoint: "https://s3.eu-central-003.backblazeb2.com", region: "eu-central-003", bucket: "my-bucket", accessKeyId: "KEY/id", secretAccessKey: "se+cret", prefix: "dailybot" });
    expect(() => parseS3Url("http://k:s@example.com/b")).toThrow(/https/);
    expect(() => parseS3Url("https://example.com/b")).toThrow(/must look like/);
    expect(() => parseS3Url("not a url with secret")).toThrow(/^BACKUP_S3_URL is not a valid URL$/);
  });

  it("never puts the database password in child-process arguments", () => {
    const env = pgEnv("postgres://trader:p%40ss@db:5432/trader?sslmode=disable", "trader_a");
    expect(env).toMatchObject({ PGHOST: "db", PGPORT: "5432", PGUSER: "trader", PGPASSWORD: "p@ss", PGDATABASE: "trader_a", PGSSLMODE: "disable" });
    expect(withDb("postgres://u:p@h:1/x", "y")).toBe("postgres://u:p@h:1/y");
  });

  it("schedules the next daily run in UTC", () => {
    expect(msUntil("02:17", new Date("2026-12-03T01:17:00Z"))).toBe(3600_000);
    expect(msUntil("02:17", new Date("2026-12-03T02:17:00Z"))).toBe(24 * 3600_000);
  });
});

/**
 * In-memory S3 that checks every request's SigV4 signature, payload hash and Content-MD5, has no
 * DELETE, and behaves like an object-locked bucket: an existing object can never be overwritten.
 */
function fakeS3(secret: string) {
  const objects = new Map<string, Buffer>();
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const u = new URL(req.url!, "http://x");
    const auth = String(req.headers.authorization ?? "");
    const signed = /SignedHeaders=([^,]+)/.exec(auth)?.[1]?.split(";") ?? [];
    const headers = Object.fromEntries(signed.filter((h) => h !== "host").map((h) => [h, String(req.headers[h])]));
    const amzDate = String(req.headers["x-amz-date"]);
    const expected = signV4({ method: req.method!, host: String(req.headers.host), path: u.pathname, query: Object.fromEntries(u.searchParams), headers, payloadHash: String(req.headers["x-amz-content-sha256"]), amzDate, region: "us-east-1", accessKeyId: "AK", secretAccessKey: secret });
    if (auth !== expected) { res.writeHead(403); res.end("<Error><Code>SignatureDoesNotMatch</Code></Error>"); return; }
    const key = decodeURIComponent(u.pathname);
    if (req.method === "PUT") {
      if (createHash("sha256").update(body).digest("hex") !== req.headers["x-amz-content-sha256"]) { res.writeHead(400); res.end("<Error><Code>XAmzContentSHA256Mismatch</Code></Error>"); return; }
      if (createHash("md5").update(body).digest("base64") !== req.headers["content-md5"]) { res.writeHead(400); res.end("<Error><Code>InvalidDigest</Code></Error>"); return; }
      if (objects.has(key)) { res.writeHead(403); res.end("<Error><Code>ObjectLocked</Code></Error>"); return; }
      objects.set(key, body); res.writeHead(200); res.end(); return;
    }
    if (req.method === "GET" && u.searchParams.get("list-type") === "2") {
      const prefix = `${key}/${u.searchParams.get("prefix") ?? ""}`;
      const subs = [...new Set([...objects.keys()].filter((k) => k.startsWith(prefix) && k.slice(prefix.length).includes("/")).map((k) => k.slice(prefix.length).split("/")[0]!))].sort();
      const page = 2, start = Number(u.searchParams.get("continuation-token") ?? 0);
      const part = subs.slice(start, start + page);
      const more = start + page < subs.length;
      res.writeHead(200);
      res.end(`<ListBucketResult>${part.map((x) => `<CommonPrefixes><Prefix>${u.searchParams.get("prefix")}${x}/</Prefix></CommonPrefixes>`).join("")}<IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${start + page}</NextContinuationToken>` : ""}</ListBucketResult>`);
      return;
    }
    const o = objects.get(key);
    if (req.method === "GET" || req.method === "HEAD") {
      if (!o) { res.writeHead(404); res.end(req.method === "HEAD" ? undefined : "<Error><Code>NoSuchKey</Code></Error>"); return; }
      res.writeHead(200, { "content-length": o.length }); res.end(req.method === "HEAD" ? undefined : o); return;
    }
    res.writeHead(403); res.end("<Error><Code>AccessDenied</Code></Error>");
  });
  return { server, objects };
}

describe("S3 client against a signature-checking fake", () => {
  it("uploads, sizes and downloads; a wrong secret is refused without leaking it", async () => {
    const { server } = fakeS3("SECRET");
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as AddressInfo).port;
    try {
      const s3 = new S3(parseS3Url(`http://AK:SECRET@127.0.0.1:${port}/bucket?prefix=p`));
      const f = join(tmp, "up"); await writeFile(f, "hello");
      const h = await hashFile(f);
      await s3.putFile(s3.key("x/y.bin"), f, h.sha256, h.md5b64);
      await expect(s3.putFile(s3.key("x/y.bin"), f, h.sha256, h.md5b64)).rejects.toThrow(/403 ObjectLocked/);
      expect(await s3.size(s3.key("x/y.bin"))).toBe(5);
      await s3.getFile(s3.key("x/y.bin"), join(tmp, "down"));
      expect(await readFile(join(tmp, "down"), "utf8")).toBe("hello");
      await s3.putText(s3.key("m.json"), "{}");
      expect(await s3.getText(s3.key("m.json"))).toBe("{}");
      for (const st of ["20261201T021700Z", "20261202T021700Z", "20261203T021700Z"]) await s3.putText(s3.key(`${st}/a`), "1");
      expect(await s3.listPrefixes("p")).toEqual(["20261201T021700Z", "20261202T021700Z", "20261203T021700Z", "x"]); // 2 pages
      const bad = new S3(parseS3Url(`http://AK:WRONG@127.0.0.1:${port}/bucket`));
      const err = await bad.putText("k", "{}").catch((e: Error) => e);
      expect((err as Error).message).toBe("S3 PUT k failed: HTTP 403 SignatureDoesNotMatch");
      expect((err as Error).message).not.toContain("WRONG");
    } finally { server.close(); }
  });

  it("refuses to restore into the live db host", () => {
    expect(() => assertIsolatedTarget("postgres://trader:x@db:5432/trader")).toThrow(/host 'db'/);
    expect(() => assertIsolatedTarget("postgres://trader:x@db.:5432/trader")).toThrow(/host 'db'/);
    expect(() => assertIsolatedTarget("postgres://trader:x@DB.dailybot_default/trader")).toThrow(/host 'db'/);
    expect(() => assertIsolatedTarget("postgres://u:x@10.0.0.5/r", "postgres://t:y@10.0.0.5:5432/trader")).toThrow(/DATABASE_URL/);
    expect(() => assertIsolatedTarget("postgres://u:x@restoredb:5432/r", "postgres://t:y@db:5432/trader")).not.toThrow();
    expect(() => assertIsolatedTarget("postgres://trader:x@localhost:55432/trader")).not.toThrow();
    // ?host= / ?port= override the authority in node-postgres and pgEnv, so the guard must read them too
    expect(() => assertIsolatedTarget("postgres://u:x@restoredb:5432/r?host=db")).toThrow(/host 'db'/);
    expect(() => assertIsolatedTarget("postgres://u:x@restoredb/r?host=10.0.0.5&port=5432", "postgres://t:y@10.0.0.5:5432/trader")).toThrow(/DATABASE_URL/);
  });

  it("the app and node-postgres load the same pg-connection-string (one parser, no disagreement)", async () => {
    const { createRequire } = await import("node:module");
    const app = createRequire(import.meta.url).resolve("pg-connection-string");
    const fromPg = createRequire(createRequire(import.meta.url).resolve("pg")).resolve("pg-connection-string");
    expect(fromPg).toBe(app);
  });

  it("refuses a pg_restore newer than the target server", () => {
    expect(() => checkRestoreClient("pg_restore (PostgreSQL) 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)\n", 16)).not.toThrow();
    expect(() => checkRestoreClient("pg_restore (PostgreSQL) 17.2\n", 16)).toThrow(/pg_restore 17 is newer than the target server \(16\)/);
    expect(() => checkRestoreClient("garbage", 16)).toThrow(/cannot read/);
  });

  it("accepts only a fresh, non-empty manifest unless a stamp is chosen", () => {
    const signed = (m: object) => { const body = JSON.stringify(m); return JSON.stringify({ body, sig: signManifest(body, KEY) }); };
    const db = { name: "trader", object: "p/x", plainSha256: "", encSha256: "", plainBytes: 1, encBytes: 1, tables: {} };
    const now = new Date("2026-12-03T12:00:00Z");
    const old = signed({ version: 2, stamp: "s", createdAt: "2026-12-01T02:17:00Z", serverVersion: "16", image: "", databases: [db] });
    expect(() => parseManifest(old, KEY, { now, requireFresh: true })).toThrow(/h old/);
    expect(parseManifest(old, KEY, { now }).stamp).toBe("s");
    expect(() => parseManifest(signed({ version: 2, stamp: "s", createdAt: now.toISOString(), serverVersion: "16", image: "", databases: [] }), KEY)).toThrow(/no database/);
    expect(() => parseManifest(signed({ version: 2, stamp: "s", createdAt: now.toISOString(), serverVersion: "16", image: "", databases: [{ ...db, name: "../x" }] }), KEY)).toThrow(/unexpected database name/);
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("backup -> S3 -> restore round trip (postgres)", () => {
  const eng = `bk_eng_${process.pid}`, gen = `bk_gen_${process.pid}`;
  const all = [eng, gen, `restore_${eng}`, `restore_${gen}`];
  let admin: pg.Client;
  let server: http.Server, objects: Map<string, Buffer>, s3: S3;
  const work = () => join(tmp, "work");
  // Backup stamps have second resolution and the fake bucket never overwrites (object lock), so two
  // backups in the same wall-clock second collide with 403 ObjectLocked. Each backup in this suite
  // takes its time from here: at least one second after the previous one, never before real time.
  let lastNow = 0;
  const nextNow = () => { lastNow = Math.max(Date.now(), lastNow + 1000); return new Date(lastNow); };
  const sql = async (db: string, q: string) => {
    const c = new pg.Client({ connectionString: withDb(url!, db) });
    await c.connect();
    try { return await c.query(q); } finally { await c.end(); }
  };

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: url });
    await admin.connect();
    for (const d of all) await admin.query(`DROP DATABASE IF EXISTS "${d}"`);
    for (const d of [eng, gen]) await admin.query(`CREATE DATABASE "${d}"`);
    // An engine database: today's schema.sql and some rows in the critical tables.
    await sql(eng, await readFile(new URL("../src/db/schema.sql", import.meta.url), "utf8"));
    await sql(eng, `INSERT INTO positions (id, symbol, side, status, quantity, entry_price, entry_time, entry_candle_open_time, initial_stop, stop, leverage, risk_amount, strategy, exit_price)
                      VALUES ('p1', 'BTCUSDT', 'SHORT', 'OPEN', 0.0201, 56094.1, 1, 1, 57000, 55584.9, 3, 50, 'a', NULL),
                             ('p2', 'ETHUSDT', 'SHORT', 'CLOSED', 0.641, 1576.24, 1, 1, 1650, 1607.13, 3, 50, 'a', 1607.13),
                             ('p3', 'ETHUSDT', 'LONG', 'CLOSED', 1, 1500, 1, 1, 1400, 1450, 3, 50, 'a', 1450.5);
                    INSERT INTO events (level, kind, message, data, created_at) SELECT 'info', 'TICK', 'm' || g, jsonb_build_object('n', g, 'x', g * 0.1), g FROM generate_series(1, 300) g;
                    INSERT INTO equity (time, equity) SELECT g, 5000 + g / 3.0 FROM generate_series(1, 50) g;
                    INSERT INTO bot_state (key, value) VALUES ('killSwitch', '{"on": false}'), ('walletUsdtStart', '{"at": 1, "usdt": 5086.95}');`);
    // A non-engine database: FK, index, numeric and timestamptz values.
    await sql(gen, `CREATE TABLE lots (id serial PRIMARY KEY, symbol text NOT NULL, qty numeric NOT NULL);
                    CREATE TABLE fills (id bigserial PRIMARY KEY, lot_id int NOT NULL REFERENCES lots(id), at timestamptz NOT NULL DEFAULT '2026-12-03 16:00:00+00');
                    CREATE INDEX fills_lot ON fills (lot_id);
                    CREATE TABLE empty_t (x int);
                    INSERT INTO lots (symbol, qty) SELECT 'BTCUSDT', g * 0.001 FROM generate_series(1, 1234) g;
                    INSERT INTO fills (lot_id) SELECT 1 + g % 1234 FROM generate_series(1, 5000) g;`);
    ({ server, objects } = fakeS3("SECRET"));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    s3 = new S3(parseS3Url(`http://AK:SECRET@127.0.0.1:${(server.address() as AddressInfo).port}/bucket?prefix=dailybot`));
  });

  afterAll(async () => {
    server?.close();
    for (const d of all) await admin.query(`DROP DATABASE IF EXISTS "${d}"`).catch(() => {});
    await admin.end();
  });

  it("backs up each database in its own snapshot, records its timing, and never overwrites an object", async () => {
    const m = await backupAll({ databaseUrl: url!, s3, key: KEY, workDir: work(), include: [eng, gen], image: "test", now: nextNow() });
    expect(m.version).toBe(2);
    expect(m.databases.map((d) => d.name)).toEqual([eng, gen]);
    for (const d of m.databases) expect(Date.parse(d.startedAt) <= Date.parse(d.snapshotAt) && Date.parse(d.snapshotAt) <= Date.parse(d.finishedAt)).toBe(true);
    expect(m.snapshotSpreadMs).toBe(Date.parse(m.databases[1]!.snapshotAt) - Date.parse(m.databases[0]!.snapshotAt));
    const [e, g] = m.databases;
    expect(g!.tables).toEqual({ "public.empty_t": 0, "public.fills": 5000, "public.lots": 1234 });
    expect(e!.tables["public.events"]).toBe(300);
    expect(Object.keys(e!.facts.digests).sort()).toEqual(["public.bot_state", "public.engine_accounts", "public.equity", "public.events", "public.pnl_corrections", "public.positions", "public.signals"]);
    expect(g!.facts.constraints.some((x) => x.includes("FOREIGN KEY (lot_id) REFERENCES lots(id)"))).toBe(true);
    expect(g!.facts.indexes.some((x) => x.startsWith("public.fills_lot "))).toBe(true);
    expect(objects.get(`/bucket/dailybot/${m.stamp}/${gen}.dump.enc`)!.includes(Buffer.from("BTCUSDT"))).toBe(false); // encrypted at rest
    expect([...objects.keys()].sort()).toEqual([`/bucket/dailybot/${m.stamp}/${eng}.dump.enc`, `/bucket/dailybot/${m.stamp}/${gen}.dump.enc`, `/bucket/dailybot/${m.stamp}/manifest.json`].sort());
  });

  it("restores into an isolated copy and passes every check, including the application read", async () => {
    // The shared test server is not empty, so the real guard refuses it ...
    await expect(restoreAll({ s3, key: KEY, targetUrl: url!, workDir: work() })).rejects.toThrow(/holds other databases/);
    // ... and a leftover work directory from a killed run is swept. A newer, incomplete run (no manifest) is skipped.
    await mkdir(join(work(), "run-stale"), { recursive: true });
    await writeFile(join(work(), "run-stale", "x.dump"), "plain");
    objects.set("/bucket/dailybot/29991231T000000Z/partial.dump.enc", Buffer.from("x"));
    const r = await restoreAll({ s3, key: KEY, targetUrl: url!, workDir: work(), allowNonEmptyTarget: true });
    objects.delete("/bucket/dailybot/29991231T000000Z/partial.dump.enc");
    expect(existsSync(join(work(), "run-stale"))).toBe(false);
    expect(r.databases.map(({ seconds: _s, ...d }) => d)).toEqual([
      { name: eng, target: `restore_${eng}`, tables: 10, rows: 355, smoke: "engine: openPositions=1 closedPositions=2 pnlCorrections=0", mismatches: [] },
      { name: gen, target: `restore_${gen}`, tables: 3, rows: 6234, smoke: "generic: tablesRead=3", mismatches: [] },
    ]);
    expect((await sql(`restore_${gen}`, "SELECT sum(qty)::text AS s FROM lots")).rows[0].s).toBe("761.995");
    // A restore never overwrites an existing database.
    await expect(restoreAll({ s3, key: KEY, targetUrl: url!, workDir: work(), allowNonEmptyTarget: true })).rejects.toThrow(/already exists/);
  });

  it("catches damage that equal row counts would hide", async () => {
    const stamp = await latestStamp(s3);
    const m = parseManifest(objects.get(`/bucket/dailybot/${stamp}/manifest.json`)!.toString(), KEY);
    await sql(`restore_${gen}`, "ALTER TABLE fills DROP CONSTRAINT fills_lot_id_fkey; DROP INDEX fills_lot; SELECT setval('fills_id_seq', 10);");
    await sql(`restore_${eng}`, "UPDATE positions SET stop = 1 WHERE id = 'p1'");
    const check = async (db: string, want: typeof m.databases[number]) => {
      const c = new pg.Client({ connectionString: withDb(url!, db) });
      await c.connect();
      try { await fixFormats(c); return [...compareFacts(want.facts, await readFacts(c)), ...(await healthChecks(c))]; } finally { await c.end(); }
    };
    const g = await check(`restore_${gen}`, m.databases[1]!);
    expect(g.some((x) => x.startsWith("constraint missing after restore: public.fills f fills_lot_id_fkey"))).toBe(true);
    expect(g.some((x) => x.startsWith("index missing after restore: public.fills_lot"))).toBe(true);
    expect(g).toContain("sequence public.fills_id_seq is at 10, below max(public.fills.id) = 5000: new rows would collide");
    const e = await check(`restore_${eng}`, m.databases[0]!);
    expect(e).toEqual([expect.stringMatching(/^content of public.positions differs from the backup/)]);
  });

  it("refuses a modified dump, a modified manifest and a wrong key", async () => {
    for (const d of [`restore_${eng}`, `restore_${gen}`]) await admin.query(`DROP DATABASE IF EXISTS "${d}"`);
    const stamp = await latestStamp(s3);
    const mkey = `/bucket/dailybot/${stamp}/manifest.json`;
    const m = parseManifest(objects.get(mkey)!.toString(), KEY);
    const obj = `/bucket/${m.databases[0]!.object}`;
    const good = objects.get(obj)!;
    const bad = Buffer.from(good); bad[bad.length - 40]! ^= 1;
    objects.set(obj, bad);
    await expect(restoreAll({ s3, key: KEY, targetUrl: url!, workDir: work(), allowNonEmptyTarget: true })).rejects.toThrow(/manifest checksum/);
    objects.set(obj, good);

    const latest = objects.get(mkey)!.toString();
    const forged = JSON.parse(latest);
    forged.body = forged.body.replace('"public.fills":5000', '"public.fills":4999');
    objects.set(mkey, Buffer.from(JSON.stringify(forged)));
    await expect(restoreAll({ s3, key: KEY, targetUrl: url!, workDir: work(), allowNonEmptyTarget: true })).rejects.toThrow(/signature invalid/);
    objects.set(mkey, Buffer.from(latest));

    await expect(restoreAll({ s3, key: randomBytes(32), targetUrl: url!, workDir: work(), allowNonEmptyTarget: true })).rejects.toThrow(/signature invalid/);
  });
  describe("work-directory lock (review D4)", () => {
    const plant = async (dir: string) => {
      await mkdir(join(dir, "run-inflight"), { recursive: true });
      await writeFile(join(dir, "run-inflight", "x.dump"), "another run's file");
      return join(dir, "run-inflight", "x.dump");
    };

    it("a second run on the same directory fails at once and never deletes the first run's files", async () => {
      const dir = join(tmp, "lock-a");
      // Own backup, so restoreAll below finds a manifest and reaches the lock check even when this
      // test runs alone (vitest -t), without relying on an earlier test's upload.
      await backupAll({ databaseUrl: url!, s3, key: KEY, workDir: join(tmp, "lock-seed"), include: [gen], now: nextNow() });
      const held = await lockWorkDir(url!, dir);
      try {
        const file = await plant(dir);
        await expect(lockWorkDir(url!, dir)).rejects.toThrow(/work-directory lock held/);
        await expect(backupAll({ databaseUrl: url!, s3, key: KEY, workDir: dir, include: [eng] })).rejects.toThrow(/work-directory lock held/);
        await expect(restoreAll({ s3, key: KEY, targetUrl: url!, workDir: dir, allowNonEmptyTarget: true })).rejects.toThrow(/work-directory lock held/);
        expect(await readFile(file, "utf8")).toBe("another run's file"); // nothing swept
        expect(existsSync(join(dir, "run-inflight"))).toBe(true);
        // A different directory is a different lock.
        const other = await lockWorkDir(url!, join(tmp, "lock-b"));
        await other.release();
      } finally {
        await held.release();
      }
      // Released: the next run gets the lock and sweeps the leftover.
      const m = await backupAll({ databaseUrl: url!, s3, key: KEY, workDir: dir, include: [gen], now: nextNow() });
      expect(m.databases.map((d) => d.name)).toEqual([gen]);
      expect(existsSync(join(dir, "run-inflight"))).toBe(false);
    });

    it("the lock is released after a failed backup and after a failed restore", async () => {
      const dir = join(tmp, "lock-c");
      await expect(backupAll({ databaseUrl: url!, s3, key: KEY, workDir: dir, include: ["no_such_db"] })).rejects.toThrow(/no database to back up/);
      // restore of the latest stamp into an existing restore_* fails inside the locked part
      for (const d of [`restore_${eng}`, `restore_${gen}`]) await admin.query(`CREATE DATABASE "${d}"`).catch(() => {});
      await expect(restoreAll({ s3, key: KEY, targetUrl: url!, workDir: dir, allowNonEmptyTarget: true })).rejects.toThrow(/already exists/);
      const l = await lockWorkDir(url!, dir);
      await l.release();
    });

    it("a restore locks on the live server when it is given (where the backup locks), else on the target", async () => {
      const dir = join(tmp, "lock-e");
      // Same server under another host name (passes the isolation guard), other database = other lock space.
      const live = new URL(url!); live.hostname = "127.0.0.1"; live.pathname = "/postgres";
      const held = await lockWorkDir(live.toString(), dir);
      try {
        await expect(restoreAll({ s3, key: KEY, targetUrl: url!, liveUrl: live.toString(), workDir: dir, allowNonEmptyTarget: true })).rejects.toThrow(/work-directory lock held/);
      } finally {
        await held.release();
      }
    });

    it("a live server that cannot be reached falls back to the target lock; an unreachable target fails cleanly", async () => {
      const dir = join(tmp, "lock-f");
      const dead = "postgres://postgres:x@127.0.0.1:1/postgres";
      await expect(lockWorkDir(dead, dir)).rejects.toThrow();
      const held = await lockWorkDir(url!, dir); // the target lock is held
      const logs: string[] = [];
      try {
        await expect(restoreAll({ s3, key: KEY, targetUrl: url!, liveUrl: dead, workDir: dir, allowNonEmptyTarget: true, log: (m) => logs.push(m) })).rejects.toThrow(/work-directory lock held/);
        expect(logs.some((m) => /live database unreachable/.test(m))).toBe(true);
      } finally {
        await held.release();
      }
    });

    it("a lost lock connection is logged", async () => {
      const dir = join(tmp, "lock-g");
      const logs: string[] = [];
      const l = await lockWorkDir(url!, dir, (m) => logs.push(m));
      const pid = (await admin.query<{ pid: number }>("SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND classid = $1 AND objid = $2", [WORK_LOCK_CLASS, workLockKey(dir)])).rows[0]!.pid;
      await admin.query("SELECT pg_terminate_backend($1)", [pid]);
      for (let i = 0; i < 50 && logs.length === 0; i++) await new Promise((r) => setTimeout(r, 20));
      expect(logs.some((m) => /lock connection lost/.test(m))).toBe(true);
      await l.release(); // never throws on a dead connection
      const again = await lockWorkDir(url!, dir);
      await again.release();
    });

    it("a holder that dies releases the lock (no stale lock after a crash)", async () => {
      const dir = join(tmp, "lock-d");
      const holder = new pg.Client({ connectionString: url });
      holder.on("error", () => {});
      await holder.connect();
      await holder.query("SELECT pg_advisory_lock($1, $2)", [WORK_LOCK_CLASS, workLockKey(dir)]);
      const pid = (await holder.query<{ p: number }>("SELECT pg_backend_pid() AS p")).rows[0]!.p;
      await expect(lockWorkDir(url!, dir)).rejects.toThrow(/work-directory lock held/);
      await admin.query("SELECT pg_terminate_backend($1)", [pid]); // the process holding it is killed
      await holder.end().catch(() => {});
      for (let i = 0; i < 50; i++) {
        if ((await admin.query("SELECT 1 FROM pg_stat_activity WHERE pid = $1", [pid])).rowCount === 0) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      const l = await lockWorkDir(url!, dir);
      await l.release();
    });

    it("the lock key is per directory and stable", () => {
      expect(workLockKey("/data")).toBe(workLockKey("/data/"));
      expect(workLockKey("/data")).not.toBe(workLockKey("/data2"));
      expect(workLockKey("/data")).toBeGreaterThanOrEqual(0);
      expect(workLockKey("/data")).toBeLessThanOrEqual(0x7fffffff);
    });
  });
});
