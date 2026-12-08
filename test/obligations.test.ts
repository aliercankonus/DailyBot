// Review f37a80f P1 #1 / #2: a partly filled strategy exit and a risk reduction that falls short are
// finished on the following ticks (stored obligation), and the engine is not "healthy" meanwhile.
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryRepo } from "../src/db/repo.js";
import { Engine, type EngineConfig, type Obligation } from "../src/engine/engine.js";
import { createTrendBreakout } from "../src/strategy/trendBreakout.js";
import type { Strategy } from "../src/strategy/types.js";
import { candlesFromCloses, FakeExchange, H4, uptrend, primed } from "./helpers.js";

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
  engine = primed(new Engine({ exchange: ex, repo, strategy, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => `pos${++n}`, sleep: async () => {} }));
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
    const planned = repo.positions[0]!.plannedRisk!; // target stored with the position itself
    expect(planned).toBeGreaterThan(0);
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

describe("obligation review fixes", () => {
  it("does not send a second close at the stale size in the same tick when a new candle also says exit (SEC-01)", async () => {
    at(signalIdx);
    await engine.tick();
    exitOn = allCandles[signalIdx + 1]!.openTime;
    ex.reduceFills = [0.4, 0.5];
    at(signalIdx + 1);
    await engine.tick();
    // Next candle: the strategy says exit again; the obligation retry fills half of the remainder.
    exitOn = allCandles[signalIdx + 2]!.openTime;
    at(signalIdx + 2);
    const before = ex.calls.filter((c) => c.includes("reduce")).length;
    ex.tickPerOrder = true;
    await engine.tick();
    expect(ex.calls.filter((c) => c.includes("reduce")).length - before).toBe(1);
    expect((await repo.getState<{ on: boolean }>("killSwitch"))?.on ?? false).toBe(false);
  });

  it("clears a REDUCE obligation once the stop has trailed past the entry (SEC-02)", async () => {
    at(signalIdx);
    ex.mark.BTCUSDT = allCandles[signalIdx]!.close * 1.03;
    ex.reduceFills = [0.1];
    await engine.tick();
    const p = repo.positions[0]!;
    expect(p.quantity * Math.abs(p.entryPrice - p.stop)).toBeGreaterThan(p.plannedRisk! * 1.25);
    await repo.updatePosition(p.id, { stop: p.entryPrice * 1.08 }); // trailed far into profit (more than the initial distance)
    const q = ex.positions.BTCUSDT!.quantity;
    ex.now += 60_000;
    await engine.tick();
    expect(ex.positions.BTCUSDT!.quantity).toBe(q);
  });
});

describe("review 78a19c7", () => {
  it("#1 resumes the reduction after a failed write and a restart (target lives on the position row)", async () => {
    at(signalIdx);
    ex.mark.BTCUSDT = allCandles[signalIdx]!.close * 1.03;
    ex.reduceFills = [0.1];
    const setState = repo.setState.bind(repo);
    repo.setState = async (k: string, v: unknown) => { if (k.startsWith("obligation:")) throw new Error("db write failed"); return setState(k, v); };
    await engine.tick();
    repo.setState = setState;
    const planned = repo.positions[0]!.plannedRisk!;
    const riskOf = () => { const p = repo.positions[0]!; return p.quantity * Math.abs(p.entryPrice - p.stop); };
    expect(riskOf()).toBeGreaterThan(planned * 1.25);
    // Restart: a fresh engine on the same database and exchange.
    let n = 100;
    const restarted = primed(new Engine({ exchange: ex, repo, strategy, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => `pos${++n}`, sleep: async () => {} }));
    ex.now += 60_000;
    const r = await restarted.tick();
    expect(riskOf()).toBeLessThanOrEqual(planned * 1.25 + 1e-9);
    expect(r.status).toBe("healthy");
  });

  it("#2 superseded by S1 (2026-12-08): the reduction runs first, then a full exit on the new candle closes the rest", async () => {
    at(signalIdx);
    ex.mark.BTCUSDT = allCandles[signalIdx]!.close * 1.03;
    ex.reduceFills = [0.1, 1];
    await engine.tick(); // reduction mostly unfilled
    const q0 = ex.positions.BTCUSDT!.quantity;
    exitOn = allCandles[signalIdx + 1]!.openTime; // only this candle says exit
    at(signalIdx + 1);
    const before = ex.calls.length;
    await engine.tick();
    const orders = ex.calls.slice(before).filter((c) => c.startsWith("market"));
    // Reduction (never waits for the candle decision) and then the exit on the updated quantity.
    expect(orders).toHaveLength(2);
    expect(orders.every((c) => c.includes(" reduce "))).toBe(true); // reduce-only: can never open or flip
    const [reduceQty, exitQty] = orders.map((c) => Number(c.split(" ")[2]));
    expect(reduceQty! + exitQty!).toBeCloseTo(q0, 9); // no over-close: exit sized from the reduced row
    expect(ex.positions.BTCUSDT).toBeUndefined(); // the whole position, not just the excess
    expect(repo.positions[0]!.status).toBe("CLOSED");
    expect(repo.positions[0]!.exitReason).toBe("STRATEGY_EXIT");
  });
});

