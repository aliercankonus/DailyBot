// Phase 4-6 (second external review, 2026-11-30): stalled database, database outage, delayed
// exchange visibility, unknown exchange state, restart recovery, structured health, net PnL.
// Compound failures are combined on purpose.
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryRepo, type PositionRow } from "../src/db/repo.js";
import { clientId, Engine, type EngineConfig, type KillSwitch } from "../src/engine/engine.js";
import { createTrendBreakout } from "../src/strategy/trendBreakout.js";
import { candlesFromCloses, FakeExchange, H4, uptrend, primed } from "./helpers.js";

const cfg: EngineConfig = {
  symbols: ["BTCUSDT"], interval: "4h", intervalMs: H4, riskPerTrade: 0.01, maxLeverage: 3,
  maxOpenPositions: 3, dailyLossLimit: 0.03, maxDrawdown: 0.15, maxCandleDelayMs: 15 * 60_000,
  roundTripCostPct: 0.002,
};
const two: EngineConfig = { ...cfg, symbols: ["BTCUSDT", "ETHUSDT"] };
const strategy = createTrendBreakout();
const allCandles = candlesFromCloses(uptrend());
const signalIdx = (() => {
  for (let i = strategy.warmup; i <= allCandles.length; i++) if (strategy.evaluate("BTCUSDT", allCandles.slice(0, i))) return i - 1;
  throw new Error("fixture never signals");
})();

let ex: FakeExchange;
let repo: MemoryRepo;
let sent: string[];
let n = 0;
const DB_MS = 30;
const mk = (c: EngineConfig = cfg) => primed(new Engine({
  exchange: ex, repo, strategy, cfg: c, now: () => ex.now, newId: () => `pos${++n}`, sleep: async () => {}, dbTimeoutMs: DB_MS,
  notifier: { send: async (_l, t) => void sent.push(t) },
}));
let engine: Engine;
function at(i: number) {
  ex.now = allCandles[i]!.closeTime + 60_000;
  for (const s of Object.keys(ex.candles)) ex.mark[s] = allCandles[i]!.close;
}
const hang = () => new Promise<never>(() => {});
const closes = () => ex.calls.filter((c) => c.startsWith("market") && c.includes("reduce"));
const markets = () => ex.calls.filter((c) => c.startsWith("market"));
/** Fails the test instead of hanging forever when a tick blocks. */
const bounded = <T>(p: Promise<T>, ms = 2000) => Promise.race([p, new Promise<never>((_, r) => setTimeout(() => r(new Error(`blocked > ${ms}ms`)), ms))]);

beforeEach(() => {
  ex = new FakeExchange();
  ex.candles.BTCUSDT = allCandles;
  repo = new MemoryRepo();
  sent = [];
  engine = mk();
});

describe("F01/F02: a stalled database never delays protection or the emergency close", () => {
  it("F01: stop fails and the row insert hangs: the position is closed at market anyway, in bounded time", async () => {
    at(signalIdx);
    ex.failPlaceStop = true;
    repo.insertPosition = hang;
    await bounded(engine.tick());
    expect(ex.positions.BTCUSDT).toBeUndefined();
    expect(closes()).toHaveLength(1);
  });

  it("F02: event writes hang: stop retries, the lookup and the emergency close still run in bounded time", async () => {
    at(signalIdx);
    ex.failPlaceStop = true;
    repo.recordEvent = hang;
    await bounded(engine.tick());
    expect(ex.positions.BTCUSDT).toBeUndefined();
  });

  it("F02 compound: every database call hangs while a position is open and its stop vanished: the stop is restored", async () => {
    at(signalIdx);
    await engine.tick();
    ex.stops = [];
    for (const k of ["getOpenPosition", "updatePosition", "recordEvent", "setState", "getState", "recordEquity", "listOpenPositions", "recordSignal"] as const) {
      (repo as unknown as Record<string, unknown>)[k] = hang;
    }
    ex.now += 60_000;
    const r = await bounded(engine.tick(), 3000);
    expect(ex.stops).toHaveLength(1);
    expect(r.status).toBe("database_unavailable");
    expect(r.ready).toBe(false);
  });
});

