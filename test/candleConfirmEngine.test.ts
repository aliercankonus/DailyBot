// Final-candle confirmation inside the engine (R1/R2, 2026-12-08). These tests do NOT use primed(): every
// read is a real engine tick. Times are server times after the candle close ("+Ns").
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Candle } from "../src/core/types.js";
import { MemoryRepo } from "../src/db/repo.js";
import { Engine, type EngineConfig } from "../src/engine/engine.js";
import type { ConfirmState } from "../src/engine/candleConfirm.js";
import { createTrendBreakout } from "../src/strategy/trendBreakout.js";
import type { Strategy } from "../src/strategy/types.js";
import { candlesFromCloses, FakeExchange, H4, uptrend, withKlineFields } from "./helpers.js";

const cfg: EngineConfig = {
  symbols: ["BTCUSDT"], interval: "4h", intervalMs: H4, riskPerTrade: 0.01, maxLeverage: 3,
  maxOpenPositions: 3, dailyLossLimit: 0.03, maxDrawdown: 0.15, maxCandleDelayMs: 15 * 60_000,
  roundTripCostPct: 0.002,
};
const S = "BTCUSDT";
const base = createTrendBreakout();
const allCandles = candlesFromCloses(uptrend());
const signalIdx = (() => {
  for (let i = base.warmup; i <= allCandles.length; i++) if (base.evaluate(S, allCandles.slice(0, i))) return i - 1;
  throw new Error("fixture never signals");
})();
const closeOf = (i: number) => allCandles[i]!.closeTime + 1;

let ex: FakeExchange;
let repo: MemoryRepo;
/** Replaces the newest closed candle of a read (a provisional version); null = the final candle. */
let provisional: ((c: Candle) => Candle) | null;
let failRead = false;
let n = 0;
const mk = (strategy: Strategy = base) => new Engine({ exchange: ex, repo, strategy, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => `pos${++n}`, sleep: async () => {} });
/** Clock at close of candle i plus `s` seconds; mark at that candle's close. */
function at(i: number, s: number) {
  ex.now = closeOf(i) + Math.round(s * 1000);
  ex.mark[S] = allCandles[i]!.close;
}
const markets = () => ex.calls.filter((c) => c.startsWith("market"));
const lastProcessed = () => repo.getState<number>(`lastProcessed:${S}`);
const confirmState = () => repo.getState<ConfirmState>(`candleConfirm:${S}:4h`);
const kinds = () => repo.events.map((e) => e.kind);

beforeEach(() => {
  ex = new FakeExchange();
  ex.candles[S] = allCandles;
  repo = new MemoryRepo();
  provisional = null;
  failRead = false;
  n = 0;
  const real = ex.getClosedCandlesObserved.bind(ex);
  ex.getClosedCandlesObserved = async (s, i, limit) => {
    if (failRead) throw new Error("request timed out");
    const r = await real(s, i, limit);
    if (provisional && r.candles.length) r.candles[r.candles.length - 1] = provisional(r.candles.at(-1)!);
    return r;
  };
});

describe("decision lifecycle", () => {
  it("no decision on the first read; the confirming read decides once and is audited", async () => {
    const engine = mk();
    at(signalIdx, 60);
    await engine.tick();
    expect(markets()).toHaveLength(0);
    expect(repo.signals).toHaveLength(0);
    expect(await lastProcessed()).toBeNull();
    expect((await confirmState())!.confirmedAt).toBeNull();
    at(signalIdx, 120);
    await engine.tick();
    expect(markets()).toHaveLength(1);
    expect(repo.signals).toHaveLength(1);
    expect(await lastProcessed()).toBe(allCandles[signalIdx]!.openTime);
    const row = repo.candleConfirmations.find((r) => r.candleOpenTime === allCandles[signalIdx]!.openTime)!;
    expect(row.status).toBe("CONFIRMED");
    expect(row.confirmDelayMs).toBe(120_000);
    expect(row.reads).toBe(2);
    expect(row.firstPayload).toHaveLength(9);
    at(signalIdx, 180);
    await engine.tick();
    expect(markets()).toHaveLength(1);
    expect(repo.signals).toHaveLength(1);
  });

  it("two identical reads before +30 s do not confirm; the first read at or after +30 s does", async () => {
    const engine = mk();
    at(signalIdx, 5); await engine.tick();
    at(signalIdx, 29.999); await engine.tick();
    expect(markets()).toHaveLength(0);
    at(signalIdx, 30); await engine.tick();
    expect(markets()).toHaveLength(1);
  });

  it("a gap under 15 s after the first identical read does not confirm", async () => {
    const engine = mk();
    at(signalIdx, 20); await engine.tick();
    at(signalIdx, 34.999); await engine.tick();
    expect(markets()).toHaveLength(0);
    at(signalIdx, 35); await engine.tick();
    expect(markets()).toHaveLength(1);
  });
});

