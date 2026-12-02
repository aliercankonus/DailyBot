// Rebuilds the prices and PnL of closed positions recorded without a fill price (e.g. the
// 2026-11-20 demo incident: avgPrice "0" -> entry 0, exit 0) from the exchange's own trade history.
import type { FundingFee, OrderRecord, TradeFill } from "../exchange/types.js";
import { positionPnl, verifiedEntryQty, type Owner } from "../engine/pnl.js";
import type { PositionRow } from "../db/repo.js";

/** A closed row needs repair when its entry or exit price is missing or not positive, or its PnL is unknown. */
export const needsRepair = (p: PositionRow) =>
  p.status === "CLOSED" && (!(p.entryPrice > 0) || !(p.exitPrice !== null && p.exitPrice > 0) || p.realizedPnl === null);

const SLACK_MS = 2 * 60_000;

/**
 * Patch from the exchange fills, through the engine's one PnL computation (src/engine/pnl.ts), so a
 * repaired row carries exactly the number the engine books. The entry may be stamped up to 2 minutes off
 * the exchange clock. Returns null unless the position's fills bring it back to flat (an unrelated trade
 * can never be merged in), the entry quantity is verified (stored, or the exchange's entry order) and the exit lies within 2 minutes of the recorded exit.
 */
export interface RepairContext {
  /** Classifies fills by client id (positionIds of this row). */
  owner?: (id: string | undefined) => Owner;
  /** The next position on the symbol: its stamp and its ids (positionIds) bound this row's fills. */
  nextEntryTime?: number;
  nextOwner?: (id: string | undefined) => Owner;
  /** The exchange's record of the entry order (rows without a stored entry fill). */
  entryOrder?: OrderRecord | null;
}

export function repairFromFills(p: PositionRow, fills: TradeFill[], funding: FundingFee[] = [], ctx: RepairContext = {}): Partial<PositionRow> | null {
  const pnl = positionPnl(p, fills, funding, {
    owner: ctx.owner, entryQty: verifiedEntryQty(p, ctx.entryOrder ?? null), nextEntryTime: ctx.nextEntryTime,
    nextOwner: ctx.nextOwner, fromMs: p.entryTime - SLACK_MS,
  });
  if (!pnl.flat || pnl.ambiguous !== null || pnl.net === null || pnl.entryPrice === null) return null;
  // Never an exit before the position existed, nor long after the recorded exit (review 9d53654 #1).
  if (pnl.exitTime! < p.entryTime - SLACK_MS || (p.exitTime !== null && pnl.exitTime! > p.exitTime + SLACK_MS)) return null;
  return { entryPrice: pnl.entryPrice, exitPrice: pnl.exitPrice, exitTime: pnl.exitTime, realizedPnl: pnl.net, fees: pnl.fees };
}
