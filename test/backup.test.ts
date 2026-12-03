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
import { decryptFile, encryptFile, MAGIC, parseKey, sha256File } from "../src/backup/crypto.js";
import { assertIsolatedTarget, parseManifest, restoreAll } from "../src/backup/restore.js";
import { signManifest } from "../src/backup/crypto.js";
import { backupAll, msUntil, pgEnv, withDb } from "../src/backup/run.js";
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

/** In-memory S3 that checks every request's SigV4 signature and payload hash, and has no DELETE. */
function fakeS3(secret: string) {
  const objects = new Map<string, Buffer>();
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const auth = String(req.headers.authorization ?? "");
    const signed = /SignedHeaders=([^,]+)/.exec(auth)?.[1]?.split(";") ?? [];
    const headers = Object.fromEntries(signed.filter((h) => h !== "host").map((h) => [h, String(req.headers[h])]));
    const amzDate = String(req.headers["x-amz-date"]);
    const expected = signV4({ method: req.method!, host: String(req.headers.host), path: req.url!, headers, payloadHash: String(req.headers["x-amz-content-sha256"]), amzDate, region: "us-east-1", accessKeyId: "AK", secretAccessKey: secret });
    if (auth !== expected) { res.writeHead(403); res.end("<Error><Code>SignatureDoesNotMatch</Code></Error>"); return; }
    const key = req.url!;
    if (req.method === "PUT") {
      if (createHash("sha256").update(body).digest("hex") !== req.headers["x-amz-content-sha256"]) { res.writeHead(400); res.end("<Error><Code>XAmzContentSHA256Mismatch</Code></Error>"); return; }
      objects.set(key, body); res.writeHead(200); res.end(); return;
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
      await s3.putFile(s3.key("x/y.bin"), f, await sha256File(f));
      expect(await s3.size(s3.key("x/y.bin"))).toBe(5);
      await s3.getFile(s3.key("x/y.bin"), join(tmp, "down"));
      expect(await readFile(join(tmp, "down"), "utf8")).toBe("hello");
      await s3.putText(s3.key("m.json"), "{}");
      expect(await s3.getText(s3.key("m.json"))).toBe("{}");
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
  });

  it("accepts only a fresh, non-empty manifest unless a stamp is chosen", () => {
    const signed = (m: object) => { const body = JSON.stringify(m); return JSON.stringify({ body, sig: signManifest(body, KEY) }); };
    const db = { name: "trader", object: "p/x", plainSha256: "", encSha256: "", plainBytes: 1, encBytes: 1, tables: {} };
    const now = new Date("2026-12-03T12:00:00Z");
    const old = signed({ version: 1, stamp: "s", createdAt: "2026-12-01T02:17:00Z", serverVersion: "16", image: "", databases: [db] });
    expect(() => parseManifest(old, KEY, { now, requireFresh: true })).toThrow(/h old/);
    expect(parseManifest(old, KEY, { now }).stamp).toBe("s");
    expect(() => parseManifest(signed({ version: 1, stamp: "s", createdAt: now.toISOString(), serverVersion: "16", image: "", databases: [] }), KEY)).toThrow(/no database/);
    expect(() => parseManifest(signed({ version: 1, stamp: "s", createdAt: now.toISOString(), serverVersion: "16", image: "", databases: [{ ...db, name: "../x" }] }), KEY)).toThrow(/unexpected database name/);
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("backup -> S3 -> restore round trip (postgres)", () => {
  const src = `bk_src_${process.pid}`;
  let admin: pg.Client;
  let server: http.Server, objects: Map<string, Buffer>, s3: S3;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: url });
    await admin.connect();
    for (const d of [src, `restore_${src}`]) await admin.query(`DROP DATABASE IF EXISTS "${d}"`);
    await admin.query(`CREATE DATABASE "${src}"`);
    const c = new pg.Client({ connectionString: withDb(url!, src) });
    await c.connect();
    await c.query(`CREATE TABLE positions (id serial PRIMARY KEY, symbol text NOT NULL, qty numeric NOT NULL);
                   CREATE TABLE events (id bigserial PRIMARY KEY, at timestamptz DEFAULT now(), data jsonb);
                   CREATE TABLE empty_t (x int);
                   INSERT INTO positions (symbol, qty) SELECT 'BTCUSDT', g * 0.001 FROM generate_series(1, 1234) g;
                   INSERT INTO events (data) SELECT jsonb_build_object('n', g) FROM generate_series(1, 5000) g;`);
    await c.end();
    ({ server, objects } = fakeS3("SECRET"));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    s3 = new S3(parseS3Url(`http://AK:SECRET@127.0.0.1:${(server.address() as AddressInfo).port}/bucket?prefix=dailybot`));
  });

  afterAll(async () => {
    server?.close();
    for (const d of [src, `restore_${src}`]) await admin.query(`DROP DATABASE IF EXISTS "${d}"`).catch(() => {});
    await admin.end();
  });

  it("restores every table with the row counts of the dump's snapshot", async () => {
    const m = await backupAll({ databaseUrl: url!, s3, key: KEY, workDir: join(tmp, "work"), include: [src], image: "test" });
    expect(m.databases.map((d) => d.name)).toEqual([src]);
    expect(m.databases[0]!.tables).toEqual({ "public.empty_t": 0, "public.events": 5000, "public.positions": 1234 });
    const stored = objects.get(`/bucket/dailybot/${m.stamp}/${src}.dump.enc`)!;
    expect(stored.includes(Buffer.from("BTCUSDT"))).toBe(false); // encrypted at rest
    expect(objects.has("/bucket/dailybot/latest.json")).toBe(true);

    // The shared test server is not empty, so the real guard refuses it ...
    await expect(restoreAll({ s3, key: KEY, targetUrl: url!, workDir: join(tmp, "work") })).rejects.toThrow(/holds other databases/);
    // ... and a leftover work directory from a killed run is swept.
    await mkdir(join(tmp, "work", "run-stale"), { recursive: true });
    await writeFile(join(tmp, "work", "run-stale", "x.dump"), "plain");
    const r = await restoreAll({ s3, key: KEY, targetUrl: url!, workDir: join(tmp, "work"), allowNonEmptyTarget: true });
    expect(existsSync(join(tmp, "work", "run-stale"))).toBe(false);
    expect(r.databases).toEqual([{ name: src, target: `restore_${src}`, tables: 3, rows: 6234, mismatches: [] }]);
    const c = new pg.Client({ connectionString: withDb(url!, `restore_${src}`) });
    await c.connect();
    expect((await c.query("SELECT sum(qty)::text AS s FROM positions")).rows[0].s).toBe("761.995");
    await c.end();

    // A restore never overwrites an existing database.
    await expect(restoreAll({ s3, key: KEY, targetUrl: url!, workDir: join(tmp, "work"), allowNonEmptyTarget: true })).rejects.toThrow(/already exists/);
  });

  it("refuses a modified dump, a modified manifest and a wrong key", async () => {
    await admin.query(`DROP DATABASE IF EXISTS "restore_${src}"`);
    const m = parseManifest(objects.get("/bucket/dailybot/latest.json")!.toString(), KEY);
    const obj = `/bucket/${m.databases[0]!.object}`;
    const good = objects.get(obj)!;
    const bad = Buffer.from(good); bad[bad.length - 40]! ^= 1;
    objects.set(obj, bad);
    await expect(restoreAll({ s3, key: KEY, targetUrl: url!, workDir: join(tmp, "work"), allowNonEmptyTarget: true })).rejects.toThrow(/manifest checksum/);
    objects.set(obj, good);

    const latest = objects.get("/bucket/dailybot/latest.json")!.toString();
    const forged = JSON.parse(latest);
    forged.body = forged.body.replace('"public.events":5000', '"public.events":4999');
    objects.set("/bucket/dailybot/latest.json", Buffer.from(JSON.stringify(forged)));
    await expect(restoreAll({ s3, key: KEY, targetUrl: url!, workDir: join(tmp, "work") })).rejects.toThrow(/signature invalid/);
    objects.set("/bucket/dailybot/latest.json", Buffer.from(latest));

    await expect(restoreAll({ s3, key: randomBytes(32), targetUrl: url!, workDir: join(tmp, "work") })).rejects.toThrow(/signature invalid/);
  });
});