describe("F03: reconciliation without the database", () => {
  it("a known position keeps its stop while PostgreSQL is down (stop restored from the last verified state)", async () => {
    at(signalIdx);
    await engine.tick();
    const stopPrice = ex.stops[0]!.stopPrice;
    ex.stops = [];
    repo.getOpenPosition = async () => { throw new Error("connection refused"); };
    ex.now += 60_000;
    await engine.tick();
    expect(ex.stops).toHaveLength(1);
    expect(ex.stops[0]!.stopPrice).toBeCloseTo(stopPrice, 6);
    expect(closes()).toHaveLength(0);
  });

  it("an unverified position is never touched while PostgreSQL is down after a restart; entries stay blocked", async () => {
    ex.candles.ETHUSDT = allCandles;
    at(signalIdx);
    ex.positions.BTCUSDT = { symbol: "BTCUSDT", side: "LONG", quantity: 1, entryPrice: 100 };
    engine = mk(two); // fresh process: no verified ownership in memory
    repo.getOpenPosition = async () => { throw new Error("connection refused"); };
    const r = await engine.tick();
    expect(ex.stops).toHaveLength(0);
    expect(closes()).toHaveLength(0);
    expect(ex.positions.ETHUSDT).toBeUndefined();
    expect(r.status).toBe("execution_unsafe");
    expect(sent.some((t) => /ownership/i.test(t))).toBe(true);
  });

  it("a quantity mismatch is protected even when recording the new quantity fails", async () => {
    at(signalIdx);
    await engine.tick();
    const q = ex.positions.BTCUSDT!.quantity;
    ex.positions.BTCUSDT = { ...ex.positions.BTCUSDT!, quantity: q * 2 };
    const orig = repo.updatePosition.bind(repo);
    repo.updatePosition = async (id: string, p: Partial<PositionRow>) => { if ("quantity" in p) throw new Error("db down"); return orig(id, p); };
    ex.now += 60_000;
    await engine.tick();
    expect(ex.stops.reduce((a, s) => Math.max(a, s.quantity), 0)).toBeGreaterThanOrEqual(q * 2 - 1e-9);
  });
});

describe("F04 and delayed visibility", () => {
  it("F04: when the exchange shows more than the fill reported, the whole exposure is protected in the same tick", async () => {
    at(signalIdx);
    const orig = ex.marketOrder.bind(ex);
    ex.marketOrder = async (p) => {
      const f = await orig(p);
      if (!p.reduceOnly) ex.positions.BTCUSDT = { ...ex.positions.BTCUSDT!, quantity: p.quantity * 1.5 };
      return f;
    };
    await engine.tick();
    const live = ex.positions.BTCUSDT!.quantity;
    expect(ex.stops.some((s) => s.quantity >= live - 1e-9)).toBe(true);
    expect((await repo.getOpenPosition("BTCUSDT"))!.quantity).toBe(live);
  });

  it("a reused fill whose position is not visible yet gets an exchange stop at once (no 60 s gap), adopted later", async () => {
    at(signalIdx);
    const id = clientId("BTCUSDT", allCandles[signalIdx]!.openTime, "E");
    ex.orders.set(id, { orderId: "R1", clientOrderId: id, status: "FILLED", executedQty: 1, avgPrice: ex.mark.BTCUSDT! });
    // The fill is real but the position endpoint lags beyond the re-checks.
    await engine.tick();
    expect(ex.stops).toHaveLength(1);
    expect(await repo.getOpenPosition("BTCUSDT")).toBeNull();
    ex.positions.BTCUSDT = { symbol: "BTCUSDT", side: "LONG", quantity: 1, entryPrice: ex.mark.BTCUSDT! };
    ex.now += 60_000;
    await engine.tick();
    expect(ex.stops).toHaveLength(1); // adopted, not duplicated
    expect((await repo.getOpenPosition("BTCUSDT"))!.stopOrderId).toBe(ex.stops[0]!.id);
  });

  it("the same stop is removed next tick when the reused fill was old and no position appears", async () => {
    at(signalIdx);
    const id = clientId("BTCUSDT", allCandles[signalIdx]!.openTime, "E");
    ex.orders.set(id, { orderId: "OLD", clientOrderId: id, status: "FILLED", executedQty: 1, avgPrice: 100 });
    await engine.tick();
    ex.now += 11 * 60_000;
    await engine.tick();
    expect(ex.stops).toHaveLength(0);
    expect(await repo.getOpenPosition("BTCUSDT")).toBeNull();
  });
});