describe("review 6238360 (security)", () => {
  it("SEC-01 / S1: reduces at once when a new candle closed but the candle handler cannot run (no deferral)", async () => {
    at(signalIdx);
    ex.mark.BTCUSDT = allCandles[signalIdx]!.close * 1.03;
    ex.reduceFills = [0.1];
    await engine.tick();
    const planned = repo.positions[0]!.plannedRisk!;
    const riskOf = () => { const p = repo.positions[0]!; return p.quantity * Math.abs(p.entryPrice - p.stop); };
    expect(riskOf()).toBeGreaterThan(planned * 1.25);
    // Next candle closed but the balance keeps failing: the candle handler never runs.
    at(signalIdx + 1);
    ex.failBalance = true;
    await engine.tick();
    expect(riskOf()).toBeLessThanOrEqual(planned * 1.25 + 1e-9); // the first tick after the close
  });

  it("SEC-S1-01: a reduction whose row write fails skips that tick's candle work (no exit at a stale size, no spurious kill switch)", async () => {
    at(signalIdx);
    ex.mark.BTCUSDT = allCandles[signalIdx]!.close * 1.03;
    ex.reduceFills = [0.1, 1];
    await engine.tick(); // reduction mostly unfilled
    exitOn = allCandles[signalIdx + 1]!.openTime;
    at(signalIdx + 1);
    const update = repo.updatePosition.bind(repo);
    let failNext = true;
    repo.updatePosition = async (id, patch) => {
      if (failNext && patch.quantity !== undefined) { failNext = false; throw new Error("db write failed"); }
      return update(id, patch);
    };
    const before = ex.calls.length;
    await engine.tick();
    const orders = ex.calls.slice(before).filter((c) => c.startsWith("market"));
    expect(orders).toHaveLength(1); // the reduction only; no exit sized from the stale row
    expect(repo.events.map((e) => e.kind)).toContain("DB_WRITE_FAILED");
    expect((await repo.getState<{ on: boolean }>("killSwitch"))?.on ?? false).toBe(false);
    expect(ex.positions.BTCUSDT).toBeDefined();
    // Next tick: reconcile adopts the exchange quantity, then the exit on that candle closes the rest.
    ex.now += 60_000;
    await engine.tick();
    expect(ex.positions.BTCUSDT).toBeUndefined();
    expect(repo.positions[0]!.status).toBe("CLOSED");
    expect(repo.positions[0]!.exitReason).toBe("STRATEGY_EXIT");
    expect((await repo.getState<{ on: boolean }>("killSwitch"))?.on ?? false).toBe(false);
  });

  it("SEC-02 reduction and resized-stop client ids are deterministic per size", async () => {
    at(signalIdx);
    ex.mark.BTCUSDT = allCandles[signalIdx]!.close * 1.03;
    ex.reduceFills = [0.1];
    await engine.tick();
    ex.now += 60_000;
    await engine.tick();
    const reduces = ex.calls.filter((c) => c.includes("reduce")).map((c) => c.split(" ").at(-1)!);
    expect(reduces).toHaveLength(2);
    expect(reduces[0]).toMatch(/-T[0-9a-z]+$/);
    expect(reduces[0]).not.toBe(reduces[1]); // different size -> different id
    const stops = ex.calls.filter((c) => c.startsWith("stop")).map((c) => c.split(" ").at(-1)!);
    expect(new Set(stops).size).toBe(stops.length); // no stop id reused across sizes
  });
});