describe("provisional closes (R2: the old engine decides differently, the new one decides on the final candle)", () => {
  const sig = () => allCandles[signalIdx]!;
  const noBreak = (c: Candle): Candle => ({ ...c, close: allCandles[signalIdx - 1]!.close, high: Math.max(c.open, allCandles[signalIdx - 1]!.close) });

  it("provisional read gives NO_SIGNAL, final gives LONG: the new engine enters on the final candle", async () => {
    // The test can fail: deciding on the provisional candle (old behaviour) gives no signal.
    expect(base.evaluate(S, [...allCandles.slice(0, signalIdx), noBreak(sig())])).toBeNull();
    expect(base.evaluate(S, allCandles.slice(0, signalIdx + 1))).not.toBeNull();
    const engine = mk();
    provisional = noBreak;
    at(signalIdx, 1); await engine.tick();
    provisional = null;
    at(signalIdx, 61); await engine.tick(); // changed: revision, no decision
    expect(kinds()).toContain("CANDLE_REVISED");
    expect(markets()).toHaveLength(0);
    expect(repo.signals).toHaveLength(0);
    at(signalIdx, 121); await engine.tick();
    expect(markets()).toHaveLength(1);
    expect(repo.signals.map((s) => s.gate)).toEqual([null]);
    const row = repo.candleConfirmations[0]!;
    expect(row.changes).toBe(1);
    expect(row.firstPayloadHash).not.toBe(row.lastPayloadHash);
  });

  it("provisional read gives LONG, final gives NO_SIGNAL: the new engine never enters", async () => {
    const finalNoBreak = allCandles.slice(0, signalIdx + 1);
    finalNoBreak[signalIdx] = noBreak(sig());
    ex.candles[S] = finalNoBreak;
    expect(base.evaluate(S, finalNoBreak)).toBeNull();
    // The test can fail: deciding on the (valid) first read would enter LONG.
    expect(base.evaluate(S, allCandles.slice(0, signalIdx + 1))).not.toBeNull();
    const engine = mk();
    provisional = () => withKlineFields(sig()); // a VALID first read showing the breakout close
    at(signalIdx, 1); await engine.tick();
    expect(kinds()).not.toContain("CANDLE_READ_INVALID");
    const first = (await confirmState())!;
    expect(first.openTime).toBe(sig().openTime);
    expect(first.confirmedAt).toBeNull();
    expect(markets()).toHaveLength(0);
    provisional = null;
    at(signalIdx, 61); await engine.tick(); // final differs from the valid first read: revision
    expect(kinds()).toContain("CANDLE_REVISED");
    expect(markets()).toHaveLength(0);
    expect(repo.signals).toHaveLength(0);
    at(signalIdx, 121); await engine.tick();
    expect(markets()).toHaveLength(0);
    expect(repo.signals.map((s) => s.gate)).toEqual(["NO_SIGNAL"]);
    const row = repo.candleConfirmations[0]!;
    expect(row.status).toBe("CONFIRMED");
    expect(row.changes).toBe(1);
    expect(row.firstPayloadHash).not.toBe(row.lastPayloadHash);
  });

  it("A -> B -> A inside the first seconds never confirms early", async () => {
    const engine = mk();
    const b = (c: Candle): Candle => ({ ...c, trades: 99 });
    at(signalIdx, 0.4); await engine.tick();
    provisional = b; at(signalIdx, 1.4); await engine.tick();
    provisional = null; at(signalIdx, 2.4); await engine.tick();
    at(signalIdx, 17.4); await engine.tick(); // identical to +2.4, gap 15 s, but before +30 s
    expect(markets()).toHaveLength(0);
    at(signalIdx, 30); await engine.tick();
    expect(markets()).toHaveLength(1);
    expect(repo.candleConfirmations[0]!.changes).toBe(2);
  });

  it("every one of the nine kline fields is part of the fingerprint", async () => {
    const fields = ["open", "high", "low", "close", "volume", "quoteVolume", "trades", "takerBuyVolume", "takerBuyQuoteVolume"] as const;
    for (const f of fields) {
      repo = new MemoryRepo();
      const engine = mk();
      provisional = null;
      at(signalIdx, 5); await engine.tick();
      provisional = (c) => { const w = withKlineFields(c); return { ...w, [f]: (w[f] as number) + (f === "trades" ? 1 : 0.5) }; };
      at(signalIdx, 65); await engine.tick();
      expect(repo.events.some((e) => e.kind === "CANDLE_REVISED"), f).toBe(true);
      expect(repo.signals, f).toHaveLength(0);
    }
  });
});

