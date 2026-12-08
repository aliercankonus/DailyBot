import type pg from "pg";
import type { CandleConfirmationRow, EventRow, PositionRow, Repo, SignalRow } from "./repo.js";
import { CORRECTION_VALID_SQL, POSITION_HASH_SQL, RECORD_HASH_SQL, type PnlCorrection } from "./corrections.js";

const COLS: Record<keyof PositionRow, string> = {
  id: "id", symbol: "symbol", side: "side", status: "status", quantity: "quantity",
  entryPrice: "entry_price", entryTime: "entry_time", entryCandleOpenTime: "entry_candle_open_time",
  initialStop: "initial_stop", stop: "stop", stopOrderId: "stop_order_id", leverage: "leverage",
  riskAmount: "risk_amount", plannedRisk: "planned_risk", entryQuantity: "entry_quantity", exitPrice: "exit_price", exitTime: "exit_time", exitReason: "exit_reason",
  realizedPnl: "realized_pnl", fees: "fees", strategy: "strategy",
};
// BIGINT columns come back from pg as strings.
const BIGINTS = new Set(["entry_time", "entry_candle_open_time", "exit_time"]);

function fromRow(r: Record<string, unknown>): PositionRow {
  const out: Record<string, unknown> = {};
  for (const [k, col] of Object.entries(COLS)) out[k] = BIGINTS.has(col) && r[col] !== null ? Number(r[col]) : r[col];
  return out as unknown as PositionRow;
}

export class PgRepo implements Repo {
  constructor(readonly pool: pg.Pool) {}

