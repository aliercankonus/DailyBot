// R4 (2026-12-08): cost of deciding 60 s / 120 s after the close (final-candle rule) for A / GC / TS.
// The repo backtester is NOT changed. Baseline = the standard backtest (fills at the next candle's open).
// Delayed scenarios run the same backtester on the same candles with each candle's OPEN replaced by the
// 1m price at open + 60 s / + 120 s (the open of minute 1 / minute 2 of that hour), so entries AND strategy
// exits (both decided on a close, filled at the next open) are filled at the delayed price. Fees, slippage,
// funding, sizing, risk and leverage are identical in all scenarios. None of A/GC/TS reads `open`, so the
// signal candles do not change, but the trade path can: a delayed fill beyond the stop skips the entry, the
// break-even level and size follow the fill price, and a gapped stop fills at the (delayed) open. The few
// entries that differ are reported (signalCheck, slippage.unmatched).
// Known limitation: a stop that gaps at the candle open is priced at the delayed open in the delayed runs.
// Also counted (not in PnL): stop updates whose new level is crossed inside the first 60/120 s of the next
// candle while the old stop is not (live, the old stop is still on the exchange then).
// Usage: npx tsx research/final_candle/r4.mts --data DIR --out FILE
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runBacktest, DEFAULT_BACKTEST, type BacktestResult, type BacktestTrade } from "../../src/backtest/engine.js";
import { computeMetrics, equityMetrics } from "../../src/backtest/metrics.js";
import { getStrategy } from "../../src/strategy/registry.js";
import type { Candle } from "../../src/core/types.js";
import { STRATEGY_WINDOW } from "../../src/strategy/types.js";
import { head1m, loadRun, OOS, RUNS, SYMS, type Bar } from "./common.mts";

const { values } = parseArgs({ options: { data: { type: "string" }, out: { type: "string" } } });
if (!values.data || !values.out) throw new Error("usage: --data DIR --out FILE");
const DIR = values.data;
const HEAD = new Map(SYMS.map((s) => [s, head1m(DIR, s)] as const));

const stats = { missing1m: 0, clamped: 0, candles: 0 };
function delayed(sym: string, candles: Candle[], delayMs: number): Candle[] {
  const h = HEAD.get(sym)!;
  return candles.map((c) => {
    stats.candles++;
    const b = h.get(c.openTime + delayMs);
    if (!b) { stats.missing1m++; return c; }
    let open = b.open;
    if (open > c.high || open < c.low) { stats.clamped++; open = Math.min(c.high, Math.max(c.low, open)); }
    return { ...c, open };
  });
}

function metrics(r: BacktestResult, init: number) {
  const m = computeMetrics(r, init), e = equityMetrics(r.equityCurve);
  return {
    trades: m.trades, winRate: m.winRate, profitFactor: m.profitFactor, expectancyR: m.expectancyR,
    sharpe: e.sharpe, maxDrawdownPct: m.maxDrawdownPct, netReturnPct: m.netReturnPct, longs: m.longs, shorts: m.shorts,
  };
}
const key = (t: BacktestTrade) => `${t.symbol}|${t.entryTime}`;
/** Adverse price difference of the delayed fill vs the baseline fill, in bps of the baseline price (+ = worse). */
function slippage(base: BacktestTrade[], del: BacktestTrade[]) {
  const b = new Map(base.map((t) => [key(t), t]));
  const entry: number[] = [], exit: number[] = [], rDiff: number[] = [];
  let matched = 0, unmatched = 0;
  for (const t of del) {
    const o = b.get(key(t));
    if (!o) { unmatched++; continue; }
    matched++;
    const dir = t.side === "LONG" ? 1 : -1;
    entry.push(dir * (t.entryPrice - o.entryPrice) / o.entryPrice * 1e4);
    if (t.exitReason === "SIGNAL" && o.exitReason === "SIGNAL" && t.exitTime === o.exitTime) exit.push(-dir * (t.exitPrice - o.exitPrice) / o.exitPrice * 1e4);
    rDiff.push(t.r - o.r);
  }
  const avg = (x: number[]) => (x.length ? x.reduce((a, v) => a + v, 0) / x.length : 0);
  const med = (x: number[]) => { if (!x.length) return 0; const s = [...x].sort((a, v) => a - v); return s[Math.floor(s.length / 2)]!; };
  return {
    matched, unmatched, entryBpsAvg: avg(entry), entryBpsMedian: med(entry), signalExits: exit.length, exitBpsAvg: avg(exit),
    rPerTradeAvg: avg(rDiff),
  };
}