describe("restart, retries, duplicates", () => {
  it("a restart keeps the earlier read; one decision, never a second one for the same candle", async () => {
    at(signalIdx, 60); await mk().tick();
    at(signalIdx, 120); await mk().tick(); // new process: confirms from the stored first read
    at(signalIdx, 180); await mk().tick();
    at(signalIdx, 240); await mk().tick();
    expect(markets()).toHaveLength(1);
    expect(repo.signals).toHaveLength(1);
    expect(repo.candleConfirmations.filter((r) => r.status === "CONFIRMED")).toHaveLength(1);
  });

  it("a failed entry after confirmation is retried with the same client id, after a restart too", async () => {
    // Every entry attempt's client id, including the one that fails before the exchange records it.
    const attempts: string[] = [];
    const place = ex.marketOrder.bind(ex);
    ex.marketOrder = async (p) => { if (!p.reduceOnly) attempts.push(p.clientOrderId); return place(p); };
    at(signalIdx, 60); await mk().tick();
    ex.failMarket = true;
    at(signalIdx, 120); await mk().tick();
    expect(attempts).toHaveLength(1); // the confirmed decision tried to enter and failed
    expect(await lastProcessed()).toBeNull(); // not processed: retried
    expect((await confirmState())!.confirmedAt).not.toBeNull();
    ex.failMarket = false;
    at(signalIdx, 180); await mk().tick(); // a new process retries
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toBe(attempts[0]); // same deterministic id: a retry can never double-enter
    const ids = markets();
    expect(ids).toHaveLength(1);
    expect(ids[0]!.endsWith(` ${attempts[0]}`)).toBe(true);
    expect(await repo.getOpenPosition(S)).not.toBeNull();
    expect(repo.signals).toHaveLength(1);
  });

  it("a read that fails (timeout) never confirms and changes no state", async () => {
    const engine = mk();
    at(signalIdx, 60); await engine.tick();
    const before = await confirmState();
    failRead = true;
    at(signalIdx, 120); await engine.tick();
    expect(markets()).toHaveLength(0);
    expect(await confirmState()).toEqual(before);
    failRead = false;
    at(signalIdx, 180); await engine.tick();
    expect(markets()).toHaveLength(1);
  });

  it("a read returning an older candle than the tracked one is ignored (no state change, no decision)", async () => {
    const engine = mk();
    at(signalIdx, 60); await engine.tick();
    const before = await confirmState();
    const real = ex.getClosedCandlesObserved;
    ex.getClosedCandlesObserved = async (s, i, l) => { const r = await real(s, i, l); return { ...r, candles: r.candles.slice(0, -1) }; };
    at(signalIdx, 120); await engine.tick();
    expect(kinds()).toContain("CANDLE_READ_OLDER");
    expect(await confirmState()).toEqual(before);
    expect(markets()).toHaveLength(0);
  });

  it("an incomplete fingerprint (missing kline field) never confirms", async () => {
    const engine = mk();
    provisional = (c) => ({ ...withKlineFields(c), trades: undefined });
    at(signalIdx, 60); await engine.tick();
    at(signalIdx, 120); await engine.tick();
    expect(markets()).toHaveLength(0);
    expect(kinds()).toContain("CANDLE_READ_INVALID");
  });

  it("an audit write failure does not block the decision and is reported", async () => {
    repo.recordCandleConfirmation = async () => { throw new Error("db down"); };
    const engine = mk();
    at(signalIdx, 60); await engine.tick();
    at(signalIdx, 120); await engine.tick();
    expect(markets()).toHaveLength(1);
    expect(kinds()).toContain("CANDLE_AUDIT_FAILED");
  });
});

