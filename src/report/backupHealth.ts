// Daily-report section for the database backup (owner 2026-12-03, review finding 3): a failed run, no run,
// or no successful backup within 26 h is a CHECK line; a snapshot spread above 60 s is a warning only.
import type pg from "pg";

export const BACKUP_MAX_AGE_H = 26;

export interface BackupRunRow {
  started_at: Date; finished_at: Date; ok: boolean; stamp: string | null; databases: number | null;
  bytes: string | number | null; snapshot_spread_ms: string | number | null; warning: string | null; error: string | null;
}

/**
 * The latest run and the latest success, read separately: hourly retries after a failure must not push
 * the last success out of view. Returned newest first (the latest run, then the latest success if older).
 */
export async function readBackupRuns(pool: pg.Pool): Promise<BackupRunRow[] | null> {
  const exists = (await pool.query("SELECT to_regclass('public.backup_runs') AS r")).rows[0]?.r;
  if (!exists) return null;
  const last = (await pool.query<BackupRunRow & { id: string }>("SELECT * FROM backup_runs ORDER BY finished_at DESC, id DESC LIMIT 1")).rows;
  const ok = (await pool.query<BackupRunRow & { id: string }>("SELECT * FROM backup_runs WHERE ok ORDER BY finished_at DESC, id DESC LIMIT 1")).rows;
  return [...last, ...ok.filter((r) => r.id !== last[0]?.id)];
}

const iso = (d: Date) => new Date(d).toISOString().replace(/\.\d{3}Z$/, "Z");

export function backupHealthLines(rows: BackupRunRow[] | null, now: Date): string[] {
  if (rows === null) return ["backup: CHECK: no backup_runs table (migrate not run with this version)"];
  if (!rows.length) return ["backup: CHECK: no backup run recorded (service not deployed, not configured, or not run yet)"];
  const out: string[] = [];
  const last = rows[0]!, lastOk = rows.find((r) => r.ok);
  if (lastOk) {
    const ageH = (now.getTime() - new Date(lastOk.finished_at).getTime()) / 3_600_000;
    const spread = lastOk.snapshot_spread_ms === null ? "n/a" : `${Number(lastOk.snapshot_spread_ms)} ms`;
    out.push(`backup: last success ${iso(lastOk.finished_at)} (${ageH.toFixed(1)} h ago) stamp ${lastOk.stamp ?? "?"} | ${lastOk.databases ?? "?"} databases, ${lastOk.bytes === null ? "?" : (Number(lastOk.bytes) / 1e6).toFixed(1)} MB encrypted | snapshot spread ${spread}`);
    if (ageH > BACKUP_MAX_AGE_H) out.push(`backup: CHECK: BACKUP STALE, no successful backup for ${ageH.toFixed(1)} h (limit ${BACKUP_MAX_AGE_H} h)`);
    if (lastOk.warning) out.push(`backup: WARNING ${lastOk.warning}`);
  } else {
    out.push("backup: CHECK: no successful backup recorded");
  }
  if (!last.ok) out.push(`backup: CHECK: last run FAILED at ${iso(last.finished_at)}: ${last.error ?? "no reason recorded"}`);
  return out;
}
