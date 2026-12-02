// Review f37a80f item 2: one PnL computation from persisted fills (src/engine/pnl.ts).
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryRepo } from "../src/db/repo.js";
import { Engine, type EngineConfig } from "../src/engine/engine.js";
import { positionIds, positionPnl, verifiedEntryQty } from "../src/engine/pnl.js";
import { repairFromFills } from "../src/report/repairTrades.js";
import type { TradeFill } from "../src/exchange/types.js";
import { createTrendBreakout } from "../src/strategy/trendBreakout.js";
import type { Strategy } from "../src/strategy/types.js";
import { candlesFromCloses, FakeExchange, H4, uptrend } from "./helpers.js";

const T = 1_700_000_000_000;
const f = (o: Partial<TradeFill>): TradeFill => ({ time: T, price: 100, qty: 10, side: "BUY", realizedPnl: 0, commission: 1, ...o });

const H = 4 * 3600_000;
const C = T - (T % H); // entry candle
const pos = { side: "LONG" as const, entryTime: T, symbol: "X", entryCandleOpenTime: C };
const owner = positionIds(pos, "tA-", H);
const id = (candle: number, sfx: string) => `tA-X-${candle.toString(36)}-${sfx}`;
const E = id(C - H, "E"), S0 = id(C, "S0"), X1 = id(C, "Xa"), T1 = id(C, "T1");

describe("positionPnl", () => {
  it("includes partial exits, every commission and only the funding of the holding period", () => {
    const fills = [
      f({ time: T - 60_000, side: "SELL", qty: 3, realizedPnl: 99, commission: 9, clientOrderId: id(C - 2 * H, "X1") }), // earlier position
      f({ clientOrderId: E }),                                                                              // entry 10 @ 100
      f({ time: T + 1000, side: "SELL", qty: 4, price: 110, realizedPnl: 40, commission: 0.5, clientOrderId: T1 }),
      f({ time: T + 2000, side: "SELL", qty: 6, price: 90, realizedPnl: -60, commission: 0.5, clientOrderId: X1 }),
      f({ time: T + 3000, side: "BUY", qty: 2, realizedPnl: 0, commission: 7, clientOrderId: id(C, "E") }), // next position
    ];
    const funding = [{ time: T - 1, amount: -50 }, { time: T + 1500, amount: -2 }, { time: T + 9000, amount: -50 }];
    const p = positionPnl(pos, fills, funding, { owner, entryQty: 10 });
    expect(p.flat).toBe(true);
    expect(p.ambiguous).toBeNull();
    expect(p.exitPrice).toBeCloseTo((4 * 110 + 6 * 90) / 10, 9);
    expect(p.fees).toBeCloseTo(2, 9);
    expect(p.funding).toBe(-2);
    expect(p.net).toBeCloseTo(40 - 60 - 2 - 2, 9);
  });

  it("is not final while the exit fills do not add up, or while funding is unknown", () => {
    const open = positionPnl(pos, [f({ clientOrderId: E }), f({ time: T + 1, side: "SELL", qty: 4, clientOrderId: X1 })], [], { owner, entryQty: 10 });
    expect(open.net).toBeNull();
    const noFunding = positionPnl(pos, [f({ clientOrderId: E }), f({ time: T + 1, side: "SELL", clientOrderId: X1 })], null, { owner, entryQty: 10 });
    expect(noFunding.flat).toBe(true);
    expect(noFunding.net).toBeNull();
  });

  it("an unattributed stop fill (no client id) counts when nothing else could own it", () => {
    const p = positionPnl(pos, [f({ clientOrderId: E }), f({ time: T + 5000, side: "SELL", realizedPnl: -30 })], [], { owner, entryQty: 10 });
    expect(p.ambiguous).toBeNull();
    expect(p.net).toBeCloseTo(-30 - 2, 9);
  });
});

