// P3 forward tracker (report only, no orders). Frozen rules from PROGRESS.md rounds 39-42:
// every Monday 00:00 UTC rank the 10 coins by 7-day daily-equivalent funding (sum of the settlements in
// (T-7d, T] divided by 7); short the 3 highest, long the 3 lowest, 1/6 of equity each, held one week.
// Entry price = close of the 4h bar ending at T. Costs 0.1% per side on the traded notional. Funding at
// every settlement inside (T0, T1] of a 4h bar, at the settlement's API markPrice (the bar-start price
// when the API gives none, counted as a fallback). Version "stop30": a position is closed when a 4h bar
// trades 30% against its weekly entry (fill at the stop price, or the bar open when it opens beyond);
// the slot stays empty until the next Monday. Mirrors research/lib/common.py p3().
import type { Candle } from "../core/types.js";
import type { FundingPoint } from "../exchange/types.js";

export const H4 = 4 * 3600_000;
export const DAY = 86_400_000;
export const WEEK = 7 * DAY;
export const P3_SYMBOLS = ["BTCUSDT", "ETHUSDT", "ADAUSDT", "AVAXUSDT", "BNBUSDT", "DOGEUSDT", "LINKUSDT", "LTCUSDT", "SOLUSDT", "XRPUSDT"] as const;
export const P3_FEE = 0.001;
/** First simulated week (Monday 2026-11-30 00:00 UTC): before the forward start, labelled simulation. */
export const P3_SIM_FROM = Date.UTC(2026, 10, 30);
/** Forward tracking start (Monday 2026-12-07 00:00 UTC). */
export const P3_FORWARD_START = Date.UTC(2026, 11, 7);
export const P3_RULES = "P3-v1: 10 coins, 7d funding sum/7, short top3 / long bottom3, 1/6 each, weekly Mon 00:00 UTC, 0.1%/side";

export interface P3Version { name: string; stop: number | null }
export const P3_VERSIONS: P3Version[] = [{ name: "stopsuz (ana)", stop: null }, { name: "%30 stoplu", stop: 0.3 }];

export interface P3Input {
  symbols: readonly string[];
  /** Closed 4h candles per symbol (any order). */
  candles: Record<string, Candle[]>;
  funding: Record<string, FundingPoint[]>;
  /** First week start (a Monday 00:00 UTC). */
  from: number;
  /** Simulate up to the last 4h boundary <= `to` whose bar is closed. */
  to: number;
  forwardStart: number;
  stop: number | null;
  fee?: number;
}

export interface BasketLeg { symbol: string; side: "LONG" | "SHORT"; weight: number; score: number; entry: number }
export interface Attribution { price: number; funding: number; cost: number }
export interface StopEvent {
  symbol: string; side: "LONG" | "SHORT"; time: number; weekStart: number;
  /** Results per unit of entry notional, after the exit cost. */
  stopped: number;
  /** Same position held to the end of its week (or to the last data point while the week is open). */
  held: number;
  heldComplete: boolean;
  afterLongs: number; afterShorts: number;
}
export interface P3Week {
  start: number;
  /** True for weeks that started before the forward start: historical simulation, not forward results. */
  simulation: boolean;
  complete: boolean;
  basket: BasketLeg[];
  ret: number;
  attribution: Attribution;
  stops: StopEvent[];
}
export interface DataQuality {
  /** Close time of the newest 4h candle, per symbol. */
  lastCandle: Record<string, number>;
  /** Missing 4h bars inside the simulated span, per symbol. */
  missingBars: Record<string, number>;
  /** Gaps over 8h between consecutive settlements inside the span (plus a stale last settlement), per symbol. */
  fundingGaps: Record<string, number>;
  lastSettlement: Record<string, number>;
  marks: { api: number; fallback: number };
}
export interface P3Result {
  weeks: P3Week[];
  /** Equity (1.0 at `from`) after each simulated 4h bar. */
  curve: { time: number; equity: number }[];
  end: number;
  quality: DataQuality;
}

const floorMin = (t: number) => Math.floor(t / 60_000) * 60_000;

/** Weights at Monday T. Uses only settlements with time <= T and the bar ending at T. */
export function p3Basket(symbols: readonly string[], price: (s: string, t: number) => number | undefined, funding: Record<string, { time: number; rate: number }[]>, T: number): BasketLeg[] {
  const sc: { symbol: string; score: number; entry: number }[] = [];
  for (const s of symbols) {
    const entry = price(s, T);
    if (entry === undefined) continue;
    const pts = (funding[s] ?? []).filter((f) => f.time > T - WEEK && f.time <= T);
    if (!pts.length) continue;
    sc.push({ symbol: s, score: pts.reduce((a, f) => a + f.rate, 0) / 7, entry });
  }
  if (sc.length < 6) return [];
  const o = [...sc].sort((a, b) => a.score - b.score); // stable: ties keep symbol order
  return [
    ...o.slice(0, 3).map((x) => ({ ...x, side: "LONG" as const, weight: 1 / 6 })),
    ...o.slice(-3).map((x) => ({ ...x, side: "SHORT" as const, weight: -1 / 6 })),
  ];
}

