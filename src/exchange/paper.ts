// Paper exchange: real public market data, simulated account. Fills at mark price
// plus slippage and taker fee. Models Binance USDⓈ-M futures in one-way mode with
// isolated margin. Stops are triggered from 1m candle highs/lows since the last check,
// so a stop touched between engine ticks is not missed.
//
// Isolated liquidation is APPROXIMATED: liquidation price is
//   long:  entry * (1 - 1/leverage + MAINT_MARGIN_RATE)
//   short: entry * (1 + 1/leverage - MAINT_MARGIN_RATE)
// with a flat 0.5% maintenance margin rate (Binance uses tiered brackets and mark
// price; real liquidation can come slightly earlier on large notionals). A liquidated
// position closes at the liquidation price and never loses more than its margin.
import type { Candle } from "../core/types.js";
import { floorToStep } from "../risk/precision.js";
import { closingSide } from "./types.js";
import type { AccountBalance, OrderRecord, Exchange, ExchangePosition, Fill, StopOrder, SymbolFilters, TradeFill, FundingPoint, FundingFee, ObservedCandles } from "./types.js";

export interface MarketData {
  getServerTime(): Promise<number>;
  getClosedCandles(symbol: string, interval: string, limit: number): Promise<Candle[]>;
  getClosedCandlesObserved(symbol: string, interval: string, limit: number): Promise<ObservedCandles>;
  getFilters(symbol: string): Promise<SymbolFilters>;
  getMarkPrice(symbol: string): Promise<number>;
  getKlinesSince(symbol: string, interval: string, startTime: number): Promise<Candle[]>;
  /** Mark-price klines (Binance STOP_MARKET triggers on the mark). Optional: without it the contract klines stand in (counted). */
  getMarkKlinesSince?(symbol: string, interval: string, startTime: number): Promise<Candle[]>;
  /** Mark price with the exchange's timestamp of it (instant stop trigger after a stop became active). */
  getMarkPriceAt?(symbol: string): Promise<{ price: number; time: number }>;
  /** Last contract price with its exchange timestamp (fills of instant triggers; reduce-only fallback). */
  getContractPriceAt?(symbol: string): Promise<{ price: number; time: number }>;
  getFundingHistory(symbol: string, startTime: number): Promise<FundingPoint[]>;
}

/** openedAt: time of the opening fill (moves before it can never trigger anything). Optional in older saved states. */
type PaperPosition = { side: "LONG" | "SHORT"; quantity: number; entryPrice: number; leverage: number; openedAt?: number };

export interface PaperState {
  /** Write version: each persisted snapshot is version + 1 of the one it replaces (compare-and-set). */
  version?: number;
  wallet: number;
  positions: Record<string, PaperPosition>;
  stops: StopOrder[];
  /** Creation time (ms) per stop id. Bars that closed before a stop existed never trigger it. */
  stopCreatedAt: Record<string, number>;
  orders: Record<string, Fill>;
  fills: Record<string, TradeFill[]>;
  leverage: Record<string, number>;
  lastStopCheck: Record<string, number>;
  seq: number;
  /** Last funding settlement applied per open position's symbol (or its open time). Optional: older saved states lack it. */
  lastFunding?: Record<string, number>;
  /** Net funding paid by this account so far (negative = received), for reporting. */
  fundingPaid?: number;
  /** Funding booked per symbol (amount: paid negative, received positive), like an account income history. */
  fundingLog?: Record<string, FundingFee[]>;
  /**
   * Trigger checks whose outcome a 1m bar cannot decide (the stop or the position started inside that
   * minute, so the bar's high/low may predate it): not triggered, recorded here (newest last, max 50).
   */
  ambiguous?: { symbol: string; ref: string; barOpenTime: number; kind: "stop" | "liquidation" }[];
  /** Bars where the contract kline stood in for a missing mark-price kline (count). */
  /** Closed 1m bars skipped because their mark kline never arrived within 5 minutes (count; no decision). */
  markFallbacks?: number;
  lastFallbackBar?: Record<string, number>;
  /**
   * Cancelled stops kept with their validity window until every bar up to the cancel time is decided, so
   * late market data is applied to the stop that was active at that moment (review 5795b4c #1).
   */
  cancelledStops?: { stop: StopOrder; createdAt: number; cancelledAt: number }[];
}

