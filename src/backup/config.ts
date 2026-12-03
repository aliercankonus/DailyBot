// Backup configuration from the environment. A missing or invalid value is a controlled state, not a
// crash: the service stays up, unhealthy, records the failure for the daily report, and never echoes a
// value (the reasons below are fixed texts; BACKUP_S3_URL and BACKUP_KEY hold secrets).
import { parseKey } from "./crypto.js";
import { parseS3Url, type S3Config } from "./s3.js";

export type BackupConfig =
  | { state: "ok"; key: Buffer; s3: S3Config; at: string }
  | { state: "not configured" | "misconfigured"; reason: string };

export function loadBackupConfig(env: NodeJS.ProcessEnv): BackupConfig {
  if (!env.BACKUP_KEY || !env.BACKUP_S3_URL) {
    return { state: "not configured", reason: `missing ${[!env.BACKUP_S3_URL && "BACKUP_S3_URL", !env.BACKUP_KEY && "BACKUP_KEY"].filter(Boolean).join(" and ")}` };
  }
  const problems: string[] = [];
  const at = env.BACKUP_AT || "02:17";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) problems.push("BACKUP_AT must be HH:MM in UTC, e.g. 02:17");
  let key: Buffer | undefined, s3: S3Config | undefined;
  try { key = parseKey(env.BACKUP_KEY); } catch { problems.push("BACKUP_KEY is not 32 random bytes in base64 (openssl rand -base64 32)"); }
  try { s3 = parseS3Url(env.BACKUP_S3_URL); } catch { problems.push("BACKUP_S3_URL is invalid (expected https://KEY:SECRET@host/bucket?region=...&prefix=...)"); }
  if (!key || !s3 || problems.length) return { state: "misconfigured", reason: problems.join("; ") };
  return { state: "ok", key, s3, at };
}

/** Warning threshold for the gap between the first and last database snapshot (owner 2026-12-03: 60 s, warning only). */
export const SNAPSHOT_SPREAD_WARN_MS = 60_000;
export function spreadWarning(ms: number): string | null {
  return ms > SNAPSHOT_SPREAD_WARN_MS ? `snapshot spread ${(ms / 1000).toFixed(1)} s exceeds ${SNAPSHOT_SPREAD_WARN_MS / 1000} s (each database is still consistent in itself)` : null;
}