describe("audit failure counters (owner 2026-12-08)", () => {
  const statsKey = `candleAuditStats:${S}:4h`;
  it("every confirmation-record write and failure is counted in bot_state and logged to stderr", async () => {
    const real = repo.recordCandleConfirmation.bind(repo);
    let fail = true;
    repo.recordCandleConfirmation = async (c) => { if (fail) throw new Error("db down"); return real(c); };
    const errs: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((m: unknown) => { errs.push(String(m)); });
    try {
      const engine = mk();
      at(signalIdx, 60); await engine.tick();
      at(signalIdx, 120); await engine.tick();
      expect(markets()).toHaveLength(1);
      expect(await repo.getState(statsKey)).toEqual({ attempts: 1, failures: 1, lastFailureAt: ex.now });
      expect(errs.some((e) => e.includes("CANDLE_AUDIT_FAILED"))).toBe(true);
      fail = false;
      at(signalIdx + 1, 60); await engine.tick();
      at(signalIdx + 1, 120); await engine.tick();
      const st = await repo.getState<{ attempts: number; failures: number }>(statsKey);
      expect(st!.failures).toBe(1);
      expect(st!.attempts).toBeGreaterThanOrEqual(2);
    } finally { spy.mockRestore(); }
  });

  it("counts made while the counter write fails are kept in memory and added later, not lost", async () => {
    repo.recordCandleConfirmation = async () => { throw new Error("db down"); };
    const realSet = repo.setState.bind(repo);
    let failStats = true;
    repo.setState = async (k, v) => { if (failStats && k === statsKey) throw new Error("db down"); return realSet(k, v); };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const engine = mk();
      at(signalIdx, 60); await engine.tick();
      at(signalIdx, 120); await engine.tick();
      expect(await repo.getState(statsKey)).toBeNull();
      failStats = false;
      at(signalIdx + 1, 60); await engine.tick();
      at(signalIdx + 1, 120); await engine.tick();
      const st = await repo.getState<{ attempts: number; failures: number }>(statsKey);
      expect(st!.failures).toBe(2);
      expect(st!.attempts).toBe(2);
    } finally { spy.mockRestore(); }
  });

  it("counters continue from the stored value after a restart", async () => {
    await repo.setState(statsKey, { attempts: 10, failures: 3, lastFailureAt: 5 });
    const engine = mk();
    at(signalIdx, 60); await engine.tick();
    at(signalIdx, 120); await engine.tick();
    expect(await repo.getState(statsKey)).toEqual({ attempts: 11, failures: 3, lastFailureAt: 5 });
  });
});

describe("review fixes (a33b443)", () => {
  it("a forged stored state (confirmedAt without a real wait) is not trusted: confirmation starts over", async () => {
    const engine = mk();
    at(signalIdx, 1); await engine.tick();
    const st = (await confirmState())!;
    await repo.setState(`candleConfirm:${S}:4h`, { ...st, confirmedAt: st.runFrom });
    at(signalIdx, 31); await engine.tick(); // would decide on a trusted forged state
    expect(markets()).toHaveLength(0);
    expect(kinds()).toContain("CANDLE_STATE_INVALID");
    at(signalIdx, 91); await engine.tick();
    expect(markets()).toHaveLength(1);
  });

  it("an unusable read warns once per candle, then once more as UNCONFIRMED after 15 min", async () => {
    const engine = mk();
    provisional = (c) => ({ ...withKlineFields(c), trades: undefined });
    for (let s = 60; s <= 20 * 60; s += 60) { at(signalIdx, s); await engine.tick(); }
    expect(kinds().filter((x) => x === "CANDLE_READ_INVALID")).toHaveLength(1);
    expect(kinds().filter((x) => x === "CANDLE_UNCONFIRMED")).toHaveLength(1);
    expect(markets()).toHaveLength(0);
  });

  it("a failed CONFIRMED audit write is retried on the next read; the decision is made once", async () => {
    const real = repo.recordCandleConfirmation.bind(repo);
    let fail = true;
    repo.recordCandleConfirmation = async (c) => { if (fail) throw new Error("db down"); return real(c); };
    const engine = mk();
    ex.failMarket = true; // keep the candle unprocessed so it is read again
    at(signalIdx, 60); await engine.tick();
    at(signalIdx, 120); await engine.tick();
    expect(repo.candleConfirmations).toHaveLength(0);
    fail = false;
    ex.failMarket = false;
    at(signalIdx, 180); await engine.tick();
    expect(repo.candleConfirmations.map((r) => r.status)).toEqual(["CONFIRMED"]);
    expect(markets()).toHaveLength(1);
  });

  it("a change after confirmation (before the decision completed) is audited and re-confirmed as RECONFIRMED", async () => {
    const engine = mk();
    ex.failMarket = true;
    at(signalIdx, 60); await engine.tick();
    at(signalIdx, 120); await engine.tick(); // confirmed, entry failed: still unprocessed
    provisional = (c) => ({ ...c, trades: (c.trades ?? 0) + 7 });
    at(signalIdx, 180); await engine.tick();
    expect(kinds()).toContain("CANDLE_REVISED_AFTER_CONFIRM");
    expect(repo.candleConfirmations[0]!.status).toBe("REVISED_AFTER_CONFIRM");
    ex.failMarket = false;
    at(signalIdx, 240); await engine.tick();
    expect(repo.candleConfirmations[0]!.status).toBe("RECONFIRMED");
    expect(markets()).toHaveLength(1);
  });
});