export const MAINT_MARGIN_RATE = 0.005;
const MINUTE = 60_000;
const minuteStart = (t: number) => Math.floor(t / MINUTE) * MINUTE;
/** How long a missing mark kline is waited for before the contract kline stands in (counted). */
const MARK_WAIT_MS = 5 * MINUTE;

export const newPaperState = (wallet: number): PaperState => ({
  wallet, positions: {}, stops: [], stopCreatedAt: {}, orders: {}, fills: {}, leverage: {}, lastStopCheck: {}, seq: 1,
});

export const liquidationPrice = (p: { side: "LONG" | "SHORT"; entryPrice: number; leverage: number }): number =>
  p.side === "LONG"
    ? p.entryPrice * (1 - 1 / p.leverage + MAINT_MARGIN_RATE)
    : p.entryPrice * (1 + 1 / p.leverage - MAINT_MARGIN_RATE);

export class PaperExchange implements Exchange {
  readonly name = "paper";
  constructor(
    private readonly md: MarketData,
    public state: PaperState,
    private readonly cfg: {
      takerFee: number;
      slippage: number;
      /**
       * Durable store for the whole paper account (wallet, positions, fills, orders, stops), called inside
       * every state-changing call BEFORE its result is returned (review f37a80f P2 #6). If it fails, the
       * in-memory state is rolled back and the call throws: an order is either fully booked (fill, fee,
       * wallet, position, client id) or not at all.
       */
      /**
       * Versioned write (review 17bf343): store `next` (version = expectedVersion + 1) only if the stored
       * account is at expectedVersion; false on a conflict (another or a late write got there first).
       */
      persist?: (next: PaperState, expectedVersion: number) => Promise<boolean>;
      /**
       * Reads the persisted account back. Used when a persist call fails: the write may have committed
       * with its response lost, so the store (not the pre-call snapshot) is the truth. Until a read
       * succeeds, every call first retries it.
       */
      load?: () => Promise<PaperState | null>; // null = no account stored yet (not an error)
    },
  ) {
    // State saved before stopCreatedAt existed: missing entries mean "no lower bound".
    this.state.stopCreatedAt ??= {};
    this.state.lastFunding ??= {};
  }

  private fundingCheckedAt: Record<string, number> = {};

  /**
   * Futures funding, as Binance settles it: at each settlement while a position is open the account
   * pays (long, positive rate) or receives rate x quantity x mark price. Applied once per settlement
   * (idempotent via state.lastFunding), to the wallet only: like the live account, trade PnL rows
   * exclude funding while equity includes it. A failed funding fetch is retried later and never
   * blocks stops or orders. The mark price at processing time stands in for the settlement mark.
   */
  private async settleFunding(symbol: string, force = false): Promise<void> {
    const pos = this.state.positions[symbol];
    if (!pos) return;
    const last = this.state.lastFunding!;
    const now = Date.now();
    // A position saved before funding existed: charge from now on.
    if (last[symbol] === undefined) { last[symbol] = now; return; }
    if (!force && now - (this.fundingCheckedAt[symbol] ?? 0) < 5 * MINUTE) return;
    this.fundingCheckedAt[symbol] = now;
    // Any failure here (funding history or mark price) is retried later: it must never block stops.
    try {
      const points: FundingPoint[] = await this.md.getFundingHistory(symbol, last[symbol] + 1);
      const since = last[symbol];
      const due = points.filter((f) => f.time > since && f.time <= now && Number.isFinite(f.rate)).sort((a, b) => a.time - b.time);
      if (!due.length) return;
      // The settlement's own mark price when the source reports it (Binance does), else the current mark.
      const needMark = due.some((f) => !(f.markPrice! > 0));
      const mark = needMark ? await this.md.getMarkPrice(symbol) : 0;
      if (needMark && !(mark > 0)) return;
      const log = ((this.state.fundingLog ??= {})[symbol] ??= []);
      for (const f of due) {
        const px = f.markPrice! > 0 ? f.markPrice! : mark;
        const paid = f.rate * pos.quantity * px * (pos.side === "LONG" ? 1 : -1);
        this.state.wallet -= paid;
        this.state.fundingPaid = (this.state.fundingPaid ?? 0) + paid;
        log.push({ time: f.time, amount: -paid });
      }
      // Bounded: keep 180 days of funding income (far longer than any position is held).
      const keepFrom = now - 180 * 86_400_000;
      if (log.length && log[0]!.time < keepFrom) this.state.fundingLog![symbol] = log.filter((x) => x.time >= keepFrom);
      last[symbol] = due.at(-1)!.time;
    } catch {
      // retried on a later check
    }
  }

