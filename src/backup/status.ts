// Backup run status in the main database (table backup_runs, schema.sql), so the daily report can
// show a failed, missing or stale backup. Writing it never fails a backup: errors are only logged.
import pg from "pg";

export interface RunStatus {
  startedAt: Date; finishedAt: Date; ok: boolean; stamp?: string; databases?: number; bytes?: number;
  snapshotSpreadMs?: number; warning?: string | null; error?: string | null;
}

export async function recordRun(databaseUrl: string, r: RunStatus): Promise<void> {
  // Bounded: a lock or a hung connection must not stall the backup loop.
  const c = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 10_000, query_timeout: 15_000, statement_timeout: 15_000 });
  await c.connect();
  try {
    await c.query(
      `INSERT INTO backup_runs (started_at, finished_at, ok, stamp, databases, bytes, snapshot_spread_ms, warning, error)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [r.startedAt, r.finishedAt, r.ok, r.stamp ?? null, r.databases ?? null, r.bytes ?? null, r.snapshotSpreadMs ?? null, r.warning ?? null, r.error ? r.error.slice(0, 500) : null],
    );
  } finally { await c.end().catch(() => {}); }
}
