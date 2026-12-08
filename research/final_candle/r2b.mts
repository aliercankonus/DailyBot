// R2b (2026-12-08): provisional-close injection on the candles where A / GC / TS really acted.
// For every trade of the standard baseline backtest, the REAL live engine (src/engine/engine.ts, with the
// final-candle rule) runs over that trade's candles twice more next to a reference run, on the same clock:
//   reference R: every read returns the final candle (reads at +1 s, +61 s, +121 s after each close);
//   injected N-/N+: the read at +1 s returns a provisional version of the just-closed candle (close moved by
//   -0.1% / +0.1% inside its final high/low, trade count changed), later reads the final candle.
// 0.1% is about the largest close revision R0 observed (e.g. BTC 1h 2026-12-07 12:00: 46816.9 -> 46864.4).
// Pass: N- and N+ act exactly like R (same orders with the same client ids, same stop prices, same exits,
// same signal rows). Also measured: on how many of those closes the OLD rule (decide on the first read)
// would have decided differently, using the strategy itself on the provisional candle.
// Fills use the candle close as mark in all runs; the exchange stop triggers when the next candle's range
// crosses it (FakeExchange from test/helpers.ts). Research only; nothing in src/ is changed.
// Usage: npx tsx research/final_candle/r2b.mts --data DIR --out FILE [--max N trades per strategy]
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runBacktest } from "../../src/backtest/engine.js";
import type { Candle } from "../../src/core/types.js";
import { MemoryRepo } from "../../src/db/repo.js";
import { Engine, type EngineConfig } from "../../src/engine/engine.js";
import { STRATEGY_WINDOW, type Strategy } from "../../src/strategy/types.js";
import { FakeExchange, withKlineFields } from "../../test/helpers.ts";
import { loadRun, RUNS } from "./common.mts";

const { values } = parseArgs({ options: { data: { type: "string" }, out: { type: "string" }, max: { type: "string" } } });
if (!values.data || !values.out) throw new Error("usage: --data DIR --out FILE [--max N]");
const DIR = values.data;
const MAX = values.max ? Number(values.max) : Infinity;
const DELTA = 0.001;
const IV_MS: Record<string, number> = { "1h": 3_600_000, "4h": 14_400_000 };

function provisional(c: Candle, d: number): Candle {
  const close = Math.min(c.high, Math.max(c.low, c.close * (1 + d)));
  const w = withKlineFields(c);
  return { ...w, close, trades: (w.trades ?? 0) + 1 };
}

interface Run { ex: FakeExchange; repo: MemoryRepo; engine: Engine }
function mkRun(strategy: Strategy, cfg: EngineConfig, candles: Candle[], funding: { time: number; rate: number }[], inject: number | null): Run {
  const ex = new FakeExchange();
  const S = cfg.symbols[0]!;
  ex.candles[S] = candles;
  ex.funding[S] = funding;
  ex.balance = { equity: 10_000, available: 10_000 };
  const repo = new MemoryRepo();
  const real = ex.getClosedCandlesObserved.bind(ex);
  let first = new Set<number>();
  ex.getClosedCandlesObserved = async (s, i, l) => {
    const r = await real(s, i, l);
    const last = r.candles.at(-1);
    if (inject !== null && last && !first.has(last.openTime)) { first.add(last.openTime); r.candles[r.candles.length - 1] = provisional(last, inject); }
    return r;
  };
  let n = 0;
  const engine = new Engine({ exchange: ex, repo, strategy, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => `p${++n}`, sleep: async () => {} });
  return { ex, repo, engine };
}
/** Everything that must be identical between runs. */
// The emergency/strategy-exit close id ends in X|Y + now (base36): by design it differs when the decision
// happens one read later, so it is normalised here and the delay is counted separately (timeIdDiffs).
const norm = (x: string) => x.replace(/-([XY])[0-9a-z]+$/, "-$1<now>");
function trace(r: Run, raw = false) {
  return JSON.stringify({
    calls: raw ? r.ex.calls : r.ex.calls.map(norm),
    signals: r.repo.signals.map((s) => [s.candleOpenTime, s.side, s.accepted, s.gate]),
    positions: r.repo.positions.map((p) => [p.side, p.entryCandleOpenTime, p.initialStop, p.stop, p.status, p.exitReason, p.quantity]),
  });
}

