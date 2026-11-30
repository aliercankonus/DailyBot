// The complete list of entry gates. Each gate returns a single reason code.
// Hard limit: 8 STRATEGY/RISK gates (everything below EXECUTION_UNSAFE). A new one may only be
// added if one is removed (see CLAUDE.md). The cap exists to stop strategy filtering creeping in;
// EXECUTION_UNSAFE is an execution-safety invariant, not a strategy filter, and does not count
// toward it (owner decision 2026-11-30).
export interface GateContext {
  killSwitch: boolean;
  dataFresh: boolean;
  hasSignal: boolean;
  symbolHasPosition: boolean;
  openPositions: number;
  maxOpenPositions: number;
  /** Realized + unrealized PnL today as a fraction of start-of-day equity (negative = loss). */
  dayPnlPct: number;
  dailyLossLimit: number; // positive fraction, e.g. 0.03
  /** Current drawdown from equity peak as a positive fraction. */
  drawdownPct: number;
  maxDrawdown: number; // positive fraction, e.g. 0.15
  /**
   * Why execution state cannot be trusted right now (a reconcile failed, a fill is not recorded,
   * a position could not be protected), or null when it is consistent. Not a market filter.
   */
  executionIssue: string | null;
}

export type GateResult = { ok: true } | { ok: false; gate: GateName; detail: string };

export type GateName =
  | "KILL_SWITCH"
  | "EXECUTION_UNSAFE"
  | "DATA_STALE"
  | "NO_SIGNAL"
  | "ALREADY_IN_POSITION"
  | "MAX_OPEN_POSITIONS"
  | "DAILY_LOSS_LIMIT"
  | "MAX_DRAWDOWN";

// Comparisons are written as `!(value < limit)` so that NaN or a missing number BLOCKS
// the entry instead of silently passing (fail closed).
export function evaluateGates(c: GateContext): GateResult {
  if (c.killSwitch) return { ok: false, gate: "KILL_SWITCH", detail: "kill switch is on" };
  // Fail closed: anything but an explicit null (e.g. undefined) blocks.
  if (c.executionIssue !== null) return { ok: false, gate: "EXECUTION_UNSAFE", detail: String(c.executionIssue) };
  if (!c.dataFresh) return { ok: false, gate: "DATA_STALE", detail: "latest closed candle is missing or late" };
  if (!(c.drawdownPct < c.maxDrawdown))
    return { ok: false, gate: "MAX_DRAWDOWN", detail: `drawdown ${(c.drawdownPct * 100).toFixed(2)}% >= ${(c.maxDrawdown * 100).toFixed(2)}%` };
  if (!(-c.dayPnlPct < c.dailyLossLimit))
    return { ok: false, gate: "DAILY_LOSS_LIMIT", detail: `day pnl ${(c.dayPnlPct * 100).toFixed(2)}% <= -${(c.dailyLossLimit * 100).toFixed(2)}%` };
  if (!c.hasSignal) return { ok: false, gate: "NO_SIGNAL", detail: "strategy returned no signal" };
  if (c.symbolHasPosition) return { ok: false, gate: "ALREADY_IN_POSITION", detail: "symbol already has a position" };
  if (!(c.openPositions < c.maxOpenPositions))
    return { ok: false, gate: "MAX_OPEN_POSITIONS", detail: `${c.openPositions} >= ${c.maxOpenPositions}` };
  return { ok: true };
}
