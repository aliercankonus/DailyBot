// A/GC/TS backtests on BTC+ETH with real funding (current repo code): trades + equity curves.
import { writeFileSync } from "node:fs";
import { runBacktest, DEFAULT_BACKTEST } from "/home/user/DailyBot/src/backtest/engine.ts";
import { getStrategy } from "/home/user/DailyBot/src/strategy/registry.ts";
import { loadCsv } from "/home/user/DailyBot/src/data/klines.ts";
import { loadFundingCsv, attachFunding } from "/home/user/DailyBot/src/data/funding.ts";
const DIR = "/tmp/claude-0/-home-user-DailyBot/7db34d0b-85c0-55ad-8a92-ef983a4d5f7c/scratchpad/bt";
const out: Record<string, unknown> = {};
for (const [bot, name] of [["A", "trendlvfcd+timestop+befee"], ["GC", "gcross1h+be2"], ["TS", "tsmom4h"]]) {
  const entry = getStrategy(name); const strat = entry.create();
  const data: Record<string, any> = {}, fundingRates: Record<string, any> = {};
  for (const s of ["BTCUSDT", "ETHUSDT"]) {
    let c = await loadCsv(`${DIR}/${s}-${strat.interval}.csv`);
    fundingRates[s] = await loadFundingCsv(`${DIR}/${s}-funding.csv`);
    if (entry.needsFunding) c = attachFunding(c, fundingRates[s]);
    data[s] = c;
  }
  const r = runBacktest(strat, data, { ...DEFAULT_BACKTEST, riskPerTrade: entry.defaultRisk ?? 0.01, maxOpenPositions: entry.defaultMaxOpen ?? 2, fundingRates });
  out[bot] = { trades: r.trades.map((t) => ({ s: t.symbol, side: t.side, e: t.entryTime, x: t.exitTime, net: t.netPnl, r: t.r })), equity: r.equityCurve, final: r.finalEquity, stats: r.fundingStats };
}
writeFileSync("/tmp/claude-0/-home-user-DailyBot/7db34d0b-85c0-55ad-8a92-ef983a4d5f7c/scratchpad/engines39.json", JSON.stringify(out));
console.log("ok");
