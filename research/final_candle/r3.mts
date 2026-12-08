// R3 (2026-12-08): fragility of A / GC / TS decisions to a provisional close.
// For every closed candle, the close of THAT candle alone is moved by -0.04% and +0.04% (clamped inside the
// candle's final high/low, as a provisional close always is), earlier candles stay final, and the decision the
// old engine would have made on that provisional candle is compared with the decision on the final candle.
// The position state comes from the standard baseline backtest (flat -> entry decision; in position ->
// strategy exit and stop update with the baseline's stop). The threshold 0.04% is fixed in advance
// (FINAL_CANDLE_FIX_PLAN.md R3, owner 2026-12-08: not tuned on results). Report only; nothing is changed.
// Usage: npx tsx research/final_candle/r3.mts --data DIR --out FILE
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runBacktest, type BacktestTrade } from "../../src/backtest/engine.js";
import type { Candle } from "../../src/core/types.js";
import { STRATEGY_WINDOW } from "../../src/strategy/types.js";
import { loadRun, OOS, RUNS, SYMS } from "./common.mts";

const { values } = parseArgs({ options: { data: { type: "string" }, out: { type: "string" } } });
if (!values.data || !values.out) throw new Error("usage: --data DIR --out FILE");
const DIR = values.data;
const SHIFT = 0.0004;

type Count = Record<string, number>;
const inc = (c: Count, k: string) => { c[k] = (c[k] ?? 0) + 1; };

const out: Record<string, unknown> = { shift: SHIFT, method: "single-candle close perturbation, baseline position state" };
for (const [bot, name] of RUNS) {
  const { entry, data, cfg } = await loadRun(DIR, name);
  const strat = entry.create();
  const base = runBacktest(entry.create(), data, cfg);
  const W = strat.window ?? STRATEGY_WINDOW;
  const res: Record<string, Record<string, unknown>> = {};
  for (const period of ["full", "oos"] as const) {
    const entryC: Count = {}, exitC: Count = {}, stopC: Count = {};
    let flat = 0, inPos = 0, signals = 0, clamped = 0, stopUpdates = 0;
    const stopDiffR: number[] = [];
    const examples: string[] = [];
    for (const s of SYMS) {
      const cs = data[s]!;
      // In-position candles with the baseline stop at each close.
      const posAt = new Map<number, { t: BacktestTrade; stop: number }>();
      for (const t of base.trades.filter((x) => x.symbol === s)) {
        const idx = cs.findIndex((c) => c.openTime === t.entryTime);
        let stop = t.initialStop;
        for (let i = idx; i >= 0 && i < cs.length - 1 && cs[i]!.openTime < t.exitTime; i++) {
          posAt.set(i, { t, stop });
          const hist = cs.slice(Math.max(0, i + 1 - W), i + 1);
          const view = { side: t.side, entryPrice: t.entryPrice, stop, initialStop: t.initialStop, entryCandleOpenTime: t.entryTime };
          if (strat.shouldExit?.(view, hist)) break;
          stop = strat.updateStop(view, hist);
        }
      }
      for (let i = strat.warmup; i < cs.length - 1; i++) {
        if (period === "oos" && cs[i]!.openTime < OOS) continue;
        const hist = cs.slice(Math.max(0, i + 1 - W), i + 1);
        const last = hist.at(-1)!;
        const variants = [-SHIFT, SHIFT].map((d) => {
          let close = last.close * (1 + d);
          if (close > last.high || close < last.low) { clamped++; close = Math.min(last.high, Math.max(last.low, close)); }
          return [...hist.slice(0, -1), { ...last, close } as Candle];
        });
        const p = posAt.get(i);
        if (!p) {
          flat++;
          const f = strat.evaluate(s, hist)?.side ?? null;
          if (f) signals++;
          const kinds = new Set(variants.map((v) => {
            const q = strat.evaluate(s, v)?.side ?? null;
            return q === f ? "same" : f === null ? "newSignal" : q === null ? "lostSignal" : "directionFlip";
          }));
          kinds.delete("same");
          for (const k of kinds) { inc(entryC, k); if (examples.length < 12) examples.push(`${s} ${new Date(last.openTime).toISOString()} entry ${f ?? "none"} -> ${k}`); }
          if (kinds.size) inc(entryC, "anyChange");
        } else {
          inPos++;
          const view = { side: p.t.side, entryPrice: p.t.entryPrice, stop: p.stop, initialStop: p.t.initialStop, entryCandleOpenTime: p.t.entryTime };
          const fx = !!strat.shouldExit?.(view, hist);
          const fs = fx ? null : strat.updateStop(view, hist);
          if (fs !== null && fs !== p.stop) stopUpdates++;
          const risk = Math.abs(p.t.entryPrice - p.t.initialStop);
          let exitChanged = false, stopChanged = false;
          for (const v of variants) {
            const vx = !!strat.shouldExit?.(view, v);
            if (vx !== fx) { exitChanged = true; continue; }
            if (!fx) {
              const vs = strat.updateStop(view, v);
              if (vs !== fs) { stopChanged = true; stopDiffR.push(Math.abs(vs - fs!) / risk); if (Math.abs(vs - p.t.entryPrice) < 1e-9 * p.t.entryPrice !== (Math.abs(fs! - p.t.entryPrice) < 1e-9 * p.t.entryPrice)) inc(stopC, "breakEvenChanged"); }
            }
          }
          if (exitChanged) { inc(exitC, fx ? "exitLost" : "exitAdded"); if (examples.length < 12) examples.push(`${s} ${new Date(last.openTime).toISOString()} exit ${fx} -> changed`); }
          if (stopChanged) inc(stopC, "stopLevelChanged");
        }
      }
    }
    const sorted = [...stopDiffR].sort((a, b) => a - b);
    res[period] = {
      flatCandles: flat, finalSignals: signals, entry: entryC,
      entryChangeRatePerFlatCandle: flat ? (entryC.anyChange ?? 0) / flat : 0,
      entryChangeRatePerSignal: signals ? ((entryC.lostSignal ?? 0) + (entryC.directionFlip ?? 0)) / signals : 0,
      inPositionCandles: inPos, exit: exitC, stop: stopC, stopUpdatesFinal: stopUpdates,
      stopChangeRatePerUpdate: stopUpdates ? (stopC.stopLevelChanged ?? 0) / stopUpdates : 0,
      stopDiffR: sorted.length ? { median: sorted[Math.floor(sorted.length / 2)], p90: sorted[Math.floor(sorted.length * 0.9)], max: sorted.at(-1) } : null,
      clampedVariants: clamped, examples,
    };
  }
  out[bot] = { strategy: name, baselineTrades: base.trades.length, ...res };
}
writeFileSync(values.out, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
