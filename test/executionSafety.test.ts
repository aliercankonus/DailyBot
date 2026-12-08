// Regression and fault-injection tests for the execution-safety review (2026-11-30):
// database failures, lost exchange responses, partial fills, process restarts.
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryRepo, type PositionRow } from "../src/db/repo.js";
import { clientId, clientPrefixFor, Engine, longestClientId, type EngineConfig, type KillSwitch, type PendingEntry } from "../src/engine/engine.js";
import type { Notifier } from "../src/notify/notifier.js";
import type { StopOrder } from "../src/exchange/types.js";
import { createTrendBreakout } from "../src/strategy/trendBreakout.js";
import { candlesFromCloses, FakeExchange, H4, uptrend, primed } from "./helpers.js";

const cfg: EngineConfig = {
  symbols: ["BTCUSDT"], interval: "4h", intervalMs: H4, riskPerTrade: 0.01, maxLeverage: 3,
  maxOpenPositions: 3, dailyLossLimit: 0.03, maxDrawdown: 0.15, maxCandleDelayMs: 15 * 60_000,
  roundTripCostPct: 0.002,
};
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
const mk = (c: EngineConfig = cfg) => primed(new Engine({
  exchange: ex, repo, strategy, cfg: c, now: () => ex.now, newId: () => `pos${++n}`, sleep: async () => {},
  notifier: { send: async (_l, t) => void sent.push(t) } satisfies Notifier,
}));
let engine: Engine;

function at(i: number) {
  ex.now = allCandles[i]!.closeTime + 60_000;
  for (const s of Object.keys(ex.candles)) ex.mark[s] = allCandles[i]!.close;
}
const kill = async () => (await repo.getState<KillSwitch>("killSwitch"))?.on ?? false;
const markets = () => ex.calls.filter((c) => c.startsWith("market"));
const closes = () => ex.calls.filter((c) => c.startsWith("market") && c.includes("reduce"));
const stopCalls = () => ex.calls.filter((c) => c.startsWith("stop"));

beforeEach(() => {
  ex = new FakeExchange();
  ex.candles.BTCUSDT = allCandles;
  repo = new MemoryRepo();
  sent = [];
  engine = mk();
});

describe("database failure does not unprotect or close a position", () => {
  it("bug: a failed stop-id write after a successful stop no longer closes the position", async () => {
    at(signalIdx);
    const orig = repo.updatePosition.bind(repo);
    repo.updatePosition = async (id: string, patch: Partial<PositionRow>) => {
      if ("stopOrderId" in patch) throw new Error("db down");
      return orig(id, patch);
    };
    await engine.tick();
    expect(ex.positions.BTCUSDT).toBeDefined();
    expect(ex.stops).toHaveLength(1);
    expect(closes()).toHaveLength(0);
    expect(await kill()).toBe(false);
    // Database back: the next reconcile adopts the existing stop instead of placing another one.
    repo.updatePosition = orig;
    ex.now += 60_000;
    await engine.tick();
    expect(ex.stops).toHaveLength(1);
    expect((await repo.getOpenPosition("BTCUSDT"))!.stopOrderId).toBe(ex.stops[0]!.id);
  });

  it("bug: the stop is placed before the position row, so an insert failure leaves the fill protected", async () => {
    at(signalIdx);
    const orig = repo.insertPosition.bind(repo);
    let fail = true;
    repo.insertPosition = async (p: PositionRow) => {
      if (fail) { fail = false; throw new Error("db down"); }
      return orig(p);
    };
    await engine.tick();
    expect(ex.positions.BTCUSDT).toBeDefined();
    expect(ex.stops).toHaveLength(1);            // protected in the same tick
    expect(closes()).toHaveLength(0);
    ex.now += 60_000;
    await engine.tick();                          // database back: adopt, no second stop, no second entry
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    expect(ex.stops).toHaveLength(1);
    expect(pos.stopOrderId).toBe(ex.stops[0]!.id);
    expect(markets()).toHaveLength(1);
  });

  it("a failed database write after a successful market close does not trip the kill switch; the close is booked later", async () => {
    at(signalIdx);
    await engine.tick();
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    const orig = repo.updatePosition.bind(repo);
    repo.updatePosition = async (id: string, patch: Partial<PositionRow>) => {
      if (patch.status === "CLOSED" && patch.exitReason === "TEST") throw new Error("db down");
      return orig(id, patch);
    };
    expect(await engine.closeAtMarket(pos, "TEST")).toBe(true);
    expect(ex.positions.BTCUSDT).toBeUndefined();
    expect(await kill()).toBe(false);
    repo.updatePosition = orig;
    ex.now += 60_000;
    await engine.tick();
    expect(repo.positions[0]!.status).toBe("CLOSED");
    expect(repo.positions[0]!.exitReason).toBe("EXCHANGE_CLOSE");
  });
});

