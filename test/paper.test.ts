import { afterEach, describe, expect, it, vi } from "vitest";
import type { Candle } from "../src/core/types.js";
import { liquidationPrice, newPaperState, PaperExchange, type MarketData, type PaperState } from "../src/exchange/paper.js";
import { FILTERS } from "./helpers.js";

function md(mark: { v: number }, bars: Candle[]): MarketData {
  return {
    getServerTime: async () => Date.now(),
    getClosedCandles: async () => [],
    getClosedCandlesObserved: async () => ({ candles: [], observedFrom: 0, observedTo: 0 }),
    getFilters: async (s) => ({ ...FILTERS, symbol: s }),
    getMarkPrice: async () => mark.v,
    getKlinesSince: async (_s, _i, start) => bars.filter((b) => b.openTime >= start),
  };
}

const bar = (t: number, o: number, h: number, l: number, c: number): Candle => ({ openTime: t, closeTime: t + 59_999, open: o, high: h, low: l, close: c, volume: 1 });

const T0 = Date.UTC(2025, 0, 1);
const S = "BTCUSDT";
const at = (t: number) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(t); };
const order = (ex: PaperExchange, side: "BUY" | "SELL", quantity: number, id: string, reduceOnly = false) =>
  ex.marketOrder({ symbol: S, side, quantity, reduceOnly, clientOrderId: id });

