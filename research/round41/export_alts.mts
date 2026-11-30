import { writeFileSync } from "node:fs";
import { runBacktest, DEFAULT_BACKTEST } from "/home/user/DailyBot/src/backtest/engine.ts";
import { getStrategy } from "/home/user/DailyBot/src/strategy/registry.ts";
import { loadCsv } from "/home/user/DailyBot/src/data/klines.ts";
import { loadFundingCsv, attachFunding } from "/home/user/DailyBot/src/data/funding.ts";
const DIR = "/tmp/claude-0/-home-user-DailyBot/7db34d0b-85c0-55ad-8a92-ef983a4d5f7c/scratchpad/bt";
const ALTS = ["ADAUSDT", "AVAXUSDT", "BNBUSDT", "DOGEUSDT", "LINKUSDT", "LTCUSDT", "SOLUSDT", "XRPUSDT"];
const out: Record<string, unknown> = {};
for (const [maxOpen, fl, fee, slip] of [[4, "1x", 0.0005, 0.0005], [2, "1x", 0.0005, 0.0005], [4, "2x", 0.001, 0.001], [2, "2x", 0.001, 0.001]] as const) {
  const entry = getStrategy("trendlvfcd+timestop+befee"); const strat = entry.create();
  const data: Record<string, any> = {}, fundingRates: Record<string, any> = {};
  for (const s of ALTS) {
    fundingRates[s] = await loadFundingCsv(`${DIR}/${s}-funding.csv`);
    data[s] = attachFunding(await loadCsv(`${DIR}/${s}-4h.csv`), fundingRates[s]);
  }
  const r = runBacktest(strat, data, { ...DEFAULT_BACKTEST, takerFee: fee, slippage: slip, riskPerTrade: entry.defaultRisk ?? 0.01, maxOpenPositions: maxOpen, fundingRates });
  out[`D1_${maxOpen}_${fl}`] = { equity: r.equityCurve, trades: r.trades.length, final: r.finalEquity, stats: r.fundingStats };
}
writeFileSync("/tmp/claude-0/-home-user-DailyBot/7db34d0b-85c0-55ad-8a92-ef983a4d5f7c/scratchpad/alts41.json", JSON.stringify(out));
console.log(JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]: any) => [k, { trades: v.trades, final: v.final, stats: v.stats }]))));