  getServerTime() { return this.md.getServerTime(); }

  // ---------- atomic public calls (one snapshot persisted per call, rollback on failure) ----------

  // Assumes ONE caller at a time (the engine is sequential; no Promise.all over exchange calls): txDepth
  // tells nested internal calls apart from new public calls.
  private txDepth = 0;
  /** JSON of the last snapshot written: unchanged state is not written again. */
  private lastPersisted: string | null = null;
  private async write(): Promise<void> {
    const json = JSON.stringify(this.state);
    if (json === this.lastPersisted) return;
    const expected = this.state.version ?? 0;
    const next = { ...this.state, version: expected + 1 };
    if (!(await this.cfg.persist!(next, expected))) throw new Error(`paper: stored account changed (version conflict at ${expected}); reloading`);
    this.state.version = expected + 1;
    this.lastPersisted = JSON.stringify(this.state);
  }
  /**
   * The tick-end save (src/cli/engine.ts): never writes a stale snapshot over a write that may have
   * committed (reloads first when a persist failed); false when nothing could be saved.
   */
  async persistNow(): Promise<boolean> {
    if (!this.cfg.persist) return false;
    // Never write the intermediate state of a call still running (a shutdown save mid-tick).
    if (this.txDepth > 0) return false;
    if (this.reloadNeeded) {
      try { await this.reload(); } catch { return false; }
    }
    try {
      await this.write();
    } catch (e) {
      this.reloadNeeded = true; // it may have landed, or the store moved on: read it back before the next call
      try { await this.reload(); } catch { /* retried at the start of the next call */ }
      throw e;
    }
    return true;
  }
  /** A persist failed and the store could not be read back yet: reload before doing anything else. */
  private reloadNeeded = false;
  private async reload(): Promise<void> {
    if (!this.cfg.load) throw new Error("paper: persisted account cannot be read back (no loader)");
    const s = await this.cfg.load(); // throws when the store is unreachable
    if (!s) {
      // Nothing stored yet (the very first write failed before it landed): the pre-call snapshot, at
      // version 0, is the account; the next write creates the row.
      if ((this.state.version ?? 0) !== 0) throw new Error("paper: stored account disappeared");
      this.lastPersisted = null;
      this.reloadNeeded = false;
      return;
    }
    this.state = s;
    this.state.stopCreatedAt ??= {};
    this.state.lastFunding ??= {};
    this.lastPersisted = JSON.stringify(this.state);
    this.reloadNeeded = false;
  }
  private async tx<T>(fn: () => Promise<T>): Promise<T> {
    if (this.txDepth > 0 || !this.cfg.persist) return fn();
    if (this.reloadNeeded) await this.reload();
    const before = structuredClone(this.state);
    this.txDepth++;
    let computed = false;
    try {
      const r = await fn();
      computed = true;
      await this.write();
      return r;
    } catch (e) {
      this.fundingCheckedAt = {}; // the funding throttle belongs to the rolled-back attempt too
      if (!computed) {
        this.state = before; // failed before anything was written: nothing of this call happened
      } else {
        // The write failed or its response was lost: it may have committed. The store decides.
        this.state = before;
        this.reloadNeeded = true;
        try { await this.reload(); } catch { /* retried at the start of the next call */ }
      }
      throw e;
    } finally {
      this.txDepth--;
    }
  }
  getPosition(symbol: string): Promise<ExchangePosition | null> { return this.tx(() => this._getPosition(symbol)); }
  prepareSymbol(symbol: string, leverage: number): Promise<void> { return this.tx(() => this._prepareSymbol(symbol, leverage)); }
  marketOrder(p: { symbol: string; side: "BUY" | "SELL"; quantity: number; reduceOnly: boolean; clientOrderId: string }): Promise<Fill> {
    // A retry of a client id that is already booked returns it without touching (or re-persisting) state.
    return (async () => {
      if (this.reloadNeeded) await this.reload();
      const prev = this.state.orders[p.clientOrderId];
      if (prev) return { ...prev, reused: true };
      return this.tx(() => this._marketOrder(p));
    })();
  }
  placeStop(p: { symbol: string; side: "BUY" | "SELL"; quantity: number; stopPrice: number; clientId: string }): Promise<StopOrder> { return this.tx(() => this._placeStop(p)); }
  cancelStop(symbol: string, id: string): Promise<void> { return this.tx(() => this._cancelStop(symbol, id)); }
  getOpenStops(symbol: string): Promise<StopOrder[]> { return this.tx(() => this._getOpenStops(symbol)); }