describe("paper exchange", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("market order is idempotent by client id and charges fees", async () => {
    const mark = { v: 100 };
    const ex = new PaperExchange(md(mark, []), newPaperState(1000), { takerFee: 0.001, slippage: 0 });
    await ex.prepareSymbol("BTCUSDT", 2);
    const a = await ex.marketOrder({ symbol: "BTCUSDT", side: "BUY", quantity: 1, reduceOnly: false, clientOrderId: "x" });
    const b = await ex.marketOrder({ symbol: "BTCUSDT", side: "BUY", quantity: 1, reduceOnly: false, clientOrderId: "x" });
    expect(b).toEqual({ ...a, reused: true }); // the existing order, flagged as reused
    expect((await ex.getPosition("BTCUSDT"))?.quantity).toBe(1);
    expect(ex.state.wallet).toBeCloseTo(1000 - 0.1);
  });

  it("refuses a stop that would trigger immediately", async () => {
    const ex = new PaperExchange(md({ v: 100 }, []), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await ex.marketOrder({ symbol: "BTCUSDT", side: "BUY", quantity: 1, reduceOnly: false, clientOrderId: "e" });
    await expect(ex.placeStop({ symbol: "BTCUSDT", side: "SELL", quantity: 1, stopPrice: 101, clientId: "s" })).rejects.toThrow();
  });

  it("triggers a stop from a 1m low between ticks and books the loss", async () => {
    const mark = { v: 100 };
    const t0 = Date.UTC(2025, 0, 1);
    at(t0 + 30_000);
    const bars = [bar(t0, 100, 100.5, 99.5, 100), bar(t0 + 60_000, 100, 100, 94, 96), bar(t0 + 120_000, 96, 97, 95, 96)];
    const state = newPaperState(1000);
    const ex = new PaperExchange(md(mark, bars), state, { takerFee: 0, slippage: 0 });
    await ex.marketOrder({ symbol: "BTCUSDT", side: "BUY", quantity: 2, reduceOnly: false, clientOrderId: "e" });
    await ex.placeStop({ symbol: "BTCUSDT", side: "SELL", quantity: 2, stopPrice: 95, clientId: "s" });
    at(t0 + 150_000);
    expect(await ex.getPosition("BTCUSDT")).toBeNull();
    expect(state.wallet).toBeCloseTo(1000 - 10);
    expect(await ex.getOpenStops("BTCUSDT")).toHaveLength(0);
    const fills = await ex.getFills("BTCUSDT", 0);
    expect(fills.at(-1)!.price).toBe(95);
  });

  it("U2-01: a new stop does not replay bars from before it existed", async () => {
    at(T0 + 10_000);
    const mark = { v: 100 };
    // Old dip to 90 at T0, long before the second stop is placed.
    const bars = [bar(T0, 100, 100, 90, 100), bar(T0 + 60_000, 100, 101, 99, 100)];
    const ex = new PaperExchange(md(mark, bars), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    // An old stop far away keeps lastStopCheck at T0.
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 50, clientId: "far" });
    at(T0 + 125_000);
    // New stop at 95, created after the T0 bar closed: the 90 low must not trigger it.
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 95, clientId: "near" });
    ex.state.lastStopCheck[S] = T0;
    expect((await ex.getPosition(S))?.quantity).toBe(1);
    expect(await ex.getOpenStops(S)).toHaveLength(2);
  });

  it("U2-01: flat symbol with no stops resets lastStopCheck; old state without stopCreatedAt loads", async () => {
    at(T0 + 90_500);
    const state = newPaperState(1000) as Partial<PaperState>;
    delete state.stopCreatedAt;
    state.lastStopCheck = { [S]: T0 - 3_600_000 };
    const ex = new PaperExchange(md({ v: 100 }, []), state as PaperState, { takerFee: 0, slippage: 0 });
    expect(ex.state.stopCreatedAt).toEqual({});
    await ex.getPosition(S);
    expect(ex.state.lastStopCheck[S]).toBe(T0 + 60_000);
  });

  it("U2-02: an opposite order larger than the position flips it, PnL only on the close leg", async () => {
    at(T0);
    const mark = { v: 100 };
    const ex = new PaperExchange(md(mark, []), newPaperState(1000), { takerFee: 0.001, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    mark.v = 110;
    const f = await order(ex, "SELL", 3, "flip");
    expect(f.status).toBe("FILLED");
    expect(f.executedQty).toBe(3);
    const pos = await ex.getPosition(S);
    expect(pos).toMatchObject({ side: "SHORT", quantity: 2, entryPrice: 110 });
    const fills = await ex.getFills(S, 0);
    expect(fills.slice(1).map((x) => [x.qty, x.realizedPnl])).toEqual([[1, 10], [2, 0]]);
    expect(fills[1]!.commission).toBeCloseTo(0.11);
    expect(fills[2]!.commission).toBeCloseTo(0.22);
    expect(ex.state.wallet).toBeCloseTo(1000 - 0.1 + 10 - 0.11 - 0.22);
  });

  it("U2-03: wrong-side stops are cancelled and going flat cancels all stops", async () => {
    at(T0);
    const mark = { v: 100 };
    const bars = [bar(T0, 100, 120, 99, 100)];
    const ex = new PaperExchange(md(mark, bars), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    // BUY stop does not close a long: it must never open a short.
    await ex.placeStop({ symbol: S, side: "BUY", quantity: 1, stopPrice: 110, clientId: "wrong" });
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 90, clientId: "ok" });
    const open = await ex.getOpenStops(S);
    expect(open.map((s) => s.clientId)).toEqual(["ok"]);
    expect((await ex.getPosition(S))?.side).toBe("LONG");
    await order(ex, "SELL", 1, "x", true);
    expect(await ex.getPosition(S)).toBeNull();
    expect(ex.state.stops).toHaveLength(0);
    expect(ex.state.stopCreatedAt).toEqual({});
  });

  it("U2-04: marketOrder checks stops first", async () => {
    at(T0 + 10_000);
    const mark = { v: 100 };
    const bars: Candle[] = [];
    const ex = new PaperExchange(md(mark, bars), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 95, clientId: "s" });
    bars.push(bar(T0 + 60_000, 100, 100, 94, 96));
    mark.v = 96;
    at(T0 + 130_000);
    // A reduce-only close after the stop already fired must not fill.
    const f = await order(ex, "SELL", 1, "close", true);
    expect(f.status).toBe("REJECTED");
    expect(ex.state.wallet).toBeCloseTo(995);
  });

  it("U2-04: rejects an opening order without enough margin and does not cache the rejection", async () => {
    at(T0);
    const ex = new PaperExchange(md({ v: 100 }, []), newPaperState(100), { takerFee: 0.001, slippage: 0 });
    await ex.prepareSymbol(S, 2);
    const r = await order(ex, "BUY", 3, "big"); // needs 150 margin
    expect(r.status).toBe("REJECTED");
    expect(await ex.getPosition(S)).toBeNull();
    ex.state.wallet = 1000;
    const ok = await order(ex, "BUY", 3, "big");
    expect(ok.status).toBe("FILLED");
    expect((await ex.getPosition(S))?.quantity).toBe(3);
  });

  it("rounds market orders to marketStepSize", async () => {
    at(T0);
    const m = md({ v: 100 }, []);
    m.getFilters = async (s) => ({ ...FILTERS, symbol: s, stepSize: 0.001, marketStepSize: 0.1 });
    const ex = new PaperExchange(m, newPaperState(1000), { takerFee: 0, slippage: 0 });
    const f = await order(ex, "BUY", 1.2345, "e");
    expect(f.executedQty).toBe(1.2);
  });

  it("U2-05: liquidates before a stop placed beyond the liquidation price, loss capped at margin", async () => {
    at(T0);
    const mark = { v: 100 };
    const bars = [bar(T0 + 60_000, 100, 100, 70, 75)];
    const ex = new PaperExchange(md(mark, bars), newPaperState(1000), { takerFee: 0.001, slippage: 0 });
    await ex.prepareSymbol(S, 5);
    await order(ex, "BUY", 1, "e");
    const liq = liquidationPrice({ side: "LONG", entryPrice: 100, leverage: 5 });
    expect(liq).toBeCloseTo(80.5);
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 75, clientId: "s" });
    at(T0 + 130_000);
    expect(await ex.getPosition(S)).toBeNull();
    const last = (await ex.getFills(S, 0)).at(-1)!;
    expect(last.price).toBeCloseTo(80.5);
    expect(-(last.realizedPnl - last.commission)).toBeLessThanOrEqual(20 + 1e-9);
    expect(ex.state.wallet).toBeGreaterThanOrEqual(1000 - 0.1 - 20 - 1e-9);
    expect(ex.state.stops).toHaveLength(0);
  });

  it("U2-05: a short with no stop is liquidated on a spike", async () => {
    at(T0);
    const bars = [bar(T0 + 60_000, 100, 130, 100, 125)];
    const ex = new PaperExchange(md({ v: 100 }, bars), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await ex.prepareSymbol(S, 5);
    await order(ex, "SELL", 1, "e");
    at(T0 + 130_000);
    expect(await ex.getPosition(S)).toBeNull();
    expect(ex.state.wallet).toBeCloseTo(1000 - 19.5);
  });

  it("a stop nearer than liquidation fills first", async () => {
    at(T0);
    const bars = [bar(T0 + 60_000, 100, 100, 70, 75)];
    const ex = new PaperExchange(md({ v: 100 }, bars), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await ex.prepareSymbol(S, 5);
    await order(ex, "BUY", 1, "e");
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 90, clientId: "s" });
    at(T0 + 130_000);
    expect(await ex.getPosition(S)).toBeNull();
    expect(ex.state.wallet).toBeCloseTo(990);
  });

  it("triggers a short-side stop from a 1m high", async () => {
    at(T0);
    const bars = [bar(T0 + 60_000, 100, 106, 99, 104)];
    const ex = new PaperExchange(md({ v: 100 }, bars), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "SELL", 2, "e");
    await ex.placeStop({ symbol: S, side: "BUY", quantity: 2, stopPrice: 105, clientId: "s" });
    at(T0 + 130_000);
    expect(await ex.getPosition(S)).toBeNull();
    expect((await ex.getFills(S, 0)).at(-1)!.price).toBe(105);
    expect(ex.state.wallet).toBeCloseTo(990);
  });

  it("a bar that gaps through the stop fills at the open", async () => {
    at(T0);
    const bars = [bar(T0 + 60_000, 92, 93, 91, 92)];
    const ex = new PaperExchange(md({ v: 100 }, bars), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 95, clientId: "s" });
    at(T0 + 130_000);
    expect(await ex.getPosition(S)).toBeNull();
    expect((await ex.getFills(S, 0)).at(-1)!.price).toBe(92);
  });
});