describe("F05: unknown exchange state is not confirmed absence", () => {
  it("an unreadable stop list is UNKNOWN, not ABSENT: no blind re-placement or close, reported as a failed reconcile", async () => {
    at(signalIdx);
    await engine.tick();
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    ex.stops = [];
    let queries = 0;
    ex.getOpenStops = async () => { queries++; throw new Error("openOrders timeout"); };
    ex.failPlaceStop = true;
    ex.now += 60_000;
    await engine.tick();
    // The stop list is unreadable: reconcile cannot verify protection and reports it (never "no stop").
    expect(repo.events.some((e) => e.kind === "SYMBOL_ERROR")).toBe(true);
    expect(queries).toBeGreaterThan(0);
    expect(ex.positions.BTCUSDT).toBeDefined(); // a position is not closed just because a query failed
    void pos;
  });

  it("an unknown stop state with a reachable lookup later resolves to PRESENT without closing", async () => {
    at(signalIdx);
    const orig = ex.placeStop.bind(ex);
    const origQ = ex.getOpenStops.bind(ex);
    let fail = 1;
    ex.placeStop = async (p) => { const s = await orig(p); if (fail-- > 0) throw new Error("timeout"); return s; };
    let qFail = 0; // the stop query starts failing once the entry has filled (pre-check UNKNOWN)
    const origM = ex.marketOrder.bind(ex);
    ex.marketOrder = async (p) => { const f = await origM(p); if (!p.reduceOnly) qFail = 1; return f; };
    ex.getOpenStops = async (s: string) => { if (qFail-- > 0) throw new Error("openOrders timeout"); return origQ(s); };
    await engine.tick();
    expect(ex.positions.BTCUSDT).toBeDefined();
    expect(ex.stops).toHaveLength(1);
    expect(closes()).toHaveLength(0);
  });
});

describe("F05 during placement", () => {
  it("placement fails and the lookup stays UNKNOWN after a re-query: flagged PROTECTION_UNKNOWN, then fail-safe close", async () => {
    at(signalIdx);
    let queries = 0;
    const origQ = ex.getOpenStops.bind(ex);
    let broken = false;
    const origM = ex.marketOrder.bind(ex);
    ex.marketOrder = async (p) => { const f = await origM(p); if (!p.reduceOnly) broken = true; return f; };
    ex.getOpenStops = async (s: string) => { if (broken) { queries++; throw new Error("openOrders timeout"); } return origQ(s); };
    ex.failPlaceStop = true;
    await engine.tick();
    expect(repo.events.some((e) => e.kind === "PROTECTION_UNKNOWN")).toBe(true);
    expect(queries).toBeGreaterThanOrEqual(3); // pre-check + lookup + one re-query
    expect(ex.positions.BTCUSDT).toBeUndefined(); // unverifiable protection: flat is the safe side
  });
});

describe("persistent halt and restart recovery", () => {
  it("after a restart that lost the in-memory halt, unresolved exposure is re-detected and entries stay blocked", async () => {
    ex.candles.ETHUSDT = allCandles;
    at(signalIdx);
    // A recorded BTC position whose stop is gone; stop placement and closing both fail.
    ex.positions.BTCUSDT = { symbol: "BTCUSDT", side: "LONG", quantity: 1, entryPrice: 100 };
    await repo.insertPosition({
      id: "old", symbol: "BTCUSDT", side: "LONG", status: "OPEN", quantity: 1, entryPrice: 100, entryTime: ex.now - H4,
      entryCandleOpenTime: allCandles[signalIdx]!.openTime, initialStop: 95, stop: 95, stopOrderId: null, leverage: 2, riskAmount: 5,
      exitPrice: null, exitTime: null, exitReason: null, realizedPnl: null, fees: null, strategy: "x",
    });
    ex.failPlaceStop = true;
    const orig = ex.marketOrder.bind(ex);
    ex.marketOrder = async (p) => { if (p.reduceOnly) throw new Error("exchange down"); return orig(p); };
    const origSet = repo.setState.bind(repo);
    repo.setState = async (k: string, v: unknown) => { if (k === "killSwitch") throw new Error("db down"); return origSet(k, v as never); };
    engine = mk(two); // restarted process, empty memory
    const r = await engine.tick();
    expect(ex.positions.ETHUSDT).toBeUndefined();
    expect(r.status).toBe("execution_unsafe");
    expect(sent.some((t) => /CRITICAL/.test(t))).toBe(true);
    expect((await repo.getState<KillSwitch>("killSwitch"))?.on ?? false).toBe(false); // could not be stored...
    repo.setState = origSet; // ...database back: stored on the next tick
    ex.now += 60_000;
    await engine.tick();
    expect((await repo.getState<KillSwitch>("killSwitch"))?.on).toBe(true);
  });
});

describe("Phase 5: structured health", () => {
  it("classifies healthy, exchange unavailable and execution unsafe; liveness is separate from readiness", async () => {
    at(signalIdx - 1);
    let r = await engine.tick();
    expect(r).toMatchObject({ status: "healthy", ready: true, completed: true });
    ex.failBalance = true;
    ex.getPosition = async () => { throw new Error("fetch failed"); };
    ex.now += 60_000;
    r = await engine.tick();
    expect(r).toMatchObject({ status: "exchange_unavailable", ready: false, completed: true });
  });
});