  getClosedCandles(symbol: string, interval: string, limit: number) { return this.md.getClosedCandles(symbol, interval, limit); }
  getClosedCandlesObserved(symbol: string, interval: string, limit: number) { return this.md.getClosedCandlesObserved(symbol, interval, limit); }
  getFilters(symbol: string) { return this.md.getFilters(symbol); }

  /**
   * Reads (balance, fills, funding) never answer from a memory snapshot that a lost-response write may
   * have outdated (review 5f1ed38): a pending reload is finished first, and if the store cannot be read
   * the read throws instead of returning stale numbers.
   */
  private async fresh(): Promise<void> {
    if (this.reloadNeeded) await this.reload();
  }

  async getBalance(): Promise<AccountBalance> {
    await this.fresh();
    let unreal = 0;
    let margin = 0;
    for (const [sym, p] of Object.entries(this.state.positions)) {
      const px = await this.md.getMarkPrice(sym);
      unreal += (p.side === "LONG" ? px - p.entryPrice : p.entryPrice - px) * p.quantity;
      margin += (p.entryPrice * p.quantity) / p.leverage;
    }
    return { equity: this.state.wallet + unreal, available: this.state.wallet - margin + Math.min(0, unreal) };
  }

  private async _getPosition(symbol: string): Promise<ExchangePosition | null> {
    await this.checkStops(symbol);
    const p = this.state.positions[symbol];
    return p ? { symbol, side: p.side, quantity: p.quantity, entryPrice: p.entryPrice } : null;
  }

  private async _prepareSymbol(symbol: string, leverage: number): Promise<void> {
    this.state.leverage[symbol] = Math.max(1, Math.floor(leverage));
  }

  private async _marketOrder(p: { symbol: string; side: "BUY" | "SELL"; quantity: number; reduceOnly: boolean; clientOrderId: string }): Promise<Fill> {
    const prev = this.state.orders[p.clientOrderId];
    if (prev) return { ...prev, reused: true };
    // A stop scan that failed or could not decide everything (review 5795b4c S1-01) blocks opening/adding
    // orders, never an explicit reduce-only close (it only lowers risk; a trigger the scan could not decide
    // may be lost, which is recorded).
    let complete = false, why = "incomplete (mark data unavailable or late)";
    try { complete = await this.checkStops(p.symbol); } catch (e) { why = e instanceof Error ? e.message : String(e); }
    if (!complete) {
      if (!p.reduceOnly) throw new Error(`paper: stop scan ${why}; opening order refused until it completes`);
      this.noteAmbiguous(p.symbol, `close-before-scan:${p.clientOrderId}`, minuteStart(Date.now()), "stop");
      console.log(JSON.stringify({ level: "warn", msg: "PAPER_STOP_SCAN_FAILED", symbol: p.symbol, error: why, action: "reduce-only order sent anyway" }));
    }
    await this.settleFunding(p.symbol, true); // settle what is due before the position changes
    const f = await this.md.getFilters(p.symbol);
    let mark: number;
    try {
      mark = await this.md.getMarkPrice(p.symbol);
    } catch (e) {
      // An explicit reduce-only close is simulated at the current contract price when the mark is down.
      if (!p.reduceOnly || !this.md.getContractPriceAt) throw e;
      mark = (await this.md.getContractPriceAt(p.symbol)).price;
    }
    const px = p.side === "BUY" ? mark * (1 + this.cfg.slippage) : mark * (1 - this.cfg.slippage);
    let qty = floorToStep(p.quantity, f.marketStepSize);
    const pos = this.state.positions[p.symbol];
    const closing = !!pos && closingSide(pos.side) === p.side;
    if (p.reduceOnly) qty = closing ? Math.min(qty, pos.quantity) : 0;
    const reject = (): Fill => ({ orderId: `P${this.state.seq++}`, clientOrderId: p.clientOrderId, status: "REJECTED", executedQty: 0, avgPrice: px });
    // REJECTED fills are not cached: a retry with the same client id may succeed later.
    if (!(qty > 0) || qty > f.marketMaxQty) return reject();

    const closeQty = closing ? Math.min(qty, pos.quantity) : 0;
    const openQty = Number((qty - closeQty).toFixed(12));
    if (openQty > 0) {
      // Binance -2019 "Margin is insufficient": the opening part needs initial margin + fees.
      const lev = this.state.leverage[p.symbol] ?? 1;
      let available = (await this.getBalance()).available;
      if (closeQty > 0 && pos) {
        const pnl = (pos.side === "LONG" ? px - pos.entryPrice : pos.entryPrice - px) * closeQty;
        available += (pos.entryPrice * closeQty) / pos.leverage + pnl;
      }
      const required = (px * openQty) / lev + px * qty * this.cfg.takerFee;
      if (required > available) return reject();
    }

    const fill: Fill = { orderId: `P${this.state.seq++}`, clientOrderId: p.clientOrderId, status: "FILLED", executedQty: qty, avgPrice: px };
    this.apply(p.symbol, p.side, qty, px, Date.now(), p.clientOrderId);
    this.state.orders[p.clientOrderId] = fill;
    return fill;
  }

