// Review f37a80f P2 #6: the paper account (wallet, fills, fees, position, client ids) is persisted as
// one snapshot inside every state-changing call, so a crash or a lost response never splits it.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Candle } from "../src/core/types.js";
import { newPaperState, PaperExchange, type MarketData, type PaperState } from "../src/exchange/paper.js";
import { FILTERS } from "./helpers.js";

const S = "BTCUSDT";
const T0 = Date.UTC(2025, 0, 1);
const START = 1000;
const FEE = 0.001;
const bar = (t: number): Candle => ({ openTime: t, closeTime: t + 59_999, open: 100, high: 100.5, low: 99.5, close: 100, volume: 1 });

function md(mark: { v: number }): MarketData {
  return {
    getServerTime: async () => Date.now(),
    getClosedCandles: async () => [],
    getFilters: async (s) => ({ ...FILTERS, symbol: s }),
    getMarkPrice: async () => mark.v,
    getKlinesSince: async (_s, _i, start) => [bar(T0), bar(T0 + 60_000), bar(T0 + 120_000)].filter((b) => b.openTime >= start),
    getMarkKlinesSince: async (_s, _i, start) => [bar(T0), bar(T0 + 60_000), bar(T0 + 120_000)].filter((b) => b.openTime >= start),
  };
}

/** A durable store that can crash before the write or lose the response after it committed. */
function store() {
  const st = { v: null as PaperState | null, mode: "ok" as "ok" | "crash-before-write" | "lost-response" };
  return {
    st,
    persist: async (s: PaperState) => {
      if (st.mode === "crash-before-write") throw new Error("process died before the write");
      st.v = structuredClone(s);
      if (st.mode === "lost-response") throw new Error("write committed, response lost");
    },
    load: async () => (st.v ? structuredClone(st.v) : null),
  };
}

/** The account must reconcile: wallet = start + realized - fees - funding; position = buys - sells. */
function assertConsistent(s: PaperState) {
  const fills = s.fills[S] ?? [];
  const realized = fills.reduce((a, f) => a + f.realizedPnl, 0);
  const fees = fills.reduce((a, f) => a + f.commission, 0);
  expect(s.wallet).toBeCloseTo(START + realized - fees - (s.fundingPaid ?? 0), 9);
  const net = fills.reduce((a, f) => a + (f.side === "BUY" ? f.qty : -f.qty), 0);
  expect(s.positions[S]?.quantity ?? 0).toBeCloseTo(Math.abs(net), 12);
  expect(Object.keys(s.orders).length).toBe(fills.length);
}

const cfg = (db: ReturnType<typeof store>) => ({ takerFee: FEE, slippage: 0, persist: db.persist, load: db.load });
const order = (ex: PaperExchange, side: "BUY" | "SELL", quantity: number, id: string, reduceOnly = false) =>
  ex.marketOrder({ symbol: S, side, quantity, reduceOnly, clientOrderId: id });

