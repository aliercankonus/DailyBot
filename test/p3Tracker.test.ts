import { describe, expect, it } from "vitest";
import type { Candle } from "../src/core/types.js";
import type { FundingPoint } from "../src/exchange/types.js";
import { H4, WEEK, p3Basket, sameBasket, simulateP3, summarizeP3, p3Lines, qualityLines, P3_VERSIONS } from "../src/report/p3Tracker.js";

const SYMS = ["S0", "S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9"];
const FROM = Date.UTC(2026, 10, 30); // Monday

/** Flat 4h candles at `px` from 8 days before FROM for `weeks` weeks; `edit` may change single bars. */
function candles(px: number, weeks: number, edit?: (c: Candle) => void): Candle[] {
  const out: Candle[] = [];
  for (let t = FROM - 8 * 86_400_000; t < FROM + weeks * WEEK; t += H4) {
    const c = { openTime: t, closeTime: t + H4 - 1, open: px, high: px, low: px, close: px, volume: 1 };
    edit?.(c);
    out.push(c);
  }
  return out;
}
/** 8h settlements with a constant rate per symbol (rate i * 1e-4 for symbol i). */
function funding(i: number, weeks: number, mark?: number): FundingPoint[] {
  const out: FundingPoint[] = [];
  for (let t = FROM - 8 * 86_400_000; t <= FROM + weeks * WEEK; t += 8 * 3600_000) out.push({ time: t, rate: i * 1e-4, ...(mark ? { markPrice: mark } : {}) });
  return out;
}
function input(weeks: number, over: Partial<Record<string, Candle[]>> = {}, stop: number | null = null) {
  const c: Record<string, Candle[]> = {}, f: Record<string, FundingPoint[]> = {};
  SYMS.forEach((s, i) => { c[s] = over[s] ?? candles(100, weeks); f[s] = funding(i, weeks, 100); });
  return { symbols: SYMS, candles: c, funding: f, from: FROM, to: FROM + weeks * WEEK + H4, forwardStart: FROM + WEEK, stop };
}

describe("p3Basket", () => {
  const price = () => 100;
  it("longs the 3 lowest and shorts the 3 highest 7-day funding, 1/6 each", () => {
    const f = Object.fromEntries(SYMS.map((s, i) => [s, funding(i, 1)]));
    const b = p3Basket(SYMS, price, f, FROM);
    expect(b.filter((l) => l.side === "LONG").map((l) => l.symbol)).toEqual(["S0", "S1", "S2"]);
    expect(b.filter((l) => l.side === "SHORT").map((l) => l.symbol)).toEqual(["S7", "S8", "S9"]);
    expect(b.every((l) => Math.abs(Math.abs(l.weight) - 1 / 6) < 1e-15)).toBe(true);
    // 21 settlements in (T-7d, T] => score = 21 * rate / 7
    expect(b.find((l) => l.symbol === "S9")!.score).toBeCloseTo((21 * 9e-4) / 7, 12);
  });
  it("uses settlements in (T-7d, T] only: no look-ahead", () => {
    const f = Object.fromEntries(SYMS.map((s, i) => [s, funding(i, 0)]));
    const base = p3Basket(SYMS, price, f, FROM);
    // A huge settlement just after T must not change the basket; one exactly at T-7d is excluded too.
    const g = { ...f, S0: [...f.S0!, { time: FROM + 1, rate: 1 }, { time: FROM - WEEK, rate: 1 }] };
    expect(p3Basket(SYMS, price, g, FROM)).toEqual(base);
    // One exactly at T is included.
    const h = { ...f, S0: [...f.S0!.filter((x) => x.time !== FROM), { time: FROM, rate: 1 }] };
    expect(p3Basket(SYMS, price, h, FROM).find((l) => l.symbol === "S0")!.side).toBe("SHORT");
  });
  it("is empty with fewer than 6 eligible symbols", () => {
    const f = Object.fromEntries(SYMS.slice(0, 5).map((s, i) => [s, funding(i, 1)]));
    expect(p3Basket(SYMS, price, f, FROM)).toEqual([]);
  });
});

