// Review f37a80f item 2: one PnL computation from persisted fills (src/engine/pnl.ts).
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryRepo } from "../src/db/repo.js";
import { Engine, type EngineConfig } from "../src/engine/engine.js";
import { positionIds, positionPnl, verifiedEntryQty } from "../src/engine/pnl.js";
import { repairFromFills } from "../src/report/repairTrades.js";
import type { OrderRecord, TradeFill } from "../src/exchange/types.js";
import { createTrendBreakout } from "../src/strategy/trendBreakout.js";
import type { Strategy } from "../src/strategy/types.js";
import { candlesFromCloses, FakeExchange, H4, uptrend, primed } from "./helpers.js";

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
    expect(repairFromFills(row, [...prev, ...mine], [], { entryOrder: { clientOrderId: "x", side: "BUY", reduceOnly: false, status: "FILLED", executedQty: 10 } })).toBeNull(); // ambiguous: left for a human, never 20
    expect(repairFromFills(row, mine, [], { entryOrder: { clientOrderId: "x", side: "BUY", reduceOnly: false, status: "FILLED", executedQty: 10 } })!.realizedPnl).toBeCloseTo(100 - 2, 9); // unambiguous: the engine's number
    // With client ids the previous trade is excluded and this one is repaired exactly.
    const tagged = [f({ time: T - 90_000, clientOrderId: id(C - 2 * H, "E") }), f({ time: T - 80_000, side: "SELL", realizedPnl: 20, clientOrderId: id(C - H, "X1") }),
      f({ time: T + 100, clientOrderId: E }), f({ time: T + 60_000, side: "SELL", realizedPnl: 100, clientOrderId: X1 })];
    expect(repairFromFills(row, tagged, [], { owner, entryOrder: { clientOrderId: "x", side: "BUY", reduceOnly: false, status: "FILLED", executedQty: 10 } })!.realizedPnl).toBeCloseTo(100 - 2, 9);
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
    expect(positionPnl(legacyRow, seen, [], { owner, entryQty: verifiedEntryQty(legacyRow, { clientOrderId: E, side: "BUY", reduceOnly: false, status: "FILLED", executedQty: 10 }) }).net).toBeNull();
    expect(repairFromFills(legacyRow, seen, [], { owner, entryOrder: { clientOrderId: "x", side: "BUY", reduceOnly: false, status: "FILLED", executedQty: 10 } })).toBeNull();
    // The entry order executed 4 (a real 4-lot): booked.
    expect(positionPnl(legacyRow, seen, [], { owner, entryQty: verifiedEntryQty(legacyRow, { clientOrderId: E, side: "BUY", reduceOnly: false, status: "FILLED", executedQty: 4 }) }).net).toBeCloseTo(40 - 2, 9);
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
    engine = primed(new Engine({ exchange: ex, repo, strategy, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => `pos${++n}`, sleep: async () => {} }));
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

  it("validation 3c08e28: a legacy row whose entry order cannot be read (rate limit) stays pending, then books the same number", async () => {
    at(signalIdx);
    await engine.tick();
    exitOn = candles[signalIdx + 1]!.openTime;
    at(signalIdx + 1);
    await engine.tick();
    const row = repo.positions[0]!;
    expect(row.status).toBe("CLOSED");
    const booked = row.realizedPnl!;
    expect(repo.events.some((e) => e.kind === "PNL_FILLS")).toBe(true); // the fills behind the booked number
    // As a row written before entry_quantity existed, with its PnL lost.
    row.entryQuantity = null;
    row.realizedPnl = null;
    const orig = ex.getOrder.bind(ex);
    ex.getOrder = async () => { throw new Error("Binance /fapi/v1/order 429: rate limit"); };
    ex.now += 6 * 60_000;
    await engine.tick();
    expect(repo.positions[0]!.realizedPnl).toBeNull(); // never booked without a verified quantity
    ex.getOrder = orig;
    ex.now += 6 * 60_000;
    await engine.tick();
    expect(repo.positions[0]!.realizedPnl!).toBeCloseTo(booked, 9);
  });

  it("validation 3c08e28: the startup audit recomputes booked rows from the fills and reports any difference", async () => {
    at(signalIdx);
    await engine.tick();
    exitOn = candles[signalIdx + 1]!.openTime;
    at(signalIdx + 1);
    await engine.tick();
    const booked = repo.positions[0]!.realizedPnl!;
    let n = 0;
    const fresh = primed(new Engine({ exchange: ex, repo, strategy, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => `q${++n}`, sleep: async () => {} }));
    repo.positions[0]!.realizedPnl = booked + 5; // a wrong booked number
    ex.now += 60_000;
    await fresh.tick();
    const audit = repo.events.filter((e) => e.kind === "PNL_AUDIT");
    expect(audit).toHaveLength(1);
    expect(audit[0]!.level).toBe("warn");
    expect((audit[0]!.data as any).diff).toBeCloseTo(-5, 9);
    expect((audit[0]!.data as any).fills.length).toBeGreaterThan(1);
    expect(repo.positions[0]!.realizedPnl).toBe(booked + 5); // read-only: never rewrites a booked row
    await fresh.tick();
    expect(repo.events.filter((e) => e.kind === "PNL_AUDIT")).toHaveLength(1); // once per start
  });

  it("validation 3c08e28: the audit stops at the first failed exchange read (no load during a rate limit)", async () => {
    for (const k of [0, 1]) { // two closed positions
      at(signalIdx + 2 * k);
      exitOn = null;
      await engine.tick();
      exitOn = candles[signalIdx + 2 * k + 1]!.openTime;
      at(signalIdx + 2 * k + 1);
      await engine.tick();
    }
    const closedN = repo.positions.filter((p) => p.status === "CLOSED").length;
    expect(closedN).toBeGreaterThanOrEqual(1);
    let n = 0, reads = 0;
    const fresh = primed(new Engine({ exchange: ex, repo, strategy, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => `q${++n}`, sleep: async () => {} }));
    const orig = ex.getFills.bind(ex);
    let auditing = false;
    ex.getFills = async (s: string, since: number) => { if (auditing) { reads++; throw new Error("429"); } return orig(s, since); };
    const origAudit = (fresh as any).auditPnl.bind(fresh);
    (fresh as any).auditPnl = async () => { auditing = true; try { await origAudit(); } finally { auditing = false; } };
    ex.now += 60_000;
    await fresh.tick();
    expect(reads).toBe(1);
    expect(repo.events.filter((e) => e.kind === "PNL_AUDIT")).toHaveLength(0);
  });
});