describe("Phase 6: net PnL includes fees and attributable funding", () => {
  it("a strategy/emergency close books entry fee, exit fee and funding paid while the position was open", async () => {
    at(signalIdx);
    ex.commissionRate = 0.0004;
    await engine.tick();
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    ex.fundingFees.BTCUSDT = [
      { time: pos.entryTime - 3600_000, amount: -50 }, // before the entry: not this position's
      { time: pos.entryTime + 3600_000, amount: -1.25 },
    ];
    ex.now += 2 * 3600_000;
    expect(await engine.closeAtMarket(pos, "TEST")).toBe(true);
    const row = repo.positions.find((p) => p.id === pos.id)!;
    const gross = (ex.mark.BTCUSDT! - pos.entryPrice) * pos.quantity;
    expect(row.realizedPnl!).toBeCloseTo(gross - row.fees! - 1.25, 6);
  });

  it("an exchange-side stop-out books funding too; unavailable funding is flagged, never silently zero", async () => {
    at(signalIdx);
    await engine.tick();
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    ex.fundingFees.BTCUSDT = [{ time: pos.entryTime + 1000, amount: 2 }];
    ex.now += 60_000;
    ex.triggerStop("BTCUSDT", ex.stops[0]!.stopPrice);
    await engine.tick();
    const row = repo.positions.find((p) => p.id === pos.id)!;
    const fill = ex.fills.BTCUSDT!.at(-1)!;
    expect(row.realizedPnl!).toBeCloseTo(fill.realizedPnl - row.fees! + 2, 6);

    // Second position: funding endpoint down.
    ex.getFundingFees = async () => { throw new Error("income timeout"); };
    const p2 = { ...pos, id: "p2", status: "OPEN" as const };
    await repo.insertPosition(p2);
    ex.positions.BTCUSDT = { symbol: "BTCUSDT", side: "LONG", quantity: pos.quantity, entryPrice: pos.entryPrice };
    expect(await engine.closeAtMarket(p2, "TEST")).toBe(true);
    expect(repo.events.some((e) => e.kind === "FUNDING_UNKNOWN")).toBe(true);
  });
});

describe("second review round", () => {
  it("a database failure that surfaces after the tick ended does not mark the next tick", async () => {
    at(signalIdx - 1);
    let fail = false;
    const orig = repo.recordEvent.bind(repo);
    repo.recordEvent = async (e) => { if (fail) await new Promise((r) => setTimeout(r, DB_MS * 2)); return orig(e); };
    fail = true;
    ex.failBalance = true; // makes the tick log an event that will time out after the tick
    await engine.tick();
    fail = false;
    ex.failBalance = false;
    await new Promise((r) => setTimeout(r, DB_MS * 3)); // the late timeout fires now, between ticks
    ex.now += 60_000;
    const r = await engine.tick();
    expect(r.status).toBe("healthy");
  });

  it("a funding read failure alone does not make a tick not-ready", async () => {
    at(signalIdx);
    await engine.tick();
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    ex.getFundingFees = async () => { throw new Error("income timeout"); };
    ex.now += 60_000;
    await engine.closeAtMarket(pos, "TEST");
    ex.now += 60_000;
    const r = await engine.tick();
    expect(r.ready).toBe(true);
  });

  it("ownership learned before a close is forgotten once the symbol is flat, even while the database is down", async () => {
    at(signalIdx);
    await engine.tick();
    repo.getOpenPosition = async () => { throw new Error("connection refused"); };
    ex.now += 60_000;
    ex.triggerStop("BTCUSDT", ex.stops[0]!.stopPrice); // the engine's stop fills during the outage
    await engine.tick();
    // A manual same-side position appears while the database is still down: never treated as ours.
    ex.positions.BTCUSDT = { symbol: "BTCUSDT", side: "LONG", quantity: 3, entryPrice: 100 };
    ex.now += 60_000;
    const r = await engine.tick();
    expect(ex.stops).toHaveLength(0);
    expect(closes()).toHaveLength(0);
    expect(r.status).toBe("execution_unsafe");
  });

  it("a momentary blank position read does not leave a stale exit-wait marker behind", async () => {
    at(signalIdx);
    await engine.tick();
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    const saved = ex.positions.BTCUSDT!;
    delete ex.positions.BTCUSDT; // flicker: position invisible, no exit fills
    ex.now += 60_000;
    await engine.tick();
    expect(await repo.getState(`exitWait:${pos.id}`)).not.toBeNull();
    ex.positions.BTCUSDT = saved; // visible again
    ex.now += 60_000;
    await engine.tick();
    expect(await repo.getState(`exitWait:${pos.id}`)).toBeNull();
  });
});
