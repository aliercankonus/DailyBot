// Review f37a80f P1 #1 / #2: a partly filled strategy exit and a risk reduction that falls short are
// finished on the following ticks (stored obligation), and the engine is not "healthy" meanwhile.
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryRepo } from "../src/db/repo.js";
import { Engine, type EngineConfig, type Obligation } from "../src/engine/engine.js";
import { createTrendBreakout } from "../src/strategy/trendBreakout.js";
import type { Strategy } from "../src/strategy/types.js";
import { candlesFromCloses, FakeExchange, H4, uptrend } from "./helpers.js";

const cfg: EngineConfig = {
  symbols: ["BTCUSDT"], interval: "4h", intervalMs: H4, riskPerTrade: 0.01, maxLeverage: 3,
  maxOpenPositions: 3, dailyLossLimit: 0.03, maxDrawdown: 0.15, maxCandleDelayMs: 15 * 60_000,
  roundTripCostPct: 0.002,
};
const base = createTrendBreakout();
const allCandles = candlesFromCloses(uptrend());
const signalIdx = (() => {
  for (let i = base.warmup; i <= allCandles.length; i++) if (base.evaluate("BTCUSDT", allCandles.slice(0, i))) return i - 1;
  throw new Error("fixture never signals");
})();

let ex: FakeExchange, repo: MemoryRepo, engine: Engine;
let exitOn: number | null; // the strategy exits only on this candle (like A's time stop)
const strategy: Strategy = { ...base, shouldExit: (_p, c) => c.at(-1)!.openTime === exitOn };
function at(i: number) { ex.now = allCandles[i]!.closeTime + 60_000; ex.mark.BTCUSDT = allCandles[i]!.close; }

beforeEach(() => {
  ex = new FakeExchange();
  ex.candles.BTCUSDT = allCandles;
  repo = new MemoryRepo();
  exitOn = null;
  let n = 0;
  engine = new Engine({ exchange: ex, repo, strategy, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => `pos${++n}`, sleep: async () => {} });
});

describe("partly filled strategy exit (P1 #1)", () => {
  it("closes the remainder on the next tick although the exit condition held only on that candle", async () => {
    at(signalIdx);
    await engine.tick();
    const q = ex.positions.BTCUSDT!.quantity;
    exitOn = allCandles[signalIdx + 1]!.openTime;
    ex.reduceFills = [0.4];
    at(signalIdx + 1);
    const r1 = await engine.tick();
    expect(ex.positions.BTCUSDT!.quantity).toBeCloseTo(q * 0.6, 9);
    expect(r1.status).not.toBe("healthy");
    expect((await repo.getState<Obligation>("obligation:BTCUSDT"))?.kind).toBe("EXIT");

    ex.now += 60_000; // same candle, next tick: the strategy no longer says "exit"
    const r2 = await engine.tick();
    expect(ex.positions.BTCUSDT).toBeUndefined();
    expect(repo.positions[0]!.status).toBe("CLOSED");
    expect(await repo.getState("obligation:BTCUSDT")).toBeNull();
    expect(r2.status).toBe("healthy");
  });

  it("keeps retrying and blocks entries while the remainder does not fill", async () => {
    at(signalIdx);
    await engine.tick();
    exitOn = allCandles[signalIdx + 1]!.openTime;
    ex.reduceFills = [0.4, 0, 0];
    at(signalIdx + 1);
    await engine.tick();
    ex.now += 60_000;
    const r = await engine.tick();
    expect(r.status).not.toBe("healthy");
    expect(r.problems.join(" ")).toMatch(/exit \(STRATEGY_EXIT\) pending/);
    expect(ex.positions.BTCUSDT).toBeDefined();
  });
});

describe("risk reduction that falls short (P1 #2)", () => {
  it("reduces again on the next tick until the planned risk is reached", async () => {
    at(signalIdx);
    ex.mark.BTCUSDT = allCandles[signalIdx]!.close * 1.03; // fill far above the expected price: risk well above plan
    ex.reduceFills = [0.1]; // first reduction mostly unfilled
    const r1 = await engine.tick();
    expect(r1.status).not.toBe("healthy");
    const ob = await repo.getState<Obligation>("obligation:BTCUSDT");
    expect(ob?.kind).toBe("REDUCE");
    const planned = ob!.kind === "REDUCE" ? ob!.plannedRisk : 0;
    const riskOf = () => { const p = repo.positions[0]!; return p.quantity * Math.abs(p.entryPrice - p.stop); };
    expect(riskOf()).toBeGreaterThan(planned * 1.25);

    ex.now += 60_000;
    const r2 = await engine.tick();
    expect(riskOf()).toBeLessThanOrEqual(planned * 1.25 + 1e-9);
    expect(ex.positions.BTCUSDT!.quantity).toBeCloseTo(repo.positions[0]!.quantity, 12);
    expect(await repo.getState("obligation:BTCUSDT")).toBeNull();
    expect(r2.status).toBe("healthy");
  });
});