describe("owner 2026-12-02: audited PnL corrections", () => {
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

  async function closedTrade() {
    const ex = new FakeExchange();
    ex.candles.BTCUSDT = candles;
    ex.commissionRate = 0.0005;
    const repo = new MemoryRepo();
    let exitOn: number | null = null;
    const strategy: Strategy = { ...base, shouldExit: (_p, c) => c.at(-1)!.openTime === exitOn };
    const at = (i: number) => { ex.now = candles[i]!.closeTime + 60_000; ex.mark.BTCUSDT = candles[i]!.close; };
    const mk = (approved: { positionId: string; expectedNet: number; approvedBy: string }[]) =>
      primed(new Engine({ exchange: ex, repo, strategy, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => "P1", sleep: async () => {}, approvedCorrections: approved }));
    const e = mk([]);
    at(signalIdx);
    await e.tick();
    exitOn = candles[signalIdx + 1]!.openTime;
    at(signalIdx + 1);
    await e.tick();
    const row = repo.positions[0]!;
    const truth = row.realizedPnl!;
    row.realizedPnl = truth + 0.9; // as booked by the old code
    return { ex, repo, mk, truth, booked: truth + 0.9 };
  }

  it("is written once with the evidence, never overwrites the booked row, and is what the statistics use", async () => {
    const { ex, repo, mk, truth, booked } = await closedTrade();
    const approved = [{ positionId: "P1", expectedNet: truth, approvedBy: "owner test" }];
    ex.now += 60_000;
    await mk(approved).tick();
    expect(repo.corrections).toHaveLength(1);
    const c = repo.corrections[0]!;
    expect(c).toMatchObject({ positionId: "P1", calcVersion: "pnl-fills-v2", oldPnl: booked, approvedBy: "owner test" });
    expect(c.newPnl).toBeCloseTo(truth, 9);
    expect(c.delta).toBeCloseTo(-0.9, 9);
    const ev = c.evidence as any;
    expect(ev.fills.length).toBe(2);
    expect(ev.entryOrderIds.length).toBe(1);
    expect(ev.exitOrderIds.length).toBe(1);
    expect(ev.fundingRows).toEqual([]);
    expect(ev.calcVersion).toBe("pnl-fills-v2");
    expect(repo.positions[0]!.realizedPnl).toBe(booked); // booked row kept
    expect(repo.events.some((e) => e.kind === "PNL_CORRECTED")).toBe(true);
    // Idempotent: another start writes nothing, and the audit now compares with the corrected number.
    ex.now += 60_000;
    await mk(approved).tick();
    expect(repo.corrections).toHaveLength(1);
    expect(repo.events.filter((e) => e.kind === "PNL_CORRECTED")).toHaveLength(1);
    const lastAudit = repo.events.filter((e) => e.kind === "PNL_AUDIT").at(-1)!;
    expect(lastAudit.level).toBe("info");
    expect((lastAudit.data as any).diff).toBeCloseTo(0, 9);
  });

  it("goes stale when the booked row changes after the correction: not applied, warned, never rewritten (owner 2026-12-02 C)", async () => {
    const { ex, repo, mk, truth, booked } = await closedTrade();
    const approved = [{ positionId: "P1", expectedNet: truth, approvedBy: "owner test" }];
    ex.now += 60_000;
    await mk(approved).tick();
    expect((await repo.listPnlCorrections())[0]!.valid).toBe(true);
    repo.positions[0]!.exitPrice = repo.positions[0]!.exitPrice! + 1; // the source row is edited later
    ex.now += 60_000;
    await mk(approved).tick();
    expect((await repo.listPnlCorrections())[0]!.valid).toBe(false);
    expect(repo.corrections).toHaveLength(1); // no silent second correction
    expect(repo.events.filter((e) => e.kind === "PNL_CORRECTION_STALE")).toHaveLength(1);
    const audit = repo.events.filter((e) => e.kind === "PNL_AUDIT").at(-1)!.data as any;
    expect(audit.corrected).toBeNull(); // compared with the booked number again
    expect(audit.diff).toBeCloseTo(truth - booked, 9);
    // A record edited after it was written is stale too.
    repo.positions[0]!.exitPrice = repo.positions[0]!.exitPrice! - 1;
    expect((await repo.listPnlCorrections())[0]!.valid).toBe(true);
    repo.corrections[0]!.newPnl += 5;
    expect((await repo.listPnlCorrections())[0]!.valid).toBe(false);
  });

  it("a commission paid in another asset without its amount keeps the PnL pending (never booked without it)", () => {
    const fills = [f({ clientOrderId: E, commission: 0, commissionAsset: "BNB" }), f({ time: T + 1000, side: "SELL", price: 110, realizedPnl: 100, clientOrderId: X1 })];
    const r = positionPnl(pos, fills, [], { owner, entryQty: 10 });
    expect(r.net).toBeNull();
    expect(r.ambiguous).toMatch(/commission paid in BNB without a readable amount/);
    // Also counted in USDT at the same time: contradictory, pending.
    const both = positionPnl(pos, [f({ clientOrderId: E, commission: 1, commissionAsset: "BNB", commissionAmount: 0.002 }), fills[1]!], [], { owner, entryQty: 10 });
    expect(both.net).toBeNull();
  });

  it("owner 2026-12-03: a BNB commission is its own asset: USDT net without it, BNB fee kept per asset, final", () => {
    const fills = [
      f({ clientOrderId: E, commission: 0, commissionAsset: "BNB", commissionAmount: 0.0015 }),
      f({ time: T + 1000, side: "SELL", price: 110, realizedPnl: 100, clientOrderId: X1, commission: 0.6, commissionAsset: "USDT", commissionAmount: 0.6 }),
    ];
    const r = positionPnl(pos, fills, [{ time: T + 500, amount: -0.2 }], { owner, entryQty: 10 });
    expect(r.ambiguous).toBeNull();
    expect(r.fees).toBeCloseTo(0.6, 12); // USDT only
    expect(r.feesOther).toEqual({ BNB: 0.0015 }); // never converted
    expect(r.net).toBeCloseTo(100 - 0.6 - 0.2, 12);
  });

  it("a deleted correction is reported, never recreated (owner 2026-12-02 C)", async () => {
    const { ex, repo, mk, truth } = await closedTrade();
    const approved = [{ positionId: "P1", expectedNet: truth, approvedBy: "owner test" }];
    ex.now += 60_000;
    await mk(approved).tick();
    expect(repo.corrections).toHaveLength(1);
    repo.corrections.length = 0; // someone deletes the row
    ex.now += 60_000;
    await mk(approved).tick();
    expect(repo.corrections).toHaveLength(0);
    expect(repo.events.filter((e) => e.kind === "PNL_CORRECTED")).toHaveLength(1);
    expect(repo.events.some((e) => e.kind === "PNL_CORRECTION_MISSING")).toBe(true);
    expect((repo.events.filter((e) => e.kind === "PNL_AUDIT").at(-1)!.data as any).corrected).toBeNull();
  });

  it("two engines starting at the same time write one correction (no duplicate, one PNL_CORRECTED)", async () => {
    const { ex, repo, mk, truth } = await closedTrade();
    const approved = [{ positionId: "P1", expectedNet: truth, approvedBy: "owner test" }];
    ex.now += 60_000;
    await Promise.all([mk(approved).tick(), mk(approved).tick(), mk(approved).tick()]);
    expect(repo.corrections).toHaveLength(1);
    expect(repo.events.filter((e) => e.kind === "PNL_CORRECTED")).toHaveLength(1);
  });

  it("a stale correction is never silently applied: listed as stale and the statistics source uses the booked number", async () => {
    const { ex, repo, mk, truth, booked } = await closedTrade();
    ex.now += 60_000;
    await mk([{ positionId: "P1", expectedNet: truth, approvedBy: "owner test" }]).tick();
    repo.positions[0]!.fees = (repo.positions[0]!.fees ?? 0) + 0.01;
    const c = (await repo.listPnlCorrections())[0]!;
    expect(c.valid).toBe(false);
    expect(repo.positions[0]!.realizedPnl).toBe(booked);
  });

  it("is refused when the fresh computation does not reproduce the approved number", async () => {
    const { ex, repo, mk, truth } = await closedTrade();
    ex.now += 60_000;
    await mk([{ positionId: "P1", expectedNet: truth + 0.01, approvedBy: "owner test" }]).tick();
    expect(repo.corrections).toHaveLength(0);
    expect(repo.events.some((e) => e.kind === "PNL_CORRECTION_REFUSED")).toBe(true);
  });
});