describe("paper funding (B01)", () => {
  afterEach(() => { vi.useRealTimers(); });
  const H8 = 8 * 3600_000;
  const withFunding = (mark: { v: number }, pts: { time: number; rate: number }[]): MarketData => ({
    ...md(mark, []),
    getFundingHistory: async (_s: string, start: number) => pts.filter((p) => p.time >= start),
  });

  it("bug: a long pays and a short receives funding at each settlement, once", async () => {
    const mark = { v: 100 };
    const pts = [{ time: T0 + H8, rate: 0.0001 }, { time: T0 + 2 * H8, rate: 0.0002 }];
    at(T0 + 60_000);
    const long = new PaperExchange(withFunding(mark, pts), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(long, "BUY", 2, "L");
    const short = new PaperExchange(withFunding(mark, pts), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(short, "SELL", 2, "S");
    at(T0 + 2 * H8 + 60_000);
    await long.getOpenStops(S);
    await short.getOpenStops(S);
    const due = (0.0001 + 0.0002) * 2 * 100;
    expect(long.state.wallet).toBeCloseTo(1000 - due, 9);
    expect(short.state.wallet).toBeCloseTo(1000 + due, 9);
    at(T0 + 2 * H8 + 20 * 60_000);
    await long.getOpenStops(S); // idempotent: nothing new is due
    expect(long.state.wallet).toBeCloseTo(1000 - due, 9);
    expect(long.state.fundingPaid).toBeCloseTo(due, 9);
  });

  it("charges nothing for settlements before the position opened or after it closed", async () => {
    const mark = { v: 100 };
    const pts = [{ time: T0 - H8, rate: 0.01 }, { time: T0 + H8, rate: 0.0001 }, { time: T0 + 3 * H8, rate: 0.01 }];
    at(T0);
    const ex = new PaperExchange(withFunding(mark, pts), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "o");
    at(T0 + 2 * H8);
    await order(ex, "SELL", 1, "c", true); // settles T0+8h first, then closes
    at(T0 + 4 * H8);
    await ex.getOpenStops(S);
    expect(ex.state.wallet).toBeCloseTo(1000 - 0.0001 * 100, 9);
  });

  it("a funding fetch failure never blocks orders", async () => {
    at(T0);
    const ex = new PaperExchange({ ...md({ v: 100 }, []), getFundingHistory: async () => { throw new Error("down"); } }, newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "o");
    at(T0 + 2 * H8);
    expect((await order(ex, "SELL", 1, "c", true)).status).toBe("FILLED");
  });
});

describe("paper funding never blocks stops", () => {
  afterEach(() => { vi.useRealTimers(); });
  it("a mark-price failure during funding still lets the stop check run", async () => {
    at(T0);
    const mark = { v: 100 };
    let failMark = false;
    const base = md(mark, []);
    const ex = new PaperExchange({ ...base, getMarkPrice: async (s: string) => { if (failMark) throw new Error("mark down"); return base.getMarkPrice(s); },
      getFundingHistory: async () => [{ time: T0 + 8 * 3600_000, rate: 0.0001 }] }, newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "o");
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 90, clientId: "st" });
    at(T0 + 9 * 3600_000);
    failMark = true;
    await expect(ex.getOpenStops(S)).resolves.toHaveLength(1);
    expect(ex.state.wallet).toBe(1000); // not charged yet; retried later
  });
});