describe("ambiguous exchange responses", () => {
  it("bug: a stop accepted by the exchange but reported as failed is found, not closed at market", async () => {
    at(signalIdx);
    const orig = ex.placeStop.bind(ex);
    let lose = true;
    ex.placeStop = async (p) => {
      const s = await orig(p);
      if (lose) { lose = false; throw new Error("timeout after 10000ms"); }
      return s;
    };
    await engine.tick();
    expect(ex.positions.BTCUSDT).toBeDefined();
    expect(ex.stops).toHaveLength(1);
    expect(closes()).toHaveLength(0);
    expect((await repo.getOpenPosition("BTCUSDT"))!.stopOrderId).toBe(ex.stops[0]!.id);
  });

  it("a market entry that filled but reported a timeout is protected in the same tick, without a second entry", async () => {
    at(signalIdx);
    const orig = ex.marketOrder.bind(ex);
    let lose = true;
    ex.marketOrder = async (p) => {
      const f = await orig(p);
      if (lose && !p.reduceOnly) { lose = false; throw new Error("timeout after 10000ms"); }
      return f;
    };
    await engine.tick();
    expect(ex.positions.BTCUSDT).toBeDefined();
    expect(ex.stops).toHaveLength(1);
    expect(await repo.getOpenPosition("BTCUSDT")).not.toBeNull();
    ex.now += 60_000;
    await engine.tick();
    expect(markets()).toHaveLength(1);
    expect(ex.stops).toHaveLength(1);
  });
});

describe("restart recovery", () => {
  it("adopts an existing valid stop after a restart instead of placing a duplicate", async () => {
    at(signalIdx);
    await engine.tick();
    const stopId = ex.stops[0]!.id;
    // The database lost the stop id (e.g. the write after a trailing update failed before the restart).
    const id = (await repo.getOpenPosition("BTCUSDT"))!.id;
    await repo.updatePosition(id, { stopOrderId: null });
    engine = mk(); // process restart
    ex.now += 60_000;
    await engine.tick();
    expect(ex.stops).toHaveLength(1);
    expect(stopCalls()).toHaveLength(1);
    expect((await repo.getOpenPosition("BTCUSDT"))!.stopOrderId).toBe(stopId);
  });

  it("process died after the stop but before the row: the new process adopts both, no duplicate stop or entry", async () => {
    at(signalIdx);
    const candle = allCandles[signalIdx]!;
    const pending: PendingEntry = {
      side: "LONG", clientOrderId: clientId("BTCUSDT", candle.openTime, "E"), candleOpenTime: candle.openTime,
      stopDistance: 3, leverage: 2, startedAt: ex.now, reason: "test",
    };
    await repo.setState(`pendingEntry:BTCUSDT`, pending);
    await repo.setState(`lastProcessed:BTCUSDT`, candle.openTime);
    await ex.marketOrder({ symbol: "BTCUSDT", side: "BUY", quantity: 1, reduceOnly: false, clientOrderId: pending.clientOrderId });
    const entryCandle = candle.openTime + H4;
    await ex.placeStop({ symbol: "BTCUSDT", side: "SELL", quantity: 1, stopPrice: ex.mark.BTCUSDT! - 3, clientId: clientId("BTCUSDT", entryCandle, "S0") });
    ex.calls = [];
    engine = mk();
    ex.now += 60_000;
    await engine.tick();
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    expect(pos).not.toBeNull();
    expect(ex.stops).toHaveLength(1);
    expect(stopCalls()).toHaveLength(0);
    expect(markets()).toHaveLength(0);
    expect(pos.stopOrderId).toBe(ex.stops[0]!.id);
  });

  it("bug: a stale stop at the wrong price does not count as protection", async () => {
    at(signalIdx);
    await engine.tick();
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    // Replace the real stop by one of ours far below the recorded stop (e.g. a leftover).
    const stale: StopOrder = { ...ex.stops[0]!, id: "STALE", clientId: clientId("BTCUSDT", 1, "Sold"), stopPrice: pos.stop * 0.5 };
    ex.stops = [stale];
    ex.now += 60_000;
    await engine.tick();
    const good = ex.stops.filter((s) => s.stopPrice >= pos.stop - 0.1);
    expect(good).toHaveLength(1);
    expect((await repo.getOpenPosition("BTCUSDT"))!.stopOrderId).toBe(good[0]!.id);
  });
});