describe("owner 2026-12-02 A: one missing link of the exchange chain keeps the PnL pending", () => {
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
  async function stopOut(mutate: (ex: FakeExchange) => void) {
    const ex = new FakeExchange();
    ex.candles.BTCUSDT = candles;
    ex.commissionRate = 0.0005;
    const repo = new MemoryRepo();
    const e = primed(new Engine({ exchange: ex, repo, strategy: base, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => "P1", sleep: async () => {} }));
    ex.now = candles[signalIdx]!.closeTime + 60_000; ex.mark.BTCUSDT = candles[signalIdx]!.close;
    await e.tick();
    ex.now += 60_000;
    ex.triggerStop("BTCUSDT", ex.stops[0]!.stopPrice);
    mutate(ex);
    await e.tick();
    return Object.assign(repo, { ex, engine: e });
  }

  it("control: the stop fill carries the stop's client id -> booked", async () => {
    const repo = await stopOut(() => {});
    expect(repo.positions[0]!.status).toBe("CLOSED");
    expect(repo.positions[0]!.realizedPnl).not.toBeNull();
  });

  it("stop fill tied to an algo stop whose exchange record is missing -> pending", async () => {
    const repo = await stopOut((ex) => { ex.fills.BTCUSDT!.at(-1)!.algoId = "9001"; });
    expect(repo.positions[0]!.status).toBe("CLOSED");
    expect(repo.positions[0]!.realizedPnl).toBeNull();
    expect(repo.events.find((e) => e.kind === "PNL_AMBIGUOUS")!.message).toMatch(/exchange chain incomplete: .*algo stop 9001.*record is missing/);
  });

  it("an older stop that fired while a trail replaced it: its own exchange record is used -> booked (security review ac644e0)", async () => {
    const records: Record<string, any> = {};
    const repo = await stopOut((ex) => {
      const f = ex.fills.BTCUSDT!.at(-1)!;
      f.algoId = "OLD1";
      records.OLD1 = { id: "OLD1", clientId: f.clientOrderId, status: "FINISHED", triggeredOrderId: f.orderId };
      (ex as any).describeStop = async (_s: string, id: string) => records[id] ?? null;
    });
    expect(repo.positions[0]!.realizedPnl).not.toBeNull();
    expect(repo.events.some((e) => e.kind === "PNL_AMBIGUOUS")).toBe(false);
  });

  it("a fired stop whose record belongs to someone else is not accepted -> pending", async () => {
    const repo = await stopOut((ex) => {
      const f = ex.fills.BTCUSDT!.at(-1)!;
      f.algoId = "OLD2";
      (ex as any).describeStop = async (_s: string, id: string) => (id === "OLD2" ? { id, clientId: "tZ-other-S0", status: "FINISHED", triggeredOrderId: f.orderId } : null);
    });
    expect(repo.positions[0]!.realizedPnl).toBeNull();
  });

  it("owner 2026-12-13: exit under the stop's client id while the stop record is NEW / has no actualOrderId -> PENDING_RECONCILIATION, booked once the link is proven", async () => {
    let rec: any = null;
    const repo = await stopOut((ex) => {
      const f = ex.fills.BTCUSDT!.at(-1)!;
      delete f.algoId;
      (ex as any).describeStop = async (_s: string, id: string) => (rec = rec ?? { id, clientId: f.clientOrderId, status: "NEW", triggeredOrderId: null });
    });
    const p = repo.positions[0]!;
    // Execution is untouched: the position is closed as on the exchange; only the PnL waits.
    expect(p.status).toBe("CLOSED");
    expect(p.realizedPnl).toBeNull();
    expect(repo.events.find((e) => e.kind === "PNL_AMBIGUOUS")!.message).toMatch(/PENDING_RECONCILIATION .*STOP_LINK_UNPROVEN/);
    // No proof: the sweep keeps it pending (never booked by default).
    repo.ex.now += 10 * 60_000;
    await repo.engine.tick();
    expect(repo.positions[0]!.realizedPnl).toBeNull();
    // Proof arrives: the stop record names the exit order. The sweep books it.
    const exit = repo.ex.fills.BTCUSDT!.at(-1)!;
    exit.algoId = rec.id;
    rec = { ...rec, status: "FINISHED", triggeredOrderId: exit.orderId };
    repo.ex.now += 10 * 60_000;
    await repo.engine.tick();
    expect(repo.positions[0]!.realizedPnl).not.toBeNull();
    expect(repo.events.some((e) => e.kind === "PNL_BOOKED")).toBe(true);
  });

  it("a pending trade past the 14-day retry window is reported once (PNL_PENDING_EXPIRED), never booked", async () => {
    const repo = await stopOut((ex) => {
      const f = ex.fills.BTCUSDT!.at(-1)!;
      delete f.algoId;
      (ex as any).describeStop = async (_s: string, id: string) => ({ id, clientId: f.clientOrderId, status: "NEW", triggeredOrderId: null });
    });
    expect(repo.positions[0]!.realizedPnl).toBeNull();
    repo.ex.now += 15 * 86_400_000;
    await repo.engine.tick();
    repo.ex.now += 10 * 60_000;
    await repo.engine.tick();
    expect(repo.positions[0]!.realizedPnl).toBeNull();
    expect(repo.events.filter((e) => e.kind === "PNL_PENDING_EXPIRED")).toHaveLength(1);
  });

  it("security review e247eef: stop-like exit while the stop record cannot be read (trade ids reported) -> pending, not booked", async () => {
    const repo = await stopOut((ex) => {
      ex.fills.BTCUSDT!.forEach((f, i) => { f.tradeId = String(i + 1); });
      delete ex.fills.BTCUSDT!.at(-1)!.algoId;
      (ex as any).describeStop = async () => { throw new Error("record unavailable"); };
    });
    expect(repo.positions[0]!.realizedPnl).toBeNull();
    expect(repo.events.find((e) => e.kind === "PNL_AMBIGUOUS")!.message).toMatch(/STOP_LINK_UNPROVEN: .*no stop record was read/);
  });

  it("the exchange reports trade ids but one fill has none -> pending", async () => {
    const repo = await stopOut((ex) => { ex.fills.BTCUSDT!.forEach((f, i) => { if (i === 0) f.tradeId = "1"; }); });
    expect(repo.positions[0]!.realizedPnl).toBeNull();
    expect(repo.events.find((e) => e.kind === "PNL_AMBIGUOUS")!.message).toMatch(/has no exchange trade id/);
  });

  it("commission paid in BNB without its amount -> pending, never booked with the fee as zero", async () => {
    const ex0 = (ex: FakeExchange) => { for (const f of ex.fills.BTCUSDT!) { f.commissionAsset = "BNB"; delete f.commissionAmount; } };
    const repo = await stopOut(ex0);
    expect(repo.positions[0]!.realizedPnl).toBeNull();
    expect(repo.events.find((e) => e.kind === "PNL_AMBIGUOUS")!.message).toMatch(/commission paid in BNB without a readable amount/);
  });

  it("commission paid in BNB with its amount -> booked in USDT without it, the BNB fee in the evidence (not pending forever)", async () => {
    const usdt = await stopOut(() => {});
    const repo = await stopOut((ex) => {
      for (const f of ex.fills.BTCUSDT!) { f.commissionAmount = f.commission / 600; f.commission = 0; f.commissionAsset = "BNB"; }
    });
    const p = repo.positions[0]!, u = usdt.positions[0]!;
    expect(p.realizedPnl).not.toBeNull();
    expect(p.fees).toBe(0); // no USDT commission was paid
    // USDT net = the same trade's realized PnL without the commission (it was paid in BNB, not USDT).
    expect(p.realizedPnl!).toBeCloseTo(u.realizedPnl! + u.fees!, 9);
    const ev = repo.events.find((e) => e.kind === "PNL_FILLS")!.data as any;
    expect(ev.feesOther.BNB).toBeCloseTo(u.fees! / 600, 12);
    expect(ev.fills.every((x: any) => x.commissionAsset === "BNB" && x.commissionAmount > 0)).toBe(true);
  });
});

