// Wallet reconciliation from the exchange's own account ledger (Binance /fapi/v1/income), owner
// request 2026-12-02: wallet matching alone proves nothing when money moves in or out, so the change
// of the wallet is explained category by category:
//   Δwallet = realized PnL + funding - fees + deposits - withdrawals + other adjustments  (+ residual)
// and only the trade part (realized + funding - fees) is compared with the booked trade PnL.
import type { IncomeRow } from "../exchange/types.js";

/** Income types that move money between accounts (not trading results). */
export const TRANSFER_TYPES = new Set([
  "TRANSFER", "INTERNAL_TRANSFER", "CROSS_COLLATERAL_TRANSFER", "STRATEGY_UMFUTURES_TRANSFER", "COIN_SWAP_DEPOSIT", "COIN_SWAP_WITHDRAW",
]);

export interface WalletRecon {
  since: number;
  until: number;
  /** Asset the wallet is counted in. */
  asset: string;
  walletStart: number;
  walletEnd: number;
  walletChange: number;
  realized: number;
  funding: number;
  /** Commissions paid in `asset` (positive = paid). */
  fees: number;
  deposits: number;
  /** Positive number = money out. */
  withdrawals: number;
  /** Every other income type in `asset`, by type (insurance clear, rebates, bonuses, ...). */
  other: Record<string, number>;
  otherTotal: number;
  /** walletChange minus the sum of all categories: 0 when every wallet movement is explained. */
  residual: number;
  /** realized + funding - fees: what the booked trades must add up to. */
  tradeNet: number;
  /** Rows in other assets (e.g. BNB commission): not part of this wallet, listed so they are not lost. */
  otherAssets: Record<string, Record<string, number>>;
  rows: number;
}

export function reconcileWallet(rows: IncomeRow[], o: { since: number; until: number; walletStart: number; walletEnd: number; asset?: string }): WalletRecon {
  const asset = o.asset ?? "USDT";
  let realized = 0, funding = 0, fees = 0, deposits = 0, withdrawals = 0;
  const other: Record<string, number> = {};
  const otherAssets: Record<string, Record<string, number>> = {};
  for (const r of rows) {
    if (r.time < o.since || r.time > o.until) continue;
    if (r.asset !== asset) {
      const a = (otherAssets[r.asset] ??= {});
      a[r.type] = (a[r.type] ?? 0) + r.amount;
      continue;
    }
    if (r.type === "REALIZED_PNL") realized += r.amount;
    else if (r.type === "FUNDING_FEE") funding += r.amount;
    else if (r.type === "COMMISSION") fees -= r.amount;
    else if (TRANSFER_TYPES.has(r.type)) { if (r.amount >= 0) deposits += r.amount; else withdrawals -= r.amount; }
    else other[r.type] = (other[r.type] ?? 0) + r.amount;
  }
  const otherTotal = Object.values(other).reduce((a, b) => a + b, 0);
  const walletChange = o.walletEnd - o.walletStart;
  const explained = realized + funding - fees + deposits - withdrawals + otherTotal;
  return {
    since: o.since, until: o.until, asset, walletStart: o.walletStart, walletEnd: o.walletEnd, walletChange,
    realized, funding, fees, deposits, withdrawals, other, otherTotal,
    residual: walletChange - explained, tradeNet: realized + funding - fees, otherAssets, rows: rows.length,
  };
}

/** A booked fill as recorded in the engine's PNL evidence. */
export interface BookedFill { position: string; tradeId: string | null; commission: number; commissionAsset?: string | null; realizedPnl: number }
export interface BookedFunding { position: string; id: string | null; amount: number }

export interface IncomeCoverage {
  /** Booked fills whose commission and realized PnL rows were found with the same amounts. */
  matched: number;
  fills: number;
  /** Booked items without their ledger row (or without an id to look for). */
  missing: string[];
  /** Booked items whose ledger row has a different amount. */
  mismatched: string[];
  /** Ledger trade/funding rows that belong to no booked trade (manual trade, open position, missed booking). */
  unattributed: string[];
}

const TOL = 1e-8;
/**
 * Matches the ledger one by one against the booked trades (owner 2026-12-02: partial data must never
 * produce a match): every booked fill needs its COMMISSION and REALIZED_PNL rows (by trade id, same
 * amounts), every booked funding settlement its FUNDING_FEE row (by tranId), and every trade/funding
 * row of the ledger must belong to a booked trade.
 */
