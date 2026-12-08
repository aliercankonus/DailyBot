// R3 addendum (2026-12-08): trade-count / outcome change when the closes the strategy decides on are off by
// 0.04% (threshold fixed in advance, not tuned). The standard backtester runs on candles whose close is moved
// by +0.04%, -0.04%, or a deterministic pseudo-random sign per candle (hash of openTime), clamped to the
// candle's high/low. Open/high/low/volume and every cost are unchanged. This is harsher than live: here every
// historical close stays wrong for all later decisions, live only the latest close of one read can be.
// Usage: npx tsx research/final_candle/r3full.mts --data DIR --out FILE
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runBacktest, type BacktestResult, type BacktestTrade } from "../../src/backtest/engine.js";
import { computeMetrics } from "../../src/backtest/metrics.js";
import type { Candle } from "../../src/core/types.js";
import { loadRun, OOS, RUNS } from "./common.mts";

const { values } = parseArgs({ options: { data: { type: "string" }, out: { type: "string" } } });
if (!values.data || !values.out) throw new Error("usage: --data DIR --out FILE");
const SHIFT = 0.0004;
const sign = (t: number) => { let x = (t / 3_600_000) | 0; x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x ^= x >>> 16; return x & 1 ? 1 : -1; };
const MODES: Record<string, (c: Candle) => number> = { plus: () => 1, minus: () => -1, mixed: (c) => sign(c.openTime) };

const key = (t: BacktestTrade) => `${t.symbol}|${t.entryTime}|${t.side}`;
const m = (r: BacktestResult, init: number) => { const x = computeMetrics(r, init); return { trades: x.trades, pf: x.profitFactor, expR: x.expectancyR, win: x.winRate, maxDD: x.maxDrawdownPct }; };
const out: Record<string, unknown> = { shift: SHIFT };
for (const [bot, name] of RUNS) {
  const { entry, data, cfg } = await loadRun(values.data, name);
  const base = runBacktest(entry.create(), data, cfg);
  const baseOos = runBacktest(entry.create(), data, { ...cfg, tradeFromMs: OOS });
  const bk = new Set(base.trades.map(key));
  const res: Record<string, unknown> = { baseline: { full: m(base, cfg.initialEquity), oos: m(baseOos, cfg.initialEquity) } };
  for (const [mode, f] of Object.entries(MODES)) {
    const d: Record<string, Candle[]> = {};
    for (const [s, cs] of Object.entries(data)) d[s] = cs.map((c) => ({ ...c, close: Math.min(c.high, Math.max(c.low, c.close * (1 + f(c) * SHIFT))) }));
    const r = runBacktest(entry.create(), d, cfg);
    const ro = runBacktest(entry.create(), d, { ...cfg, tradeFromMs: OOS });
    const rk = new Set(r.trades.map(key));
    res[mode] = {
      full: m(r, cfg.initialEquity), oos: m(ro, cfg.initialEquity),
      tradesOnlyInBaseline: [...bk].filter((k) => !rk.has(k)).length, tradesOnlyInShifted: [...rk].filter((k) => !bk.has(k)).length,
    };
  }
  out[bot] = res;
  console.log(bot, JSON.stringify(res));
}
writeFileSync(values.out, JSON.stringify(out, null, 1));