describe("validation round 3c08e28", () => {
  const order = (o: Partial<OrderRecord> = {}): OrderRecord => ({ clientOrderId: E, side: "BUY", reduceOnly: false, status: "FILLED", executedQty: 10, ...o });
  const legacy = { side: "LONG" as const, entryQuantity: null };

  it("entry quantity: only the final opening order counts, with what it actually executed", () => {
    expect(verifiedEntryQty(legacy, order())).toBe(10);
    expect(verifiedEntryQty(legacy, order({ status: "CANCELED", executedQty: 6 }))).toBe(6); // partly filled, rest cancelled
    expect(verifiedEntryQty(legacy, order({ status: "EXPIRED", executedQty: 6 }))).toBe(6);
    expect(verifiedEntryQty(legacy, order({ status: "CANCELED", executedQty: 0 }))).toBeNull(); // cancelled, nothing filled
    expect(verifiedEntryQty(legacy, order({ status: "PARTIALLY_FILLED", executedQty: 6 }))).toBeNull(); // still working
    expect(verifiedEntryQty(legacy, order({ status: "NEW", executedQty: 0 }))).toBeNull();
    expect(verifiedEntryQty(legacy, order({ side: "SELL" }))).toBeNull(); // not this position's opening side
    expect(verifiedEntryQty(legacy, order({ reduceOnly: true }))).toBeNull();
    expect(verifiedEntryQty({ side: "SHORT", entryQuantity: null }, order({ side: "SELL", executedQty: 3 }))).toBe(3);
    expect(verifiedEntryQty({ side: "LONG", entryQuantity: 7 }, order())).toBe(7); // the stored entry fill wins
    // A partly filled, cancelled entry of 6: fills of 6 in and 6 out are a closed position; 10 out is not.
    const six = verifiedEntryQty(legacy, order({ status: "CANCELED", executedQty: 6 }));
    expect(positionPnl(pos, [f({ qty: 6, clientOrderId: E }), f({ time: T + 1, side: "SELL", qty: 6, realizedPnl: 12, clientOrderId: X1 })], [], { owner, entryQty: six }).net).toBeCloseTo(12 - 2, 9);
    expect(positionPnl(pos, [f({ qty: 10, clientOrderId: E }), f({ time: T + 1, side: "SELL", qty: 10, realizedPnl: 12, clientOrderId: X1 })], [], { owner, entryQty: six }).net).toBeNull();
  });

  it("four positions: no later id lifts an earlier bound; each bound is its own next position", () => {
    // P1 LONG 10 (exit fill missing), P2 SHORT 10 (ids not resolved; same size as P1, so its entry could close P1), P3 LONG 4 (ids known), P4 SHORT 2 (ids known).
    const P = [0, 1, 2, 3].map((k) => ({ id: `p${k + 1}`, symbol: "X", entryTime: T + k * 3600_000, entryCandleOpenTime: C + k * H }));
    const ids = P.map((p) => positionIds(p, "tA-", H));
    const t = (k: number, ms: number) => T + k * 3600_000 + ms;
    const fills = [
      f({ time: t(0, 100), qty: 10, clientOrderId: id(C - H, "E") }),                                       // P1 entry
      f({ time: t(1, 100), side: "SELL", qty: 10, commission: 1 }),                                           // P2 entry, no id
      f({ time: t(1, 900_000), side: "BUY", qty: 10, realizedPnl: 7, commission: 1 }),                        // P2 exit, no id
      f({ time: t(2, 100), qty: 4, clientOrderId: id(C + 2 * H - H, "E") }),                                 // P3 entry
      f({ time: t(2, 900_000), side: "SELL", qty: 4, realizedPnl: 3, clientOrderId: id(C + 2 * H, "Xa") }),  // P3 exit
      f({ time: t(3, 100), side: "SELL", qty: 2, clientOrderId: id(C + 3 * H - H, "E") }),                   // P4 entry
      f({ time: t(3, 900_000), side: "BUY", qty: 2, realizedPnl: -1, clientOrderId: id(C + 3 * H, "Xa") }),  // P4 exit
    ];
    const run = (k: number, side: "LONG" | "SHORT", qty: number) => positionPnl({ side, entryTime: P[k]!.entryTime }, fills, [],
      { owner: ids[k], entryQty: qty, nextEntryTime: P[k + 1]?.entryTime ?? Infinity, nextOwner: ids[k + 1] });
    const p1 = run(0, "LONG", 10);
    expect(p1.net).toBeNull();                 // its exit is missing: never P2's, P3's or P4's fills
    expect(p1.fills).toHaveLength(1);
    expect(run(1, "SHORT", 10).net).toBeCloseTo(7 - 2, 9); // id-less, but bounded exactly by P3's own entry fill
    expect(run(2, "LONG", 4).net).toBeCloseTo(3 - 2, 9);
    expect(run(3, "SHORT", 2).net).toBeCloseTo(-1 - 2, 9);
    // With only P2's stamp (no ids for it at all), P1 is still bounded by it: pending, never P2's entry as its exit.
    expect(positionPnl({ side: "LONG", entryTime: P[0]!.entryTime }, fills, [], { owner: ids[0], entryQty: 10, nextEntryTime: P[1]!.entryTime }).net).toBeNull();
  });

  it("a stop fill whose id was lost (restart, failed lookup) never books a wrong number", () => {
    const stopFill = f({ time: T + 30_000, side: "SELL", realizedPnl: -20 }); // the algo-triggered order, id unknown
    const withId = positionPnl(pos, [f({ clientOrderId: E }), { ...stopFill, clientOrderId: id(C, "S0") }], [], { owner, entryQty: 10 });
    const lost = positionPnl(pos, [f({ clientOrderId: E }), stopFill], [], { owner, entryQty: 10, nextEntryTime: T + 3600_000 });
    expect(lost.net).toBe(withId.net); // alone in its window: the same number
    // Next to the following entry, it cannot be placed: pending.
    const near = positionPnl(pos, [f({ clientOrderId: E }), stopFill, f({ time: T + 31_000, side: "SELL", qty: 10 })], [], { owner, entryQty: 10, nextEntryTime: T + 30_500 });
    expect(near.net).toBeNull();
  });
});