describe("candle that never stabilises", () => {
  it("no decision; UNCONFIRMED after 15 min; lastProcessed not advanced; the next candle is decided normally", async () => {
    const engine = mk();
    let k = 0;
    provisional = (c) => ({ ...withKlineFields(c), trades: 1000 + k++ });
    for (let s = 60; s <= 17 * 60; s += 60) { at(signalIdx, s); await engine.tick(); }
    expect(markets()).toHaveLength(0);
    expect(repo.signals).toHaveLength(0);
    expect(await lastProcessed()).toBeNull();
    expect(repo.candleConfirmations[0]!.status).toBe("UNCONFIRMED");
    expect(kinds().filter((x) => x === "CANDLE_UNCONFIRMED")).toHaveLength(1);
    // Next candle: stable reads, normal processing; the old candle is SUPERSEDED, never decided.
    provisional = null;
    at(signalIdx + 1, 60); await engine.tick();
    at(signalIdx + 1, 120); await engine.tick();
    expect(await lastProcessed()).toBe(allCandles[signalIdx + 1]!.openTime);
    const old = repo.candleConfirmations.find((r) => r.candleOpenTime === allCandles[signalIdx]!.openTime)!;
    expect(old.status).toBe("SUPERSEDED");
    expect(repo.signals.every((s) => s.candleOpenTime === allCandles[signalIdx + 1]!.openTime)).toBe(true);
  });

  it("a candle confirmed late (after 15 min) is not entered (DATA_STALE gate unchanged)", async () => {
    const engine = mk();
    let k = 0;
    provisional = (c) => ({ ...withKlineFields(c), trades: 1000 + k++ });
    for (let s = 60; s <= 16 * 60; s += 60) { at(signalIdx, s); await engine.tick(); }
    provisional = null;
    at(signalIdx, 17 * 60); await engine.tick();
    at(signalIdx, 18 * 60); await engine.tick();
    expect(markets()).toHaveLength(0);
    expect(repo.signals.map((s) => s.gate)).toEqual(["DATA_STALE"]);
    expect(repo.candleConfirmations[0]!.status).toBe("CONFIRMED");
    expect(repo.candleConfirmations[0]!.confirmDelayMs).toBe(18 * 60_000);
  });
});

describe("open positions are never weakened by a pending confirmation", () => {
  async function openPosition(strategy: Strategy = base) {
    const engine = mk(strategy);
    at(signalIdx, 60); await engine.tick();
    at(signalIdx, 120); await engine.tick();
    expect(await repo.getOpenPosition(S)).not.toBeNull();
    return engine;
  }
  const unstable = () => { let k = 0; provisional = (c) => ({ ...withKlineFields(c), trades: 5000 + k++ }); };

  it("a missing exchange stop is restored while the candle is unconfirmed", async () => {
    const engine = await openPosition();
    unstable();
    ex.stops = []; // the protective stop vanished on the exchange
    at(signalIdx + 1, 60); await engine.tick();
    expect(kinds()).toContain("STOP_MISSING");
    expect(ex.stops).toHaveLength(1);
    expect(repo.signals.filter((s) => s.gate === "IN_POSITION")).toHaveLength(0); // no candle decision yet
  });

  it("the stop is not trailed on a provisional candle, only after confirmation", async () => {
    const engine = await openPosition();
    const stop0 = (await repo.getOpenPosition(S))!.stop;
    unstable();
    at(signalIdx + 10, 60); await engine.tick();
    at(signalIdx + 10, 120); await engine.tick();
    expect((await repo.getOpenPosition(S))!.stop).toBe(stop0);
    provisional = null;
    at(signalIdx + 10, 180); await engine.tick();
    at(signalIdx + 10, 240); await engine.tick();
    expect((await repo.getOpenPosition(S))!.stop).toBeGreaterThan(stop0);
  });

  it("time-stop style exit: delayed while unconfirmed (stop stays on the exchange), executed once confirmed even after 15 min", async () => {
    let exitNow = false;
    const strat: Strategy = { ...base, shouldExit: () => exitNow };
    const engine = await openPosition(strat);
    exitNow = true;
    unstable();
    for (let s = 60; s <= 16 * 60; s += 60) { at(signalIdx + 1, s); await engine.tick(); }
    expect(ex.positions[S]).toBeDefined();
    expect(ex.stops).toHaveLength(1);
    expect(kinds()).toContain("CANDLE_UNCONFIRMED");
    provisional = null;
    at(signalIdx + 1, 17 * 60); await engine.tick();
    at(signalIdx + 1, 18 * 60); await engine.tick();
    expect(ex.positions[S]).toBeUndefined();
    expect(repo.positions[0]!.exitReason).toBe("STRATEGY_EXIT");
  });
});