  private async _placeStop(p: { symbol: string; side: "BUY" | "SELL"; quantity: number; stopPrice: number; clientId: string }): Promise<StopOrder> {
    const existing = this.state.stops.find((s) => s.clientId === p.clientId);
    if (existing) return existing;
    const mark = await this.md.getMarkPrice(p.symbol);
    // Binance rejects a stop that would trigger immediately (-2021). Mirror that.
    if ((p.side === "SELL" && p.stopPrice >= mark) || (p.side === "BUY" && p.stopPrice <= mark)) {
      throw new Error(`paper: stop ${p.stopPrice} would immediately trigger (mark ${mark})`);
    }
    const now = Date.now();
    const s: StopOrder = { id: `S${this.state.seq++}`, clientId: p.clientId, symbol: p.symbol, side: p.side, stopPrice: p.stopPrice, quantity: p.quantity };
    this.state.stops.push(s);
    this.state.stopCreatedAt[s.id] = now;
    this.state.lastStopCheck[p.symbol] ??= minuteStart(now);
    return s;
  }

  private async _cancelStop(symbol: string, id: string): Promise<void> {
    // The old stop is live until this moment: replay what is known now, then keep its window
    // [created, now) so prices that arrive later are still applied to it.
    try { await this.checkStops(symbol); } catch { /* the kept window covers it */ }
    const s = this.state.stops.find((x) => x.id === id);
    if (s) (this.state.cancelledStops ??= []).push({ stop: s, createdAt: this.state.stopCreatedAt[id] ?? 0, cancelledAt: Date.now() });
    this.removeStops((x) => x.id === id);
  }

  private async _getOpenStops(symbol: string): Promise<StopOrder[]> {
    await this.checkStops(symbol);
    return this.state.stops.filter((s) => s.symbol === symbol);
  }

  getFundingHistory(symbol: string, startTime: number): Promise<FundingPoint[]> {
    return this.md.getFundingHistory(symbol, startTime);
  }

  async getFundingFees(symbol: string, sinceMs: number): Promise<FundingFee[]> {
    await this.fresh();
    return (this.state.fundingLog?.[symbol] ?? []).filter((f) => f.time >= sinceMs);
  }

  /** Paper fills an order at once: the order record is its fills (they carry the client id). */
  async getOrder(symbol: string, clientOrderId: string): Promise<OrderRecord | null> {
    const fs = (await this.getFills(symbol, 0)).filter((f) => f.clientOrderId === clientOrderId);
    if (!fs.length) return null;
    return { clientOrderId, side: fs[0]!.side, reduceOnly: false, status: "FILLED", executedQty: fs.reduce((a, f) => a + f.qty, 0) };
  }


