import type { Candle } from "../src/core/types.js";
import type { Engine } from "../src/engine/engine.js";
import type { Repo } from "../src/db/repo.js";
import { STRATEGY_WINDOW } from "../src/strategy/types.js";
import { confirmStep, type ConfirmState } from "../src/engine/candleConfirm.js";
import type { AccountBalance, Exchange, ExchangePosition, Fill, StopOrder, SymbolFilters, TradeFill } from "../src/exchange/types.js";

export const H4 = 4 * 3600_000;

/** Candles from a list of closes. high/low = close ± spread. */
export function candlesFromCloses(closes: number[], start = Date.UTC(2024, 0, 1), interval = H4, spread = 0.002): Candle[] {
  return closes.map((c, i) => {
    const open = i === 0 ? c : closes[i - 1]!;
    return {
      openTime: start + i * interval,
      closeTime: start + (i + 1) * interval - 1,
      open,
      high: Math.max(open, c) * (1 + spread),
      low: Math.min(open, c) * (1 - spread),
      close: c,
      volume: 1000,
    };
  });
}

/** Flat for `flat` bars, then a steady up-trend: guaranteed long breakout. */
export function uptrend(flat = 220, up = 60, base = 100): number[] {
  const out: number[] = [];
  for (let i = 0; i < flat; i++) out.push(base + Math.sin(i / 3) * 0.5 + i * 0.01);
  let p = out.at(-1)!;
  for (let i = 0; i < up; i++) out.push((p *= 1.01));
  return out;
}

export const FILTERS: SymbolFilters = { symbol: "BTCUSDT", tickSize: 0.1, stepSize: 0.001, minQty: 0.001, maxQty: 1000, marketStepSize: 0.001, marketMaxQty: 1000, minNotional: 5 };

/** Fills the kline fields old fixtures lack (quote volume, trades, taker volumes), derived from the candle. */
export function withKlineFields(c: Candle): Candle {
  return {
    ...c,
    quoteVolume: c.quoteVolume ?? c.volume * c.close,
    trades: c.trades ?? 100,
    takerBuyVolume: c.takerBuyVolume ?? c.volume / 2,
    takerBuyQuoteVolume: c.takerBuyQuoteVolume ?? (c.volume / 2) * c.close,
  };
}

/** Scriptable in-memory exchange for engine tests. */
export class FakeExchange implements Exchange {
  readonly name = "fake";
  now = Date.UTC(2024, 3, 1);
  candles: Record<string, Candle[]> = {};
  mark: Record<string, number> = {};
  balance: AccountBalance = { equity: 10_000, available: 10_000 };
  positions: Record<string, ExchangePosition> = {};
  stops: StopOrder[] = [];
  orders = new Map<string, Fill>();
  fills: Record<string, TradeFill[]> = {};
  calls: string[] = [];
  failPlaceStop = false;
  /** When set, placeStop throws this error (takes precedence over failPlaceStop). */
  placeStopError: Error | null = null;
  failMarket = false;
  /** Binance demo quirk: FILLED market orders reported with avgPrice 0. */
  zeroFillPrice = false;
  failBalance = false;
  /** Commission charged on market fills as a fraction of notional (0 = none, the default). */
  commissionRate = 0;
  /** Set to e.g. "BNB" to report the commission in another asset (like a BNB fee discount on Binance). */
  commissionAsset: string | undefined = undefined;
  lastCandleLimit = 0;
  leverage: Record<string, number> = {};
  private seq = 1;

  /** Binance-like: a commission in another asset is reported in that asset (BNB at a fixed 600 USDT) and is 0 in USDT. */
  private fee(usdt: number) {
    if (!this.commissionAsset || this.commissionAsset === "USDT") return { commission: usdt, ...(this.commissionAsset ? { commissionAsset: "USDT", commissionAmount: usdt } : {}) };
    return { commission: 0, commissionAsset: this.commissionAsset, commissionAmount: usdt / 600 };
  }

