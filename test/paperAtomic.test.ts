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
    getClosedCandlesObserved: async () => ({ candles: [], observedFrom: 0, observedTo: 0 }),
    getFilters: async (s) => ({ ...FILTERS, symbol: s }),
    getMarkPrice: async () => mark.v,
    getKlinesSince: async (_s, _i, start) => [bar(T0), bar(T0 + 60_000), bar(T0 + 120_000)].filter((b) => b.openTime >= start),
    getMarkKlinesSince: async (_s, _i, start) => [bar(T0), bar(T0 + 60_000), bar(T0 + 120_000)].filter((b) => b.openTime >= start),
  };
}

/**
 * A durable, versioned store (compare-and-set like PgRepo.casState) that can crash before the write, lose
 * the response after it committed, or time out and commit LATER (when `flushLate()` is called).
 */
function store() {
  const st = { v: null as PaperState | null, mode: "ok" as "ok" | "crash-before-write" | "lost-response" | "late" };
  let late: (() => void) | null = null;
  const apply = (next: PaperState, expected: number) => {
    if ((st.v?.version ?? 0) !== expected) return false;
    st.v = structuredClone(next);
    return true;
  };
  return {
    st,
    persist: async (next: PaperState, expected: number) => {
      if (st.mode === "crash-before-write") throw new Error("process died before the write");
      if (st.mode === "late") { const n = structuredClone(next); late = () => { apply(n, expected); }; throw new Error("write timed out (still in flight)"); }
      const ok = apply(next, expected);
      if (st.mode === "lost-response") throw new Error("write committed, response lost");
      return ok;
    },
    load: async () => (st.v ? structuredClone(st.v) : null),
    flushLate: () => { late?.(); late = null; },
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

  it("review 17bf343 #1: a write that times out and lands after the reload is never overwritten by a stale snapshot", async () => {
    at(T0 + 10_000);
    const mark = { v: 100 };
    const db = store();
    const ex = new PaperExchange(md(mark), newPaperState(START), cfg(db));
    await ex.prepareSymbol(S, 2);
    await order(ex, "BUY", 1, "entry");
    db.st.mode = "late";
    await expect(order(ex, "SELL", 0.4, "partial", true)).rejects.toThrow(/timed out/); // reload sees the old account
    expect(ex.state.positions[S]!.quantity).toBe(1);
    db.flushLate(); // ... and now the first write lands: 0.6 left in the store
    db.st.mode = "ok";
    expect(db.st.v!.positions[S]!.quantity).toBeCloseTo(0.6, 12);
    // The next call would write the stale in-memory account: the version check refuses it and reloads.
    await expect(ex.placeStop({ symbol: S, side: "SELL", quantity: 1, stopPrice: 90, clientId: "s" })).rejects.toThrow(/version conflict/);
    expect(db.st.v!.positions[S]!.quantity).toBeCloseTo(0.6, 12);
    expect(ex.state.positions[S]!.quantity).toBeCloseTo(0.6, 12);
    expect((await order(ex, "SELL", 0.4, "partial", true)).reused).toBe(true); // the retry is the landed fill
    assertConsistent(ex.state);
  });

  it("review 17bf343 #2: a save during a running call writes nothing of that call", async () => {
    at(T0 + 10_000);
    const mark = { v: 100 };
    const db = store();
    let release!: () => void;
    let failIt = false;
    const gate = new Promise<void>((r) => { release = r; });
    const base = md(mark);
    const ex = new PaperExchange({
      ...base,
      getFundingHistory: async () => [{ time: T0 + 20_000, rate: 0.001, markPrice: 100 }],
      getMarkPrice: async (s2) => { if (failIt) { await gate; throw new Error("mark down"); } return base.getMarkPrice(s2); },
    }, newPaperState(START), cfg(db));
    await ex.prepareSymbol(S, 2);
    await order(ex, "BUY", 1, "entry");
    const before = structuredClone(db.st.v!);
    failIt = true;
    at(T0 + 30_000); // a funding settlement is now due
    const running = order(ex, "BUY", 1, "add"); // settles funding, then blocks inside the call
    await new Promise((r) => setTimeout(r, 0));
    expect(ex.state.wallet).not.toBe(before.wallet); // the call's intermediate state exists in memory
    expect(await ex.persistNow()).toBe(false); // shutdown save while the call runs: nothing written
    release();
    await expect(running).rejects.toThrow(/mark down/);
    expect(db.st.v).toEqual(before);
  });

  it("review 17bf343 #3: on an empty store a failed first write does not block recovery", async () => {
    at(T0 + 10_000);
    const db = store();
    const ex = new PaperExchange(md({ v: 100 }), newPaperState(START), cfg(db));
    db.st.mode = "crash-before-write"; // the very first write never lands
    await expect(ex.prepareSymbol(S, 2)).rejects.toThrow(/died/);
    db.st.mode = "ok";
    await ex.prepareSymbol(S, 2);
    await order(ex, "BUY", 1, "entry");
    expect(db.st.v!.version).toBeGreaterThan(0);
    expect(db.st.v!.positions[S]!.quantity).toBe(1);
  });

  it("review 5f1ed38: fills, funding and balance never come from a stale snapshot after a lost response", async () => {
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
    expect(db.st.v!.fills[S]).toHaveLength(2); // the close is durable
    // Store unreadable: every read refuses instead of answering with the one-fill snapshot.
    await expect(ex.getFills(S, 0)).rejects.toThrow(/db down/);
    await expect(ex.getFundingFees(S, 0)).rejects.toThrow(/db down/);
    await expect(ex.getBalance()).rejects.toThrow(/db down/);
    loadFails = false;
    expect(await ex.getFills(S, 0)).toHaveLength(2);
    expect((await ex.getBalance()).equity).toBeCloseTo(db.st.v!.wallet, 9); // flat mark: equity = wallet + 0 unrealized on 6
  });
});