describe("simulateP3", () => {
  it("charges entry cost on gross 1.0 and books funding with the right sign", () => {
    const r = simulateP3(input(1));
    const w = r.weeks[0]!;
    expect(w.attribution.cost).toBeCloseTo(-0.001, 12);
    // Positive rate: longs pay, shorts receive. Net per settlement = (short rates - long rates) / 6.
    const perSettlement = ((7 + 8 + 9 - 0 - 1 - 2) * 1e-4) / 6;
    // Each bar is booked as a fraction of that bar's starting equity, so the sum drifts slightly from 21 x rate.
    expect(w.attribution.funding).toBeCloseTo(21 * perSettlement, 4);
    expect(w.attribution.price).toBe(0);
    expect(r.quality.marks.fallback).toBe(0);
    expect(w.simulation).toBe(true);
    expect(w.complete).toBe(true);
  });

  it("stops a short at entry x 1.30 and records the hold-to-Monday counterfactual", () => {
    const spike = FROM + 2 * 86_400_000;
    const s9 = candles(100, 1, (c) => { if (c.openTime === spike) c.high = 140; });
    const r = simulateP3(input(1, { S9: s9 }, 0.3));
    const [ev] = r.weeks[0]!.stops;
    expect(ev).toMatchObject({ symbol: "S9", side: "SHORT", time: spike, afterLongs: 3, afterShorts: 2, heldComplete: true });
    expect(ev!.stopped).toBeCloseTo(-0.3 - 1.3 * 0.001, 12);
    // Held: price back at 100 by Monday (exit cost only, plus funding received as a short).
    expect(ev!.held).toBeGreaterThan(ev!.stopped);
    // Stopped version has the spike loss, the no-stop version none (prices are flat at bar closes).
    const ns = simulateP3(input(1, { S9: s9 }, null));
    expect(ns.weeks[0]!.stops).toEqual([]);
    expect(r.weeks[0]!.ret).toBeLessThan(ns.weeks[0]!.ret);
  });

  it("fills a gap beyond the stop at the bar open", () => {
    const gap = FROM + 86_400_000;
    const s0 = candles(100, 1, (c) => { if (c.openTime === gap) { c.open = 60; c.low = 55; } });
    const r = simulateP3(input(1, { S0: s0 }, 0.3));
    const ev = r.weeks[0]!.stops[0]!;
    expect(ev.side).toBe("LONG");
    expect(ev.stopped).toBeCloseTo(-0.4 - 0.6 * 0.001, 12);
  });

  it("results of a week do not change when later data is added (no look-ahead)", () => {
    const one = simulateP3(input(1));
    const two = simulateP3(input(2));
    expect(two.weeks[0]).toEqual(one.weeks[0]);
    expect(two.weeks[1]!.simulation).toBe(false);
  });

  it("counts missing bars, funding gaps and fallback marks", () => {
    const inp = input(1);
    const hole = FROM + 86_400_000;
    inp.candles.S3 = inp.candles.S3!.filter((c) => c.openTime !== hole);
    inp.funding.S4 = inp.funding.S4!.filter((f) => f.time !== FROM + 2 * 86_400_000);
    inp.funding.S9 = inp.funding.S9!.map(({ time, rate }) => ({ time, rate }));
    const r = simulateP3(inp);
    expect(r.quality.missingBars.S3).toBe(1);
    expect(r.quality.missingBars.S0).toBe(0);
    expect(r.quality.fundingGaps.S4).toBe(1);
    expect(r.quality.marks.fallback).toBeGreaterThan(0);
    expect(qualityLines(r.quality, r.end)[1]).toContain("S3 mum 1");
  });
});