  async getServerTime() { return this.now; }
  async getClosedCandles(symbol: string, _i: string, limit: number) {
    this.lastCandleLimit = limit;
    return (this.candles[symbol] ?? []).filter((c) => c.closeTime < this.now).slice(-limit);
  }
  /** Server time of the read: `now` (a fake read is instantaneous). Missing kline fields are derived deterministically. */
  async getClosedCandlesObserved(symbol: string, i: string, limit: number) {
    const candles = (await this.getClosedCandles(symbol, i, limit)).map(withKlineFields);
    return { candles, observedFrom: this.now, observedTo: this.now };
  }
  async getFilters(symbol: string) { return { ...FILTERS, symbol }; }
  async getBalance() {
    if (this.failBalance) throw new Error("balance unavailable");
    return { ...this.balance };
  }
  async getPosition(symbol: string) { return this.positions[symbol] ?? null; }
  async prepareSymbol(symbol: string, leverage: number) { this.leverage[symbol] = leverage; this.calls.push(`prepare ${symbol} ${leverage}`); }
  reduceFills: number[] = [];
  /** Advance the clock 1 ms per market order (real clocks move between calls, so client ids differ). */
  tickPerOrder = false;
  async marketOrder(p: { symbol: string; side: "BUY" | "SELL"; quantity: number; reduceOnly: boolean; clientOrderId: string }) {
    const prev = this.orders.get(p.clientOrderId);
    if (prev) return { ...prev, reused: true };
    if (this.failMarket) throw new Error("market order failed");
    if (this.tickPerOrder) this.now += 1;
    this.calls.push(`market ${p.side} ${p.quantity} ${p.reduceOnly ? "reduce" : "open"} ${p.clientOrderId}`);
    const px = this.mark[p.symbol]!;
    const pos = this.positions[p.symbol];
    let qty = p.quantity;
    let realized = 0;
    if (p.reduceOnly) {
      // reduceFills: fraction of each reduce-only order that fills (consumed in order; default 1 = full).
      const ratio = this.reduceFills.length ? this.reduceFills.shift()! : 1;
      qty = Number((Math.min(p.quantity, pos?.quantity ?? 0) * ratio).toFixed(12));
      // Like Binance: each exit fill carries its realized PnL against the position's entry price.
      if (pos) realized = (pos.side === "LONG" ? px - pos.entryPrice : pos.entryPrice - px) * qty;
      if (pos) {
        const left = Number((pos.quantity - qty).toFixed(12));
        if (left > 1e-12) this.positions[p.symbol] = { ...pos, quantity: left };
        else delete this.positions[p.symbol];
      }
    } else {
      this.positions[p.symbol] = { symbol: p.symbol, side: p.side === "BUY" ? "LONG" : "SHORT", quantity: p.quantity, entryPrice: px };
    }
    const orderId = `O${this.seq++}`;
    (this.fills[p.symbol] ??= []).push({ time: this.now, price: px, qty, side: p.side, realizedPnl: realized, orderId, clientOrderId: p.clientOrderId, ...this.fee(px * qty * this.commissionRate) });
    const f: Fill = { orderId, clientOrderId: p.clientOrderId, status: qty < p.quantity - 1e-12 ? "PARTIALLY_FILLED" : "FILLED", executedQty: qty, avgPrice: this.zeroFillPrice ? 0 : px };
    this.orders.set(p.clientOrderId, f);
    return f;
  }
  async placeStop(p: { symbol: string; side: "BUY" | "SELL"; quantity: number; stopPrice: number; clientId: string }) {
    if (this.placeStopError) throw this.placeStopError;
    if (this.failPlaceStop) throw new Error("stop rejected");
    this.calls.push(`stop ${p.side} ${p.stopPrice.toFixed(2)} ${p.clientId}`);
    const s: StopOrder = { id: `S${this.seq++}`, clientId: p.clientId, symbol: p.symbol, side: p.side, stopPrice: p.stopPrice, quantity: p.quantity };
    this.stops.push(s);
    return s;
  }
  async cancelStop(_symbol: string, id: string) { this.calls.push(`cancel ${id}`); this.stops = this.stops.filter((s) => s.id !== id); }
  async getOpenStops(symbol: string) { return this.stops.filter((s) => s.symbol === symbol); }
  async getFills(symbol: string, since: number) { return (this.fills[symbol] ?? []).filter((f) => f.time >= since); }
  async getOrder(symbol: string, clientOrderId: string) {
    const fs = (this.fills[symbol] ?? []).filter((f) => f.clientOrderId === clientOrderId);
    if (!fs.length) return null;
    return { clientOrderId, side: fs[0]!.side, reduceOnly: false, status: "FILLED", executedQty: fs.reduce((a, f) => a + f.qty, 0) };
  }

