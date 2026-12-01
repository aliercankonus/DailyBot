// Review f37a80f P1 #3: within one timestamp the backtest must not let an intrabar event on one symbol
// (a stop-out) change another symbol's fill at that same candle's open, and equity points are stamped
// at the candle close they include.
import { describe, expect, it } from "vitest";
import type { Candle } from "../src/core/types.js";
import { DEFAULT_BACKTEST, runBacktest } from "../src/backtest/engine.js";
import type { Strategy } from "../src/strategy/types.js";

const H = 3_600_000, T0 = Date.UTC(2024, 0, 1);
function series(n: number, px: (i: number) => [number, number, number, number]): Candle[] {
  return Array.from({ length: n }, (_, i) => {
    const [open, high, low, close] = px(i);
    return { openTime: T0 + i * H, closeTime: T0 + (i + 1) * H - 1, open, high, low, close, volume: 1 };
  });
}
// B: long entered at candle 2's open (signal on candle 1), stopped out inside candle 5 (low 80 < stop 95).
// A: signal on candle 4's close -> entry at candle 5's open, i.e. the same candle in which B is stopped.
const B = series(10, (i) => (i === 5 ? [100, 100, 80, 85] : [100, 101, 99, 100]));
const A = series(10, () => [50, 50.5, 49.5, 50]);
const strat: Strategy = {
  name: "order-test", interval: "1h", warmup: 1,
  evaluate: (symbol, c) => {
    const i = c.length - 1;
    if (symbol === "B" && c[i]!.openTime === T0 + 1 * H) return { side: "LONG", stop: 95, reason: "t" };
    if (symbol === "A" && c[i]!.openTime === T0 + 4 * H) return { side: "LONG", stop: 45, reason: "t" };
    return null;
  },
  updateStop: (p) => p.stop,
} as unknown as Strategy;

const cfg = { ...DEFAULT_BACKTEST, fundingPer8h: 0, initialEquity: 1000, riskPerTrade: 0.02 };

describe("backtest event order across symbols", () => {
  it("A's fill at candle 5's open does not depend on B's stop inside candle 5 (symbol order irrelevant)", () => {
    const ab = runBacktest(strat, { A, B }, cfg).trades;
    const ba = runBacktest(strat, { B, A }, cfg).trades;
    const qa = (t: typeof ab) => t.find((x) => x.symbol === "A")!.quantity;
    expect(qa(ab)).toBeCloseTo(qa(ba), 12);
  });

  it("with one position allowed, B's intrabar stop does not free the slot for A at the same open", () => {
    for (const data of [{ A, B }, { B, A }]) {
      const trades = runBacktest(strat, data, { ...cfg, maxOpenPositions: 1 }).trades;
      expect(trades.find((x) => x.symbol === "A")).toBeUndefined();
    }
  });

  it("stamps each equity point at the close of the candle whose close it includes", () => {
    const curve = runBacktest(strat, { A, B }, cfg).equityCurve;
    expect(curve[0]!.time).toBe(T0 + H);
    expect(curve[5]!.time).toBe(T0 + 6 * H); // includes candle 5 (B's stop-out)
  });

  it("keeps equity times strictly increasing and ends at the final equity (review 78a19c7 #3)", () => {
    const r = runBacktest(strat, { A, B }, cfg);
    for (let i = 1; i < r.equityCurve.length; i++) expect(r.equityCurve[i]!.time).toBeGreaterThan(r.equityCurve[i - 1]!.time);
    expect(r.equityCurve.at(-1)!.equity).toBeCloseTo(r.finalEquity, 9);
  });
});
