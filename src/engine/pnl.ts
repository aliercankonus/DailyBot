// Review f37a80f item 2: ONE profit-and-loss computation for a position, built only from what the
// exchange has persisted (its trade fills and funding income), so every path that books a closed
// position (engine close, exchange-side stop/close, a later retry, the repair tool, a restart in
// between) arrives at the same number. Partial exits and risk reductions are included because each
// exit fill carries its own realized PnL (Binance and paper both compute it against the average entry).
import type { PositionRow } from "../db/repo.js";
import { closingSide, openingSide, type FundingFee, type TradeFill } from "./../exchange/types.js";

/** Exchange fill times vs the local clock that stamped entryTime (before the entry order was sent). */
export const FILL_SKEW_MS = 5_000;

/** Fills at or after this time belong to a later position on the same symbol (Infinity when none). */
export function nextEntryBound(pos: Pick<PositionRow, "id" | "symbol" | "entryTime">, others: Pick<PositionRow, "id" | "symbol" | "entryTime">[]): number {
  const later = others.filter((o) => o.symbol === pos.symbol && o.id !== pos.id && o.entryTime > pos.entryTime).map((o) => o.entryTime);
  return later.length ? Math.min(...later) - FILL_SKEW_MS : Infinity;
}
const QTY_EPS = 1e-9;

export interface PositionPnl {
  /** Fills that belong to the position: from its first opening fill until it is flat again. */
  fills: TradeFill[];
  entryQty: number;
  exitQty: number;
  entryPrice: number | null;
  /** Volume-weighted price of ALL exit fills (partial exits and reductions included). */
  exitPrice: number | null;
  exitTime: number | null;
  /** True when the exit fills bring the position back to zero. */
  flat: boolean;
  /** Sum of the exit fills' realized PnL (gross of fees and funding). */
  realized: number;
  /** Commissions of every fill of the position (entry, reductions, exit). */
  fees: number;
  /** Funding received (+) or paid (-) between the entry and the exit; null when unknown. */
  funding: number | null;
  /** realized - fees + funding; null until the position is flat in the fills and funding is known. */
  net: number | null;
}

/**
 * The position's slice of the account's fills: from the first opening-side fill at or after entryTime
 * (minus the clock-skew allowance) up to and including the fill that makes it flat. Fills of an earlier
 * position (before) and of a later one (after it was flat) are excluded.
 */
export function positionSlice(fills: TradeFill[], pos: Pick<PositionRow, "side" | "entryTime">, untilMs = Infinity): { fills: TradeFill[]; flat: boolean } {
  // untilMs: the next position's entry on the symbol (minus the skew). Its fills never count here, even
  // when this position's own exit fills are missing (security review 8a8955b).
  const sorted = fills.filter((f) => f.time >= pos.entryTime - FILL_SKEW_MS && f.time < untilMs).sort((a, b) => a.time - b.time);
  const first = sorted.findIndex((f) => f.side === openingSide(pos.side));
  if (first < 0) return { fills: [], flat: false };
  const out: TradeFill[] = [];
  let net = 0;
  for (const f of sorted.slice(first)) {
    out.push(f);
    net += f.side === openingSide(pos.side) ? f.qty : -f.qty;
    if (net < -QTY_EPS) return { fills: out, flat: false }; // more closed than opened: not this position's fills
    if (net <= QTY_EPS) return { fills: out, flat: true };
  }
  return { fills: out, flat: false };
}

const vwap = (fs: TradeFill[]) => {
  const q = fs.reduce((a, f) => a + f.qty, 0);
  return q > 0 ? fs.reduce((a, f) => a + f.price * f.qty, 0) / q : null;
};

/**
 * PnL of `pos` from the exchange's fills and funding rows. `funding` = the account's funding income
 * rows for the symbol (null when they cannot be read or the exchange does not report them). `untilMs`
 * = the next position's entryTime - FILL_SKEW_MS on the same symbol when one exists.
 */
export function positionPnl(pos: Pick<PositionRow, "side" | "entryTime">, fills: TradeFill[], funding: FundingFee[] | null, untilMs = Infinity): PositionPnl {
  const { fills: own, flat } = positionSlice(fills, pos, untilMs);
  const entries = own.filter((f) => f.side === openingSide(pos.side));
  const exits = own.filter((f) => f.side === closingSide(pos.side));
  const exitTime = exits.length ? exits.at(-1)!.time : null;
  const realized = exits.reduce((a, f) => a + f.realizedPnl, 0);
  const fees = own.reduce((a, f) => a + f.commission, 0);
  const fund = funding === null || exitTime === null ? null
    : funding.filter((x) => x.time >= pos.entryTime && x.time <= exitTime).reduce((a, x) => a + x.amount, 0);
  return {
    fills: own,
    entryQty: entries.reduce((a, f) => a + f.qty, 0),
    exitQty: exits.reduce((a, f) => a + f.qty, 0),
    entryPrice: vwap(entries),
    exitPrice: vwap(exits),
    exitTime,
    flat,
    realized,
    fees,
    funding: fund,
    net: flat && fund !== null ? realized - fees + fund : null,
  };
}