describe("S1 (owner 2026-12-08): protection never waits for the final-candle confirmation", () => {
  const unstable = () => { let k = 0; provisional = (c) => ({ ...withKlineFields(c), trades: 7000 + k++ }); };
  const reduces = () => ex.calls.filter((c) => c.startsWith("market") && c.includes(" reduce "));
  const riskOf = () => { const p = repo.positions[0]!; return p.quantity * Math.abs(p.entryPrice - p.stop); };

  /** Opens a position whose risk is above plan (fill 3% above the signal close, reduction 10% filled). */
  async function overRisk() {
    const engine = mk();
    at(signalIdx, 60); await engine.tick();
    ex.reduceFills = [0.1];
    at(signalIdx, 120); ex.mark[S] = allCandles[signalIdx]!.close * 1.03; await engine.tick();
    const pos = (await repo.getOpenPosition(S))!;
    expect(riskOf()).toBeGreaterThan(pos.plannedRisk! * 1.25);
    return engine;
  }

  it("an emergency risk reduction runs on the first read of a new, unconfirmed candle", async () => {
    const engine = await overRisk();
    const planned = repo.positions[0]!.plannedRisk!;
    const before = reduces().length;
    unstable(); // the new candle keeps changing: it cannot be confirmed
    at(signalIdx + 1, 1); ex.mark[S] = allCandles[signalIdx]!.close * 1.03; await engine.tick();
    expect(reduces().length - before).toBe(1);
    expect(riskOf()).toBeLessThanOrEqual(planned * 1.25 + 1e-9);
    expect(kinds()).toContain("RISK_REDUCED");
    // The candle itself is still undecided: confirmation unchanged, not processed.
    expect((await confirmState())!.openTime).toBe(allCandles[signalIdx + 1]!.openTime);
    expect((await confirmState())!.confirmedAt).toBeNull();
    expect(await lastProcessed()).toBe(allCandles[signalIdx]!.openTime);
    // No repeated order: the next unconfirmed tick sends nothing more.
    at(signalIdx + 1, 61); await engine.tick();
    expect(reduces().length - before).toBe(1);
    expect(ex.stops).toHaveLength(1);
  });

  it("the reduction does not wait even when no candle read succeeds at all", async () => {
    const engine = await overRisk();
    const planned = repo.positions[0]!.plannedRisk!;
    failRead = true; // every kline read times out: the candle can never be confirmed
    at(signalIdx + 1, 1); ex.mark[S] = allCandles[signalIdx]!.close * 1.03; await engine.tick();
    expect(riskOf()).toBeLessThanOrEqual(planned * 1.25 + 1e-9);
  });

  it("protectOrClose and the kill switch do not wait: stop and close both fail on an unconfirmed candle", async () => {
    const engine = mk();
    at(signalIdx, 60); await engine.tick();
    at(signalIdx, 120); await engine.tick();
    expect(await repo.getOpenPosition(S)).not.toBeNull();
    unstable();
    ex.stops = [];
    ex.failPlaceStop = true;
    ex.failMarket = true;
    at(signalIdx + 1, 1); await engine.tick();
    expect(kinds()).toContain("STOP_MISSING");
    expect(ex.calls.some((c) => c.startsWith("market") && c.includes(" reduce "))).toBe(false); // close attempted, failed
    expect((await repo.getState<{ on: boolean }>("killSwitch"))?.on).toBe(true);
    expect((await confirmState())!.confirmedAt).toBeNull(); // all of it before any confirmation
  });
});
