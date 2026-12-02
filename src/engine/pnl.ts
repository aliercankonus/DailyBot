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
import { closingSide, openingSide, type FundingFee, type TradeFill } from "./../exchange/types.js";

/** Exchange fill times vs the local clock that stamped entryTime (before the entry order was sent). */
export const FILL_SKEW_MS = 5_000;
const QTY_EPS = 1e-9;
/** A client id written by one of our engines: "t<tag>-..." or the legacy "te-...". */
const OUR_ID = /^(t[A-Za-z0-9]{1,2}-|te-)/;
const LEGACY_PREFIX = "te-";

export type Owner = "own" | "other" | "unknown";

/** Local stamp of the next position on the same symbol after `pos` (Infinity when none). */
export function nextEntryTime(pos: Pick<PositionRow, "id" | "symbol" | "entryTime">, others: Pick<PositionRow, "id" | "symbol" | "entryTime">[]): number {
  const later = others.filter((o) => o.symbol === pos.symbol && o.id !== pos.id && o.entryTime > pos.entryTime).map((o) => o.entryTime);
  return later.length ? Math.min(...later) : Infinity;
}

/**
 * The verified entry quantity: the stored entry fill; for rows written before it was stored, the
 * position's own entry fills by id, else the row quantity (exact unless the position was reduced).
 */
export function verifiedEntryQty(pos: Pick<PositionRow, "side" | "quantity" | "entryQuantity">, fills: TradeFill[], owner?: (id: string | undefined) => Owner): number {
  if (pos.entryQuantity && pos.entryQuantity > 0) return pos.entryQuantity;
  const byId = owner ? fills.filter((f) => f.side === openingSide(pos.side) && owner(f.clientOrderId) === "own").reduce((a, f) => a + f.qty, 0) : 0;
  return byId > 0 ? byId : pos.quantity;
}

/** The ids a position's orders carry (see the header). `prefix` = the engine's client-id prefix. */
export function positionIds(pos: Pick<PositionRow, "symbol" | "entryCandleOpenTime">, prefix: string, intervalMs: number) {
  // The engine also owns ids with the legacy "te-" prefix (engine isOurs), e.g. a position opened before
  // its per-engine prefix existed.
  const prefixes = [...new Set([prefix, LEGACY_PREFIX])];
  const entryIds = prefixes.map((p) => `${p}${pos.symbol}-${(pos.entryCandleOpenTime - intervalMs).toString(36)}-E`);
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
  /** The position's verified entry quantity (the filled entry order); the fills must add up to it. */
  entryQty: number;
  /** Local time the next position on the symbol was stamped (Infinity when none). */
  nextEntryTime?: number;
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
  /** Commissions of every fill of the position (entry, reductions, exit). */
  fees: number;
  /** Funding received (+) or paid (-) between the entry and the exit; null when unknown. */
  funding: number | null;
  /** realized - fees + funding; null unless flat, unambiguous and funding is known. */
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
  // End of this position's fills: the first fill tagged with another position's id after our start
  // (exchange clock, exact); else the next position's local stamp, where an unattributed fill within the
  // clock skew of it cannot be placed (review 9d53654 #2: a fixed margin cut off a real exit).
  const own: TradeFill[] = [];
  if (start >= 0) {
    const afterStart = tagged.slice(start);
    const otherAt = afterStart.find((t) => t.o === "other")?.f.time ?? Infinity;
    const next = ctx.nextEntryTime ?? Infinity;
    for (const t of afterStart) {
      if (t.o === "other") continue;
      if (t.o === "own") { own.push(t.f); continue; }
      if (t.f.time >= otherAt) continue; // after another position's fill: not ours
      if (otherAt === Infinity && t.f.time >= next - FILL_SKEW_MS) {
        if (t.f.time < next + FILL_SKEW_MS) ambiguous ??= `unattributed fill at ${new Date(t.f.time).toISOString()} next to the following entry`;
        continue;
      }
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
  const flat = flatAt > 0 && same(entryQty, ctx.entryQty) && same(exitQty, ctx.entryQty);
  if (flatAt > 0 && !same(entryQty, ctx.entryQty)) ambiguous ??= `entry fills ${entryQty} vs verified entry ${ctx.entryQty}`;
  const exitTime = exits.length ? exits.at(-1)!.time : null;
  const realized = exits.reduce((a, f) => a + f.realizedPnl, 0);
  const fees = used.reduce((a, f) => a + f.commission, 0);
  const fund = funding === null || exitTime === null ? null
    : funding.filter((x) => x.time >= pos.entryTime && x.time <= exitTime).reduce((a, x) => a + x.amount, 0);
  return {
    fills: used, entryQty, exitQty, entryPrice: vwap(entries), exitPrice: vwap(exits), exitTime,
    flat, ambiguous, realized, fees, funding: fund,
    net: flat && ambiguous === null && fund !== null ? realized - fees + fund : null,
  };
}
