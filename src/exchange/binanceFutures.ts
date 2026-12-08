// Binance USDⓈ-M futures REST client implementing Exchange.
// Assumes one-way position mode and isolated margin (prepareSymbol sets margin type).
//
// VERIFY ON TESTNET BEFORE LIVE: Binance announced moving conditional orders
// (STOP_MARKET etc.) from /fapi/v1/order to a separate Algo Order API. Both paths are
// implemented; pick with stopOrderApi ("algo" | "legacy" | "auto"). The algo endpoint names
// below follow that announcement and were NOT verifiable from the build environment; "auto"
// tries algo and falls back to legacy when the algo endpoint is unsupported.
import { createHmac } from "node:crypto";
import type { Candle } from "../core/types.js";
import { ceilToStep, floorToStep, fmt } from "../risk/precision.js";
import type { FundingFee, AccountBalance, Exchange, ExchangePosition, Fill, OrderRecord, StopOrder, StopRecord, SymbolFilters, TradeFill, FundingPoint, IncomeRow, ObservedCandles } from "./types.js";

export type StopOrderApi = "algo" | "legacy";

export interface BinanceFuturesOptions {
  apiKey: string;
  apiSecret: string;
  baseUrl: string;
  /** "auto": try the algo API first, fall back to legacy when it is unsupported, remember the result. */
  stopOrderApi: StopOrderApi | "auto";
  recvWindow?: number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Injectable for tests. */
  sleepImpl?: (ms: number) => Promise<void>;
}

export class BinanceApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: number | undefined,
    message: string,
    public readonly path: string,
    public readonly retryAfterMs?: number,
  ) {
    super(`Binance ${path} ${status}${code !== undefined ? ` code=${code}` : ""}: ${message}`);
    this.name = "BinanceApiError";
  }
}

type Params = Record<string, string | number | boolean | undefined>;
type Method = "GET" | "POST" | "DELETE";

const TIME_RESYNC_MS = 3600_000;
const GET_MAX_RETRIES = 2;
const RETRY_AFTER_CAP_MS = 10_000;
const MAX_KLINES = 1499; // +1 is requested to make room for the forming candle (Binance max 1500).
/** Order lookups per getFills call (most recent orders first). */
const CLIENT_ID_LOOKUPS = 20;
/** A failed client-id lookup is retried after this long. */
const LOOKUP_RETRY_MS = 10 * 60_000;
const FILLS_PAGE = 1000;
const FILLS_MAX_PAGES = 100;

/** A client id written by one of our engines (src/engine/pnl.ts). */
const OUR_ID = /^(t[A-Za-z0-9]{1,2}-|te-)/;
/** Algo order states that end without a triggered order (security review 535dbb8). */
const ALGO_ENDED = new Set(["CANCELED", "CANCELLED", "EXPIRED", "REJECTED"]);
/** Order states that no longer change. */
const ORDER_FINAL = new Set(["FILLED", "CANCELED", "EXPIRED", "REJECTED", "EXPIRED_IN_MATCH"]);
/** "No such order" (or not yet filled) is asked again after this long. */
const MISSING_ORDER_TTL_MS = 3600_000;
/** A working (or triggering) algo stop is asked again after this long. */
const ALGO_RECHECK_MS = 60_000;

/** Algo endpoint not available on this account/environment: fall back to legacy. */
function algoUnsupported(e: unknown): boolean {
  if (!(e instanceof BinanceApiError)) return false;
  if (e.status === 404) return true;
  // -1116 INVALID_ORDER_TYPE; message checks cover "not supported"/"unsupported" variants.
  return e.code === -1116 || /not supported|unsupported|invalid endpoint/i.test(e.message);
}

/** Legacy /fapi/v1/order refuses conditional orders: they must go through the algo service. */
function legacyRequiresAlgo(e: unknown): boolean {
  if (!(e instanceof BinanceApiError)) return false;
  // -4120: "Order type not supported for this endpoint. Please use the Algo Order API endpoints instead."
  return e.code === -4120 || /algo/i.test(e.message);
}

const LIVE_STATUSES = new Set(["FILLED", "PARTIALLY_FILLED", "NEW"]);

export class BinanceFutures implements Exchange {
  readonly name = "binance-usdm";
  private timeOffset = 0;
  private lastSync = 0;
  private filtersCache = new Map<string, SymbolFilters>();
  private readonly f: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private stopApi: StopOrderApi | undefined;

  constructor(private readonly o: BinanceFuturesOptions) {
    this.f = o.fetchImpl ?? fetch;
    this.sleep = o.sleepImpl ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.stopApi = o.stopOrderApi === "auto" ? undefined : o.stopOrderApi;
  }

  /** Stop API in use: "algo"/"legacy", or "unresolved" while "auto" has not decided yet. */
  resolvedStopApi(): StopOrderApi | "unresolved" {
    return this.stopApi ?? "unresolved";
  }

  // ---------- transport ----------

  private qs(p: Params): string {
    return Object.entries(p)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join("&");
  }