  async getFills(symbol: string, sinceMs: number): Promise<TradeFill[]> {
    await this.fresh();
    return (this.state.fills[symbol] ?? []).filter((f) => f.time >= sinceMs);
  }

  /**
   * Replay 1m bars since the last check (review f37a80f P2 #4):
   * - triggers use the MARK price bar (Binance STOP_MARKET workingType MARK_PRICE; liquidation is mark
   *   based too); the fill uses the CONTRACT price: the contract open on a gap through the stop, else the
   *   stop plus the contract-mark basis at the bar open; then slippage;
   * - a stop is valid from its creation until it is cancelled (cancelStop replays up to that moment first,
   *   so a move before a stop change can still trigger the OLD stop); a position from its opening fill;
   * - in the minute a stop or position started, the bar's high/low may predate it: such a trigger is not
   *   taken and is recorded as ambiguous; whole later bars decide;
   * - fill time is never before the stop's creation / the bar open.
   */
  /** Returns false when the scan could not decide everything up to now (mark data failed or late). */
  async checkStops(symbol: string): Promise<boolean> {
    await this.settleFunding(symbol);
    this.dropInvalidStops(symbol);
    if (!this.state.positions[symbol]) {
      // Nothing to protect: start fresh so a later stop never replays old bars.
      this.state.lastStopCheck[symbol] = minuteStart(Date.now());
      return true;
    }
    const since = this.state.lastStopCheck[symbol] ?? Date.now() - MINUTE;
    const bars = await this.md.getKlinesSince(symbol, "1m", since);
    let marks: Map<number, Candle> | null = null;
    if (this.md.getMarkKlinesSince) {
      try {
        marks = new Map((await this.md.getMarkKlinesSince(symbol, "1m", since)).map((m) => [m.openTime, m]));
      } catch (e) {
        // No trigger decision without the mark: retry from the same point on the next scan.
        this.noteAmbiguous(symbol, "mark-unavailable", minuteStart(Date.now()), "stop");
        return false;
      }
    }
    let resumeAt: number | null = null;
    for (const b of bars) {
      const pos = this.state.positions[symbol];
      if (!pos) break;
      const markBar = marks?.get(b.openTime);
      // The forming minute without its mark kline: no decision from contract data; the current-mark check
      // below still runs.
      if (marks && !markBar && b.closeTime >= Date.now()) continue;
      if (marks && !markBar) {
        if (Date.now() - b.closeTime < MARK_WAIT_MS) { resumeAt = b.openTime; break; } // late: retry from here
        // Still missing after 5 minutes: a data gap. No estimated fill from contract prices; recorded.
        if (b.openTime > (this.state.lastFallbackBar?.[symbol] ?? -Infinity)) {
          this.state.markFallbacks = (this.state.markFallbacks ?? 0) + 1;
          (this.state.lastFallbackBar ??= {})[symbol] = b.openTime;
          this.noteAmbiguous(symbol, "mark-gap", b.openTime, "stop");
        }
        continue;
      }
      const m = markBar ?? b; // contract bars stand in only when the source has no mark klines at all
      const long = pos.side === "LONG";
      const opened = pos.openedAt ?? 0;
      if (b.closeTime < opened) continue; // entirely before the position existed
      const partialPos = b.openTime < opened;
      const liq = liquidationPrice(pos);
      let liqHit = long ? m.low <= liq : m.high >= liq;
      if (liqHit && partialPos) { this.noteAmbiguous(symbol, "position", b.openTime, "liquidation"); liqHit = false; }
      // Every stop active during this bar: live ones and cancelled ones whose window overlaps it.
      const closeSide = closingSide(pos.side);
      const cands = [
        ...this.state.stops.filter((x) => x.symbol === symbol).map((x) => ({ s: x, created: this.state.stopCreatedAt[x.id] ?? 0, cancelled: undefined as number | undefined })),
        ...(this.state.cancelledStops ?? []).filter((c) => c.stop.symbol === symbol && c.stop.side === closeSide).map((c) => ({ s: c.stop, created: c.createdAt, cancelled: c.cancelledAt as number | undefined })),
      ]
        .filter((c) => b.closeTime >= c.created && (c.cancelled === undefined || b.openTime < c.cancelled))
        .filter((c) => (c.s.side === "SELL" ? m.low <= c.s.stopPrice : m.high >= c.s.stopPrice))
        .sort((x, y) => (long ? y.s.stopPrice - x.s.stopPrice : x.s.stopPrice - y.s.stopPrice)); // nearest the open first
      for (const c of cands) {
        const cur = this.state.positions[symbol];
        if (!cur) break;
        const partialStop = b.openTime < c.created || (c.cancelled !== undefined && b.closeTime >= c.cancelled);
        if (partialStop || partialPos) { this.noteAmbiguous(symbol, c.s.id, b.openTime, "stop"); continue; }
        // Liquidation first if the bar gaps through it or it lies before this stop.
        const gapLiq = long ? m.open <= liq : m.open >= liq;
        const liqBefore = long ? liq > c.s.stopPrice : liq < c.s.stopPrice;
        if (liqHit && (gapLiq || liqBefore)) break;
        const gap = c.s.side === "SELL" ? m.open <= c.s.stopPrice : m.open >= c.s.stopPrice;
        const raw = gap ? b.open : c.s.stopPrice + (b.open - m.open);
        const px = c.s.side === "SELL" ? raw * (1 - this.cfg.slippage) : raw * (1 + this.cfg.slippage);
        this.removeStops((x) => x.id === c.s.id);
        this.state.cancelledStops = (this.state.cancelledStops ?? []).filter((x) => x.stop.id !== c.s.id);
        const qty = Math.min(c.s.quantity, cur.quantity);
        if (qty > 0) this.apply(symbol, c.s.side, qty, px, Math.max(b.openTime, c.created), c.s.clientId);
      }
      if (liqHit && this.state.positions[symbol]) this.liquidate(symbol, Math.max(b.openTime, opened));
    }
    const last = bars.at(-1);
    if (resumeAt !== null) this.state.lastStopCheck[symbol] = resumeAt;
    else if (last) this.state.lastStopCheck[symbol] = last.openTime; // re-check the forming bar next time
    // A cancelled stop's window is done once every bar up to its cancel minute has been decided.
    const decidedBefore = this.state.lastStopCheck[symbol]!;
    this.state.cancelledStops = (this.state.cancelledStops ?? []).filter((c) => c.stop.symbol !== symbol || minuteStart(c.cancelledAt) >= decidedBefore);
    // Instant trigger from a verified, timestamped mark observation made after the stop became active
    // (decides a stop's first minute too); filled at the first contract price observed at/after it.
    if (resumeAt === null && this.state.positions[symbol] && this.md.getMarkPriceAt && this.md.getContractPriceAt) {
      let obs: { price: number; time: number } | null = null;
      try { obs = await this.md.getMarkPriceAt(symbol); } catch { /* bars decide later */ }
      if (obs) {
        const o = obs;
        const crossed = this.state.stops
          .filter((x) => x.symbol === symbol && (this.state.stopCreatedAt[x.id] ?? Infinity) <= o.time)
          .filter((x) => (x.side === "SELL" ? o.price <= x.stopPrice : o.price >= x.stopPrice))
          .sort((x, y) => (x.side === "SELL" ? y.stopPrice - x.stopPrice : x.stopPrice - y.stopPrice));
        if (crossed.length) {
          let fillAt: { price: number; time: number } | null = null;
          try { fillAt = await this.md.getContractPriceAt(symbol); } catch { /* bars decide later */ }
          if (fillAt && fillAt.time >= o.time) {
            for (const x of crossed) {
              const cur = this.state.positions[symbol];
              if (!cur) break;
              const px = x.side === "SELL" ? fillAt.price * (1 - this.cfg.slippage) : fillAt.price * (1 + this.cfg.slippage);
              this.removeStops((y) => y.id === x.id);
              const qty = Math.min(x.quantity, cur.quantity);
              if (qty > 0) this.apply(symbol, x.side, qty, px, fillAt.time, x.clientId);
            }
          }
        }
      }
    }
    if (!this.state.positions[symbol]) {
      this.state.lastStopCheck[symbol] = minuteStart(Date.now());
      this.state.cancelledStops = (this.state.cancelledStops ?? []).filter((c) => c.stop.symbol !== symbol);
    }
    return resumeAt === null;
  }

