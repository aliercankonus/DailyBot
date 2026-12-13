// Raw exchange evidence of a booked trade (the engine's PNL_FILLS / PNL_AMBIGUOUS event data) as report
// lines, with the chain the owner asked to see verified at the first new stop close (2026-12-02):
// algo stop -> actualOrderId -> exit fill -> clientAlgoId -> position -> net PnL, and the entry/exit
// quantities, commissions and funding attached to the same position.

interface EvFill { time: number; tradeId: string | null; orderId: string | null; clientOrderId: string | null; algoId: string | null; side: string; qty: number; price: number; realizedPnl: number; commission: number; commissionAsset?: string | null; commissionAmount?: number | null }
export interface TradeEvidence {
  position: string; symbol: string; side: string; verifiedEntryQty: number | null; entryQtySource: string;
  stop: { id: string; clientId: string | null; status: string; triggeredOrderId: string | null } | null;
  ambiguous: string | null; flat: boolean; net: number | null; realized: number; fees: number; funding: number | null;
  /** Commissions in other assets (BNB), per asset; absent in evidence written before 2026-12-03. */
  feesOther?: Record<string, number>;
  fills: EvFill[]; fundingRows: { id: string | null; time: number; amount: number }[] | null; calcVersion: string;
}

const iso = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");
const QTY_EPS = 1e-9;

/**
 * Checks every link of the chain; each failed link is named (no silent pass). The engine runs this before
 * booking: any issue keeps the PnL pending (PNL_AMBIGUOUS). `requireTradeIds`: the exchange reports trade
 * ids (Binance), so a fill without one is a missing link; the paper exchange has none.
 */
