// Final-candle confirmation (docs/research/2026-12-gc-signal-check/FINAL_CANDLE_FIX_PLAN.md, R0 2026-12-08).
// Binance REST klines have no finality flag, and R0 measured that a just-closed candle is often revised
// during the first seconds (last change max +6.4 s in 118 candles; reads could flip A -> B -> A). The
// engine therefore decides on a candle only after two reads of it with an identical fingerprint, the
// later read at least MIN_SETTLE_MS after the close and at least MIN_GAP_MS after the first read of the
// identical run (both in server time). This is a stability rule measured by R0, not a finality guarantee.
// It is an input-readiness rule (like "candle not closed yet"), not a strategy or risk gate.
// Pure functions only; the engine persists the state and writes the audit rows.
import type { Candle } from "../core/types.js";

export const MIN_SETTLE_MS = 30_000;
export const MIN_GAP_MS = 15_000;
export const CONFIRM_METHOD = "REST_STABILITY_30_15";

/** Kline fields 1-5 and 7-10: open, high, low, close, volume, quote volume, trades, taker buy base, taker buy quote. */
export function candlePayload(c: Candle): number[] | null {
  const p = [c.open, c.high, c.low, c.close, c.volume, c.quoteVolume, c.trades, c.takerBuyVolume, c.takerBuyQuoteVolume];
  if (!p.every((x) => typeof x === "number" && Number.isFinite(x) && x >= 0)) return null;
  if (!Number.isInteger(c.trades)) return null;
  if (!(c.open > 0 && c.high > 0 && c.low > 0 && c.close > 0)) return null;
  return p as number[];
}
export const fingerprintOf = (payload: number[]) => payload.map(String).join("|");

export interface ConfirmState {
  symbol: string;
  interval: string;
  openTime: number;
  /** First server time after the close (closeTime + 1). */
  boundary: number;
  fingerprint: string;
  payload: number[];
  /** First read of this candle (audit). */
  firstFrom: number;
  firstPayload: number[];
  /** First read of the current run of identical fingerprints. */
  runFrom: number;
  runTo: number;
  reads: number;
  changes: number;
  /** Server time (lower bound) of the confirming read; null while not confirmed. */
  confirmedAt: number | null;
  /** UNCONFIRMED (no confirmation within the stale limit) already recorded. */
  unconfirmedLogged: boolean;
  /** The candle changed after it had been confirmed (kept through re-confirmation, for the audit). */
  revisedAfterConfirm: boolean;
  /** The CONFIRMED audit row of the current confirmation was written (engine-managed; retried until true). */
  auditedConfirmed: boolean;
}

const finite = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const numbers9 = (x: unknown): x is number[] => Array.isArray(x) && x.length === 9 && x.every(finite);
/**
 * Stored state is trusted only if it is internally consistent (security review a33b443): finite times, a
 * nine-number payload whose fingerprint matches, and a confirmedAt that the rule itself could have produced.
 * Anything else is treated as no state (the confirmation starts over; never a shortcut to CONFIRMED).
 */
export function validConfirmState(x: unknown): x is ConfirmState {
  if (!x || typeof x !== "object") return false;
  const s = x as Record<string, unknown>;
  if (typeof s.symbol !== "string" || typeof s.interval !== "string") return false;
  if (![s.openTime, s.boundary, s.firstFrom, s.runFrom, s.runTo, s.reads, s.changes].every(finite)) return false;
  const st = s as unknown as ConfirmState;
  if (!(st.boundary > st.openTime && st.firstFrom >= st.boundary && st.runFrom >= st.firstFrom && st.runTo >= st.runFrom && st.reads >= 1 && st.changes >= 0)) return false;
  if (!numbers9(s.payload) || !numbers9(s.firstPayload) || s.fingerprint !== fingerprintOf(s.payload as number[])) return false;
  if (typeof s.unconfirmedLogged !== "boolean") return false;
  if (s.confirmedAt !== null && !(finite(s.confirmedAt) && st.confirmedAt! - st.boundary >= MIN_SETTLE_MS && st.confirmedAt! - st.runTo >= MIN_GAP_MS)) return false;
  return true;
}

