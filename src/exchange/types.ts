import type { Candle, Side } from "../core/types.js";

export interface SymbolFilters {
  symbol: string;
  tickSize: number;
  /** LOT_SIZE filter: applies to stop (conditional) orders. */
  stepSize: number;
  minQty: number;
  maxQty: number;
  /** MARKET_LOT_SIZE filter: applies to market orders. Equal to the LOT_SIZE values when absent. */
  marketStepSize: number;
  marketMaxQty: number;
  minNotional: number;
}

export interface AccountBalance {
  /** Wallet balance + unrealized PnL, USDT. */
  equity: number;
  /** Free margin, USDT. */
  available: number;
  /** Wallet balance without unrealized PnL, USDT (the number account income moves). Optional: not every exchange reports it. */
  wallet?: number;
  /** Wallet balance per asset (multi-asset accounts: USDT, BNB, ...), when the exchange reports it. */
  assets?: Record<string, number>;
}

/** One account income row (Binance /fapi/v1/income): realized PnL, commission, funding, transfers, other adjustments. */
export interface IncomeRow {
  time: number;
  /** Exchange income type, e.g. REALIZED_PNL, COMMISSION, FUNDING_FEE, TRANSFER. */
  type: string;
  asset: string;
  /** Signed amount in `asset` (commission is negative, a withdrawal is negative). */
  amount: number;
  symbol: string;
  tranId: string;
  tradeId: string;
}

export interface ExchangePosition {
  symbol: string;
  side: Side;
  quantity: number; // always positive
  entryPrice: number;
  /** Exchange mark price, when the exchange reports it (Binance positionRisk). Paper leaves it unset. */
  markPrice?: number;
}

export interface Fill {
  orderId: string;
  clientOrderId: string;
  status: "FILLED" | "PARTIALLY_FILLED" | "NEW" | "CANCELED" | "REJECTED" | "EXPIRED";
  executedQty: number;
  avgPrice: number;
  /**
   * True when the client id already had an order and that EXISTING order is returned instead of a
   * new one being sent (idempotent retry). Such a fill may be old: the engine re-checks the position.
   */
  reused?: boolean;
}

export interface StopOrder {
  id: string;
  clientId: string;
  symbol: string;
  /** Side of the closing order (SELL closes a long). */
  side: "BUY" | "SELL";
  stopPrice: number;
  quantity: number;
}

export interface FundingPoint {
  /** Settlement time (ms). */
  time: number;
  /** Fraction per 8h; positive means longs pay shorts. */
  rate: number;
  /** Mark price used for the settlement, when the source reports it. */
  markPrice?: number;
}

/** A funding settlement booked on the account: paid (negative) or received (positive), USDT. */
export interface FundingFee { time: number; amount: number; /** Exchange transaction id, when reported. */ id?: string }

export interface TradeFill {
  time: number;
  price: number;
  qty: number;
  side: "BUY" | "SELL";
  realizedPnl: number;
  commission: number;
  /** Exchange order id of the fill, when the exchange reports it. */
  orderId?: string;
  /** Exchange trade id of the fill, when reported. */
  tradeId?: string;
  /** Client id of the order (or stop) that produced the fill, when known: ties the fill to its position. */
  clientOrderId?: string;
  /** Set when the client id came from a triggered algo stop (actualOrderId -> clientAlgoId): its algo id. */
  algoId?: string;
  /** Asset the commission was paid in, when reported. `commission` counts only USDT (0 for any other asset). */
  commissionAsset?: string;
  /**
   * The commission in `commissionAsset` as the exchange reported it (positive = paid). A commission in
   * another asset (e.g. BNB) is accounted in that asset, never converted into USDT (owner 2026-12-03);
   * without this amount such a fill keeps the PnL pending.
   */
  commissionAmount?: number;
}