describe("partial fills", () => {
  it("protects exactly the filled quantity, then covers the rest when it fills later", async () => {
    at(signalIdx);
    const orig = ex.marketOrder.bind(ex);
    ex.marketOrder = async (p) => {
      const f = await orig(p);
      if (p.reduceOnly) return f;
      const half = Math.round((p.quantity / 2) * 1000) / 1000;
      ex.positions.BTCUSDT = { ...ex.positions.BTCUSDT!, quantity: half };
      const pf = { ...f, status: "PARTIALLY_FILLED" as const, executedQty: half };
      ex.orders.set(p.clientOrderId, pf);
      return pf;
    };
    await engine.tick();
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    expect(ex.stops).toHaveLength(1);
    expect(ex.stops[0]!.quantity).toBe(pos.quantity);
    expect(pos.quantity).toBe(ex.positions.BTCUSDT!.quantity);
    // The rest fills later: reconcile adopts the quantity and protects all of it.
    ex.positions.BTCUSDT = { ...ex.positions.BTCUSDT!, quantity: pos.quantity * 2 };
    ex.now += 60_000;
    await engine.tick();
    const total = ex.stops.reduce((a, s) => a + s.quantity, 0);
    expect(total).toBeGreaterThanOrEqual(pos.quantity * 2 - 1e-9);
    expect((await repo.getOpenPosition("BTCUSDT"))!.quantity).toBe(pos.quantity * 2);
  });
});

describe("entries are blocked while execution state is inconsistent", () => {
  const two: EngineConfig = { ...cfg, symbols: ["BTCUSDT", "ETHUSDT"] };

  it("a failed reconcile on one symbol blocks entries on all symbols", async () => {
    ex.candles.ETHUSDT = allCandles;
    engine = mk(two);
    at(signalIdx);
    const orig = ex.getPosition.bind(ex);
    ex.getPosition = async (s: string) => {
      if (s === "BTCUSDT") throw new Error("positionRisk timeout");
      return orig(s);
    };
    await engine.tick();
    expect(markets()).toHaveLength(0);
    const eth = repo.signals.find((s) => s.symbol === "ETHUSDT" && s.side !== null);
    expect(eth?.gate).toBe("EXECUTION_UNSAFE");
    ex.now += 60_000;
    await engine.tick(); // still failing: no duplicate signal row or event for the same candle
    expect(repo.signals.filter((s) => s.symbol === "ETHUSDT" && s.side !== null)).toHaveLength(1);
    expect(repo.events.filter((e) => e.kind === "ENTRY_DEFERRED" && e.symbol === "ETHUSDT")).toHaveLength(1);
    // Recovered one tick later, still within the candle: the held entry is retried, not lost.
    ex.getPosition = orig;
    ex.now += 60_000;
    await engine.tick();
    expect(markets().length).toBeGreaterThanOrEqual(1);
    expect(ex.positions.ETHUSDT).toBeDefined();
    expect(ex.stops.some((s) => s.symbol === "ETHUSDT")).toBe(true);
  });

  it("a failed entry order with no fill does not block the retry or other symbols", async () => {
    at(signalIdx);
    ex.failMarket = true;
    await engine.tick();
    expect(ex.positions.BTCUSDT).toBeUndefined();
    ex.failMarket = false;
    ex.now += 60_000;
    await engine.tick();                      // same candle, retried with the same client id
    expect(ex.positions.BTCUSDT).toBeDefined();
    expect(ex.stops).toHaveLength(1);
  });

  it("an old fill returned for a reused client id is not recorded when the exchange shows no position", async () => {
    at(signalIdx);
    const candle = allCandles[signalIdx]!;
    const id = clientId("BTCUSDT", candle.openTime, "E");
    ex.orders.set(id, { orderId: "OLD", clientOrderId: id, status: "FILLED", executedQty: 1, avgPrice: 100 });
    await engine.tick();
    expect(await repo.getOpenPosition("BTCUSDT")).toBeNull(); // never recorded as a position
    expect(repo.events.some((e) => e.kind === "ENTRY_FILL_NOT_VISIBLE")).toBe(true);
    // A provisional exchange stop guards a possibly-real fill; it is removed on the flat symbol next tick.
    ex.now += 11 * 60_000;
    await engine.tick();
    expect(ex.stops).toHaveLength(0);
  });

  it("an unpersisted fill on one symbol blocks a second entry in the same tick", async () => {
    ex.candles.ETHUSDT = allCandles;
    engine = mk(two);
    at(signalIdx);
    const orig = repo.insertPosition.bind(repo);
    repo.insertPosition = async (p: PositionRow) => {
      if (p.symbol === "BTCUSDT") throw new Error("db down");
      return orig(p);
    };
    await engine.tick();
    expect(markets()).toHaveLength(1);          // BTC only
    expect(ex.stops).toHaveLength(1);           // and it is protected
    expect(ex.positions.ETHUSDT).toBeUndefined();
  });
});

