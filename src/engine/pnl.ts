// Review f37a80f item 2: ONE profit-and-loss computation for a position, built only from what the
// exchange has persisted (its trade fills and funding income), so every path that books a closed
// position (engine close, exchange-side stop/close, a later retry, the repair tool, a restart in
// between) arrives at the same number. Partial exits and risk reductions are included because each
// exit fill carries its own realized PnL (Binance and paper both compute it against the average entry).
//
// Which fills belong to the position (review 9d53654): by client order id first. Every order of a
// position carries a deterministic id (engine clientId(): `<prefix><symbol>-<candle base36>-<suffix>`):
// the entry uses the signal candle with suffix "E", everything after it (stops, reductions, closes) the
// entry candle. A fill whose id belongs to another position or another engine never counts. A fill
// without a usable id (a liquidation, an order the exchange created, an id the exchange did not
// report) is used only where its time leaves no doubt; otherwise the result is "ambiguous" and the PnL
// stays pending. The quantities must also match the position's verified entry quantity, so fills that
// are missing on both sides can never look like a closed position.
import type { PositionRow } from "../db/repo.js";
import { openingSide, type OrderRecord, type FundingFee, type TradeFill } from "./../exchange/types.js";

/** Exchange fill times vs the local clock that stamped entryTime (before the entry order was sent). */
export const FILL_SKEW_MS = 5_000;
const QTY_EPS = 1e-9;
/** A client id written by one of our engines: "t<tag>-..." or the legacy "te-...". */
const OUR_ID = /^(t[A-Za-z0-9]{1,2}-|te-)/;
const LEGACY_PREFIX = "te-";

export type Owner = "own" | "other" | "unknown";

/** Order states after which the executed quantity no longer changes. */
const FINAL = new Set(["FILLED", "CANCELED", "EXPIRED", "REJECTED", "EXPIRED_IN_MATCH"]);

/**
 * The verified entry quantity, from a source independent of the fills (review 7aad4e5 #1): the entry
 * fill stored on the row, else the exchange's record of the entry order. That record counts only when it
 * is the position's opening order (opening side, not reduce-only) and final (a partly filled order that
 * was then cancelled counts with what it executed; one still working, or one that executed nothing,
 * does not). Null when unverified: the PnL then stays pending (a sum of the fills found verifies nothing).
 */
export function verifiedEntryQty(pos: Pick<PositionRow, "side" | "entryQuantity">, order: OrderRecord | null = null): number | null {
  if (pos.entryQuantity && pos.entryQuantity > 0) return pos.entryQuantity;
  if (!order || order.side !== openingSide(pos.side) || order.reduceOnly || !FINAL.has(order.status)) return null;
  return order.executedQty > 0 ? order.executedQty : null;
}

/** Client ids the entry order of `pos` may carry (engine prefix, then the legacy one). */
export function entryClientIds(pos: Pick<PositionRow, "symbol" | "entryCandleOpenTime">, prefix: string, intervalMs: number): string[] {
  return [...new Set([prefix, LEGACY_PREFIX])].map((p) => `${p}${pos.symbol}-${(pos.entryCandleOpenTime - intervalMs).toString(36)}-E`);
}

/** The next position on the same symbol after `pos` (null when none). */
export function nextPosition<P extends Pick<PositionRow, "id" | "symbol" | "entryTime">>(pos: P, others: P[]): P | null {
  return others.filter((o) => o.symbol === pos.symbol && o.id !== pos.id && o.entryTime > pos.entryTime)
    .reduce<P | null>((a, o) => (a === null || o.entryTime < a.entryTime ? o : a), null);
}

/** The ids a position's orders carry (see the header). `prefix` = the engine's client-id prefix. */
export function positionIds(pos: Pick<PositionRow, "symbol" | "entryCandleOpenTime">, prefix: string, intervalMs: number) {
  // The engine also owns ids with the legacy "te-" prefix (engine isOurs), e.g. a position opened before
  // its per-engine prefix existed.
  const prefixes = [...new Set([prefix, LEGACY_PREFIX])];
  const entryIds = entryClientIds(pos, prefix, intervalMs);
  const afters = prefixes.map((p) => `${p}${pos.symbol}-${pos.entryCandleOpenTime.toString(36)}-`);
  return (id: string | undefined): Owner => {
    if (!id || !OUR_ID.test(id)) return "unknown";
    if (entryIds.includes(id)) return "own";
    // "<entry candle>-E" is the NEXT position's entry (its signal candle can be this one's entry candle).
    if (afters.some((a) => id.startsWith(a)) && !id.endsWith("-E")) return "own";
    return "other";
  };
}

