// Review f37a80f item 2: one PnL computation from persisted fills (src/engine/pnl.ts).
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryRepo } from "../src/db/repo.js";
import { Engine, type EngineConfig } from "../src/engine/engine.js";
import { nextEntryBound, positionPnl } from "../src/engine/pnl.js";
import type { TradeFill } from "../src/exchange/types.js";
import { createTrendBreakout } from "../src/strategy/trendBreakout.js";
import type { Strategy } from "../src/strategy/types.js";
import { candlesFromCloses, FakeExchange, H4, uptrend } from "./helpers.js";

const T = 1_700_000_000_000;
const f = (o: Partial<TradeFill>): TradeFill => ({ time: T, price: 100, qty: 10, side: "BUY", realizedPnl: 0, commission: 1, ...o });

describe("positionPnl", () => {
  it("includes partial exits, every commission and only the funding of the holding period", () => {
    const fills = [
      f({ time: T - 60_000, side: "SELL", qty: 3, realizedPnl: 99, commission: 9 }), // earlier position's exit
      f({}),                                                                            // entry 10 @ 100
      f({ time: T + 1000, side: "SELL", qty: 4, price: 110, realizedPnl: 40, commission: 0.5 }),
      f({ time: T + 2000, side: "SELL", qty: 6, price: 90, realizedPnl: -60, commission: 0.5 }),
      f({ time: T + 3000, side: "BUY", qty: 2, realizedPnl: 0, commission: 7 }),        // next position
    ];
    const funding = [{ time: T - 1, amount: -50 }, { time: T + 1500, amount: -2 }, { time: T + 9000, amount: -50 }];
    const p = positionPnl({ side: "LONG", entryTime: T }, fills, funding);
    expect(p.flat).toBe(true);
    expect(p.exitQty).toBe(10);
    expect(p.exitPrice).toBeCloseTo((4 * 110 + 6 * 90) / 10, 9);
    expect(p.fees).toBeCloseTo(2, 9);
    expect(p.funding).toBe(-2);
    expect(p.net).toBeCloseTo(40 - 60 - 2 - 2, 9);
  });

  it("is not final while the exit fills do not add up, or while funding is unknown", () => {
    const open = positionPnl({ side: "LONG", entryTime: T }, [f({}), f({ time: T + 1, side: "SELL", qty: 4 })], []);
    expect(open.flat).toBe(false);
    expect(open.net).toBeNull();
    const noFunding = positionPnl({ side: "LONG", entryTime: T }, [f({}), f({ time: T + 1, side: "SELL" })], null);
    expect(noFunding.flat).toBe(true);
    expect(noFunding.net).toBeNull();
    const over = positionPnl({ side: "LONG", entryTime: T }, [f({}), f({ time: T + 1, side: "SELL", qty: 12 })], []);
    expect(over.flat).toBe(false);
  });
});

describe("security review 8a8955b: a row whose exit fills are missing never takes the next position's fills", () => {
  it("bounds the slice at the next entry on the symbol", () => {
    // P1 LONG 10 opened; its exit fill never appears. P2 SHORT on the same symbol opens with SELL 10:
    // unbounded, that SELL would look like P1's exit and book P2's entry as P1's PnL.
    const fills = [f({}), f({ time: T + 60_000, side: "SELL", qty: 10, price: 120, commission: 3 })];
    const p1 = { id: "p1", symbol: "X", entryTime: T };
    const until = nextEntryBound(p1, [p1, { id: "p2", symbol: "X", entryTime: T + 60_000 }, { id: "p3", symbol: "Y", entryTime: T + 1 }]);
    expect(until).toBe(T + 60_000 - 5_000);
    expect(positionPnl({ side: "LONG", entryTime: T }, fills, []).flat).toBe(true); // the old, unbounded slice
    const bounded = positionPnl({ side: "LONG", entryTime: T }, fills, [], until);
    expect(bounded.flat).toBe(false);
    expect(bounded.net).toBeNull();
  });
});

describe("engine books the PnL of all exit fills", () => {
  const cfg: EngineConfig = {
    symbols: ["BTCUSDT"], interval: "4h", intervalMs: H4, riskPerTrade: 0.01, maxLeverage: 3,
    maxOpenPositions: 3, dailyLossLimit: 0.03, maxDrawdown: 0.15, maxCandleDelayMs: 15 * 60_000, roundTripCostPct: 0.002,
  };
  const base = createTrendBreakout();
  const candles = candlesFromCloses(uptrend());
  const signalIdx = (() => {
    for (let i = base.warmup; i <= candles.length; i++) if (base.evaluate("BTCUSDT", candles.slice(0, i))) return i - 1;
    throw new Error("fixture never signals");
  })();
  let ex: FakeExchange, repo: MemoryRepo, engine: Engine, exitOn: number | null;
  const strategy: Strategy = { ...base, shouldExit: (_p, c) => c.at(-1)!.openTime === exitOn };
  const at = (i: number) => { ex.now = candles[i]!.closeTime + 60_000; ex.mark.BTCUSDT = candles[i]!.close; };
  beforeEach(() => {
    ex = new FakeExchange();
    ex.candles.BTCUSDT = candles;
    ex.commissionRate = 0.0005;
    repo = new MemoryRepo();
    exitOn = null;
    let n = 0;
    engine = new Engine({ exchange: ex, repo, strategy, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => `pos${++n}`, sleep: async () => {} });
  });

  it("a partly filled exit finished on the next tick: the first part's PnL is not lost", async () => {
    at(signalIdx);
    await engine.tick();
    const entry = repo.positions[0]!.entryPrice;
    const q = repo.positions[0]!.quantity;
    exitOn = candles[signalIdx + 1]!.openTime;
    ex.reduceFills = [0.4];
    at(signalIdx + 1);
    const p1 = ex.mark.BTCUSDT!;
    await engine.tick(); // 40% closed at p1
    ex.now += 60_000;
    const p2 = (ex.mark.BTCUSDT = p1 * 1.02);
    ex.fundingFees.BTCUSDT = [{ time: ex.now - 30_000, amount: -0.7 }];
    await engine.tick(); // the rest at p2
    const row = repo.positions[0]!;
    expect(row.status).toBe("CLOSED");
    const fees = ex.fills.BTCUSDT!.reduce((a, x) => a + x.commission, 0);
    const want = 0.4 * q * (p1 - entry) + 0.6 * q * (p2 - entry) - fees - 0.7;
    expect(row.realizedPnl!).toBeCloseTo(want, 6);
    expect(row.fees!).toBeCloseTo(fees, 9);
    expect(row.exitPrice!).toBeCloseTo(0.4 * p1 + 0.6 * p2, 6);
  });
});