describe("summary and persistence", () => {
  it("labels pre-start weeks as simulation and measures forward results only", () => {
    const r = simulateP3(input(2));
    const s = summarizeP3(r, FROM + WEEK);
    expect(s.simulationWeeks).toHaveLength(1);
    expect(s.sinceStart).toBeCloseTo(r.weeks[1]!.ret, 12);
    const before = summarizeP3(simulateP3(input(1)), FROM + WEEK);
    expect(before.sinceStart).toBeUndefined();
    const lines = p3Lines(P3_VERSIONS[0]!, simulateP3(input(1)), before, FROM + WEEK).join("\n");
    expect(lines).toContain("GEÇMİŞ SİMÜLASYON");
    expect(lines).toContain("ileri takip");
  });
  it("compares the stored first basket with the recomputed one", () => {
    const b = simulateP3(input(1)).weeks[0]!.basket;
    const stored = b.map(({ symbol, side, weight, entry }) => ({ symbol, side, weight, entry }));
    expect(sameBasket(stored, b)).toBe(true);
    expect(sameBasket(stored.map((x, i) => (i === 0 ? { ...x, entry: x.entry * 1.01 } : x)), b)).toBe(false);
    expect(sameBasket(stored.slice(1), b)).toBe(false);
  });
});

describe("p3Report persistence", async () => {
  const { p3Report } = await import("../src/report/p3Report.js");
  const { P3_SYMBOLS, P3_FORWARD_START, P3_SIM_FROM } = await import("../src/report/p3Tracker.js");
  const md = (now: number) => ({
    async getClosedCandles(s: string) {
      const i = P3_SYMBOLS.indexOf(s as never);
      const out: Candle[] = [];
      for (let t = P3_SIM_FROM - 8 * 86_400_000; t + H4 <= now; t += H4) out.push({ openTime: t, closeTime: t + H4 - 1, open: 100 + i, high: 100 + i, low: 100 + i, close: 100 + i, volume: 1 });
      return out;
    },
    async getFundingHistory(s: string, from: number) {
      const i = P3_SYMBOLS.indexOf(s as never);
      const out: FundingPoint[] = [];
      for (let t = from; t <= now; t += 8 * 3600_000) out.push({ time: t, rate: i * 1e-4, markPrice: 100 + i });
      return out;
    },
  });
  const memStore = () => {
    let v: any;
    return { writes: 0, async get() { return v; }, async insertIfAbsent(x: any) { this.writes++; if (!v) v = x; } };
  };
  it("does not store before the forward start and labels everything simulation", async () => {
    const st = memStore();
    const now = P3_FORWARD_START - 86_400_000;
    const lines = (await p3Report(md(now), st, now)).join("\n");
    expect(st.writes).toBe(0);
    expect(lines).toContain("GEÇMİŞ SİMÜLASYON");
  });
  it("stores the first basket once after the start and verifies it on later runs", async () => {
    const st = memStore();
    const t1 = P3_FORWARD_START + 9 * 3600_000;
    expect((await p3Report(md(t1), st, t1)).join("\n")).toContain("kaydedildi");
    const first = await st.get();
    expect(first.startTime).toBe(P3_FORWARD_START);
    expect(first.firstBasket).toHaveLength(6);
    const t2 = t1 + 2 * 86_400_000;
    const later = (await p3Report(md(t2), st, t2)).join("\n");
    expect(later).toContain("doğrulandı");
    expect(st.writes).toBe(1);
    expect((await st.get()).storedAt).toBe(t1);
    // A tampered record is flagged, never overwritten.
    first.firstBasket[0].entry *= 2;
    expect((await p3Report(md(t2), st, t2)).join("\n")).toContain("UYARI: kayıtlı ilk sepet");
  });
});

describe("stop counts", () => {
  it("separates simulation stops from forward stops", () => {
    const spike = FROM + 2 * 86_400_000;
    const s9 = candles(100, 1, (c) => { if (c.openTime === spike) c.high = 140; });
    const r = simulateP3(input(1, { S9: s9 }, 0.3));
    const line = p3Lines(P3_VERSIONS[1]!, r, summarizeP3(r, FROM + WEEK), FROM + WEEK).find((l) => l.startsWith("Risk"))!;
    expect(line).toContain("ileri takip başlamadı, geçmiş simülasyonda 1");
  });
});