const diffs: unknown[] = [];
const realLog = console.log;
console.log = () => {};
const out: Record<string, unknown> = { delta: DELTA, readsAfterClose: ["+1 s (provisional in N)", "+61 s", "+121 s"] };
for (const [bot, name] of RUNS) {
  const t0 = Date.now();
  const { entry, interval, data, cfg: bcfg } = await loadRun(DIR, name);
  const iv = IV_MS[interval]!;
  const base = runBacktest(entry.create(), data, bcfg);
  const trades = base.trades.slice(0, MAX);
  let timeIdDiffs = 0, closes = 0, mismatches = 0, entries = 0, exits = 0, stopOrders = 0, triggers = 0, oldWouldDiffer = 0, oldChecked = 0;
  const actionCloses = { entry: 0, strategyExit: 0, stopMove: 0 };
  const examples: string[] = [];
  for (const t of trades) {
    const S = t.symbol;
    const all = data[S]!;
    const ei = all.findIndex((c) => c.openTime === t.entryTime);
    const xi = all.findIndex((c) => c.openTime >= t.exitTime);
    const from = ei - 1, to = Math.min(all.length - 2, (xi < 0 ? all.length - 2 : xi) + 1);
    const candles = all.slice(Math.max(0, from - STRATEGY_WINDOW - 5), to + 2);
    const funding = (bcfg.fundingRates?.[S] ?? []).map((f) => ({ time: f.time, rate: f.rate }));
    const cfg: EngineConfig = {
      symbols: [S], interval, intervalMs: iv, riskPerTrade: entry.defaultRisk ?? 0.01, maxLeverage: 3, maxOpenPositions: 2,
      dailyLossLimit: 1, maxDrawdown: 1, maxCandleDelayMs: 15 * 60_000, roundTripCostPct: 0.002,
    };
    const runs = [null, -DELTA, DELTA].map((d) => mkRun(entry.create(), cfg, candles, funding, d));
    const strat = entry.create();
    for (let i = from; i <= to; i++) {
      const c = all[i]!;
      // The candle that just closed may have crossed the exchange stop (same rule for every run).
      for (const r of runs) {
        const st = r.ex.stops.find((s) => s.symbol === S);
        const pos = r.ex.positions[S];
        if (st && pos && (pos.side === "LONG" ? c.low <= st.stopPrice : c.high >= st.stopPrice)) {
          r.ex.now = c.closeTime; r.ex.triggerStop(S, st.stopPrice); if (r === runs[0]) triggers++;
        }
      }
      // Old rule on this close, from the reference run's state, with both provisional versions.
      const R = runs[0]!;
      const hist = all.slice(Math.max(0, i + 1 - STRATEGY_WINDOW), i + 1);
      const p = await R.repo.getOpenPosition(S);
      for (const d of [-DELTA, DELTA]) {
        const h2 = [...hist.slice(0, -1), provisional(hist.at(-1)!, d)];
        oldChecked++;
        if (!p) { if ((strat.evaluate(S, hist)?.side ?? null) !== (strat.evaluate(S, h2)?.side ?? null)) oldWouldDiffer++; }
        else {
          const view = { side: p.side, entryPrice: p.entryPrice, stop: p.stop, initialStop: p.initialStop, entryCandleOpenTime: p.entryCandleOpenTime };
          const fx = !!strat.shouldExit?.(view, hist), vx = !!strat.shouldExit?.(view, h2);
          if (fx !== vx || (!fx && strat.updateStop(view, hist) !== strat.updateStop(view, h2))) oldWouldDiffer++;
        }
      }
      const before = R.ex.calls.length;
      for (const s of [1, 61, 121]) {
        for (const r of runs) { r.ex.now = c.closeTime + 1 + s * 1000; r.ex.mark[S] = c.close; await r.engine.tick(); }
      }
      closes++;
      const added = R.ex.calls.slice(before);
      if (added.some((x) => x.startsWith("market") && x.includes(" open "))) actionCloses.entry++;
      if (R.repo.events.some((e) => e.kind === "STRATEGY_EXIT" && e.createdAt > c.closeTime)) actionCloses.strategyExit++;
      if (added.some((x) => x.startsWith("stop"))) actionCloses.stopMove++;
      if (!R.ex.positions[S] && !(await R.repo.getOpenPosition(S)) && i > ei + 1) break;
    }
    const tr = runs.map((r) => trace(r));
    const rawTr = runs.map((r) => trace(r, true));
    for (const k of [1, 2]) if (tr[k] === tr[0] && rawTr[k] !== rawTr[0]) timeIdDiffs++;
    for (const k of [1, 2]) if (tr[k] !== tr[0]) {
      mismatches++;
      if (examples.length < 5) examples.push(`${S} trade ${new Date(t.entryTime).toISOString()} N${k === 1 ? "-" : "+"} differs`);
      if (process.env.R2B_DUMP && diffs.length < 3) diffs.push({ trade: t.entryTime, k, ref: JSON.parse(tr[0]!), inj: JSON.parse(tr[k]!), refEvents: runs[0]!.repo.events.map((e) => [e.kind, e.createdAt, e.message]), injEvents: runs[k]!.repo.events.map((e) => [e.kind, e.createdAt, e.message]) });
    }
    const R = runs[0]!;
    entries += R.ex.calls.filter((x) => x.startsWith("market") && x.includes(" open ")).length;
    exits += R.repo.events.filter((e) => e.kind === "STRATEGY_EXIT").length;
    stopOrders += R.ex.calls.filter((x) => x.startsWith("stop")).length;
  }
  out[bot] = {
    strategy: name, interval, tradesSimulated: trades.length, baselineTrades: base.trades.length, closesProcessed: closes,
    referenceActions: { entries, strategyExits: exits, stopOrders, exchangeStopTriggers: triggers, closesWith: actionCloses },
    injectedRunsMismatchingReference: mismatches, examples,
    sameActionsOnlyCloseIdTimeDiffers: timeIdDiffs, injectedRunsCompared: trades.length * 2,
    oldRuleWouldDiffer: { closesChecked: oldChecked, differ: oldWouldDiffer },
    seconds: Math.round((Date.now() - t0) / 1000),
  };
  realLog(bot, JSON.stringify(out[bot]));
}
writeFileSync(values.out, JSON.stringify(out, null, 1));
if (process.env.R2B_DUMP) writeFileSync(process.env.R2B_DUMP, JSON.stringify(diffs, null, 1));