describe("paper funding uses the settlement's own mark price and logs income (Phase 6)", () => {
  afterEach(() => { vi.useRealTimers(); });
  it("charges rate x qty x settlement mark and reports it like an account income history", async () => {
    at(T0);
    const mark = { v: 100 };
    const ex = new PaperExchange({ ...md(mark, []), getFundingHistory: async () => [{ time: T0 + 8 * 3600_000, rate: 0.001, markPrice: 120 }] }, newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "o");
    at(T0 + 9 * 3600_000);
    await ex.getOpenStops(S);
    expect(ex.state.wallet).toBeCloseTo(1000 - 0.12, 9); // 0.001 x 1 x 120, not the current mark 100
    expect(await ex.getFundingFees(S, T0)).toEqual([{ time: T0 + 8 * 3600_000, amount: expect.closeTo(-0.12, 9) }]);
  });
});

describe("paper stop timing and mark-price trigger (review f37a80f P2 #4)", () => {
  afterEach(() => { vi.useRealTimers(); });
  const t0 = Date.UTC(2025, 0, 1);
  function md2(mark: { v: number }, bars: Candle[], marks?: Candle[], timed?: { mark?: { price: number; time: number }; contract?: { price: number; time: number } }): MarketData {
    return {
      ...md(mark, bars),
      ...(marks ? { getMarkKlinesSince: async (_s: string, _i: string, start: number) => marks.filter((b) => b.openTime >= start) } : {}),
      ...(timed ? {
        getMarkPriceAt: async () => { if (!timed.mark) throw new Error("no mark"); return timed.mark; },
        getContractPriceAt: async () => { if (!timed.contract) throw new Error("no contract"); return timed.contract; },
      } : {}),
    };
  }

  it("a low printed before the entry in the same minute does not trigger (ambiguous, recorded)", async () => {
    at(t0 + 30_000);
    // Minute t0: low 94 happened before the entry at :30 (price back at 100 when we buy).
    const bars = [bar(t0, 100, 100.5, 94, 100), bar(t0 + 60_000, 100, 101, 99, 100)];
    const state = newPaperState(1000);
    const ex = new PaperExchange(md2({ v: 100 }, bars), state, { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 95, clientId: "s" });
    at(t0 + 125_000);
    expect(await ex.getPosition(S)).not.toBeNull();
    expect(state.ambiguous?.some((a) => a.kind === "stop" && a.barOpenTime === t0)).toBe(true);
    expect((await ex.getFills(S, 0)).every((f) => f.time >= t0 + 30_000)).toBe(true);
  });

  it("a move before a stop change triggers the OLD stop; the new one never sees it", async () => {
    at(t0 + 10_000);
    const bars = [bar(t0, 100, 100, 99, 100), bar(t0 + 60_000, 100, 100, 89, 97), bar(t0 + 120_000, 97, 98, 96.5, 97)];
    const mark = { v: 100 };
    const ex = new PaperExchange(md2(mark, bars), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    const old = await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 90, clientId: "s0" });
    // At 02:30 the engine raises the stop to 95 (place new first, then cancel the old one).
    at(t0 + 150_000);
    mark.v = 97;
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 95, clientId: "s1" });
    await ex.cancelStop(S, old.id);
    expect(await ex.getPosition(S)).toBeNull();
    const exit = (await ex.getFills(S, 0)).at(-1)!;
    expect(exit.price).toBe(90); // the old stop, at its own price
    expect(exit.time).toBe(t0 + 60_000);
  });

  it("triggers on the mark, not on a contract wick; fills at the contract price (stop + basis)", async () => {
    at(t0 + 10_000);
    const contract = [bar(t0, 100, 100, 99, 100), bar(t0 + 60_000, 100, 100, 94, 99), bar(t0 + 120_000, 98.5, 99, 96, 97)];
    const marks = [bar(t0, 100, 100, 99, 100), bar(t0 + 60_000, 100, 100, 96, 99), bar(t0 + 120_000, 99, 99, 94.5, 97)];
    const ex = new PaperExchange(md2({ v: 100 }, contract, marks), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 95, clientId: "s" });
    at(t0 + 170_000);
    expect(await ex.getPosition(S)).toBeNull();
    const exit = (await ex.getFills(S, 0)).at(-1)!;
    expect(exit.time).toBe(t0 + 120_000); // minute 1's contract wick to 94 did not trigger (mark low 96)
    expect(exit.price).toBeCloseTo(95 + (98.5 - 99), 9); // stop + contract-mark basis at the open
  });

  it("a mark gap through the stop fills at the contract open", async () => {
    at(t0 + 10_000);
    const contract = [bar(t0, 100, 100, 99, 100), bar(t0 + 60_000, 92.8, 93, 92, 92.5)];
    const marks = [bar(t0, 100, 100, 99, 100), bar(t0 + 60_000, 93, 93.2, 92.2, 92.7)];
    const ex = new PaperExchange(md2({ v: 100 }, contract, marks), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 95, clientId: "s" });
    at(t0 + 110_000);
    expect(await ex.getPosition(S)).toBeNull();
    expect((await ex.getFills(S, 0)).at(-1)!.price).toBe(92.8);
  });

  it("waits for a missing mark kline; only after 5 minutes does the contract kline stand in (counted)", async () => {
    at(t0 + 10_000);
    const bars = [bar(t0, 100, 100, 99, 100), bar(t0 + 60_000, 100, 100, 99, 100)];
    const state = newPaperState(1000);
    const ex = new PaperExchange(md2({ v: 100 }, bars, [{ ...bars[0]! }]), state, { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 95, clientId: "s" });
    at(t0 + 130_000);
    await ex.getOpenStops(S);
    expect(state.markFallbacks ?? 0).toBe(0); // recent: wait
    at(t0 + 60_000 * 8);
    await ex.getOpenStops(S);
    expect(state.markFallbacks).toBe(1);
  });

  it("review d6ba3c8 #1: a failing mark-kline request does not block a reduce-only close", async () => {
    at(t0 + 10_000);
    const bars = [bar(t0, 100, 100, 99, 100)];
    const failing: MarketData = { ...md2({ v: 100 }, bars), getMarkKlinesSince: async () => { throw new Error("mark klines down"); } };
    const ex = new PaperExchange(failing, newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    at(t0 + 70_000);
    const f = await order(ex, "SELL", 1, "x", true);
    expect(f.executedQty).toBe(1);
    expect(await ex.getPosition(S)).toBeNull();
    expect(ex.state.ambiguous?.some((a) => a.ref === "mark-unavailable")).toBe(true); // the scan said it could not decide
  });

  it("review d6ba3c8 #2: a contract wick does not close while the mark kline is late; the late mark decides", async () => {
    at(t0 + 10_000);
    const contract = [bar(t0, 100, 100, 99, 100), bar(t0 + 60_000, 100, 100, 94, 99)];
    const marks = [bar(t0, 100, 100, 99, 100)]; // minute 1's mark kline not published yet
    const ex = new PaperExchange(md2({ v: 100 }, contract, marks), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 95, clientId: "s" });
    at(t0 + 125_000);
    await ex.getOpenStops(S);
    expect(await ex.getPosition(S)).not.toBeNull(); // no estimate booked as a fill
    marks.push(bar(t0 + 60_000, 100, 100, 96, 99)); // the mark never reached 95
    at(t0 + 130_000);
    await ex.getOpenStops(S);
    expect(await ex.getPosition(S)).not.toBeNull();
  });

  it("review d6ba3c8 #3 / 5795b4c #3: a timestamped mark through the stop after it became active triggers it; fill = first contract price at/after that", async () => {
    at(t0 + 10_000);
    const contract = [bar(t0, 100, 100, 93.8, 93.9)];
    const marks = [bar(t0, 100, 100, 94, 94)];
    const timed: { mark?: { price: number; time: number }; contract?: { price: number; time: number } } = {};
    const ex = new PaperExchange(md2({ v: 100 }, contract, marks, timed), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 95, clientId: "s" });
    // A mark observation stamped BEFORE the stop existed does not trigger it.
    timed.mark = { price: 94, time: t0 + 5_000 };
    timed.contract = { price: 93.95, time: t0 + 40_100 };
    at(t0 + 40_000);
    await ex.getOpenStops(S);
    expect(await ex.getPosition(S)).not.toBeNull();
    // A contract price older than the mark observation is not used either.
    timed.mark = { price: 94, time: t0 + 40_000 };
    timed.contract = { price: 100, time: t0 + 39_000 };
    await ex.getOpenStops(S);
    expect(await ex.getPosition(S)).not.toBeNull();
    // Mark after the stop, contract price after the mark: triggered, at that price and time.
    timed.contract = { price: 93.95, time: t0 + 40_100 };
    await ex.getOpenStops(S);
    expect(await ex.getPosition(S)).toBeNull();
    const exit = (await ex.getFills(S, 0)).at(-1)!;
    expect(exit.price).toBe(93.95);
    expect(exit.time).toBe(t0 + 40_100);
  });

  it("review 5795b4c S1-01: an incomplete scan refuses an order that adds to the position; reduce-only still goes", async () => {
    at(t0 + 10_000);
    const bars = [bar(t0, 100, 100, 99, 100)];
    let fail = false;
    const flaky: MarketData = { ...md2({ v: 100 }, bars, [{ ...bars[0]! }]), getMarkKlinesSince: async (_s, _i, start) => { if (fail) throw new Error("mark klines down"); return [{ ...bars[0]! }].filter((b) => b.openTime >= start); } };
    const ex = new PaperExchange(flaky, newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    fail = true;
    at(t0 + 70_000);
    await expect(order(ex, "BUY", 1, "add")).rejects.toThrow(/stop scan/);
    expect((await order(ex, "SELL", 1, "x", true)).executedQty).toBe(1);
    expect(ex.state.ambiguous?.some((a) => a.ref === "close-before-scan:x")).toBe(true);
  });

  it("review 5795b4c S1-02: a forming minute without its mark kline does not hold back the current-mark check", async () => {
    at(t0 + 70_000);
    const contract = [bar(t0, 100, 100, 99, 100), bar(t0 + 60_000, 100, 100, 93.5, 93.6)];
    const marks = [bar(t0, 100, 100, 99, 100)]; // the forming minute's mark kline is not there
    const timed = { mark: { price: 94, time: t0 + 95_000 }, contract: { price: 93.6, time: t0 + 95_500 } };
    const ex = new PaperExchange(md2({ v: 100 }, contract, marks, timed), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 95, clientId: "s" });
    at(t0 + 100_000);
    await ex.getOpenStops(S);
    expect(await ex.getPosition(S)).toBeNull();
    expect((await ex.getFills(S, 0)).at(-1)!.price).toBe(93.6);
  });

  it("review 5795b4c #1: late mark data is applied to the stop that was active then, even after it was cancelled", async () => {
    at(t0 + 10_000);
    const contract = [bar(t0, 100, 100, 99, 100), bar(t0 + 60_000, 100, 100, 89, 97)];
    const marks = [bar(t0, 100, 100, 99, 100)]; // minute 1's mark kline is late
    const mark = { v: 100 };
    const ex = new PaperExchange(md2(mark, contract, marks), newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    const old = await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 90, clientId: "s0" });
    at(t0 + 150_000); // 02:30: raise the stop to 95 while minute 1's mark is still missing
    mark.v = 97;
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 95, clientId: "s1" });
    await ex.cancelStop(S, old.id);
    expect(await ex.getPosition(S)).not.toBeNull(); // nothing decided yet
    marks.push(bar(t0 + 60_000, 100, 100, 89.5, 97)); // the late mark: the OLD stop (90) was crossed in minute 1
    at(t0 + 160_000);
    await ex.getOpenStops(S);
    expect(await ex.getPosition(S)).toBeNull();
    const exit = (await ex.getFills(S, 0)).at(-1)!;
    expect(exit.price).toBe(90);
    expect(exit.time).toBe(t0 + 60_000);
  });

  it("review 5795b4c #2: a reduce-only close is simulated at the contract price when the mark endpoint is down", async () => {
    at(t0 + 10_000);
    const bars = [bar(t0, 100, 100, 99, 100)];
    const timed = { contract: { price: 98.7, time: t0 + 69_000 } };
    const base = md2({ v: 100 }, bars, [{ ...bars[0]! }], timed);
    let markDown = false;
    const ex = new PaperExchange({ ...base, getMarkPrice: async () => { if (markDown) throw new Error("premiumIndex down"); return 100; } }, newPaperState(1000), { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    markDown = true;
    at(t0 + 70_000);
    const f = await order(ex, "SELL", 1, "x", true);
    expect(f.executedQty).toBe(1);
    expect(f.avgPrice).toBe(98.7);
    await expect(order(ex, "BUY", 1, "e2")).rejects.toThrow(/premiumIndex down/); // opening still needs the mark
  });

  it("review 5795b4c #4: a mark gap older than 5 minutes is recorded, never filled from contract prices", async () => {
    at(t0 + 10_000);
    const contract = [bar(t0, 100, 100, 99, 100), bar(t0 + 60_000, 100, 100, 90, 99), bar(t0 + 120_000, 99, 99.5, 98.5, 99)];
    const marks = [bar(t0, 100, 100, 99, 100), bar(t0 + 120_000, 99, 99.5, 98.5, 99)]; // minute 1 never gets a mark kline
    const state = newPaperState(1000);
    const ex = new PaperExchange(md2({ v: 100 }, contract, marks), state, { takerFee: 0, slippage: 0 });
    await order(ex, "BUY", 1, "e");
    await ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 95, clientId: "s" });
    at(t0 + 60_000 * 9);
    await ex.getOpenStops(S);
    expect(await ex.getPosition(S)).not.toBeNull(); // the contract wick to 90 books nothing
    expect(state.ambiguous?.some((a) => a.ref === "mark-gap" && a.barOpenTime === t0 + 60_000)).toBe(true);
  });
});