export function simulateP3(inp: P3Input): P3Result {
  const fee = inp.fee ?? P3_FEE;
  const bars: Record<string, Map<number, Candle>> = {};
  const fund: Record<string, { time: number; rate: number; markPrice?: number }[]> = {};
  const quality: DataQuality = { lastCandle: {}, missingBars: {}, fundingGaps: {}, lastSettlement: {}, marks: { api: 0, fallback: 0 } };
  let end = Math.floor(inp.to / H4) * H4;
  for (const s of inp.symbols) {
    const m = new Map<number, Candle>();
    for (const c of inp.candles[s] ?? []) if (c.closeTime < inp.to) m.set(c.openTime, c);
    bars[s] = m;
    quality.lastCandle[s] = Math.max(0, ...[...m.values()].map((c) => c.closeTime + 1));
    fund[s] = (inp.funding[s] ?? []).filter((f) => f.time <= inp.to).map((f) => ({ ...f, time: floorMin(f.time) })).sort((a, b) => a.time - b.time);
  }
  // Last boundary whose bar is closed for at least one symbol (all symbols trade 24/7 on the same grid).
  const newest = Math.max(0, ...inp.symbols.map((s) => quality.lastCandle[s]!));
  end = Math.min(end, Math.floor(newest / H4) * H4);
  // Price at grid point T = close of the bar ending at T, forward-filled across missing bars.
  const priceCache: Record<string, Map<number, number>> = {};
  for (const s of inp.symbols) {
    const pc = new Map<number, number>();
    let last: number | undefined;
    let missing = 0;
    for (let T = inp.from - 8 * DAY; T <= end; T += H4) {
      const b = bars[s]!.get(T - H4);
      if (b) last = b.close;
      else if (T > inp.from) missing++;
      if (last !== undefined) pc.set(T, last);
    }
    priceCache[s] = pc;
    quality.missingBars[s] = missing;
    const f = fund[s]!.filter((x) => x.time > inp.from - WEEK && x.time <= end);
    let gaps = 0;
    for (let i = 1; i < f.length; i++) if (f[i]!.time - f[i - 1]!.time > 8 * 3600_000 + 60_000) gaps++;
    const lastT = f.at(-1)?.time ?? 0;
    if (end - lastT > 8 * 3600_000 + 60_000) gaps++;
    quality.fundingGaps[s] = gaps;
    quality.lastSettlement[s] = lastT;
  }
  const price = (s: string, t: number) => priceCache[s]!.get(t);

  let eq = 1;
  let qty: Record<string, number> = {};
  let entry: Record<string, number> = {};
  const weeks: P3Week[] = [];
  const curve: { time: number; equity: number }[] = [];
  let wk: P3Week | undefined;
  let weekEq = 1;
  const pending: { ev: StopEvent; q: number; entry: number; stopBarEnd: number }[] = [];

  for (let T0 = inp.from; T0 + H4 <= end; T0 += H4) {
    const T1 = T0 + H4;
    const e0 = eq;
    let pnl = 0;
    if ((T0 - inp.from) % WEEK === 0) {
      if (wk) { wk.ret = eq / weekEq - 1; wk.complete = true; }
      const basket = p3Basket(inp.symbols, price, fund, T0);
      const newq: Record<string, number> = {};
      for (const l of basket) newq[l.symbol] = (l.weight * eq) / l.entry;
      wk = { start: T0, simulation: T0 < inp.forwardStart, complete: false, basket, ret: 0, attribution: { price: 0, funding: 0, cost: 0 }, stops: [] };
      weeks.push(wk);
      weekEq = eq;
      for (const s of inp.symbols) {
        const d = Math.abs((newq[s] ?? 0) - (qty[s] ?? 0));
        if (d > 0) { const c = d * price(s, T0)! * fee; pnl -= c; wk.attribution.cost -= c / e0; }
      }
      qty = newq;
      entry = Object.fromEntries(basket.map((l) => [l.symbol, l.entry]));
    }
    for (const s of inp.symbols) {
      const q = qty[s] ?? 0;
      if (q === 0) continue;
      const p0 = price(s, T0)!;
      let exitPx: number | undefined;
      const b = bars[s]!.get(T0);
      if (inp.stop !== null && b) {
        const e = entry[s]!;
        if (q < 0 && b.high >= e * (1 + inp.stop)) exitPx = Math.max(b.open, e * (1 + inp.stop));
        if (q > 0 && b.low <= e * (1 - inp.stop)) exitPx = Math.min(b.open, e * (1 - inp.stop));
      }
      const endPx = exitPx ?? price(s, T1)!;
      const pr = q * (endPx - p0);
      let fd = 0;
      for (const f of fund[s]!) {
        if (f.time <= T0 || f.time > T1) continue;
        if (f.markPrice && f.markPrice > 0) { quality.marks.api++; fd -= q * f.rate * f.markPrice; }
        else { quality.marks.fallback++; fd -= q * f.rate * p0; }
      }
      pnl += pr + fd;
      wk!.attribution.price += pr / e0;
      wk!.attribution.funding += fd / e0;
      if (exitPx !== undefined) {
        const c = Math.abs(q) * exitPx * fee;
        pnl -= c;
        wk!.attribution.cost -= c / e0;
        const notional = Math.abs(q) * entry[s]!;
        const others = Object.entries(qty).filter(([x, v]) => x !== s && v !== 0);
        const ev: StopEvent = {
          symbol: s, side: q < 0 ? "SHORT" : "LONG", time: T0, weekStart: wk!.start,
          stopped: (q * (exitPx - entry[s]!) - c) / notional, held: 0, heldComplete: false,
          afterLongs: others.filter(([, v]) => v > 0).length, afterShorts: others.filter(([, v]) => v < 0).length,
        };
        wk!.stops.push(ev);
        pending.push({ ev, q, entry: entry[s]!, stopBarEnd: T1 });
        qty[s] = 0;
      }
    }
    eq = e0 + pnl;
    curve.push({ time: T1, equity: eq });
  }
  if (wk) {
    wk.ret = eq / weekEq - 1;
    wk.complete = end >= wk.start + WEEK;
  }
  // Counterfactual for every stop: the same quantity held from entry to the week's end (or the data end),
  // exit cost at that price, funding of the settlements after the stop bar at their marks.
  for (const { ev, q, entry: e, stopBarEnd } of pending) {
    const until = Math.min(ev.weekStart + WEEK, end);
    const px = price(ev.symbol, until)!;
    let held = q * (px - e) - Math.abs(q) * px * fee;
    for (const f of fund[ev.symbol]!) if (f.time > stopBarEnd && f.time <= until) held -= q * f.rate * (f.markPrice && f.markPrice > 0 ? f.markPrice : px);
    ev.held = held / (Math.abs(q) * e);
    ev.heldComplete = until === ev.weekStart + WEEK;
  }
  return { weeks, curve, end, quality };
}