describe("bounded recovery and critical alerts", () => {
  it("emergency close client ids stay within 36 characters for long symbols", () => {
    for (const suffix of ["X", "Y"]) expect(clientId("1000000MOGUSDT", Date.UTC(2030, 0, 1), `${suffix}${Date.UTC(2030, 0, 1).toString(36)}`).length).toBeLessThanOrEqual(36);
  });

  it("records the full exit of an emergency close filled in two parts", async () => {
    at(signalIdx);
    await engine.tick();
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    const full = pos.quantity;
    const orig = ex.marketOrder.bind(ex);
    let first = true;
    ex.marketOrder = async (p) => {
      if (p.reduceOnly && first) {
        first = false;
        const half = Math.round((full / 2) * 1000) / 1000;
        ex.positions.BTCUSDT = { ...ex.positions.BTCUSDT!, quantity: full - half };
        return { orderId: "P1", clientOrderId: p.clientOrderId, status: "PARTIALLY_FILLED" as const, executedQty: half, avgPrice: ex.mark.BTCUSDT! };
      }
      return orig(p);
    };
    expect(await engine.closeAtMarket(pos, "TEST", { emergency: true })).toBe(true);
    const row = repo.positions.find((p) => p.id === pos.id)!;
    expect(row.status).toBe("CLOSED");
    expect(row.realizedPnl!).toBeCloseTo((ex.mark.BTCUSDT! - pos.entryPrice) * full, 6);
  });

  it("tries the stop and the emergency close a bounded number of times, then alerts and halts", async () => {
    at(signalIdx);
    ex.failPlaceStop = true;
    const orig = ex.marketOrder.bind(ex);
    let closeAttempts = 0;
    ex.marketOrder = async (p) => {
      if (p.reduceOnly) { closeAttempts++; throw new Error("exchange down"); }
      return orig(p);
    };
    const placeAttempts = { n: 0 };
    const origStop = ex.placeStop.bind(ex);
    ex.placeStop = async (p) => { placeAttempts.n++; return origStop(p); };
    await engine.tick();
    expect(placeAttempts.n).toBe(2);
    expect(closeAttempts).toBe(2);
    expect(await kill()).toBe(true);
    expect(sent.some((t) => /CRITICAL/.test(t))).toBe(true);
  });

  it("alerts and blocks entries even when the kill switch cannot be stored", async () => {
    ex.candles.ETHUSDT = allCandles;
    engine = mk({ ...cfg, symbols: ["BTCUSDT", "ETHUSDT"] });
    at(signalIdx);
    ex.failPlaceStop = true;
    const orig = ex.marketOrder.bind(ex);
    ex.marketOrder = async (p) => {
      if (p.reduceOnly) throw new Error("exchange down");
      return orig(p);
    };
    const origSet = repo.setState.bind(repo);
    repo.setState = async (k: string, v: unknown) => {
      if (k === "killSwitch") throw new Error("db down");
      return origSet(k, v as never);
    };
    await engine.tick();
    expect(sent.some((t) => /CRITICAL/.test(t))).toBe(true);
    expect(ex.positions.ETHUSDT).toBeUndefined(); // no second entry while halted
  });
});

