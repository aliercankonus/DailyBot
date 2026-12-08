// Review 17bf343: end to end, a restart right after a partial close leaves the engine's position row
// and the paper account at the same (correct) quantity.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Candle } from "../src/core/types.js";
import { MemoryRepo, type Repo } from "../src/db/repo.js";
import { Engine, type EngineConfig } from "../src/engine/engine.js";
import { newPaperState, PaperExchange, type MarketData, type PaperState } from "../src/exchange/paper.js";
import { createTrendBreakout } from "../src/strategy/trendBreakout.js";
import { repairFromFills } from "../src/report/repairTrades.js";
import { candlesFromCloses, FILTERS, H4, uptrend, primed, withKlineFields } from "./helpers.js";

const S = "BTCUSDT";
const cfg: EngineConfig = {
  symbols: [S], interval: "4h", intervalMs: H4, riskPerTrade: 0.01, maxLeverage: 3,
  maxOpenPositions: 3, dailyLossLimit: 0.03, maxDrawdown: 0.15, maxCandleDelayMs: 15 * 60_000, roundTripCostPct: 0.002,
};
const strategy = createTrendBreakout();
const candles = candlesFromCloses(uptrend());
const signalIdx = (() => {
  for (let i = strategy.warmup; i <= candles.length; i++) if (strategy.evaluate(S, candles.slice(0, i))) return i - 1;
  throw new Error("fixture never signals");
})();

describe("restart right after a partial close (engine + paper)", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("engine row and paper account agree on the remaining quantity", async () => {
    const clock = { t: candles[signalIdx]!.closeTime + 60_000 };
    const at = (t: number) => { clock.t = t; vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(t); };
    at(clock.t);
    const mark = { v: candles[signalIdx]!.close * 1.03 }; // fill far above the plan: risk above plan
    const md: MarketData = {
      getServerTime: async () => clock.t,
      getClosedCandles: async (_s, _i, limit) => candles.filter((c) => c.closeTime < clock.t).slice(-limit),
      getClosedCandlesObserved: async (_s, _i, limit) => ({ candles: candles.filter((c) => c.closeTime < clock.t).slice(-limit).map(withKlineFields), observedFrom: clock.t, observedTo: clock.t }),
      getFilters: async (s) => ({ ...FILTERS, symbol: s }),
      getMarkPrice: async () => mark.v,
      getKlinesSince: async () => [],
      getMarkKlinesSince: async () => [],
      getFundingHistory: async () => [],
    };
    const db = new MemoryRepo();
    let dead = false; // the process is killed: nothing more reaches the database
    const kill = (r: Repo): Repo => new Proxy(r, {
      get(t, k) {
        const v = Reflect.get(t, k) as unknown;
        if (typeof v !== "function") return v;
        return (...a: unknown[]) => { if (dead && /^(insert|update|record|set|cas)/.test(String(k))) return Promise.reject(new Error("process killed")); return (v as (...x: unknown[]) => unknown).apply(t, a); };
      },
    });
    let blockReduce = true;
    let killAfterReduce = false;
    const paper = (state: PaperState) => {
      const ex = new PaperExchange(md, state, {
        takerFee: 0.0005, slippage: 0,
        persist: async (next, expected) => {
          if (dead) throw new Error("process killed");
          const before = db.state.get("paperState") as PaperState | undefined;
          const ok = await db.casState("paperState", expected, next);
          const q0 = before?.positions[S]?.quantity ?? 0, q1 = next.positions[S]?.quantity ?? 0;
          if (ok && killAfterReduce && q1 > 0 && q1 < q0) dead = true; // killed right after the partial close is durable
          return ok;
        },
        load: async () => (await db.getState<PaperState>("paperState")) ?? null,
      });
      const mo = ex.marketOrder.bind(ex);
      ex.marketOrder = async (o) => { if (o.reduceOnly && blockReduce) throw new Error("reduce rejected"); return mo(o); };
      return ex;
    };
    const engine = (ex: PaperExchange) => {
      let n = 0;
      return primed(new Engine({ exchange: ex, repo: kill(db), strategy, notifier: { send: async () => {} }, cfg, now: () => clock.t, newId: () => `pos${++n}`, sleep: async () => {} }));
    };

    // Tick 1: entry fills above plan; the reduction is rejected, so the position stays oversized.
    const ex1 = paper(newPaperState(10_000));
    await engine(ex1).tick();
    const row0 = (await db.getOpenPosition(S))!;
    expect(row0.plannedRisk! > 0).toBe(true);
    const q0 = (await ex1.getPosition(S))!.quantity;
    expect(row0.quantity).toBeCloseTo(q0, 12);

    // Tick 2 (price moved up: the reduction realizes a profit): the reduction goes through and the paper account is saved, then the process dies before
    // the engine writes the smaller quantity to its row.
    blockReduce = false;
    killAfterReduce = true;
    mark.v *= 1.01;
    at(clock.t + 60_000);
    await engine(ex1).tick().catch(() => {});
    expect(dead).toBe(true);
    const stored = structuredClone(db.state.get("paperState") as PaperState);
    expect(stored.positions[S]!.quantity).toBeLessThan(q0);
    expect((await db.getOpenPosition(S))!.quantity).toBeCloseTo(q0, 12); // row still says the old size

    // Restart from the database only.
    dead = false;
    killAfterReduce = false;
    at(clock.t + 60_000);
    const ex2 = paper(stored);
    const e2 = engine(ex2);
    const r = await e2.tick();
    const paperQty = (await ex2.getPosition(S))!.quantity;
    const row = (await db.getOpenPosition(S))!;
    expect(paperQty).toBeCloseTo(stored.positions[S]!.quantity, 12); // the restart did not reduce again
    expect(row.quantity).toBeCloseTo(paperQty, 12);
    expect(row.quantity * Math.abs(row.entryPrice - row.stop)).toBeLessThanOrEqual(row.plannedRisk! * 1.25 + 1e-9);
    expect(r.status).toBe("healthy");
    // And the paper account still adds up after the restart.
    const s = ex2.state;
    const fills = s.fills[S] ?? [];
    expect(s.wallet).toBeCloseTo(10_000 + fills.reduce((a, f) => a + f.realizedPnl - f.commission, 0) - (s.fundingPaid ?? 0), 9);
    expect(paperQty).toBeCloseTo(Math.abs(fills.reduce((a, f) => a + (f.side === "BUY" ? f.qty : -f.qty), 0)), 12);

    // Item 2: close the rest at another price. The booked PnL (one computation from the persisted fills)
    // equals the paper wallet's change, reduction before the crash included, and the repair tool agrees.
    mark.v *= 1.005;
    at(clock.t + 60_000);
    expect(await e2.closeAtMarket(row, "TEST")).toBe(true);
    const closed = db.positions.find((p) => p.id === row.id)!;
    expect(closed.status).toBe("CLOSED");
    expect(closed.realizedPnl!).toBeCloseTo(ex2.state.wallet - 10_000, 9);
    expect(ex2.state.fills[S]!.filter((f) => f.side === "SELL")).toHaveLength(2); // reduction + final close
    const repaired = repairFromFills(closed, await ex2.getFills(S, 0), await ex2.getFundingFees(S, 0));
    expect(repaired!.realizedPnl!).toBeCloseTo(closed.realizedPnl!, 9);
  });
});