describe("review 9d53654: fills are attributed to the right position", () => {
  it("#1 repair: a 2-minute look-back never picks the previous same-side trade", () => {
    // Previous LONG (no client ids: legacy) 90 s before this one: 10 bought, sold for +20. This one: +100.
    const prev = [f({ time: T - 90_000 }), f({ time: T - 80_000, side: "SELL", realizedPnl: 20 })];
    const mine = [f({ time: T + 100 }), f({ time: T + 60_000, side: "SELL", realizedPnl: 100 })];
    const row = { id: "p", symbol: "X", side: "LONG" as const, status: "CLOSED" as const, quantity: 10, entryPrice: 0, entryTime: T,
      entryCandleOpenTime: C, initialStop: 90, stop: 90, stopOrderId: null, leverage: 2, riskAmount: 10, exitPrice: 0, exitTime: T + 60_000,
      exitReason: "X", realizedPnl: null, fees: null, strategy: "s" };
    expect(repairFromFills(row, [...prev, ...mine], [], { orderQty: 10 })).toBeNull(); // ambiguous: left for a human, never 20
    expect(repairFromFills(row, mine, [], { orderQty: 10 })!.realizedPnl).toBeCloseTo(100 - 2, 9); // unambiguous: the engine's number
    // With client ids the previous trade is excluded and this one is repaired exactly.
    const tagged = [f({ time: T - 90_000, clientOrderId: id(C - 2 * H, "E") }), f({ time: T - 80_000, side: "SELL", realizedPnl: 20, clientOrderId: id(C - H, "X1") }),
      f({ time: T + 100, clientOrderId: E }), f({ time: T + 60_000, side: "SELL", realizedPnl: 100, clientOrderId: X1 })];
    expect(repairFromFills(row, tagged, [], { owner, orderQty: 10 })!.realizedPnl).toBeCloseTo(100 - 2, 9);
  });

  it("#2 a next entry 2 s after the exit does not cut off the real exit", () => {
    const exitAt = T + 60_000;
    const fills = [f({ clientOrderId: E }), f({ time: exitAt, side: "SELL", realizedPnl: 100, clientOrderId: X1 }),
      f({ time: exitAt + 2000, side: "BUY", clientOrderId: id(C + H, "E") })];
    const p = positionPnl(pos, fills, [], { owner, entryQty: 10, nextEntryTime: exitAt + 1500 });
    expect(p.net).toBeCloseTo(100 - 2, 9);
    // Without ids the stop fill right next to the following entry cannot be placed: pending, never cut off silently.
    const bare = positionPnl(pos, [f({}), f({ time: exitAt, side: "SELL", realizedPnl: 100 }), f({ time: exitAt + 2000 })], [], { entryQty: 10, nextEntryTime: exitAt + 1500 });
    expect(bare.net).toBeNull();
    expect(bare.ambiguous).not.toBeNull();
  });

  it("#3 missing fills on both sides never look like a closed position", () => {
    const p = positionPnl(pos, [f({ qty: 4, clientOrderId: E }), f({ time: T + 1, side: "SELL", qty: 4, realizedPnl: 40, clientOrderId: X1 })], [], { owner, entryQty: 10 });
    expect(p.flat).toBe(false);
    expect(p.net).toBeNull();
  });

  it("an opposite-side next position's entry is never taken as this position's exit", () => {
    const fills = [f({ clientOrderId: E }), f({ time: T + 60_000, side: "SELL", qty: 10, price: 120, commission: 3, clientOrderId: id(C + H, "E") })];
    expect(positionPnl(pos, fills, [], { owner, entryQty: 10 }).net).toBeNull();
    const bare = [f({}), f({ time: T + 60_000, side: "SELL", qty: 10, price: 120 })];
    expect(positionPnl(pos, bare, [], { entryQty: 10, nextEntryTime: T + 59_000 }).net).toBeNull();
  });

  it("legacy te- ids of the same position are its own (security review 3e2e8a6)", () => {
    const legacy = (candle: number, sfx: string) => `te-X-${candle.toString(36)}-${sfx}`;
    const fills = [f({ clientOrderId: legacy(C - H, "E") }), f({ time: T + 20, side: "SELL", realizedPnl: 10, clientOrderId: legacy(C, "Xa") })];
    expect(positionPnl(pos, fills, [], { owner, entryQty: 10 }).net).toBeCloseTo(10 - 2, 9);
  });

  it("another engine's fills on the same symbol are never counted", () => {
    const fills = [f({ clientOrderId: E }), f({ time: T + 10, side: "SELL", qty: 5, realizedPnl: 999, clientOrderId: "tGC-X-abc-X1" }),
      f({ time: T + 20, side: "SELL", realizedPnl: 10, clientOrderId: X1 })];
    expect(positionPnl(pos, fills, [], { owner, entryQty: 10 }).net).toBeCloseTo(10 - 2, 9);
  });
});

