// Backup encryption (owner 2026-12-03: backups leave the VPS, so they are encrypted before upload).
// AES-256-GCM, streamed: file = MAGIC | iv (12) | ciphertext | tag (16). The key is 32 random bytes,
// given base64-encoded in BACKUP_KEY and kept by the owner outside the VPS (a lost key = no restore).
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Transform, Writable } from "node:stream";

export const MAGIC = Buffer.from("DBKP1\n");
const IV_LEN = 12;
const TAG_LEN = 16;

/** The 32-byte key from its base64 form; anything else is refused (never a weak or truncated key). */
export function parseKey(b64: string | undefined): Buffer {
  const k = Buffer.from((b64 ?? "").trim(), "base64");
  if (k.length !== 32) throw new Error("BACKUP_KEY must be 32 random bytes, base64-encoded (e.g. openssl rand -base64 32)");
  return k;
}

/** sha256 (hex) of a file, streamed. */
export async function sha256File(path: string): Promise<string> {
  return (await hashFile(path)).sha256;
}

/** sha256 (hex) and md5 (base64, for Content-MD5) of a file in one pass. */
export async function hashFile(path: string): Promise<{ sha256: string; md5b64: string }> {
  const h = createHash("sha256"), m = createHash("md5");
  await pipeline(createReadStream(path), new Transform({ transform(c, _e, cb) { h.update(c); m.update(c); cb(); } }));
  return { sha256: h.digest("hex"), md5b64: m.digest("base64") };
}

/** Encrypts `src` into `dst`; returns the plaintext's sha256 (hex), computed on the way. */
export async function encryptFile(src: string, dst: string, key: Buffer): Promise<string> {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plain = createHash("sha256");
  const out = createWriteStream(dst, { mode: 0o600 });
  out.write(Buffer.concat([MAGIC, iv]));
  await pipeline(
    createReadStream(src),
    new Transform({ transform(c, _e, cb) { plain.update(c); cb(null, cipher.update(c)); }, flush(cb) { cb(null, cipher.final()); } }),
    out,
    { end: false },
  );
  await new Promise<void>((res, rej) => out.end(cipher.getAuthTag(), (e?: Error | null) => (e ? rej(e) : res())));
  return plain.digest("hex");
}

/**
 * Decrypts `src` into `dst` (or only verifies it when `dst` is null); throws on a wrong key or any
 * modified byte (GCM tag). Returns the plaintext sha256.
 */
export async function decryptFile(src: string, dst: string | null, key: Buffer): Promise<string> {
  const size = (await stat(src)).size;
  if (size < MAGIC.length + IV_LEN + TAG_LEN) throw new Error("backup file too short");
  const fh = await open(src, "r");
  const head = Buffer.alloc(MAGIC.length + IV_LEN), tag = Buffer.alloc(TAG_LEN);
  try {
    await fh.read(head, 0, head.length, 0);
    await fh.read(tag, 0, TAG_LEN, size - TAG_LEN);
  } finally { await fh.close(); }
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("not a DailyBot backup file");
  const decipher = createDecipheriv("aes-256-gcm", key, head.subarray(MAGIC.length));
  decipher.setAuthTag(tag);
  const plain = createHash("sha256");
  await pipeline(
    createReadStream(src, { start: head.length, end: size - TAG_LEN - 1 }),
    new Transform({
      transform(c, _e, cb) { const p = decipher.update(c); plain.update(p); cb(null, p); },
      flush(cb) { try { const p = decipher.final(); plain.update(p); cb(null, p); } catch { cb(new Error("backup decryption failed: wrong key or modified file")); } },
    }),
    dst ? createWriteStream(dst, { mode: 0o600 }) : new Writable({ write(_c, _e, cb) { cb(); } }),
  );
  return plain.digest("hex");
}

/** Manifest signature: HMAC-SHA256 with a key derived from the backup key (tamper-evident manifest). */
export function signManifest(body: string, key: Buffer): string {
  const k = createHash("sha256").update(Buffer.concat([Buffer.from("dailybot-manifest-v1:"), key])).digest();
  return createHmac("sha256", k).update(body).digest("hex");
}
export function verifyManifest(body: string, sig: string, key: Buffer): boolean {
  const a = Buffer.from(signManifest(body, key), "hex"), b = Buffer.from(sig, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