  funding: Record<string, { time: number; rate: number }[]> = {};
  /** Funding paid (negative) or received (positive) per settlement, as the account's income history reports it. */
  fundingFees: Record<string, { time: number; amount: number }[]> = {};
  async getFundingFees(symbol: string, since: number) { return (this.fundingFees[symbol] ?? []).filter((f) => f.time >= since); }
  fundingCalls = 0;
  async getFundingHistory(symbol: string, start: number) {
    this.fundingCalls++;
    return (this.funding[symbol] ?? []).filter((f) => f.time >= start);
  }

  /** Simulate the exchange triggering the stop. */
  triggerStop(symbol: string, price: number) {
    const pos = this.positions[symbol]!;
    const side = pos.side === "LONG" ? "SELL" : "BUY";
    const pnl = (pos.side === "LONG" ? price - pos.entryPrice : pos.entryPrice - price) * pos.quantity;
    // Like Binance: the stop's fill carries the stop's client id (the PnL chain needs it).
    const stop = this.stops.find((s) => s.symbol === symbol);
    (this.fills[symbol] ??= []).push({ time: this.now, price, qty: pos.quantity, side, realizedPnl: pnl, commission: 0.5, ...(stop ? { clientOrderId: stop.clientId, orderId: `stop-${stop.id}` } : {}) });
    delete this.positions[symbol];
    this.stops = this.stops.filter((s) => s.symbol !== symbol);
  }
}

/**
 * Tests written before the final-candle rule (2026-12-08) expect a decision on the first tick after a close.
 * The rule needs two reads (src/engine/candleConfirm.ts). This wrapper simulates the EARLIER read of a prior
 * tick: before each tick, for the newest closed candle of each symbol that the engine has not read yet, it
 * stores the state the engine itself would have stored after reading that candle 1 s after its close (same
 * confirmStep, same fingerprint). The deciding tick then runs the real rule (settle >= 30 s, gap >= 15 s,
 * identical fingerprint). It never marks anything confirmed and never overwrites a candle already read, so
 * revisions and waits inside a test are not hidden. New confirmation tests (test/candleConfirm*.test.ts)
 * do NOT use it.
 */
export function primed<E extends Engine>(engine: E): E {
  const d = (engine as unknown as { d: { exchange: Exchange; repo: Repo; cfg: { symbols: string[]; interval: string } } }).d;
  const tick = engine.tick.bind(engine);
  engine.tick = async () => {
    for (const s of d.cfg.symbols) {
      try {
        const { candles } = await d.exchange.getClosedCandlesObserved(s, d.cfg.interval, STRATEGY_WINDOW);
        const last = candles.at(-1);
        if (!last) continue;
        const key = `candleConfirm:${s}:${d.cfg.interval}`;
        const prev = await d.repo.getState<ConfirmState>(key);
        if (prev && prev.openTime >= last.openTime) continue;
        const t = last.closeTime + 1 + 1000;
        const r = confirmStep(prev, s, d.cfg.interval, last, t, t);
        if (r.kind === "STARTED") await d.repo.setState(key, r.state);
      } catch { /* a failing read is the test's own scenario: the engine sees it on the tick */ }
    }
    return tick();
  };
  return engine;
}