  private noteAmbiguous(symbol: string, ref: string, barOpenTime: number, kind: "stop" | "liquidation") {
    const list = (this.state.ambiguous ??= []);
    if (list.some((a) => a.ref === ref && a.barOpenTime === barOpenTime && a.symbol === symbol)) return;
    list.push({ symbol, ref, barOpenTime, kind });
    if (list.length > 50) list.splice(0, list.length - 50);
    console.log(JSON.stringify({ level: "warn", msg: "PAPER_TRIGGER_AMBIGUOUS", symbol, ref, kind, bar: new Date(barOpenTime).toISOString(),
      why: "the 1m bar's range may predate the stop/position; not triggered on this bar" }));
  }

  /** Stops are reduce-only: cancel those that cannot close the current position. */
  private dropInvalidStops(symbol: string) {
    const pos = this.state.positions[symbol];
    const keep = pos ? closingSide(pos.side) : null;
    this.removeStops((s) => s.symbol === symbol && s.side !== keep);
  }

  private removeStops(pred: (s: StopOrder) => boolean) {
    for (const s of this.state.stops) if (pred(s)) delete this.state.stopCreatedAt[s.id];
    this.state.stops = this.state.stops.filter((s) => !pred(s));
  }

  private liquidate(symbol: string, time: number) {
    const pos = this.state.positions[symbol]!;
    const px = liquidationPrice(pos);
    const margin = (pos.entryPrice * pos.quantity) / pos.leverage;
    const realized = Math.max(-margin, (pos.side === "LONG" ? px - pos.entryPrice : pos.entryPrice - px) * pos.quantity);
    // Fee (clearance) is capped so the total loss never exceeds the isolated margin.
    const fee = Math.max(0, Math.min(px * pos.quantity * this.cfg.takerFee, margin + realized));
    const side = closingSide(pos.side);
    delete this.state.positions[symbol];
    delete this.state.lastFunding![symbol];
    this.removeStops((s) => s.symbol === symbol);
    this.state.wallet += realized - fee;
    (this.state.fills[symbol] ??= []).push({ time, price: px, qty: pos.quantity, side, realizedPnl: realized, commission: fee });
  }

