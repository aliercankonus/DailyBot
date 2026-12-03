// Minimal S3-compatible client (AWS S3, Backblaze B2, Cloudflare R2): signed PUT / GET / HEAD with
// AWS Signature V4, path-style URLs, files streamed from and to disk. No dependency.
import { createHash, createHmac } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import { pipeline } from "node:stream/promises";

export interface S3Config { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string; prefix: string }

/**
 * BACKUP_S3_URL = https://<accessKeyId>:<secretAccessKey>@<endpoint host>/<bucket>?region=<region>&prefix=<prefix>
 * (key and secret URL-encoded). One variable keeps the deployed compose under its size limit.
 */
export function parseS3Url(raw: string | undefined): S3Config {
  if (!raw) throw new Error("BACKUP_S3_URL is not set");
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("BACKUP_S3_URL is not a valid URL"); } // never echo it: it holds the secret
  const bucket = decodeURIComponent(u.pathname.replace(/^\/+|\/+$/g, ""));
  const accessKeyId = decodeURIComponent(u.username), secretAccessKey = decodeURIComponent(u.password);
  if (!/^https?:$/.test(u.protocol) || !bucket || bucket.includes("/") || !accessKeyId || !secretAccessKey) {
    throw new Error("BACKUP_S3_URL must look like https://KEY:SECRET@host/bucket?region=...&prefix=...");
  }
  if (u.protocol === "http:" && !["localhost", "127.0.0.1"].includes(u.hostname)) throw new Error("BACKUP_S3_URL must use https");
  const prefix = (u.searchParams.get("prefix") ?? "dailybot").replace(/^\/+|\/+$/g, "");
  return { endpoint: `${u.protocol}//${u.host}`, region: u.searchParams.get("region") || "us-east-1", bucket, accessKeyId, secretAccessKey, prefix };
}

const hmac = (k: Buffer | string, s: string) => createHmac("sha256", k).update(s).digest();
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** AWS Signature V4 Authorization header for one request (exported for the published AWS test vector). */
export function signV4(o: {
  method: string; host: string; path: string; query?: Record<string, string>; headers: Record<string, string>;
  payloadHash: string; amzDate: string; region: string; accessKeyId: string; secretAccessKey: string; service?: string;
}): string {
  const service = o.service ?? "s3";
  const date = o.amzDate.slice(0, 8);
  const hs = { ...Object.fromEntries(Object.entries(o.headers).map(([k, v]) => [k.toLowerCase(), v.trim()])), host: o.host };
  const names = Object.keys(hs).sort();
  const canonicalQuery = Object.entries(o.query ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${enc(k)}=${enc(v)}`).join("&");
  const canonical = [o.method, o.path, canonicalQuery, names.map((n) => `${n}:${hs[n as keyof typeof hs]}\n`).join(""), names.join(";"), o.payloadHash].join("\n");
  const scope = `${date}/${o.region}/${service}/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", o.amzDate, scope, sha256(canonical)].join("\n");
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${o.secretAccessKey}`, date), o.region), service), "aws4_request");
  return `AWS4-HMAC-SHA256 Credential=${o.accessKeyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${createHmac("sha256", kSigning).update(toSign).digest("hex")}`;
}

export class S3 {
  constructor(private c: S3Config, private now: () => Date = () => new Date()) {}

  /** Object key under the configured prefix. */
  key(name: string): string { return `${this.c.prefix}/${name}`; }

  private request(method: string, key: string, o: { payloadHash?: string; headers?: Record<string, string>; body?: NodeJS.ReadableStream } = {}) {
    const u = new URL(this.c.endpoint);
    const path = `/${enc(this.c.bucket)}/${key.split("/").map(enc).join("/")}`;
    const amzDate = this.now().toISOString().replace(/[-:]|\.\d{3}/g, "");
    const payloadHash = o.payloadHash ?? sha256("");
    const headers: Record<string, string> = { ...o.headers, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate };
    headers.authorization = signV4({ method, host: u.host, path, headers, payloadHash, amzDate, region: this.c.region, accessKeyId: this.c.accessKeyId, secretAccessKey: this.c.secretAccessKey });
    const lib = u.protocol === "https:" ? https : http;
    return new Promise<http.IncomingMessage>((resolve, reject) => {
      const req = lib.request({ method, host: u.hostname, port: u.port || undefined, path, headers, timeout: 120_000 }, resolve);
      req.on("timeout", () => req.destroy(new Error(`S3 ${method} timed out`)));
      req.on("error", reject);
      if (o.body) pipeline(o.body, req).catch((e: Error) => { req.destroy(e); reject(e); });
      else req.end();
    });
  }

  private static async fail(res: http.IncomingMessage, what: string): Promise<never> {
    let body = "";
    for await (const c of res) { if (body.length < 400) body += c; }
    // The provider's error code only (e.g. AccessDenied), never the request or its headers.
    const code = /<Code>([^<]{1,64})<\/Code>/.exec(body)?.[1] ?? "";
    throw new Error(`S3 ${what} failed: HTTP ${res.statusCode}${code ? ` ${code}` : ""}`);
  }

  async putFile(key: string, path: string, sha256hex: string): Promise<void> {
    const size = (await stat(path)).size;
    const res = await this.request("PUT", key, { payloadHash: sha256hex, headers: { "content-length": String(size), "content-type": "application/octet-stream" }, body: createReadStream(path) });
    if (res.statusCode !== 200) return S3.fail(res, `PUT ${key}`);
    res.resume();
  }

  async putText(key: string, text: string): Promise<void> {
    const body = Buffer.from(text);
    const { Readable } = await import("node:stream");
    const res = await this.request("PUT", key, { payloadHash: createHash("sha256").update(body).digest("hex"), headers: { "content-length": String(body.length), "content-type": "application/json" }, body: Readable.from([body]) });
    if (res.statusCode !== 200) return S3.fail(res, `PUT ${key}`);
    res.resume();
  }

  /** Size of an object (verifies an upload landed whole). */
  async size(key: string): Promise<number> {
    const res = await this.request("HEAD", key);
    res.resume();
    if (res.statusCode !== 200) throw new Error(`S3 HEAD ${key} failed: HTTP ${res.statusCode}`);
    return Number(res.headers["content-length"]);
  }

  async getFile(key: string, path: string): Promise<void> {
    const res = await this.request("GET", key);
    if (res.statusCode !== 200) return S3.fail(res, `GET ${key}`);
    await pipeline(res, createWriteStream(path, { mode: 0o600 }));
  }

  /** Small objects only (manifests): capped at 1 MB. */
  async getText(key: string): Promise<string> {
    const res = await this.request("GET", key);
    if (res.statusCode !== 200) return S3.fail(res, `GET ${key}`);
    let s = "";
    for await (const c of res) {
      s += c;
      if (s.length > 1_000_000) { res.destroy(); throw new Error(`S3 GET ${key}: object larger than 1 MB`); }
    }
    return s;
  }
}
