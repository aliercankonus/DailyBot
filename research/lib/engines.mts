// A/GC/TS (BTC+ETH) and A-on-alts backtests with the repo engine on a research data dir.
// Usage: npx tsx research/lib/engines.mts --data DIR --cost 1|2 --out FILE
// Funding: every real settlement; the settlement mark is approximated by the open of the 1h mark-price
// kline at the settlement hour (<SYM>-mark1h.csv), the candle open only where none exists.
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runBacktest, DEFAULT_BACKTEST } from "../../src/backtest/engine.js";
import { getStrategy } from "../../src/strategy/registry.js";
import { loadCsv } from "../../src/data/klines.js";
import { attachFunding } from "../../src/data/funding.js";
import type { FundingPoint } from "../../src/exchange/types.js";

const { values } = parseArgs({ options: { data: { type: "string" }, cost: { type: "string", default: "1" }, out: { type: "string" } } });
if (!values.data || !values.out) throw new Error("usage: --data DIR --cost 1|2 --out FILE");
const DIR = values.data, k = Number(values.cost);

function funding(sym: string): FundingPoint[] {
  const mark = new Map<number, number>();
  for (const l of readFileSync(`${DIR}/${sym}-mark1h.csv`, "utf8").trim().split("\n").slice(1)) {
    const [t, o] = l.split(","); mark.set(Number(t), Number(o));
  }
  return readFileSync(`${DIR}/${sym}-funding.csv`, "utf8").trim().split("\n").slice(1).map((l) => {
    const [t, r] = l.split(",").map(Number);
    const m = mark.get(Math.floor(t! / 3_600_000) * 3_600_000);
    return { time: t!, rate: r!, ...(m && m > 0 ? { markPrice: m } : {}) };
  });
}

const RUNS: [string, string, string[], number?][] = [
  ["A", "trendlvfcd+timestop+befee", ["BTCUSDT", "ETHUSDT"]],
  ["GC", "gcross1h+be2", ["BTCUSDT", "ETHUSDT"]],
  ["TS", "tsmom4h", ["BTCUSDT", "ETHUSDT"]],
];
const out: Record<string, unknown> = { cost: k };
for (const [bot, name, syms, maxOpen] of RUNS) {
  const entry = getStrategy(name); const strat = entry.create();
  const data: Record<string, any> = {}, fundingRates: Record<string, FundingPoint[]> = {};
  for (const s of syms) {
    fundingRates[s] = funding(s);
    let c = await loadCsv(`${DIR}/${s}-${strat.interval}.csv`);
    if (entry.needsFunding) c = attachFunding(c, fundingRates[s]!);
    data[s] = c;
  }
  const r = runBacktest(strat, data, {
    ...DEFAULT_BACKTEST, takerFee: DEFAULT_BACKTEST.takerFee * k, slippage: DEFAULT_BACKTEST.slippage * k,
    riskPerTrade: entry.defaultRisk ?? 0.01, maxOpenPositions: maxOpen ?? entry.defaultMaxOpen ?? 2, fundingRates,
  });
  out[bot] = {
    trades: r.trades.map((t) => ({ s: t.symbol, side: t.side, e: t.entryTime, x: t.exitTime, net: t.netPnl, r: t.r })),
    equity: r.equityCurve, final: r.finalEquity, fundingStats: r.fundingStats,
  };
}
writeFileSync(values.out, JSON.stringify(out));
console.log(JSON.stringify(Object.fromEntries(RUNS.map(([b]) => [b, { trades: (out[b] as any).trades.length, final: (out[b] as any).final }]))));