  async getOpenPosition(symbol: string) {
    const r = await this.pool.query("SELECT * FROM positions WHERE symbol=$1 AND status='OPEN'", [symbol]);
    return r.rows[0] ? fromRow(r.rows[0]) : null;
  }
  async listOpenPositions() {
    const r = await this.pool.query("SELECT * FROM positions WHERE status='OPEN' ORDER BY entry_time");
    return r.rows.map(fromRow);
  }
  async insertPosition(p: PositionRow) {
    const keys = Object.keys(COLS) as (keyof PositionRow)[];
    const cols = keys.map((k) => COLS[k]).join(",");
    const vals = keys.map((_, i) => `$${i + 1}`).join(",");
    await this.pool.query(`INSERT INTO positions (${cols}) VALUES (${vals})`, keys.map((k) => p[k]));
  }
  async updatePosition(id: string, patch: Partial<PositionRow>) {
    const keys = (Object.keys(patch) as (keyof PositionRow)[]).filter((k) => k in COLS);
    if (!keys.length) return;
    const set = keys.map((k, i) => `${COLS[k]}=$${i + 2}`).join(",");
    await this.pool.query(`UPDATE positions SET ${set} WHERE id=$1`, [id, ...keys.map((k) => patch[k])]);
  }
  async listClosedSince(sinceMs: number) {
    const r = await this.pool.query("SELECT * FROM positions WHERE status='CLOSED' AND exit_time >= $1 ORDER BY exit_time", [sinceMs]);
    return r.rows.map(fromRow);
  }
  async listClosed(limit: number) {
    const r = await this.pool.query("SELECT * FROM positions WHERE status='CLOSED' ORDER BY exit_time DESC LIMIT $1", [limit]);
    return r.rows.map(fromRow);
  }
  async recordSignal(s: SignalRow) {
    await this.pool.query(
      // ON CONFLICT: at most one IN_POSITION row per symbol and candle (partial unique index); a retried tick
      // that already wrote it is a no-op, not an error.
      "INSERT INTO signals (symbol,candle_open_time,side,accepted,gate,detail,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
      [s.symbol, s.candleOpenTime, s.side, s.accepted, s.gate, s.detail, s.createdAt],
    );
  }
  async recordCandleConfirmation(c: CandleConfirmationRow) {
    await this.pool.query(
      `INSERT INTO candle_confirmations (engine,symbol,interval,candle_open_time,status,method,first_observed_at,confirmed_at,confirm_delay_ms,
         first_payload,first_payload_hash,last_payload,last_payload_hash,reads,changes,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       ON CONFLICT (symbol,interval,candle_open_time) DO UPDATE SET engine=EXCLUDED.engine,status=EXCLUDED.status,method=EXCLUDED.method,
         first_observed_at=EXCLUDED.first_observed_at,confirmed_at=EXCLUDED.confirmed_at,confirm_delay_ms=EXCLUDED.confirm_delay_ms,
         first_payload=EXCLUDED.first_payload,first_payload_hash=EXCLUDED.first_payload_hash,last_payload=EXCLUDED.last_payload,
         last_payload_hash=EXCLUDED.last_payload_hash,reads=EXCLUDED.reads,changes=EXCLUDED.changes,updated_at=EXCLUDED.updated_at`,
      [c.engine, c.symbol, c.interval, c.candleOpenTime, c.status, c.method, c.firstObservedAt, c.confirmedAt, c.confirmDelayMs,
        JSON.stringify(c.firstPayload), c.firstPayloadHash, JSON.stringify(c.lastPayload), c.lastPayloadHash, c.reads, c.changes, c.updatedAt],
    );
  }
  async recordEvent(e: EventRow) {
    await this.pool.query(
      "INSERT INTO events (level,kind,symbol,message,data,created_at) VALUES ($1,$2,$3,$4,$5,$6)",
      [e.level, e.kind, e.symbol, e.message, e.data === undefined ? null : JSON.stringify(e.data), e.createdAt],
    );
  }
  async recordPnlCorrection(c: PnlCorrection) {
    // Written only while the booked row still holds the PnL/fees the correction was computed against, with
    // the fingerprints of that row and of the record itself (a later change of either = stale correction).
    const record = RECORD_HASH_SQL({
      positionId: "$1::text", calcVersion: "$2::text", oldPnl: "$3::double precision", newPnl: "$4::double precision",
      oldFees: "$6::double precision", newFees: "$7::double precision", evidence: "$8::jsonb", approvedBy: "$9::text",
    });
    const r = await this.pool.query(
      `INSERT INTO pnl_corrections (position_id,calc_version,old_pnl,new_pnl,delta,old_fees,new_fees,evidence,approved_by,created_at,source_hash,record_hash)
       SELECT $1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10, ${POSITION_HASH_SQL("p")}, ${record}
         FROM positions p
        WHERE p.id = $1 AND p.realized_pnl IS NOT DISTINCT FROM $3::double precision AND p.fees IS NOT DISTINCT FROM $6::double precision
       ON CONFLICT (position_id, calc_version) DO NOTHING`,
      [c.positionId, c.calcVersion, c.oldPnl, c.newPnl, c.delta, c.oldFees, c.newFees, JSON.stringify(c.evidence), c.approvedBy, c.createdAt],
    );
    return r.rowCount === 1;
  }
  async listPnlCorrections(): Promise<PnlCorrection[]> {
    const r = await this.pool.query(`SELECT c.*, COALESCE(${CORRECTION_VALID_SQL("c", "p")}, false) AS valid
       FROM pnl_corrections c LEFT JOIN positions p ON p.id = c.position_id ORDER BY c.created_at, c.id`);
    const n = (v: unknown) => (v === null ? null : Number(v));
    return r.rows.map((x) => ({
      positionId: x.position_id, calcVersion: x.calc_version, oldPnl: n(x.old_pnl), newPnl: Number(x.new_pnl), delta: Number(x.delta),
      oldFees: n(x.old_fees), newFees: n(x.new_fees), evidence: x.evidence, approvedBy: x.approved_by, createdAt: Number(x.created_at),
      valid: x.valid === true,
    }));
  }
  async firstEquity() {
    const r = await this.pool.query("SELECT time, equity FROM equity ORDER BY time LIMIT 1");
    return r.rows[0] ? { time: Number(r.rows[0].time), equity: Number(r.rows[0].equity) } : null;
  }
  async recordEquity(time: number, equity: number) {
    await this.pool.query(
      "INSERT INTO equity (time,equity) VALUES ($1,$2) ON CONFLICT (time) DO UPDATE SET equity=EXCLUDED.equity",
      [time, equity],
    );
  }
  async getState<T>(key: string) {
    const r = await this.pool.query("SELECT value FROM bot_state WHERE key=$1", [key]);
    return (r.rows[0]?.value as T) ?? null;
  }
  async setState<T>(key: string, value: T) {
    await this.pool.query(
      "INSERT INTO bot_state (key,value) VALUES ($1,$2::jsonb) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value",
      [key, JSON.stringify(value)],
    );
  }
  async casState<T extends { version?: number }>(key: string, expectedVersion: number, value: T) {
    // One statement either way. Expected 0: insert when absent, or replace a stored value without/at
    // version 0. Otherwise: update only a row that is exactly at the expected version.
    const r = expectedVersion === 0
      ? await this.pool.query(
        `INSERT INTO bot_state (key,value) VALUES ($1,$2::jsonb)
         ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value
         WHERE COALESCE((bot_state.value->>'version')::bigint, 0) = 0`,
        [key, JSON.stringify(value)])
      : await this.pool.query(
        "UPDATE bot_state SET value=$2::jsonb WHERE key=$1 AND COALESCE((value->>'version')::bigint, 0) = $3",
        [key, JSON.stringify(value), expectedVersion]);
    return r.rowCount === 1;
  }

}