/** The exchange's record of one order (entry-quantity verification, src/engine/pnl.ts). */
export interface OrderRecord {
  clientOrderId: string;
  side: "BUY" | "SELL";
  reduceOnly: boolean;
  /** FILLED, CANCELED, EXPIRED (final) or NEW, PARTIALLY_FILLED (still working). */
  status: string;
  executedQty: number;
}

/** The exchange's record of a stop order (Binance algo stop: the order it triggered, if any). */
export interface StopRecord {
  id: string;
  clientId: string;
  status: string;
  /** Exchange order id of the order the stop triggered; null while it has not triggered. */
  triggeredOrderId: string | null;
}

/**
 * Closed candles with the server-time interval [observedFrom, observedTo] in which they were read.
 * The engine confirms a candle as final only from two such reads (src/engine/candleConfirm.ts).
 */
export interface ObservedCandles {
  candles: Candle[];
  observedFrom: number;
  observedTo: number;
}

/**
 * Everything the engine needs from an exchange. Binance futures and the paper
 * simulator both implement it, so the engine code is identical in every mode.
 * One-way position mode and isolated margin are assumed.
 */
export interface Exchange {
  readonly name: string;
  getServerTime(): Promise<number>;
  getClosedCandles(symbol: string, interval: string, limit: number): Promise<Candle[]>;
  /** Closed candles plus the server-time interval of the read (final-candle confirmation). */
  getClosedCandlesObserved(symbol: string, interval: string, limit: number): Promise<ObservedCandles>;
  getFilters(symbol: string): Promise<SymbolFilters>;
  getBalance(): Promise<AccountBalance>;
  getPosition(symbol: string): Promise<ExchangePosition | null>;
  /** Isolated margin + leverage. Idempotent. */
  prepareSymbol(symbol: string, leverage: number): Promise<void>;
  /**
   * Market order with a deterministic client id. If an order with this client id
   * already exists, returns it instead of placing a second one.
   */
  marketOrder(p: { symbol: string; side: "BUY" | "SELL"; quantity: number; reduceOnly: boolean; clientOrderId: string }): Promise<Fill>;
  /** Reduce-only stop-market order closing `quantity`. Triggered by mark price. */
  placeStop(p: { symbol: string; side: "BUY" | "SELL"; quantity: number; stopPrice: number; clientId: string }): Promise<StopOrder>;
  cancelStop(symbol: string, id: string): Promise<void>;
  getOpenStops(symbol: string): Promise<StopOrder[]>;
  /** Fills for the symbol since `sinceMs`, oldest first. */
  getFills(symbol: string, sinceMs: number): Promise<TradeFill[]>;
  /** Settled funding rates since `startTime`, oldest first (public data). */
  getFundingHistory(symbol: string, startTime: number): Promise<FundingPoint[]>;
  /** Funding this account paid or received on `symbol` since `sinceMs`, oldest first (optional). */
  getFundingFees?(symbol: string, sinceMs: number): Promise<FundingFee[]>;
  /**
   * The order with this client id; null when the exchange has no such order (optional). Verifies a
   * position's entry quantity independently of the fills (src/engine/pnl.ts).
   */
  getOrder?(symbol: string, clientOrderId: string): Promise<OrderRecord | null>;
  /**
   * The exchange's record of a stop by its id (optional; Binance algo stops). Also lets getFills tie the
   * triggered order's fill to the stop's client id after a restart (the stop id is stored on the row).
   */
  describeStop?(symbol: string, id: string): Promise<StopRecord | null>;
  /** Every account income row in [sinceMs, untilMs], oldest first, all types and assets (wallet reconciliation). Throws past `deadline` (epoch ms). */
  getIncome?(sinceMs: number, untilMs: number, deadline?: number): Promise<IncomeRow[]>;
}

export const closingSide = (side: Side): "BUY" | "SELL" => (side === "LONG" ? "SELL" : "BUY");
export const openingSide = (side: Side): "BUY" | "SELL" => (side === "LONG" ? "BUY" : "SELL");