export interface P3Summary {
  thisWeek?: P3Week;
  lastComplete?: P3Week;
  /** Compounded return of the weeks from the forward start; undefined before it. */
  sinceStart?: number;
  sinceStartAttribution?: Attribution;
  /** Drawdown of the forward part of the curve (current and maximum). */
  drawdown?: { current: number; max: number };
  simulationWeeks: P3Week[];
}

export function summarizeP3(r: P3Result, forwardStart: number): P3Summary {
  const fwd = r.weeks.filter((w) => !w.simulation);
  const out: P3Summary = { simulationWeeks: r.weeks.filter((w) => w.simulation) };
  out.thisWeek = r.weeks.at(-1);
  out.lastComplete = [...r.weeks].reverse().find((w) => w.complete);
  if (fwd.length) {
    out.sinceStart = fwd.reduce((a, w) => a * (1 + w.ret), 1) - 1;
    out.sinceStartAttribution = fwd.reduce((a, w) => ({ price: a.price + w.attribution.price, funding: a.funding + w.attribution.funding, cost: a.cost + w.attribution.cost }), { price: 0, funding: 0, cost: 0 });
    const base = r.curve.filter((c) => c.time <= forwardStart).at(-1)?.equity ?? 1;
    let peak = base, max = 0, cur = 0;
    for (const c of r.curve) {
      if (c.time <= forwardStart) continue;
      peak = Math.max(peak, c.equity);
      cur = 1 - c.equity / peak;
      max = Math.max(max, cur);
    }
    out.drawdown = { current: cur, max };
  }
  return out;
}

export interface StoredStart { rules: string; startTime: number; firstBasket: { symbol: string; side: string; weight: number; entry: number }[]; storedAt: number }