export type ConfirmStep =
  | { kind: "INVALID"; reason: string }
  /** The read's newest candle is older than the one already tracked: ignored, state unchanged. */
  | { kind: "IGNORED_OLDER" }
  | { kind: "STARTED"; state: ConfirmState; superseded: ConfirmState | null }
  | { kind: "REVISED"; state: ConfirmState; previous: string; afterConfirm: boolean }
  | { kind: "WAITING"; state: ConfirmState }
  | { kind: "CONFIRMED"; state: ConfirmState; newly: boolean };

/**
 * One read of the newest closed candle, observed in server time inside [from, to]. Never confirms on the
 * first read of a candle, on a changed fingerprint, on invalid data or on invalid times.
 */
export function confirmStep(prev: ConfirmState | null | undefined, symbol: string, interval: string, candle: Candle, from: number, to: number): ConfirmStep {
  if (!(Number.isFinite(from) && Number.isFinite(to) && from <= to)) return { kind: "INVALID", reason: `invalid observation time [${from}, ${to}]` };
  const boundary = candle.closeTime + 1;
  if (!(Number.isFinite(candle.openTime) && Number.isFinite(candle.closeTime) && candle.closeTime > candle.openTime)) return { kind: "INVALID", reason: "invalid candle times" };
  if (from < boundary) return { kind: "INVALID", reason: "read before the candle closed" };
  const payload = candlePayload(candle);
  if (!payload) return { kind: "INVALID", reason: "candle fingerprint incomplete (all nine kline fields are required)" };
  const fp = fingerprintOf(payload);
  if (prev && !validConfirmState(prev)) prev = null;
  const mine = prev && prev.symbol === symbol && prev.interval === interval ? prev : null;
  if (mine && candle.openTime < mine.openTime) return { kind: "IGNORED_OLDER" };
  if (!mine || candle.openTime > mine.openTime) {
    const state: ConfirmState = {
      symbol, interval, openTime: candle.openTime, boundary, fingerprint: fp, payload,
      firstFrom: from, firstPayload: payload, runFrom: from, runTo: to, reads: 1, changes: 0, confirmedAt: null, unconfirmedLogged: false,
      revisedAfterConfirm: false, auditedConfirmed: false,
    };
    return { kind: "STARTED", state, superseded: mine };
  }
  if (fp !== mine.fingerprint) {
    const afterConfirm = mine.confirmedAt !== null;
    const state: ConfirmState = {
      ...mine, fingerprint: fp, payload, runFrom: from, runTo: to, reads: mine.reads + 1, changes: mine.changes + 1, confirmedAt: null,
      revisedAfterConfirm: mine.revisedAfterConfirm === true || afterConfirm, auditedConfirmed: false,
    };
    return { kind: "REVISED", state, previous: mine.fingerprint, afterConfirm };
  }
  if (mine.confirmedAt !== null) return { kind: "CONFIRMED", state: { ...mine, reads: mine.reads + 1 }, newly: false };
  const ok = from - boundary >= MIN_SETTLE_MS && from - mine.runTo >= MIN_GAP_MS;
  const state: ConfirmState = { ...mine, reads: mine.reads + 1, confirmedAt: ok ? from : null };
  return ok ? { kind: "CONFIRMED", state, newly: true } : { kind: "WAITING", state };
}

/** Cumulative confirmation-record write counters of one symbol (bot_state `candleAuditStats:<sym>:<iv>`). */
export interface AuditStats { attempts: number; failures: number; lastFailureAt: number | null }
export function validAuditStats(x: unknown): x is AuditStats {
  if (typeof x !== "object" || x === null) return false;
  const o = x as Record<string, unknown>;
  const n = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
  return n(o.attempts) && n(o.failures) && (o.failures as number) <= (o.attempts as number) && (o.lastFailureAt === null || n(o.lastFailureAt));
}