  /** Execute a fill. An opposite-side qty above the position closes it, then opens the rest. */
  private apply(symbol: string, side: "BUY" | "SELL", qty: number, px: number, time: number, clientOrderId?: string) {
    const pos = this.state.positions[symbol];
    const opening = !pos || (pos.side === "LONG") === (side === "BUY");
    if (!opening) {
      const closeQty = Math.min(qty, pos.quantity);
      const realized = (pos.side === "LONG" ? px - pos.entryPrice : pos.entryPrice - px) * closeQty;
      this.book(symbol, side, closeQty, px, time, realized, clientOrderId);
      pos.quantity = Number((pos.quantity - closeQty).toFixed(12));
      if (pos.quantity <= 0) {
        delete this.state.positions[symbol];
        delete this.state.lastFunding![symbol];
        this.removeStops((s) => s.symbol === symbol);
      }
      qty = Number((qty - closeQty).toFixed(12));
      if (qty <= 0) return;
    }
    const cur = this.state.positions[symbol];
    if (!cur) {
      const lev = this.state.leverage[symbol] ?? 1;
      this.state.positions[symbol] = { side: side === "BUY" ? "LONG" : "SHORT", quantity: qty, entryPrice: px, leverage: lev, openedAt: time };
      this.state.lastFunding![symbol] = time; // funding accrues from the opening fill
      this.state.lastStopCheck[symbol] = minuteStart(time);
    } else {
      const q = cur.quantity + qty;
      cur.entryPrice = (cur.entryPrice * cur.quantity + px * qty) / q;
      cur.quantity = q;
    }
    this.book(symbol, side, qty, px, time, 0, clientOrderId);
  }

  private book(symbol: string, side: "BUY" | "SELL", qty: number, px: number, time: number, realized: number, clientOrderId?: string) {
    const fee = px * qty * this.cfg.takerFee;
    this.state.wallet += realized - fee;
    // The client id of the order (or stop) behind the fill ties it to its position (src/engine/pnl.ts).
    (this.state.fills[symbol] ??= []).push({ time, price: px, qty, side, realizedPnl: realized, commission: fee, ...(clientOrderId ? { clientOrderId } : {}) });
  }
}