/** Stop updates crossed in the first `delayMs` of the next candle while the previous stop was not. */
function stopDelayEvents(strategyName: string, data: Record<string, Candle[]>, trades: BacktestTrade[], delayMs: number) {
  const strat = getStrategy(strategyName).create();
  let updates = 0, events = 0;
  for (const t of trades) {
    const cs = data[t.symbol]!;
    const idx = cs.findIndex((c) => c.openTime === t.entryTime);
    if (idx < 0) continue;
    let stop = t.initialStop;
    for (let i = idx; i < cs.length - 1 && cs[i]!.openTime < t.exitTime; i++) {
      const hist = cs.slice(Math.max(0, i + 1 - (strat.window ?? STRATEGY_WINDOW)), i + 1);
      const view = { side: t.side, entryPrice: t.entryPrice, stop, initialStop: t.initialStop, entryCandleOpenTime: t.entryTime };
      if (strat.shouldExit?.(view, hist)) break;
      const next = strat.updateStop(view, hist);
      if (next !== stop) {
        updates++;
        const nOpen = cs[i + 1]!.openTime;
        const bars = [0, 60_000].filter((m) => m < delayMs).map((m) => HEAD.get(t.symbol)!.get(nOpen + m)).filter((b): b is Bar => !!b);
        if (bars.length) {
          const lo = Math.min(...bars.map((b) => b.low)), hi = Math.max(...bars.map((b) => b.high));
          if (t.side === "LONG" ? lo <= next && lo > stop : hi >= next && hi < stop) events++;
        }
        stop = next;
      }
    }
  }
  return { stopUpdates: updates, crossedInDelayWindow: events };
}

const out: Record<string, unknown> = { oosFrom: "2025-01-01", data: "data.binance.vision to 2026-11-01", costs: { takerFee: DEFAULT_BACKTEST.takerFee, slippage: DEFAULT_BACKTEST.slippage } };
for (const [bot, name] of RUNS) {
  const { entry, interval, data: base, cfg } = await loadRun(DIR, name);
  const scen: Record<string, Record<string, Candle[]>> = {
    baseline: base,
    delay60: Object.fromEntries(SYMS.map((s) => [s, delayed(s, base[s]!, 60_000)])),
    delay120: Object.fromEntries(SYMS.map((s) => [s, delayed(s, base[s]!, 120_000)])),
  };
  const res: Record<string, unknown> = {};
  const runs: Record<string, { full: BacktestResult; oos: BacktestResult }> = {};
  for (const [sn, d] of Object.entries(scen)) {
    const full = runBacktest(entry.create(), d, cfg);
    const oos = runBacktest(entry.create(), d, { ...cfg, tradeFromMs: OOS });
    runs[sn] = { full, oos };
    const is = { ...full, trades: full.trades.filter((t) => t.entryTime < OOS) };
    res[sn] = {
      full: metrics(full, cfg.initialEquity), oos: metrics(oos, cfg.initialEquity),
      isTrades: { trades: is.trades.length, expectancyR: computeMetrics(is, cfg.initialEquity).expectancyR, profitFactor: computeMetrics(is, cfg.initialEquity).profitFactor },
    };
  }
  const sameEntries = (a: BacktestTrade[], b: BacktestTrade[]) => a.length === b.length && a.every((t, i) => key(t) === key(b[i]!) && t.side === b[i]!.side);
  res.signalCheck = { delay60SameEntries: sameEntries(runs.baseline!.full.trades, runs.delay60!.full.trades), delay120SameEntries: sameEntries(runs.baseline!.full.trades, runs.delay120!.full.trades) };
  res.slippage = { delay60: slippage(runs.baseline!.full.trades, runs.delay60!.full.trades), delay120: slippage(runs.baseline!.full.trades, runs.delay120!.full.trades) };
  res.stopUpdateDelay = { delay60: stopDelayEvents(name, base, runs.baseline!.full.trades, 60_000), delay120: stopDelayEvents(name, base, runs.baseline!.full.trades, 120_000) };
  out[bot] = { strategy: name, interval, ...res };
}
out.dataStats = stats;
writeFileSync(values.out, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
