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

/** One report line per reconciliation; `bookedNet` = corrected booked PnL of trades closed in [since, until]. */
export function reconLines(w: WalletRecon, booked: { net: number; comparable: boolean; why: string | null }): string[] {
  const f = (x: number) => x.toFixed(2);
  const t = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace("T", " ");
  const others = Object.entries(w.other).map(([k, v]) => `${k} ${f(v)}`).join(", ");
  const assets = Object.entries(w.otherAssets).map(([a, m]) => `${a}: ${Object.entries(m).map(([k, v]) => `${k} ${v}`).join(", ")}`).join("; ");
  const ok = Math.abs(w.residual) < 0.01;
  const out = [
    `wallet reconciliation (exchange income ${t(w.since)} .. ${t(w.until)} UTC, ${w.rows} rows, ${w.asset}): wallet ${f(w.walletStart)} -> ${f(w.walletEnd)} (change ${f(w.walletChange)}) = realized ${f(w.realized)} + funding ${f(w.funding)} - fees ${f(w.fees)} + deposits ${f(w.deposits)} - withdrawals ${f(w.withdrawals)} + other ${f(w.otherTotal)}${others ? ` (${others})` : ""} | residual ${f(w.residual)} | ${ok ? "every movement explained" : "CHECK: unexplained wallet movement"}`,
  ];
  if (assets) out.push(`  income in other assets (not in the ${w.asset} wallet, check fee settings): ${assets}`);
  const d = booked.net - w.tradeNet;
  out.push(`  trades: booked net ${f(booked.net)} vs exchange trade income (realized + funding - fees) ${f(w.tradeNet)} (difference ${f(d)})${booked.comparable ? (Math.abs(d) < 0.01 ? " | matches" : " | CHECK: does not match") : ` | not comparable now (${booked.why})`}`);
  return out;
}