export function evidenceChecks(e: TradeEvidence, o: { requireTradeIds?: boolean } = {}): string[] {
  const requireTradeIds = o.requireTradeIds ?? true;
  const issues: string[] = [];
  const opening = e.side === "LONG" ? "BUY" : "SELL";
  const entries = e.fills.filter((f) => f.side === opening), exits = e.fills.filter((f) => f.side !== opening);
  const q = (fs: EvFill[]) => fs.reduce((a, f) => a + f.qty, 0);
  if (e.verifiedEntryQty === null) issues.push("entry quantity not verified");
  else {
    if (Math.abs(q(entries) - e.verifiedEntryQty) > QTY_EPS) issues.push(`entry fills ${q(entries)} vs verified entry ${e.verifiedEntryQty}`);
    if (Math.abs(q(exits) - e.verifiedEntryQty) > QTY_EPS) issues.push(`exit fills ${q(exits)} vs entry ${e.verifiedEntryQty}`);
  }
  for (const f of e.fills) {
    if (requireTradeIds && !f.tradeId) issues.push(`fill at ${iso(f.time)} has no exchange trade id`);
    if (!f.clientOrderId) issues.push(`fill ${f.tradeId ?? iso(f.time)} has no client id (not tied to the position by id)`);
    // A commission in another asset (BNB) is accounted in that asset (owner 2026-12-03): its amount must
    // be known, must not also be in the USDT commission, and the per-asset totals must add up.
    if (f.commissionAsset && f.commissionAsset !== "USDT") {
      if (typeof f.commissionAmount !== "number" || !Number.isFinite(f.commissionAmount)) issues.push(`fill ${f.tradeId ?? iso(f.time)} commission in ${f.commissionAsset} without an amount`);
      if (f.commission !== 0) issues.push(`fill ${f.tradeId ?? iso(f.time)} commission in ${f.commissionAsset} also counted in USDT`);
    }
  }
  const other: Record<string, number> = {};
  for (const f of e.fills) if (f.commissionAsset && f.commissionAsset !== "USDT") other[f.commissionAsset] = (other[f.commissionAsset] ?? 0) + (f.commissionAmount ?? NaN);
  const booked = e.feesOther ?? {};
  for (const a of new Set([...Object.keys(other), ...Object.keys(booked)])) {
    if (!(Math.abs((other[a] ?? 0) - (booked[a] ?? 0)) <= 1e-12)) issues.push(`${a} commissions do not add up to the ${a} fee total`);
  }
  // An exit fill produced by an algo stop needs that stop's exchange record, triggered into exactly this order.
  for (const f of exits.filter((x) => x.algoId)) {
    if (!e.stop) issues.push(`exit fill ${f.tradeId ?? iso(f.time)} came from algo stop ${f.algoId} but the stop's exchange record is missing`);
    else if (e.stop.id !== f.algoId) issues.push(`exit fill ${f.tradeId ?? iso(f.time)} algo stop ${f.algoId} is not the position's stop ${e.stop.id}`);
    else if (e.stop.triggeredOrderId !== f.orderId) issues.push(`exit fill ${f.tradeId ?? iso(f.time)} order ${f.orderId} is not the stop's actualOrderId ${e.stop.triggeredOrderId ?? "none"}`);
  }
  if (e.stop?.triggeredOrderId) {
    const byStop = exits.filter((f) => f.orderId === e.stop!.triggeredOrderId);
    if (!byStop.length) issues.push(`stop ${e.stop.id} actualOrderId ${e.stop.triggeredOrderId} has no exit fill`);
    for (const f of byStop) {
      if (f.algoId !== e.stop.id) issues.push(`exit fill ${f.tradeId} algoId ${f.algoId ?? "none"} vs stop ${e.stop.id}`);
      if (e.stop.clientId && f.clientOrderId !== e.stop.clientId) issues.push(`exit fill ${f.tradeId} client id ${f.clientOrderId ?? "none"} vs clientAlgoId ${e.stop.clientId}`);
    }
  }
  if (e.fundingRows === null) issues.push("funding not read");
  else if (e.funding !== null && Math.abs(e.fundingRows.reduce((a, r) => a + r.amount, 0) - e.funding) > 1e-9) issues.push("funding rows do not add up to the funding total");
  const fees = e.fills.reduce((a, f) => a + f.commission, 0);
  if (Math.abs(fees - e.fees) > 1e-9) issues.push("commissions do not add up to the fee total");
  if (e.net !== null && e.funding !== null && Math.abs(e.realized - e.fees + e.funding - e.net) > 1e-9) issues.push("net != realized - fees + funding");
  if (e.ambiguous) issues.push(`ambiguous: ${e.ambiguous}`);
  if (e.fills.length && e.net === null && !e.ambiguous && e.flat) issues.push("net not computed");
  // Owner 2026-12-13: an exit tied to the stop whose stop -> exit link is not proven keeps the PnL pending
  // (PENDING_RECONCILIATION). Accounting only: execution (orders, closes) is never blocked by this.
  issues.push(...stopLinkFindings(e));
  // Fail closed (security review e247eef): on an exchange with trade ids (Binance), an exit that looks like
  // a stop's (an algoId, or our stop client id "-S...") but is not tied to the stop record read (record
  // missing, unreadable or another stop) is unproven too. Paper has no algo stops and no trade ids.
  if (requireTradeIds) {
    const s = e.stop;
    for (const f of exits) {
      const stopLike = !!f.algoId || /-S[0-9a-z]*$/.test(f.clientOrderId ?? "");
      const tied = !!s && (f.algoId === s.id || (s.clientId !== null && f.clientOrderId === s.clientId) || (s.triggeredOrderId !== null && f.orderId === s.triggeredOrderId));
      if (stopLike && !tied) issues.push(`STOP_LINK_UNPROVEN: exit fill ${f.tradeId ?? iso(f.time)} client id ${f.clientOrderId ?? "none"} algoId ${f.algoId ?? "none"} looks like a stop exit but ${s ? `is not tied to stop ${s.id}` : "no stop record was read"}`);
    }
  }
  return issues;
}

/**
 * Report-only (never gates booking, so PnL numbers and trading are unchanged): is the stop link proven?
 * Every exit fill tied to the position's algo stop (same algoId, same clientAlgoId or same actualOrderId)
 * needs: stop status FINISHED/TRIGGERED, a known clientAlgoId equal to the fill's client id, and an
 * actualOrderId equal to the fill's orderId. Anything else is STOP_LINK_UNPROVEN (fail closed).
 */