describe("paper account persisted atomically per call", () => {
  afterEach(() => { vi.useRealTimers(); });
  const at = (t: number) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(t); };

  it("a crash during a partial close leaves wallet, fees and remaining quantity consistent after restart", async () => {
    at(T0 + 10_000);
    const mark = { v: 100 };
    const db = store();
    const ex = new PaperExchange(md(mark), newPaperState(START), cfg(db));
    await ex.prepareSymbol(S, 2);
    await order(ex, "BUY", 10, "entry");
    mark.v = 110;
    at(T0 + 70_000);
    db.st.mode = "crash-before-write";
    await expect(order(ex, "SELL", 4, "partial", true)).rejects.toThrow(/died/);
    // Restart from what is durable: the close never happened, and the account adds up.
    const r1 = new PaperExchange(md(mark), structuredClone(db.st.v!), cfg(db));
    expect(r1.state.positions[S]!.quantity).toBe(10);
    expect(r1.state.wallet).toBeCloseTo(START - 10 * 100 * FEE, 9);
    assertConsistent(r1.state);
    expect(ex.state.positions[S]!.quantity).toBe(10); // the crashed call left memory untouched too
    // The retried partial close succeeds once; another restart still adds up.
    db.st.mode = "ok";
    await order(r1, "SELL", 4, "partial", true);
    const r2 = new PaperExchange(md(mark), structuredClone(db.st.v!), cfg(db));
    expect(r2.state.positions[S]!.quantity).toBe(6);
    expect(r2.state.wallet).toBeCloseTo(START - 10 * 100 * FEE + 4 * 10 - 4 * 110 * FEE, 9);
    assertConsistent(r2.state);
  });

  it("a committed write with a lost response is not booked twice when the same client id is retried", async () => {
    at(T0 + 10_000);
    const mark = { v: 100 };
    const db = store();
    const ex = new PaperExchange(md(mark), newPaperState(START), cfg(db));
    await ex.prepareSymbol(S, 2);
    await order(ex, "BUY", 10, "entry");
    mark.v = 110;
    at(T0 + 70_000);
    db.st.mode = "lost-response";
    await expect(order(ex, "SELL", 4, "partial", true)).rejects.toThrow(/response lost/);
    db.st.mode = "ok";
    const committed = structuredClone(db.st.v!);
    // Same process retries the same client id: the store (not the pre-call snapshot) is the truth.
    const again = await order(ex, "SELL", 4, "partial", true);
    expect(again.reused).toBe(true);
    expect(ex.state.fills[S]).toHaveLength(2);
    expect(ex.state.wallet).toBeCloseTo(committed.wallet, 9);
    assertConsistent(ex.state);
    // After a restart the retry is also a no-op.
    const r = new PaperExchange(md(mark), structuredClone(db.st.v!), cfg(db));
    const third = await order(r, "SELL", 4, "partial", true);
    expect(third.reused).toBe(true);
    expect(r.state.fills[S]).toHaveLength(2);
    expect(r.state.positions[S]!.quantity).toBe(6);
    expect(r.state.wallet).toBeCloseTo(committed.wallet, 9);
    assertConsistent(r.state);
  });

  it("while the store cannot be read back, every call refuses instead of acting on a stale account", async () => {
    at(T0 + 10_000);
    const mark = { v: 100 };
    const db = store();
    let loadFails = false;
    const ex = new PaperExchange(md(mark), newPaperState(START), {
      ...cfg(db), load: async () => { if (loadFails) throw new Error("db down"); return db.load(); },
    });
    await ex.prepareSymbol(S, 2);
    await order(ex, "BUY", 10, "entry");
    db.st.mode = "lost-response";
    loadFails = true;
    await expect(order(ex, "SELL", 4, "partial", true)).rejects.toThrow(/response lost/);
    db.st.mode = "ok";
    await expect(order(ex, "SELL", 4, "partial", true)).rejects.toThrow(/db down/);
    loadFails = false;
    expect((await order(ex, "SELL", 4, "partial", true)).reused).toBe(true);
    assertConsistent(ex.state);
  });

  it("the tick-end save never writes a stale snapshot over a committed write whose response was lost", async () => {
    at(T0 + 10_000);
    const mark = { v: 100 };
    const db = store();
    let loadFails = false;
    const ex = new PaperExchange(md(mark), newPaperState(START), {
      ...cfg(db), load: async () => { if (loadFails) throw new Error("db down"); return db.load(); },
    });
    await ex.prepareSymbol(S, 2);
    await order(ex, "BUY", 10, "entry");
    db.st.mode = "lost-response";
    loadFails = true;
    await expect(order(ex, "SELL", 4, "partial", true)).rejects.toThrow(/response lost/);
    db.st.mode = "ok";
    const committed = structuredClone(db.st.v!);
    expect(await ex.persistNow()).toBe(false); // cannot read the store back: writes nothing
    expect(db.st.v).toEqual(committed);
    loadFails = false;
    expect(await ex.persistNow()).toBe(true); // reloads first: the committed close survives
    expect(db.st.v!.positions[S]!.quantity).toBe(6);
    expect(ex.state.positions[S]!.quantity).toBe(6);
  });
});