describe("tick health (#5)", () => {
  it("reports healthy on a normal tick", async () => {
    at(signalIdx);
    const r = await engine.tick();
    expect(r.healthy).toBe(true);
    expect(r.problems).toEqual([]);
  });

  it("bug: a tick whose reconcile failed for every symbol is not reported healthy", async () => {
    at(signalIdx);
    ex.getPosition = async () => { throw new Error("positionRisk timeout"); };
    const r = await engine.tick();
    expect(r.healthy).toBe(false);
    expect(r.problems.join(" ")).toMatch(/reconcile failed/);
  });

  it("a failed balance read or an unrecorded fill makes the tick unhealthy", async () => {
    at(signalIdx);
    ex.failBalance = true;
    expect((await engine.tick()).healthy).toBe(false);
    ex.failBalance = false;
    repo.insertPosition = async () => { throw new Error("db down"); };
    ex.now += 60_000;
    const r = await engine.tick();
    expect(r.healthy).toBe(false);
    expect(r.problems.join(" ")).toMatch(/DB_WRITE_FAILED|candle handling failed/);
  });
});

describe("market-close accounting (B04)", () => {
  it("bug: a market close records fees and net PnL, not the gross price difference", async () => {
    at(signalIdx);
    ex.commissionRate = 0.0004;
    await engine.tick();
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    ex.mark.BTCUSDT = pos.entryPrice * 1.02;
    expect(await engine.closeAtMarket(pos, "TEST")).toBe(true);
    const row = repo.positions.find((p) => p.id === pos.id)!;
    const entryFee = pos.entryPrice * pos.quantity * 0.0004;
    const exitFee = ex.mark.BTCUSDT * pos.quantity * 0.0004;
    const gross = (ex.mark.BTCUSDT - pos.entryPrice) * pos.quantity;
    expect(row.fees!).toBeCloseTo(entryFee + exitFee, 6);
    expect(row.realizedPnl!).toBeCloseTo(gross - entryFee - exitFee, 6);
  });

  it("leaves the PnL pending when the fills are unavailable and books it from them later (one PnL path)", async () => {
    at(signalIdx);
    ex.commissionRate = 0.0004;
    await engine.tick();
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    const getFills = ex.getFills.bind(ex);
    ex.getFills = async () => { throw new Error("userTrades timeout"); };
    expect(await engine.closeAtMarket(pos, "TEST")).toBe(true);
    const row = () => repo.positions.find((p) => p.id === pos.id)!;
    expect(row().status).toBe("CLOSED");
    expect(row().fees).toBeNull();
    expect(row().realizedPnl).toBeNull();
    expect(repo.events.some((e) => e.kind === "PNL_PENDING")).toBe(true);
    ex.getFills = getFills;
    ex.now += 10 * 60_000;
    await engine.tick();
    const fills = ex.fills.BTCUSDT!;
    const fees = fills.reduce((a, f) => a + f.commission, 0);
    expect(row().fees).toBeCloseTo(fees, 9);
    expect(row().realizedPnl).toBeCloseTo(fills.reduce((a, f) => a + f.realizedPnl, 0) - fees, 9);
    expect(repo.events.some((e) => e.kind === "PNL_BOOKED")).toBe(true);
  });
});