/** Persisted first basket vs the basket recomputed now: identical symbols/sides and entries within 1e-9 relative. */
export function sameBasket(a: StoredStart["firstBasket"], b: BasketLeg[]): boolean {
  if (a.length !== b.length) return false;
  const key = (x: { symbol: string; side: string }) => `${x.side}:${x.symbol}`;
  const m = new Map(b.map((x) => [key(x), x]));
  return a.every((x) => { const y = m.get(key(x)); return !!y && Math.abs(y.entry - x.entry) <= 1e-9 * Math.abs(x.entry) && Math.abs(y.weight - x.weight) < 1e-12; });
}

const pct = (x: number | undefined, d = 2) => (x === undefined ? "n/a" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(d)}%`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 16).replace("T", " ");

/** Report lines for one version. */
export function p3Lines(version: P3Version, r: P3Result, s: P3Summary, forwardStart: number): string[] {
  const L: string[] = [];
  const w = s.thisWeek;
  L.push(`--- P3 ${version.name} ---`);
  if (!w) return [...L, "veri yok"];
  const legs = (side: string) => w.basket.filter((l) => l.side === side).map((l) => `${l.symbol.replace("USDT", "")} ${(Math.abs(l.weight) * 100).toFixed(1)}% (fon ${(l.score * 100).toFixed(4)}%/gün, giriş ${l.entry})`).join(", ");
  L.push(`Sepet (sabitleme ${iso(w.start)} UTC${w.simulation ? ", GEÇMİŞ SİMÜLASYON" : ""}): long ${legs("LONG") || "-"} | short ${legs("SHORT") || "-"}`);
  const att = (a: Attribution) => `fiyat ${pct(a.price)}, fonlama ${pct(a.funding)}, maliyet ${pct(a.cost)}`;
  L.push(`Performans (net): bu hafta ${pct(w.ret)}${w.simulation ? " [simülasyon]" : ""} (${att(w.attribution)})`);
  if (s.lastComplete) L.push(`  son tamamlanan hafta ${iso(s.lastComplete.start).slice(0, 10)}: ${pct(s.lastComplete.ret)}${s.lastComplete.simulation ? " [geçmiş simülasyon]" : ""} (${att(s.lastComplete.attribution)})`);
  if (s.sinceStart !== undefined) L.push(`  takip başlangıcından (${iso(forwardStart).slice(0, 10)}) beri ${pct(s.sinceStart)} | getiri kaynağı: ${att(s.sinceStartAttribution!)}`);
  else L.push(`  ileri takip ${iso(forwardStart)} UTC'de başlar; şimdiye kadarki sonuçlar geçmiş simülasyondur`);
  for (const sw of s.simulationWeeks) if (sw !== w && sw !== s.lastComplete) L.push(`  [geçmiş simülasyon] ${iso(sw.start).slice(0, 10)}: ${pct(sw.ret)}`);
  const stops = r.weeks.flatMap((x) => x.stops);
  const simStops = r.weeks.filter((x) => x.simulation).reduce((a, x) => a + x.stops.length, 0);
  const stopText = version.stop === null ? "yok (stopsuz sürüm)"
    : `${s.sinceStart !== undefined ? `ileri takipte ${stops.length - simStops}` : "ileri takip başlamadı"}${simStops ? `, geçmiş simülasyonda ${simStops}` : ""}`;
  L.push(`Risk: düşüş ${s.drawdown ? `şu an ${pct(-s.drawdown.current)}, en derin ${pct(-s.drawdown.max)}` : "n/a (ileri takip başlamadı)"} | stop olayı: ${stopText}`);
  for (const e of stops) {
    L.push(`  STOP ${iso(e.time)} ${e.symbol} ${e.side}: stop ${pct(e.stopped)} vs pazartesiye kadar tutulsa ${pct(e.held)}${e.heldComplete ? "" : " (hafta sürüyor)"} | stop sonrası ${e.afterLongs} long / ${e.afterShorts} short${r.weeks.find((x) => x.start === e.weekStart)?.simulation ? " [simülasyon]" : ""}`);
  }
  return L;
}

export function qualityLines(q: DataQuality, end: number): string[] {
  const syms = Object.keys(q.lastCandle);
  const oldest = Math.min(...syms.map((s) => q.lastCandle[s]!));
  const bad = syms.filter((s) => q.missingBars[s]! > 0 || q.fundingGaps[s]! > 0);
  return [
    `Veri kalitesi: son mum ${iso(oldest)} UTC (en eski sembol), son simüle edilen an ${iso(end)} UTC | settlement mark: API ${q.marks.api}, yedek (mum fiyatı) ${q.marks.fallback}`,
    bad.length ? `  EKSİK: ${bad.map((s) => `${s} mum ${q.missingBars[s]}, fonlama boşluğu ${q.fundingGaps[s]}`).join("; ")}` : "  eksik mum veya settlement yok",
  ];
}
