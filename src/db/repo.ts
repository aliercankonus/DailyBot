import type { PnlCorrection } from "./corrections.js";
import type { Side } from "../core/types.js";

export interface PositionRow {
  id: string;
  symbol: string;
  side: Side;
  status: "OPEN" | "CLOSED";
  quantity: number;
  entryPrice: number;
  entryTime: number;
  entryCandleOpenTime: number;
  initialStop: number;
  stop: number;
  stopOrderId: string | null;
  leverage: number;
  riskAmount: number;
  /**
   * Risk the entry was sized for (USDT), stored with the position so a reduction that fell short is
   * resumed after any failure or restart (review 78a19c7 #1). Null for rows written before it existed.
   */
  plannedRisk?: number | null;
  /**
   * Quantity the entry order filled (before any risk reduction): the position's fills must add up to it
   * before its PnL is final (review 9d53654 #3). Null for rows written before it existed.
   */
  entryQuantity?: number | null;
  exitPrice: number | null;
  exitTime: number | null;
  exitReason: string | null;
  realizedPnl: number | null;
  fees: number | null;
  strategy: string;
}

export interface SignalRow {
  symbol: string;
  candleOpenTime: number;
  side: Side | null;
  accepted: boolean;
  gate: string | null;
  detail: string;
  createdAt: number;
}

/**
 * Audit record of the final-candle confirmation (src/engine/candleConfirm.ts), one per symbol, interval
 * and candle. Diagnostics: a failed write never delays stop management; it is reported as an event.
 */
export interface CandleConfirmationRow {
  engine: string;
  symbol: string;
  interval: string;
  candleOpenTime: number;
  /** CONFIRMED; UNCONFIRMED = not confirmed within the stale limit (may still become CONFIRMED later);
   *  SUPERSEDED = a newer candle closed before this one was confirmed; REVISED_AFTER_CONFIRM = changed after
   *  confirmation but before the decision was completed (retry window); RECONFIRMED = confirmed again after such a
   *  change. A change after lastProcessed advanced is not observed (the engine stops reading a decided candle). */
  status: "CONFIRMED" | "UNCONFIRMED" | "SUPERSEDED" | "REVISED_AFTER_CONFIRM" | "RECONFIRMED";
  method: string;
  /** Server time (lower bound) of the first read after the close. */
  firstObservedAt: number;
  /** Server time (lower bound) of the confirming read, or null. */
  confirmedAt: number | null;
  /** confirmedAt minus the close (ms), or null. */
  confirmDelayMs: number | null;
  firstPayload: number[];
  firstPayloadHash: string;
  lastPayload: number[];
  lastPayloadHash: string;
  reads: number;
  changes: number;
  updatedAt: number;
}

export interface EventRow {
  level: "info" | "warn" | "error";
  kind: string;
  symbol: string | null;
  message: string;
  data?: unknown;
  createdAt: number;
}

/** Storage used by the engine. Postgres in production, in-memory in tests. */
export interface Repo {
  getOpenPosition(symbol: string): Promise<PositionRow | null>;
  listOpenPositions(): Promise<PositionRow[]>;
  insertPosition(p: PositionRow): Promise<void>;
  updatePosition(id: string, patch: Partial<PositionRow>): Promise<void>;
  listClosedSince(sinceMs: number): Promise<PositionRow[]>;
  /** Most recently closed positions first. */
  listClosed(limit: number): Promise<PositionRow[]>;
  recordSignal(s: SignalRow): Promise<void>;
  /** Insert or replace the confirmation record of (symbol, interval, candleOpenTime). */
  recordCandleConfirmation(c: CandleConfirmationRow): Promise<void>;
  recordEvent(e: EventRow): Promise<void>;
  recordEquity(time: number, equity: number): Promise<void>;
  /** The oldest equity snapshot (the wallet reconciliation's starting balance), or null. */
  firstEquity(): Promise<{ time: number; equity: number } | null>;
  getState<T>(key: string): Promise<T | null>;
  setState<T>(key: string, value: T): Promise<void>;
  /**
   * Versioned write: stores `value` (whose `version` field must be expectedVersion + 1) only if the stored
   * value's `version` (missing = 0; no row = 0) equals expectedVersion. Returns false on a conflict.
   */
  casState<T extends { version?: number }>(key: string, expectedVersion: number, value: T): Promise<boolean>;
  /** Stores an audited PnL correction; false (nothing written) when this position already has one of that calc version. */
  recordPnlCorrection(c: PnlCorrection): Promise<boolean>;
  listPnlCorrections(): Promise<PnlCorrection[]>;
}