describe("engines sharing an account do not touch each other's orders", () => {
  it("uses a per-engine prefix and leaves another engine's stops alone", async () => {
    expect(clientPrefixFor("GC")).toBe("tGC-");
    expect(clientPrefixFor("toolong")).toBe("te-");
    expect(clientPrefixFor(undefined)).toBe("te-");
    for (const p of ["tA-", "tGC-", "tTS-"]) expect(longestClientId("BTCUSDT", p)).toBeLessThanOrEqual(36);
    expect(longestClientId("1000000MOGUSDT", "tGC-")).toBeGreaterThan(36); // refused at startup
    engine = primed(new Engine({
      exchange: ex, repo, strategy, cfg, now: () => ex.now, newId: () => `pos${++n}`, sleep: async () => {}, clientPrefix: "tA-",
      notifier: { send: async () => {} },
    }));
    // Another engine's stop on the same (flat) symbol must survive our flat-state cleanup.
    ex.stops.push({ id: "OTHER", clientId: clientId("BTCUSDT", 1, "S0", "tGC-"), symbol: "BTCUSDT", side: "SELL", stopPrice: 50, quantity: 1 });
    at(signalIdx - 1);
    await engine.tick();
    expect(ex.stops.some((s) => s.id === "OTHER")).toBe(true);
    at(signalIdx);
    await engine.tick();
    const ours = ex.stops.filter((s) => s.clientId.startsWith("tA-"));
    expect(ours).toHaveLength(1);
    expect(ex.stops.some((s) => s.id === "OTHER")).toBe(true);
    expect(markets()[0]).toContain("tA-BTCUSDT-");
  });

  it("after the prefix change, a stale legacy te- stop on a flat symbol is removed (it would close the next position)", async () => {
    expect(() => clientPrefixFor("e")).toThrow(/legacy/);
    engine = primed(new Engine({
      exchange: ex, repo, strategy, cfg, now: () => ex.now, newId: () => `pos${++n}`, sleep: async () => {}, clientPrefix: "tA-",
      notifier: { send: async () => {} },
    }));
    ex.stops.push({ id: "LEGACY", clientId: clientId("BTCUSDT", 1, "S0"), symbol: "BTCUSDT", side: "SELL", stopPrice: 50, quantity: 1 });
    at(signalIdx - 1);
    await engine.tick();
    expect(ex.stops.some((s) => s.id === "LEGACY")).toBe(false);
  });

  it("after the prefix change, a legacy te- stop protecting this engine's open position is adopted, not duplicated", async () => {
    at(signalIdx);
    await engine.tick(); // untagged engine opens the position with a te- stop
    const legacy = ex.stops[0]!;
    engine = primed(new Engine({
      exchange: ex, repo, strategy, cfg, now: () => ex.now, newId: () => `pos${++n}`, sleep: async () => {}, clientPrefix: "tA-",
      notifier: { send: async () => {} },
    }));
    ex.now += 60_000;
    await engine.tick();
    expect(ex.stops).toHaveLength(1);
    expect(ex.stops[0]!.id).toBe(legacy.id);
  });
});

describe("fresh fills are protected without waiting for the position endpoint", () => {
  it("a fresh fill whose position is not visible yet is still protected at once", async () => {
    at(signalIdx);
    const orig = ex.getPosition.bind(ex);
    let hidden = 0; // the position endpoint lags: the new position stays invisible for 5 reads
    ex.getPosition = async (s: string) => {
      if (s === "BTCUSDT" && ex.positions[s] && (await repo.getOpenPosition(s)) === null && hidden < 5) { hidden++; return null; }
      return orig(s);
    };
    await engine.tick();
    expect(ex.stops).toHaveLength(1);
    expect(await repo.getOpenPosition("BTCUSDT")).not.toBeNull();
  });
});

describe("fees belong to one position only", () => {
  it("bug: an earlier position's exit just before this entry is not booked as this position's fee", async () => {
    at(signalIdx);
    ex.commissionRate = 0.0004;
    // The previous long on this symbol exited 30 s before this entry (inside the old 60 s window).
    (ex.fills.BTCUSDT ??= []).push({ time: ex.now - 30_000, price: 100, qty: 50, side: "SELL", realizedPnl: 0, commission: 9.99, orderId: "PREV" });
    await engine.tick();
    const pos = (await repo.getOpenPosition("BTCUSDT"))!;
    expect(await engine.closeAtMarket(pos, "TEST")).toBe(true);
    const row = repo.positions.find((p) => p.id === pos.id)!;
    expect(row.fees!).toBeLessThan(9.99);
    expect(row.fees!).toBeCloseTo(pos.entryPrice * pos.quantity * 0.0004 * 2, 6);
  });
});