export function stopLinkFindings(e: TradeEvidence): string[] {
  const s = e.stop;
  if (!s) return [];
  const opening = e.side === "LONG" ? "BUY" : "SELL";
  const out: string[] = [];
  for (const f of e.fills.filter((x) => x.side !== opening)) {
    const tied = f.algoId === s.id || (s.clientId !== null && f.clientOrderId === s.clientId) || (s.triggeredOrderId !== null && f.orderId === s.triggeredOrderId);
    if (!tied) continue;
    const why: string[] = [];
    if (s.status !== "FINISHED" && s.status !== "TRIGGERED") why.push(`stop status ${s.status}`);
    if (!s.triggeredOrderId) why.push("stop has no actualOrderId");
    else if (s.triggeredOrderId !== f.orderId) why.push(`stop actualOrderId ${s.triggeredOrderId} != exit orderId ${f.orderId ?? "none"}`);
    if (!s.clientId) why.push("stop clientAlgoId missing");
    else if (f.clientOrderId !== s.clientId) why.push(`exit client id ${f.clientOrderId ?? "none"} != clientAlgoId ${s.clientId}`);
    if (why.length) out.push(`STOP_LINK_UNPROVEN: stop ${s.id} clientAlgoId ${s.clientId ?? "none"} status ${s.status} actualOrderId ${s.triggeredOrderId ?? "none"} vs exit fill ${f.tradeId ?? iso(f.time)} orderId ${f.orderId ?? "none"} client id ${f.clientOrderId ?? "none"} (${why.join("; ")})`);
  }
  return out;
}

export function evidenceLines(e: TradeEvidence, exitReason: string | null): string[] {
  const n = (x: number | null, d = 8) => (x === null ? "pending" : String(Number(x.toFixed(d))));
  const out = [`trade ${e.position.slice(0, 8)} ${e.symbol} ${e.side} (${exitReason ?? "?"}): entry qty ${e.verifiedEntryQty ?? "?"} [${e.entryQtySource}] | realized ${n(e.realized)} - fees ${n(e.fees)} + funding ${n(e.funding)} = net ${n(e.net)} USDT${Object.keys(e.feesOther ?? {}).length ? ` | other-asset fees (not in the USDT net): ${Object.entries(e.feesOther!).map(([a, v]) => `${n(v, 12)} ${a}`).join(", ")}` : ""} | ${e.calcVersion}`];
  out.push(e.stop
    ? `  stop: algoId ${e.stop.id} clientAlgoId ${e.stop.clientId ?? "?"} status ${e.stop.status} actualOrderId ${e.stop.triggeredOrderId ?? "none (not triggered)"}`
    : "  stop: no stop record");
  for (const f of e.fills) {
    out.push(`  fill ${iso(f.time)} tradeId ${f.tradeId ?? "?"} orderId ${f.orderId ?? "?"} clientId ${f.clientOrderId ?? "?"}${f.algoId ? ` algoId ${f.algoId}` : ""} ${f.side} ${f.qty} @ ${f.price} realized ${f.realizedPnl} commission ${f.commissionAsset && f.commissionAsset !== "USDT" ? `${f.commissionAmount ?? "?"} ${f.commissionAsset}` : `${f.commission}${f.commissionAsset ? ` ${f.commissionAsset}` : ""}`}`);
  }
  for (const r of e.fundingRows ?? []) out.push(`  funding ${iso(r.time)} tranId ${r.id ?? "?"} ${r.amount}`);
  if (e.fundingRows && !e.fundingRows.length) out.push("  funding: no settlement while the position was open");
  const issues = evidenceChecks(e);
  out.push(issues.length ? `  PENDING_RECONCILIATION (PnL not final): ${issues.join("; ")}` : `  chain verified: ${e.stop?.triggeredOrderId ? "algo stop -> actualOrderId -> exit fill -> clientAlgoId -> position" : "entry/exit order ids -> fills -> position"}, quantities, commissions and funding add up to the net`);
  return out;
}