export function incomeCoverage(rows: IncomeRow[], fills: BookedFill[], funding: BookedFunding[]): IncomeCoverage {
  const byTrade = new Map<string, IncomeRow[]>();
  for (const r of rows) if ((r.type === "COMMISSION" || r.type === "REALIZED_PNL") && r.tradeId) (byTrade.get(r.tradeId) ?? byTrade.set(r.tradeId, []).get(r.tradeId)!).push(r);
  const out: IncomeCoverage = { matched: 0, fills: fills.length, missing: [], mismatched: [], unattributed: [] };
  const known = new Set<string>();
  for (const f of fills) {
    if (!f.tradeId) { out.missing.push(`fill of ${f.position.slice(0, 8)} without a trade id`); continue; }
    known.add(f.tradeId);
    const rs = byTrade.get(f.tradeId) ?? [];
    const asset = f.commissionAsset ?? "USDT";
    const fee = -rs.filter((r) => r.type === "COMMISSION" && r.asset === asset).reduce((a, r) => a + r.amount, 0);
    const pnl = rs.filter((r) => r.type === "REALIZED_PNL").reduce((a, r) => a + r.amount, 0);
    const feeRow = rs.some((r) => r.type === "COMMISSION"), pnlRow = rs.some((r) => r.type === "REALIZED_PNL");
    let ok = true;
    if (f.commission !== 0 && !feeRow) { out.missing.push(`commission row of trade ${f.tradeId}`); ok = false; }
    else if (Math.abs(fee - f.commission) > TOL) { out.mismatched.push(`trade ${f.tradeId} commission ${f.commission} vs ledger ${fee}`); ok = false; }
    if (f.realizedPnl !== 0 && !pnlRow) { out.missing.push(`realized PnL row of trade ${f.tradeId}`); ok = false; }
    else if (Math.abs(pnl - f.realizedPnl) > TOL) { out.mismatched.push(`trade ${f.tradeId} realized ${f.realizedPnl} vs ledger ${pnl}`); ok = false; }
    if (ok) out.matched++;
  }
  for (const [id] of byTrade) if (!known.has(id)) out.unattributed.push(`ledger trade ${id}`);
  for (const r of rows) if ((r.type === "COMMISSION" || r.type === "REALIZED_PNL") && !r.tradeId) out.unattributed.push(`ledger ${r.type} ${r.amount} without a trade id`);
  const fundIds = new Set(funding.map((x) => x.id).filter((x): x is string => !!x));
  const ledgerFunding = new Map(rows.filter((r) => r.type === "FUNDING_FEE").map((r) => [r.tranId, r]));
  for (const x of funding) {
    if (!x.id) { out.missing.push(`funding of ${x.position.slice(0, 8)} without a tranId`); continue; }
    const r = ledgerFunding.get(x.id);
    if (!r) out.missing.push(`funding row ${x.id}`);
    else if (Math.abs(r.amount - x.amount) > TOL) out.mismatched.push(`funding ${x.id} ${x.amount} vs ledger ${r.amount}`);
  }
  for (const [id, r] of ledgerFunding) if (!fundIds.has(id)) out.unattributed.push(`ledger funding ${id} (${r.symbol} ${r.amount})`);
  return out;
}

export interface ReconContext {
  /** Corrected booked PnL of the trades closed in [since, until]. */
  bookedNet: number;
  /** Why the trade comparison cannot be made now (open/pending positions, position open at the start), else null. */
  notComparable: string | null;
  coverage: IncomeCoverage | null;
  /** The engine kept only part of the ledger rows: the one-by-one match is incomplete. */
  truncated: boolean;
}

/**
 * Report lines. The verdict is MATCH only when every check holds: no residual, no other-asset rows (a
 * BNB commission is not valued in USDT), every ledger row matched one by one, the ledger complete, the
 * trade comparison possible and equal. Anything else names what is missing (never a silent match).
 */
export function reconLines(w: WalletRecon, c: ReconContext): string[] {
  const f = (x: number) => (Math.abs(x) < 0.005 ? 0 : x).toFixed(2); // no "-0.00"
  const t = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace("T", " ");
  const others = Object.entries(w.other).map(([k, v]) => `${k} ${f(v)}`).join(", ");
  const assets = Object.entries(w.otherAssets).map(([a, m]) => `${a}: ${Object.entries(m).map(([k, v]) => `${k} ${v}`).join(", ")}`).join("; ");
  const residualOk = Math.abs(w.residual) < 0.01;
  const out = [
    `wallet reconciliation (exchange income ${t(w.since)} .. ${t(w.until)} UTC, ${w.rows} rows, ${w.asset}): wallet ${f(w.walletStart)} -> ${f(w.walletEnd)} (change ${f(w.walletChange)}) = realized ${f(w.realized)} + funding ${f(w.funding)} - fees ${f(w.fees)} + deposits ${f(w.deposits)} - withdrawals ${f(w.withdrawals)} + other ${f(w.otherTotal)}${others ? ` (${others})` : ""} | residual ${f(w.residual)}${residualOk ? "" : " | CHECK: unexplained wallet movement"}`,
  ];
  const problems: string[] = [];
  if (!residualOk) problems.push("unexplained wallet movement");
  if (assets) {
    out.push(`  income in other assets (not converted, not in the ${w.asset} sum; the trades they belong to stay pending): ${assets}`);
    problems.push(`fees/income in other assets not valued in ${w.asset}`);
  }
  if (c.truncated) problems.push("ledger rows truncated, one-by-one match incomplete");
  const cov = c.coverage;
  if (!cov) problems.push("no booked fill evidence to match the ledger against");
  else {
    const bad = [...cov.missing, ...cov.mismatched, ...cov.unattributed];
    out.push(`  ledger vs booked fills: ${cov.matched}/${cov.fills} fills matched by trade id (commission and realized PnL)${bad.length ? ` | CHECK: ${bad.slice(0, 8).join("; ")}${bad.length > 8 ? ` (+${bad.length - 8} more)` : ""}` : ", every ledger trade/funding row belongs to a booked trade"}`);
    if (bad.length) problems.push("ledger and booked fills differ");
  }
  const d = c.bookedNet - w.tradeNet;
  out.push(`  trades: booked net ${f(c.bookedNet)} vs exchange trade income (realized + funding - fees) ${f(w.tradeNet)} (difference ${f(d)})${c.notComparable ? ` | not comparable now (${c.notComparable})` : ""}`);
  if (c.notComparable) problems.push(c.notComparable);
  else if (Math.abs(d) >= 0.01) problems.push("booked net differs from the exchange trade income");
  out.push(`  verdict: ${problems.length ? `NOT MATCHED (${problems.join("; ")})` : "MATCH (every wallet movement explained, every ledger row matched to a booked trade)"}`);
  return out;
}