describe("review 7aad4e5", () => {
  const legacyRow = { id: "p", symbol: "X", side: "LONG" as const, status: "CLOSED" as const, quantity: 10, entryPrice: 0, entryTime: T,
    entryCandleOpenTime: C, initialStop: 90, stop: 90, stopOrderId: null, leverage: 2, riskAmount: 10, exitPrice: 0, exitTime: T + 1000,
    exitReason: "X", realizedPnl: null, fees: null, strategy: "s", entryQuantity: null };

  it("#1 a legacy row is verified by the exchange's entry order, never by the fills it found", () => {
    const seen = [f({ qty: 4, clientOrderId: E }), f({ time: T + 1, side: "SELL", qty: 4, realizedPnl: 40, clientOrderId: X1 })];
    // Row shows 10, only 4 bought and 4 sold are visible: no independent quantity -> pending, never 40.
    expect(verifiedEntryQty(legacyRow, null)).toBeNull();
    const unverified = positionPnl(legacyRow, seen, [], { owner, entryQty: verifiedEntryQty(legacyRow, null) });
    expect(unverified.net).toBeNull();
    expect(unverified.ambiguous).toMatch(/not verified/);
    expect(repairFromFills(legacyRow, seen, [], { owner })).toBeNull();
    // The entry order executed 10: the 4/4 fills are incomplete -> pending.
    expect(positionPnl(legacyRow, seen, [], { owner, entryQty: verifiedEntryQty(legacyRow, 10) }).net).toBeNull();
    expect(repairFromFills(legacyRow, seen, [], { owner, orderQty: 10 })).toBeNull();
    // The entry order executed 4 (a real 4-lot): booked.
    expect(positionPnl(legacyRow, seen, [], { owner, entryQty: verifiedEntryQty(legacyRow, 4) }).net).toBeCloseTo(40 - 2, 9);
  });

  it("#2 a known id of a LATER position does not lift the bound of the next one", () => {
    // Position 1 LONG 10 (exit not visible). Position 2 SHORT opens at T+60s (id unresolved). Position 3's id is known.
    const C2 = C + H, C3 = C + 2 * H;
    const p2 = { id: "p2", symbol: "X", entryTime: T + 60_000, entryCandleOpenTime: C2 };
    const fills = [
      f({ clientOrderId: E }),
      f({ time: T + 60_100, side: "SELL", qty: 10, realizedPnl: 0, commission: 1 }),               // position 2's entry, no id
      f({ time: T + 9 * 3600_000, side: "BUY", qty: 10, realizedPnl: -2, clientOrderId: id(C3 - H, "E") }), // position 3, known
    ];
    const p = positionPnl(pos, fills, [], { owner, entryQty: 10, nextEntryTime: p2.entryTime, nextOwner: positionIds(p2, "tA-", H) });
    expect(p.net).toBeNull(); // never position 2's entry as position 1's exit
    // When the next position's OWN id is known, it marks the bound exactly (a real exit 2 s before it is kept).
    const exitAt = T + 58_000;
    const known = [f({ clientOrderId: E }), f({ time: exitAt, side: "SELL", realizedPnl: 30 }),
      f({ time: exitAt + 2000, side: "SELL", clientOrderId: id(C2 - H, "E") })];
    const k = positionPnl(pos, known, [], { owner, entryQty: 10, nextEntryTime: exitAt - 1000, nextOwner: positionIds(p2, "tA-", H) });
    expect(k.net).toBeCloseTo(30 - 2, 9);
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