/** In-memory Repo with the same observable behaviour as PgRepo: getters return copies, ordering matches the SQL. */
export class MemoryRepo implements Repo {
  positions: PositionRow[] = [];
  signals: SignalRow[] = [];
  events: EventRow[] = [];
  /** Each correction with the snapshot of its booked row and record (same rule as PgRepo's hashes). */
  corrections: (PnlCorrection & { source?: string; record?: string })[] = [];
  private static rowKey(p: PositionRow | undefined) {
    return p ? JSON.stringify([p.id, p.symbol, p.side, p.status, p.quantity, p.entryQuantity ?? null, p.entryPrice, p.entryTime, p.exitPrice, p.exitTime, p.exitReason, p.realizedPnl, p.fees, p.strategy]) : "";
  }
  private static recordKey(c: PnlCorrection) {
    return JSON.stringify([c.positionId, c.calcVersion, c.oldPnl, c.newPnl, c.oldFees, c.newFees, c.evidence, c.approvedBy]);
  }
  async recordPnlCorrection(c: PnlCorrection) {
    if (this.corrections.some((x) => x.positionId === c.positionId && x.calcVersion === c.calcVersion)) return false;
    const p = this.positions.find((x) => x.id === c.positionId);
    if (!p || p.realizedPnl !== c.oldPnl || (p.fees ?? null) !== (c.oldFees ?? null)) return false;
    const { valid: _ignored, ...rec } = structuredClone(c);
    this.corrections.push({ ...rec, source: MemoryRepo.rowKey(p), record: MemoryRepo.recordKey(rec) });
    return true;
  }
  async listPnlCorrections(): Promise<PnlCorrection[]> {
    return this.corrections.map(({ source, record, ...c }) => ({
      ...structuredClone(c),
      valid: source === MemoryRepo.rowKey(this.positions.find((x) => x.id === c.positionId)) && record === MemoryRepo.recordKey(c),
    }));
  }
  equity: { time: number; equity: number }[] = [];
  state = new Map<string, unknown>();

  async getOpenPosition(symbol: string) {
    const p = this.positions.find((x) => x.symbol === symbol && x.status === "OPEN");
    return p ? { ...p } : null;
  }
  async listOpenPositions() {
    return this.positions.filter((p) => p.status === "OPEN").sort((a, b) => a.entryTime - b.entryTime).map((p) => ({ ...p }));
  }
  async insertPosition(p: PositionRow) {
    if (this.positions.some((x) => x.id === p.id)) throw new Error(`duplicate position id ${p.id}`);
    if (p.status === "OPEN" && (await this.getOpenPosition(p.symbol))) throw new Error(`open position already exists for ${p.symbol}`);
    this.positions.push({ ...p });
  }
  async updatePosition(id: string, patch: Partial<PositionRow>) {
    const p = this.positions.find((x) => x.id === id);
    if (p) Object.assign(p, patch);
  }
  async listClosedSince(sinceMs: number) {
    return this.positions
      .filter((p) => p.status === "CLOSED" && p.exitTime !== null && p.exitTime >= sinceMs)
      .sort((a, b) => (a.exitTime ?? 0) - (b.exitTime ?? 0))
      .map((p) => ({ ...p }));
  }
  async listClosed(limit: number) {
    return this.positions
      .filter((p) => p.status === "CLOSED")
      .sort((a, b) => (b.exitTime ?? 0) - (a.exitTime ?? 0))
      .slice(0, limit)
      .map((p) => ({ ...p }));
  }
  async recordSignal(s: SignalRow) {
    // Same rule as the partial unique index in schema.sql: one IN_POSITION row per symbol and candle.
    if (s.gate === "IN_POSITION" && this.signals.some((x) => x.gate === "IN_POSITION" && x.symbol === s.symbol && x.candleOpenTime === s.candleOpenTime)) return;
    this.signals.push({ ...s });
  }
  candleConfirmations: CandleConfirmationRow[] = [];
  async recordCandleConfirmation(c: CandleConfirmationRow) {
    const i = this.candleConfirmations.findIndex((x) => x.symbol === c.symbol && x.interval === c.interval && x.candleOpenTime === c.candleOpenTime);
    if (i >= 0) this.candleConfirmations[i] = structuredClone(c);
    else this.candleConfirmations.push(structuredClone(c));
  }
  async recordEvent(e: EventRow) {
    this.events.push(structuredClone(e));
  }
  async firstEquity() {
    const e = [...this.equity].sort((a, b) => a.time - b.time)[0];
    return e ? { ...e } : null;
  }
  async recordEquity(time: number, equity: number) {
    const existing = this.equity.find((x) => x.time === time);
    if (existing) existing.equity = equity;
    else this.equity.push({ time, equity });
  }
  async getState<T>(key: string) {
    return this.state.has(key) ? (structuredClone(this.state.get(key)) as T) ?? null : null;
  }
  async setState<T>(key: string, value: T) {
    this.state.set(key, structuredClone(value));
  }
  async casState<T extends { version?: number }>(key: string, expectedVersion: number, value: T) {
    const cur = this.state.get(key) as { version?: number } | undefined;
    if ((cur?.version ?? 0) !== expectedVersion) return false;
    this.state.set(key, structuredClone(value));
    return true;
  }
}