  /**
   * Signed calls resync the clock when the last sync is over 1h old and retry once on -1021.
   * GET retries up to 2 times on 5xx/429 (honouring Retry-After) and on network-level failures
   * ("fetch failed": no HTTP response at all; timeouts are not retried). POST/DELETE are never
   * auto-retried except on -1021 (request rejected before processing); callers own idempotency.
   */
  private async request<T>(method: Method, path: string, params: Params = {}, signed = false): Promise<T> {
    if (signed && Date.now() - this.lastSync > TIME_RESYNC_MS) await this.syncTime();
    let resynced = false;
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.send<T>(method, path, params, signed);
      } catch (e) {
        if (!(e instanceof BinanceApiError)) {
          // No HTTP response (DNS/TCP/TLS reset). Safe to repeat for reads only.
          if (method !== "GET" || attempt >= GET_MAX_RETRIES) throw e;
          await this.sleep(500 * 2 ** attempt);
          continue;
        }
        if (signed && e.code === -1021 && !resynced) {
          resynced = true;
          await this.syncTime();
          attempt--; // the resync retry does not consume a 5xx/429 retry
          continue;
        }
        const retryable = method === "GET" && (e.status === 429 || e.status >= 500) && attempt < GET_MAX_RETRIES;
        if (!retryable) throw e; // 418 (IP ban) lands here: never retried.
        await this.sleep(Math.min(e.retryAfterMs ?? 500 * 2 ** attempt, RETRY_AFTER_CAP_MS));
      }
    }
  }

  private async send<T>(method: Method, path: string, params: Params, signed: boolean): Promise<T> {
    let query = this.qs(params);
    if (signed) {
      const ts = Date.now() + this.timeOffset;
      query = this.qs({ ...params, recvWindow: this.o.recvWindow ?? 5000, timestamp: ts });
      const sig = createHmac("sha256", this.o.apiSecret).update(query).digest("hex");
      query += `&signature=${sig}`;
    }
    const url = `${this.o.baseUrl}${path}${query ? `?${query}` : ""}`;
    const ctrl = new AbortController();
    const timeoutMs = this.o.timeoutMs ?? 10_000;
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      let res: Response;
      let text: string;
      try {
        res = await this.f(url, { method, headers: signed ? { "X-MBX-APIKEY": this.o.apiKey } : {}, signal: ctrl.signal });
        text = await res.text();
      } catch (e) {
        if (ctrl.signal.aborted) throw new BinanceApiError(0, undefined, `timeout after ${timeoutMs}ms`, path);
        throw e;
      }
      let body: any;
      try { body = text ? JSON.parse(text) : {}; } catch { body = { msg: text }; }
      if (!res.ok || (body && typeof body.code === "number" && body.code < 0)) {
        const ra = Number(res.headers?.get?.("retry-after"));
        const retryAfterMs = Number.isFinite(ra) && ra > 0 ? ra * 1000 : undefined;
        throw new BinanceApiError(res.status, body?.code, body?.msg ?? text, path, retryAfterMs);
      }
      return body as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async syncTime(): Promise<void> {
    const t0 = Date.now();
    const server = await this.getServerTime();
    this.timeOffset = server - Math.round((t0 + Date.now()) / 2);
    this.lastSync = Date.now();
  }

  // ---------- market data ----------

  async getServerTime(): Promise<number> {
    const r = await this.request<{ serverTime: number }>("GET", "/fapi/v1/time");
    return r.serverTime;
  }

  /** Returns only candles whose close time is before server time. */
  async getClosedCandles(symbol: string, interval: string, limit: number): Promise<Candle[]> {
    if (limit > MAX_KLINES) throw new Error(`getClosedCandles: limit ${limit} > ${MAX_KLINES}`);
    // The exchange time is read BEFORE the klines and fixed as the close boundary: a candle that was
    // still forming when the request started is never returned as closed, even if the response arrives
    // after its close (review f37a80f P2 #5). The next call returns the final candle once.
    const now = await this.getServerTime();
    const rows = await this.request<any[][]>("GET", "/fapi/v1/klines", { symbol, interval, limit: limit + 1 });
    return rows.map(parseKline).filter((c) => c.closeTime < now).slice(-limit);
  }

  /**
   * Closed candles plus the server-time interval in which they were read (final-candle confirmation,
   * src/engine/candleConfirm.ts). `observedFrom` is the server time read BEFORE the klines (also the
   * closed/forming boundary, as in getClosedCandles); `observedTo` adds the locally measured duration of
   * both requests, so the read happened inside [observedFrom, observedTo] in server time.
   */
  async getClosedCandlesObserved(symbol: string, interval: string, limit: number): Promise<ObservedCandles> {
    if (limit > MAX_KLINES) throw new Error(`getClosedCandles: limit ${limit} > ${MAX_KLINES}`);
    const t0 = performance.now();
    const now = await this.getServerTime();
    const rows = await this.request<any[][]>("GET", "/fapi/v1/klines", { symbol, interval, limit: limit + 1 });
    const elapsed = Math.ceil(performance.now() - t0) + 1;
    return { candles: rows.map(parseKline).filter((c) => c.closeTime < now).slice(-limit), observedFrom: now, observedTo: now + elapsed };
  }

  async getMarkPrice(symbol: string): Promise<number> {
    const r = await this.request<{ markPrice: string }>("GET", "/fapi/v1/premiumIndex", { symbol });
    const mark = Number(r.markPrice);
    // A missing or zero mark must never become a (paper) fill price; the caller retries next tick.
    if (!(Number.isFinite(mark) && mark > 0)) throw new Error(`invalid mark price for ${symbol}: ${String(r.markPrice)}`);
    return mark;
  }

  /** Mark price with the exchange's own timestamp of that price (premiumIndex `time`). */
  async getMarkPriceAt(symbol: string): Promise<{ price: number; time: number }> {
    const r = await this.request<{ markPrice: string; time: number }>("GET", "/fapi/v1/premiumIndex", { symbol });
    const price = Number(r.markPrice), time = Number(r.time);
    if (!(Number.isFinite(price) && price > 0) || !(time > 0)) throw new Error(`invalid mark price for ${symbol}: ${String(r.markPrice)} @ ${String(r.time)}`);
    return { price, time };
  }

  /** Last contract (trade) price with its exchange timestamp (/fapi/v1/ticker/price). */
  async getContractPriceAt(symbol: string): Promise<{ price: number; time: number }> {
    const r = await this.request<{ price: string; time: number }>("GET", "/fapi/v1/ticker/price", { symbol });
    const price = Number(r.price), time = Number(r.time);
    if (!(Number.isFinite(price) && price > 0) || !(time > 0)) throw new Error(`invalid contract price for ${symbol}: ${String(r.price)} @ ${String(r.time)}`);
    return { price, time };
  }

  /** Raw 1m mark-price klines including the forming one (paper: stops and liquidation trigger on the mark). */
  async getMarkKlinesSince(symbol: string, interval: string, startTime: number): Promise<Candle[]> {
    const rows = await this.request<any[][]>("GET", "/fapi/v1/markPriceKlines", { symbol, interval, startTime, limit: 1500 });
    return rows.map(parseKline);
  }

  /** Raw klines including the forming candle (used by the paper simulator for intrabar stops). */
  async getKlinesSince(symbol: string, interval: string, startTime: number): Promise<Candle[]> {
    const rows = await this.request<any[][]>("GET", "/fapi/v1/klines", { symbol, interval, startTime, limit: 1500 });
    return rows.map(parseKline);
  }

  async getFilters(symbol: string): Promise<SymbolFilters> {
    const hit = this.filtersCache.get(symbol);
    if (hit) return hit;
    const info = await this.request<{ symbols: any[] }>("GET", "/fapi/v1/exchangeInfo");
    for (const s of info.symbols) {
      const get = (t: string): any => (s.filters ?? []).find((x: any) => x.filterType === t);
      const price = get("PRICE_FILTER");
      const lot = get("LOT_SIZE");
      if (!price?.tickSize || !lot?.stepSize) {
        // Only fatal for the symbol asked for; a malformed unrelated symbol must not break others.
        if (s.symbol === symbol) throw new Error(`${symbol}: exchangeInfo missing ${!price?.tickSize ? "PRICE_FILTER" : "LOT_SIZE"}`);
        continue;
      }
      const mkt = get("MARKET_LOT_SIZE");
      const mStep = Number(mkt?.stepSize);
      const mMax = Number(mkt?.maxQty);
      this.filtersCache.set(s.symbol, {
        symbol: s.symbol,
        tickSize: Number(price.tickSize),
        stepSize: Number(lot.stepSize),
        minQty: Number(lot.minQty),
        maxQty: Number(lot.maxQty),
        marketStepSize: mStep > 0 ? mStep : Number(lot.stepSize),
        marketMaxQty: mMax > 0 ? mMax : Number(lot.maxQty),
        minNotional: Number(get("MIN_NOTIONAL")?.notional ?? 5),
      });
    }
    const f = this.filtersCache.get(symbol);
    if (!f) throw new Error(`Unknown symbol ${symbol}`);
    return f;
  }

  // ---------- account ----------

  async getBalance(): Promise<AccountBalance> {
    const a = await this.request<any>("GET", "/fapi/v2/account", {}, true);
    // Per-asset wallet balances: a BNB balance is reconciled in BNB, never valued in USDT. The USDT
    // wallet is the USDT asset's own balance (totalWalletBalance would include other assets' USD value).
    const assets: Record<string, number> = {};
    for (const x of Array.isArray(a.assets) ? a.assets : []) {
      const b = Number(x?.walletBalance);
      if (typeof x?.asset === "string" && Number.isFinite(b)) assets[x.asset] = b;
    }
    // With a per-asset list, no USDT entry means no USDT (never the all-asset total in its place).
    const wallet = Object.keys(assets).length ? assets.USDT ?? 0 : Number(a.totalWalletBalance);
    return {
      equity: Number(a.totalMarginBalance), available: Number(a.availableBalance),
      ...(Number.isFinite(wallet) ? { wallet } : {}), ...(Object.keys(assets).length ? { assets } : {}),
    };
  }

  async getPosition(symbol: string): Promise<ExchangePosition | null> {
    const rows = await this.request<any[]>("GET", "/fapi/v2/positionRisk", { symbol }, true);
    const r = rows.find((x) => x.symbol === symbol && Number(x.positionAmt) !== 0);
    if (!r) return null;
    const amt = Number(r.positionAmt);
    const mark = Number(r.markPrice);
    return {
      symbol, side: amt > 0 ? "LONG" : "SHORT", quantity: Math.abs(amt), entryPrice: Number(r.entryPrice),
      ...(Number.isFinite(mark) && mark > 0 ? { markPrice: mark } : {}),
    };
  }

  async prepareSymbol(symbol: string, leverage: number): Promise<void> {
    try {
      await this.request("POST", "/fapi/v1/marginType", { symbol, marginType: "ISOLATED" }, true);
    } catch (e) {
      // -4046: "No need to change margin type." Anything else is a real error.
      if (!(e instanceof BinanceApiError && e.code === -4046)) throw e;
    }
    await this.request("POST", "/fapi/v1/leverage", { symbol, leverage: Math.max(1, Math.floor(leverage)) }, true);
  }

  // ---------- orders ----------

  async marketOrder(p: { symbol: string; side: "BUY" | "SELL"; quantity: number; reduceOnly: boolean; clientOrderId: string }): Promise<Fill> {
    const existing = await this.findOrder(p.symbol, p.clientOrderId);
    if (existing) {
      if (LIVE_STATUSES.has(existing.status)) return { ...existing, reused: true };
      throw new BinanceApiError(0, undefined,
        `CLIENT_ID_SPENT: order ${p.clientOrderId} already exists with status ${existing.status} (executedQty=${existing.executedQty})`,
        "/fapi/v1/order");
    }
    const f = await this.getFilters(p.symbol);
    try {
      const r = await this.request<any>("POST", "/fapi/v1/order", {
        symbol: p.symbol, side: p.side, type: "MARKET",
        quantity: fmt(floorToStep(p.quantity, f.marketStepSize), f.marketStepSize),
        reduceOnly: p.reduceOnly ? "true" : undefined,
        newClientOrderId: p.clientOrderId, newOrderRespType: "RESULT",
      }, true);
      const fill = toFill(r);
      // Seen on the Binance demo: FILLED with executedQty but avgPrice and cumQuote "0".
      if (fill.executedQty > 0 && !(fill.avgPrice > 0)) {
        // Diagnostics: the raw price/qty fields exactly as Binance sent them (no keys or secrets in here).
        const raw: Record<string, unknown> = {};
        for (const k of ["status", "type", "executedQty", "cumQty", "cumQuote", "avgPrice", "price", "origQty", "updateTime"]) raw[k] = r?.[k];
        raw.fields = r && typeof r === "object" ? Object.keys(r).join(",") : typeof r;
        console.error(JSON.stringify({ level: "warn", msg: "market order filled without a price", symbol: p.symbol, clientOrderId: p.clientOrderId, raw, time: new Date().toISOString() }));
        return await this.resolveFillPrice(p.symbol, fill);
      }
      return fill;
    } catch (e) {
      // Timeout or 5xx: the order may still have been accepted. Look it up before giving up.
      // Whether that order is the one just sent or an older one with the same id (e.g. the first
      // lookup above failed and the POST was rejected as a duplicate) cannot be told apart here, so
      // it is flagged as reused: the engine then checks the position before recording it.
      const again = await this.findOrder(p.symbol, p.clientOrderId).catch(() => null);
      if (again) return { ...again, reused: true };
      throw e;
    }
  }

  /**
   * A filled order reported without a price: query the order again, then fall back to the
   * account's trades for that order id. Returns the fill unchanged (avgPrice 0) if both fail;
   * the engine then refuses to derive prices from it.
   */
  private async resolveFillPrice(symbol: string, fill: Fill): Promise<Fill> {
    for (let i = 0; i < 3; i++) {
      await this.sleep(400);
      const again = await this.findOrder(symbol, fill.clientOrderId).catch(() => null);
      if (again && again.avgPrice > 0) return { ...fill, avgPrice: again.avgPrice };
    }
    const trades = (await this.getFills(symbol, Date.now() - 10 * 60_000).catch(() => [] as TradeFill[])).filter((t) => t.orderId === fill.orderId);
    const qty = trades.reduce((a, t) => a + t.qty, 0);
    return qty > 0 ? { ...fill, avgPrice: trades.reduce((a, t) => a + t.price * t.qty, 0) / qty } : fill;
  }

  private async findOrder(symbol: string, clientOrderId: string): Promise<Fill | null> {
    try {
      const r = await this.request<any>("GET", "/fapi/v1/order", { symbol, origClientOrderId: clientOrderId }, true);
      return toFill(r);
    } catch (e) {
      if (e instanceof BinanceApiError && e.code === -2013) return null; // Order does not exist.
      throw e;
    }
  }

  async placeStop(p: { symbol: string; side: "BUY" | "SELL"; quantity: number; stopPrice: number; clientId: string }): Promise<StopOrder> {
    const f = await this.getFilters(p.symbol);
    // A SELL stop protects a long: round down (further from price). A BUY stop protects a short: round up.
    const price = p.side === "SELL" ? floorToStep(p.stopPrice, f.tickSize) : ceilToStep(p.stopPrice, f.tickSize);
    const qty = fmt(floorToStep(p.quantity, f.stepSize), f.stepSize);
    const args = { ...p, price, qty, tickSize: f.tickSize };
    try {
      if (this.stopApi === "algo") return await this.placeAlgoStop(args);
      if (this.stopApi === "legacy") {
        try {
          return await this.placeLegacyStop(args);
        } catch (e) {
          if (this.o.stopOrderApi !== "auto" || !legacyRequiresAlgo(e)) throw e;
          this.stopApi = "algo";
          return await this.placeAlgoStop(args);
        }
      }
      // auto, unresolved: algo first.
      try {
        const r = await this.placeAlgoStop(args);
        this.stopApi = "algo";
        return r;
      } catch (e) {
        if (!algoUnsupported(e)) throw e;
        this.stopApi = "legacy";
        return await this.placeLegacyStop(args);
      }
    } catch (e) {
      // The stop may have been accepted despite the error (timeout, 5xx). Never place a second one.
      const open = await this.getOpenStops(p.symbol).catch(() => null);
      const found = open?.find((s) => s.clientId === p.clientId);
      if (found) return found;
      throw e;
    }
  }

  private async placeAlgoStop(a: { symbol: string; side: "BUY" | "SELL"; clientId: string; price: number; qty: string; tickSize: number }): Promise<StopOrder> {
    const r = await this.request<any>("POST", "/fapi/v1/algoOrder", {
      algoType: "CONDITIONAL", symbol: a.symbol, side: a.side, type: "STOP_MARKET",
      quantity: a.qty, triggerPrice: fmt(a.price, a.tickSize), reduceOnly: "true",
      workingType: "MARK_PRICE", priceProtect: "true", clientAlgoId: a.clientId,
    }, true);
    if (r?.algoId === undefined || r?.algoId === null || r?.algoId === "") {
      throw new BinanceApiError(200, undefined, `algo order response has no algoId: ${JSON.stringify(r)}`, "/fapi/v1/algoOrder");
    }
    this.algoClientIds.set(`${a.symbol}:${r.algoId}`, a.clientId);
    return { id: String(r.algoId), clientId: a.clientId, symbol: a.symbol, side: a.side, stopPrice: a.price, quantity: Number(a.qty) };
  }

  private async placeLegacyStop(a: { symbol: string; side: "BUY" | "SELL"; clientId: string; price: number; qty: string; tickSize: number }): Promise<StopOrder> {
    const r = await this.request<any>("POST", "/fapi/v1/order", {
      symbol: a.symbol, side: a.side, type: "STOP_MARKET", quantity: a.qty,
      stopPrice: fmt(a.price, a.tickSize), reduceOnly: "true", workingType: "MARK_PRICE",
      priceProtect: "TRUE", newClientOrderId: a.clientId,
    }, true);
    return { id: String(r.orderId), clientId: a.clientId, symbol: a.symbol, side: a.side, stopPrice: a.price, quantity: Number(a.qty) };
  }

  async cancelStop(symbol: string, id: string): Promise<void> {
    let api = this.stopApi;
    if (!api) {
      // auto, unresolved: find out which service holds this id.
      const tagged = await this.openStopsTagged(symbol);
      api = tagged.find((t) => t.stop.id === id)?.api ?? "legacy";
    }
    if (api === "algo") await this.request("DELETE", "/fapi/v1/algoOrder", { symbol, algoId: id }, true);
    else await this.request("DELETE", "/fapi/v1/order", { symbol, orderId: id }, true);
  }

  async getOpenStops(symbol: string): Promise<StopOrder[]> {
    return (await this.openStopsTagged(symbol)).map((t) => t.stop);
  }

  private async openStopsTagged(symbol: string): Promise<{ api: StopOrderApi; stop: StopOrder }[]> {
    if (this.stopApi === "algo") return (await this.openAlgoStops(symbol)).map((stop) => ({ api: "algo", stop }));
    if (this.stopApi === "legacy") return (await this.openLegacyStops(symbol)).map((stop) => ({ api: "legacy", stop }));
    const [algo, legacy] = await Promise.all([
      this.openAlgoStops(symbol).catch((e) => {
        if (e instanceof BinanceApiError && e.status === 404) return [] as StopOrder[];
        throw e;
      }),
      this.openLegacyStops(symbol),
    ]);
    return [...algo.map((stop) => ({ api: "algo" as const, stop })), ...legacy.map((stop) => ({ api: "legacy" as const, stop }))];
  }

  private async openAlgoStops(symbol: string): Promise<StopOrder[]> {
    const r = await this.request<any>("GET", "/fapi/v1/openAlgoOrders", { symbol }, true);
    const rows: any[] = Array.isArray(r) ? r : (r.orders ?? []);
    for (const x of rows) if (x.algoId !== undefined && x.clientAlgoId) this.algoClientIds.set(`${symbol}:${x.algoId}`, String(x.clientAlgoId));
    return rows.map((x) => ({
      id: String(x.algoId), clientId: String(x.clientAlgoId ?? ""), symbol, side: x.side,
      stopPrice: Number(x.triggerPrice), quantity: Number(x.quantity),
    }));
  }

  private async openLegacyStops(symbol: string): Promise<StopOrder[]> {
    const rows = await this.request<any[]>("GET", "/fapi/v1/openOrders", { symbol }, true);
    return rows
      .filter((x) => x.type === "STOP_MARKET")
      .map((x) => ({ id: String(x.orderId), clientId: x.clientOrderId, symbol, side: x.side, stopPrice: Number(x.stopPrice), quantity: Number(x.origQty) }));
  }

  /**
   * Paginates: first page by startTime, then by fromId (Binance forbids combining them)
   * until a page has fewer than 1000 rows.
   *
   * Funding RATES only (no account fees). Binance may cap a
   * startTime-only query to a 7-day window; callers should not ask for older history.
   */
  async getFundingHistory(symbol: string, startTime: number): Promise<FundingPoint[]> {
    const out: FundingPoint[] = [];
    let cursor = startTime;
    for (let page = 0; page < 50; page++) {
      const rows = await this.request<any[]>("GET", "/fapi/v1/fundingRate", { symbol, startTime: cursor, limit: 1000 });
      for (const r of rows) {
        const mark = Number(r.markPrice);
        out.push({ time: Number(r.fundingTime), rate: Number(r.fundingRate), ...(Number.isFinite(mark) && mark > 0 ? { markPrice: mark } : {}) });
      }
      if (rows.length < 1000) break;
      cursor = out.at(-1)!.time + 1;
    }
    return out;
  }

  /** Funding settlements booked on this account (income type FUNDING_FEE), oldest first. */
  async getFundingFees(symbol: string, sinceMs: number): Promise<FundingFee[]> {
    // Walk explicit windows of at most 7 days (the endpoint's span limit) up to now, paging inside a
    // window when it is full, so a position held for weeks gets all of its funding.
    const WEEK = 7 * 86_400_000;
    const out: FundingFee[] = [];
    const end = Date.now();
    for (let from = sinceMs; from <= end; ) {
      const to = Math.min(from + WEEK - 1, end);
      let cursor = from;
      for (let page = 0; ; page++) {
        if (page >= 50) throw new Error(`funding income for ${symbol} exceeds the page limit`); // never truncate silently
        const rows = await this.request<any[]>("GET", "/fapi/v1/income", { symbol, incomeType: "FUNDING_FEE", startTime: cursor, endTime: to, limit: 1000 }, true);
        for (const r of rows) out.push({ time: Number(r.time), amount: Number(r.income), ...(r.tranId !== undefined ? { id: String(r.tranId) } : {}) });
        if (rows.length < 1000) break;
        cursor = Number(rows.at(-1).time) + 1;
      }
      from = to + 1;
    }
    return out;
  }

  /**
   * Every income row of the account in [sinceMs, untilMs] (all types, all assets), oldest first: the
   * wallet reconciliation sorts them into realized PnL, commission, funding, transfers and other
   * adjustments. 7-day windows (the endpoint's span), paged inside a window; a page is never truncated
   * silently (throws instead). Rows at a page boundary are de-duplicated by type + tranId + asset + time.
   */
  async getIncome(sinceMs: number, untilMs: number, deadline = Infinity): Promise<IncomeRow[]> {
    const WEEK = 7 * 86_400_000;
    const out: IncomeRow[] = [];
    const seen = new Set<string>();
    for (let from = sinceMs; from <= untilMs; ) {
      const to = Math.min(from + WEEK - 1, untilMs);
      let cursor = from;
      for (let page = 0; ; page++) {
        if (page >= 50) throw new Error("income history exceeds the page limit");
        if (Date.now() > deadline) throw new Error("income history: time budget exceeded (retried at the next interval)");
        const rows = await this.request<any[]>("GET", "/fapi/v1/income", { startTime: cursor, endTime: to, limit: 1000 }, true);
        for (const r of rows) {
          const row: IncomeRow = {
            time: Number(r.time), type: String(r.incomeType), asset: String(r.asset), amount: Number(r.income),
            symbol: String(r.symbol ?? ""), tranId: String(r.tranId ?? ""), tradeId: String(r.tradeId ?? ""),
          };
          if (!Number.isFinite(row.amount) || !Number.isFinite(row.time)) throw new Error(`income row unreadable: ${JSON.stringify(r).slice(0, 200)}`);
          const key = `${row.type}|${row.tranId}|${row.asset}|${row.time}|${row.symbol}|${row.tradeId}|${row.amount}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push(row);
        }
        if (rows.length < 1000) break;
        // Page by the newest time in the page (not the last element): correct whatever order the rows come in.
        const last = Math.max(...rows.map((x) => Number(x.time)));
        // Resume AT the last time (not +1): rows sharing that millisecond on the next page are kept, repeats skipped.
        if (last <= cursor) throw new Error("income history: a full page within one millisecond, cannot page further");
        cursor = last;
      }
      from = to + 1;
    }
    return out.sort((a, b) => a.time - b.time);
  }

  async getFills(symbol: string, sinceMs: number): Promise<TradeFill[]> {
    const out: TradeFill[] = [];
    let page = await this.request<any[]>("GET", "/fapi/v1/userTrades", { symbol, startTime: sinceMs, limit: FILLS_PAGE }, true);
    for (let i = 0; ; i++) {
      for (const x of page) {
        const asset = x.commissionAsset;
        const amount = Number(x.commission);
        out.push({
          time: Number(x.time), price: Number(x.price), qty: Number(x.qty), side: x.side,
          realizedPnl: Number(x.realizedPnl),
          commission: asset === undefined || asset === "USDT" ? Number(x.commission) : 0,
          ...(x.orderId !== undefined ? { orderId: String(x.orderId) } : {}),
          ...(x.id !== undefined ? { tradeId: String(x.id) } : {}),
          ...(asset !== undefined ? { commissionAsset: String(asset) } : {}),
          ...(Number.isFinite(amount) ? { commissionAmount: amount } : {}),
        });
      }
      if (page.length < FILLS_PAGE) break;
      if (i + 1 >= FILLS_MAX_PAGES) throw new Error(`getFills ${symbol}: more than ${FILLS_MAX_PAGES} pages`);
      const lastId = Number(page[page.length - 1].id);
      page = await this.request<any[]>("GET", "/fapi/v1/userTrades", { symbol, fromId: lastId + 1, limit: FILLS_PAGE }, true);
    }
    await this.attachClientIds(symbol, out);
    return out;
  }

  /** Executed quantity of the order with this client id; null when Binance has no such order (-2013). */
  // Cached (security review 535dbb8): a final order forever, "no such order" or a working one for a
  // while, a failed lookup is not repeated for 10 minutes (the pending-PnL sweep must not add load
  // during a rate limit).
  async getOrder(symbol: string, clientOrderId: string): Promise<OrderRecord | null> {
    const key = `${symbol}:${clientOrderId}`, now = Date.now();
    const hit = this.orders.get(key);
    if (hit && hit.until > now) return hit.rec;
    if ((this.lookupFailed.get(`cid:${key}`) ?? 0) > now) throw new Error(`order lookup ${clientOrderId} backing off after a failure`);
    try {
      const o = await this.request<any>("GET", "/fapi/v1/order", { symbol, origClientOrderId: clientOrderId }, true);
      const q = Number(o?.executedQty);
      if (String(o?.clientOrderId ?? "") !== clientOrderId || (o?.side !== "BUY" && o?.side !== "SELL") || !Number.isFinite(q)) {
        throw new Error(`order ${clientOrderId}: unexpected response`);
      }
      const rec: OrderRecord = { clientOrderId, side: o.side, reduceOnly: o.reduceOnly === true || o.reduceOnly === "true", status: String(o.status ?? ""), executedQty: q };
      this.orders.set(key, { rec, until: ORDER_FINAL.has(rec.status) ? Infinity : now + MISSING_ORDER_TTL_MS });
      return rec;
    } catch (e) {
      if (e instanceof BinanceApiError && e.code === -2013) { this.orders.set(key, { rec: null, until: now + MISSING_ORDER_TTL_MS }); return null; }
      this.lookupFailed.set(`cid:${key}`, now + LOOKUP_RETRY_MS);
      throw e;
    }
  }
  private orders = new Map<string, { rec: OrderRecord | null; until: number }>();

  /**
   * An algo stop's record (null for legacy stops: their fills carry the stop's own client id). Seeds the
   * actualOrderId -> clientAlgoId link, so a stop that triggered while the engine was down (the in-memory
   * map is lost on restart) is still tied to its position through the stop id stored on the row.
   */
  async describeStop(symbol: string, id: string): Promise<StopRecord | null> {
    if (this.stopApi === "legacy") return null;
    const key = `${symbol}:${id}`, now = Date.now();
    const hit = this.stopRecords.get(key);
    if (hit) return hit;
    if (this.algoUnsupportedUntil > now) return null;
    // A working stop asked again within ALGO_RECHECK_MS: its last record, no request.
    const last = this.stopLast.get(key);
    if (last && last.until > now) return last.rec;
    if ((this.lookupFailed.get(`algo:${key}`) ?? 0) > now) throw new Error(`algo stop ${id} lookup backing off after a failure`);
    let a: any;
    try {
      a = await this.request<any>("GET", "/fapi/v1/algoOrder", { algoId: id }, true);
    } catch (e) {
      if (this.stopApi !== "algo" && e instanceof BinanceApiError && algoUnsupported(e)) {
        this.algoUnsupportedUntil = now + MISSING_ORDER_TTL_MS; // cached (security review 10cd897)
        return null;
      }
      this.lookupFailed.set(`algo:${key}`, now + LOOKUP_RETRY_MS);
      throw e;
    }
    const actual = a?.actualOrderId;
    const triggeredOrderId = actual !== undefined && actual !== null && String(actual) !== "" && String(actual) !== "0" ? String(actual) : null;
    const rec: StopRecord = { id, clientId: String(a?.clientAlgoId ?? ""), status: String(a?.algoStatus ?? ""), triggeredOrderId };
    if (rec.clientId) this.algoClientIds.set(key, rec.clientId);
    if (triggeredOrderId && rec.clientId) {
      this.clientIds.set(`${symbol}:${triggeredOrderId}`, rec.clientId);
      this.algoOf.set(`${symbol}:${triggeredOrderId}`, id);
      this.algoDone.add(key);
    }
    if (triggeredOrderId || ALGO_ENDED.has(rec.status)) this.stopRecords.set(key, rec); // final: cached
    else this.stopLast.set(key, { rec, until: now + ALGO_RECHECK_MS });
    return rec;
  }
  private stopLast = new Map<string, { rec: StopRecord; until: number }>();
  private algoUnsupportedUntil = 0;
  private stopRecords = new Map<string, StopRecord>();
  /** "<symbol>:<triggered orderId>" -> algo id. */
  private algoOf = new Map<string, string>();

  /** orderId -> clientOrderId (immutable once known). */
  private clientIds = new Map<string, string>();
  /** Lookups that failed, not retried before this time. */
  private lookupFailed = new Map<string, number>();
  /**
   * userTrades has no client order id; the order query does. It ties each fill to its position
   * (src/engine/pnl.ts). Best effort, bounded per call: a fill whose id could not be looked up stays
   * unattributed, and the PnL waits rather than guessing.
   */
  private async attachClientIds(symbol: string, fills: TradeFill[]): Promise<void> {
    const now = Date.now();
    let budget = CLIENT_ID_LOOKUPS;
    const missing = [...new Set(fills.map((f) => f.orderId).filter((id): id is string =>
      !!id && !this.clientIds.has(`${symbol}:${id}`) && !((this.lookupFailed.get(`${symbol}:${id}`) ?? 0) > now)))];
    let failed = false;
    for (const id of missing.slice(-CLIENT_ID_LOOKUPS)) {
      budget--;
      try {
        const o = await this.request<any>("GET", "/fapi/v1/order", { symbol, orderId: id }, true);
        if (typeof o?.clientOrderId === "string" && o.clientOrderId) this.clientIds.set(`${symbol}:${id}`, o.clientOrderId);
        else this.lookupFailed.set(`${symbol}:${id}`, now + LOOKUP_RETRY_MS);
      } catch {
        // Stays unattributed (the PnL waits). Remember the failure and stop for this call: a rate limit or
        // ban must not be extended by more lookups (security review 3e2e8a6).
        this.lookupFailed.set(`${symbol}:${id}`, now + LOOKUP_RETRY_MS);
        failed = true;
        break;
      }
    }
    // A triggered algo stop fills through a new order whose client id is the exchange's, not ours. The algo
    // order names it (actualOrderId) next to our clientAlgoId: query the algo stops this client placed or
    // saw open, once each after they leave the book, while a fill is still without one of our ids.
    const unowned = fills.some((f) => f.orderId && !OUR_ID.test(this.clientIds.get(`${symbol}:${f.orderId}`) ?? ""));
    if (!failed && unowned) {
      for (const [key, clientAlgoId] of this.algoClientIds) {
        if (budget <= 0) break;
        const [sym, algoId] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
        if (sym !== symbol || this.algoDone.has(key) || (this.lookupFailed.get(`algo:${key}`) ?? 0) > now) continue;
        budget--;
        try {
          const a = await this.request<any>("GET", "/fapi/v1/algoOrder", { algoId }, true);
          const actual = a?.actualOrderId;
          if (actual !== undefined && actual !== null && String(actual) !== "" && String(actual) !== "0") {
            this.clientIds.set(`${symbol}:${actual}`, String(a.clientAlgoId ?? clientAlgoId));
            this.algoOf.set(`${symbol}:${actual}`, algoId);
            this.algoDone.add(key);
          } else if (ALGO_ENDED.has(String(a?.algoStatus ?? ""))) {
            this.algoDone.add(key); // ended without a fill; a triggering stop is asked again later
          } else {
            this.lookupFailed.set(`algo:${key}`, now + ALGO_RECHECK_MS); // still working: not every call
          }
        } catch {
          this.lookupFailed.set(`algo:${key}`, now + LOOKUP_RETRY_MS);
          break;
        }
      }
    }
    for (const f of fills) {
      const c = f.orderId ? this.clientIds.get(`${symbol}:${f.orderId}`) : undefined;
      if (c) f.clientOrderId = c;
      const algo = f.orderId ? this.algoOf.get(`${symbol}:${f.orderId}`) : undefined;
      if (algo) f.algoId = algo;
    }
  }

  /** "<symbol>:<algoId>" -> our clientAlgoId, for algo stops placed or seen open by this client. */
  private algoClientIds = new Map<string, string>();
  /** Algo stops whose triggered order is mapped, or that ended without one. */
  private algoDone = new Set<string>();
}

export function parseKline(r: any[]): Candle {
  return {
    openTime: Number(r[0]), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]),
    close: Number(r[4]), volume: Number(r[5]), closeTime: Number(r[6]),
    ...(r[9] !== undefined ? { takerBuyVolume: Number(r[9]) } : {}),
    ...(r[7] !== undefined ? { quoteVolume: Number(r[7]) } : {}),
    ...(r[8] !== undefined ? { trades: Number(r[8]) } : {}),
    ...(r[10] !== undefined ? { takerBuyQuoteVolume: Number(r[10]) } : {}),
  };
}

function toFill(r: any): Fill {
  const executedQty = Number(r.executedQty ?? 0);
  const avg = Number(r.avgPrice ?? 0);
  const cum = Number(r.cumQuote ?? 0);
  return {
    orderId: String(r.orderId), clientOrderId: r.clientOrderId, status: r.status,
    executedQty, avgPrice: avg > 0 ? avg : executedQty > 0 ? cum / executedQty : 0,
  };
}