export interface PnlContext {
  /** Classifies a fill by its client id (positionIds). Without it every fill is "unknown". */
  owner?: (clientOrderId: string | undefined) => Owner;
  /** The verified entry quantity (verifiedEntryQty); the fills must add up to it. Null: unverified, pending. */
  entryQty: number | null;
  /** Local time the next position on the symbol was stamped (Infinity when none). */
  nextEntryTime?: number;
  /** The ids of THAT next position (positionIds): a fill carrying one marks its start exactly. */
  nextOwner?: (clientOrderId: string | undefined) => Owner;
  /** Earliest time an entry fill may have (default entryTime - FILL_SKEW_MS; the repair tool widens it). */
  fromMs?: number;
}

export interface PositionPnl {
  /** Fills attributed to the position, oldest first. */
  fills: TradeFill[];
  entryQty: number;
  exitQty: number;
  entryPrice: number | null;
  /** Volume-weighted price of ALL exit fills (partial exits and reductions included). */
  exitPrice: number | null;
  exitTime: number | null;
  /** True when the attributed fills open exactly the verified entry quantity and close all of it. */
  flat: boolean;
  /** Why the fills cannot be attributed with certainty (the PnL then stays pending); null when clean. */
  ambiguous: string | null;
  /** Sum of the exit fills' realized PnL (gross of fees and funding). */
  realized: number;
  /** USDT commissions of every fill of the position (entry, reductions, exit). */
  fees: number;
  /** Commissions paid in other assets (e.g. BNB), per asset, never converted: not part of `net`. */
  feesOther: Record<string, number>;
  /** Funding received (+) or paid (-) between the entry and the exit; null when unknown. */
  funding: number | null;
  /** realized - fees + funding in USDT; null unless flat, unambiguous and funding is known. */
  net: number | null;
}

const vwap = (fs: TradeFill[]) => {
  const q = fs.reduce((a, f) => a + f.qty, 0);
  return q > 0 ? fs.reduce((a, f) => a + f.price * f.qty, 0) / q : null;
};
const sum = (fs: TradeFill[]) => fs.reduce((a, f) => a + f.qty, 0);
const same = (a: number, b: number) => Math.abs(a - b) <= Math.max(QTY_EPS, Math.abs(b) * 1e-9);

/**
 * Attribute the account's fills to `pos` and compute its PnL. `funding` = the account's funding income
 * rows for the symbol (null when they cannot be read or the exchange does not report them).
 */
export function positionPnl(pos: Pick<PositionRow, "side" | "entryTime">, fills: TradeFill[], funding: FundingFee[] | null, ctx: PnlContext): PositionPnl {
  const owner = ctx.owner ?? (() => "unknown" as Owner);
  const open = openingSide(pos.side);
  const from = ctx.fromMs ?? pos.entryTime - FILL_SKEW_MS;
  const sorted = fills.filter((f) => f.time >= from).sort((a, b) => a.time - b.time);
  const tagged = sorted.map((f) => ({ f, o: owner(f.clientOrderId) }));
  let ambiguous: string | null = null;

  // Start: our own entry fill when ids are known, else the first unattributed opening fill.
  let start = tagged.findIndex((t) => t.o === "own" && t.f.side === open);
  if (start < 0) {
    start = tagged.findIndex((t) => t.o === "unknown" && t.f.side === open);
    // Without ids the start must be the only candidate: any fill before it in the search window could be
    // an earlier position's (review 9d53654 #1: a 2-minute look-back picked the previous trade).
    const earlier = start > 0 ? tagged.slice(0, start).filter((t) => t.o === "unknown").length : 0;
    if (earlier) ambiguous = `${earlier} unattributed earlier fill(s) inside the entry window`;
    // An id-less opening fill earlier than the recorded entry (beyond the clock skew) may be a previous
    // trade's; the repair tool's wider window must not turn that into this position's entry.
    else if (start >= 0 && tagged[start]!.f.time < pos.entryTime - FILL_SKEW_MS) ambiguous = "unattributed opening fill before the recorded entry";
  }
  // End of this position's fills (review 7aad4e5 #2): the next position's start. A fill carrying THAT
  // position's id marks it exactly (exchange clock); otherwise its local stamp bounds the fills, and an
  // unattributed fill within the clock skew of it cannot be placed (review 9d53654 #2). A fill of some
  // other position (a later one, another engine) never moves the bound: it only means an unattributed
  // fill after it could be that position's, so such a fill makes the result ambiguous.
  const own: TradeFill[] = [];
  if (start >= 0) {
    const afterStart = tagged.slice(start);
    const nextAt = ctx.nextOwner ? afterStart.find((t) => t.o === "other" && ctx.nextOwner!(t.f.clientOrderId) === "own")?.f.time : undefined;
    const next = ctx.nextEntryTime ?? Infinity;
    let foreign = false;
    for (const t of afterStart) {
      if (t.o === "own") { own.push(t.f); continue; }
      if (nextAt !== undefined && t.f.time >= nextAt) continue; // the next position has started
      if (t.o === "other") { foreign = true; continue; }
      if (nextAt === undefined && t.f.time >= next - FILL_SKEW_MS) {
        if (t.f.time < next + FILL_SKEW_MS) ambiguous ??= `unattributed fill at ${new Date(t.f.time).toISOString()} next to the following entry`;
        continue;
      }
      if (foreign) { ambiguous ??= `unattributed fill at ${new Date(t.f.time).toISOString()} after another position's fill`; continue; }
      own.push(t.f);
    }
  }
  // Up to the point where the position is flat; more closed than opened = not this position's fills.
  const used: TradeFill[] = [];
  let net = 0, flatAt = -1;
  for (const f of own) {
    used.push(f);
    net += f.side === open ? f.qty : -f.qty;
    if (net < -QTY_EPS) { ambiguous ??= "more closed than opened"; break; }
    if (net <= QTY_EPS) { flatAt = used.length; break; }
  }
  if (flatAt > 0 && own.length > flatAt && own.slice(flatAt).some((f) => owner(f.clientOrderId) === "own")) {
    ambiguous ??= "own fills after the position was flat";
  }
  const entries = used.filter((f) => f.side === open);
  const exits = used.filter((f) => f.side !== open);
  const entryQty = sum(entries), exitQty = sum(exits);
  // Review 9d53654 #3: 4 of 10 bought and 4 sold is not a closed 10-lot.
  const v = ctx.entryQty;
  const flat = flatAt > 0 && v !== null && same(entryQty, v) && same(exitQty, v);
  if (flatAt > 0 && v === null) ambiguous ??= "entry quantity not verified (no stored entry fill, entry order not found)";
  else if (flatAt > 0 && !same(entryQty, v!)) ambiguous ??= `entry fills ${entryQty} vs verified entry ${v}`;
  // Owner 2026-12-03: a commission paid in another asset (e.g. BNB) is accounted in that asset, never
  // converted into USDT and never in the USDT net. Its amount must be known: otherwise pending.
  const feesOther: Record<string, number> = {};
  for (const f of used) {
    if (f.commissionAsset === undefined || f.commissionAsset === "USDT") continue;
    if (f.commissionAmount === undefined || !Number.isFinite(f.commissionAmount) || f.commission !== 0) {
      ambiguous ??= `commission paid in ${f.commissionAsset} without a readable amount`;
      continue;
    }
    feesOther[f.commissionAsset] = (feesOther[f.commissionAsset] ?? 0) + f.commissionAmount;
  }
  const exitTime = exits.length ? exits.at(-1)!.time : null;
  const realized = exits.reduce((a, f) => a + f.realizedPnl, 0);
  const fees = used.reduce((a, f) => a + f.commission, 0);
  const fund = funding === null || exitTime === null ? null
    : funding.filter((x) => x.time >= pos.entryTime && x.time <= exitTime).reduce((a, x) => a + x.amount, 0);
  return {
    fills: used, entryQty, exitQty, entryPrice: vwap(entries), exitPrice: vwap(exits), exitTime,
    flat, ambiguous, realized, fees, feesOther, funding: fund,
    net: flat && ambiguous === null && fund !== null ? realized - fees + fund : null,
  };
}
