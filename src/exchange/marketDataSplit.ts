// Testnet rehearsal on real prices: decisions read candles and funding from a public market-data
// exchange (Binance mainnet, no API key) while everything that touches the account — orders, stops,
// positions, balance, fills, mark price — stays on the trading exchange (Binance demo).
// Stops therefore keep triggering on the trading exchange's own mark price, where the orders live.
import type { Exchange } from "./types.js";

export class MarketDataSplit implements Exchange {
  readonly name: string;

  constructor(private readonly trading: Exchange, private readonly data: Pick<Exchange, "getClosedCandles" | "getClosedCandlesObserved" | "getFundingHistory">) {
    this.name = `${trading.name}+market-data`;
  }

  getClosedCandles(symbol: string, interval: string, limit: number) { return this.data.getClosedCandles(symbol, interval, limit); }
  getClosedCandlesObserved(symbol: string, interval: string, limit: number) { return this.data.getClosedCandlesObserved(symbol, interval, limit); }
  getFundingHistory(symbol: string, startTime: number) { return this.data.getFundingHistory(symbol, startTime); }

  getServerTime() { return this.trading.getServerTime(); }
  getFilters(symbol: string) { return this.trading.getFilters(symbol); }
  getBalance() { return this.trading.getBalance(); }
  getPosition(symbol: string) { return this.trading.getPosition(symbol); }
  getFundingFees(symbol: string, sinceMs: number) {
    // The account lives on the trading exchange; an exchange without income history reports so (FUNDING_UNKNOWN).
    return this.trading.getFundingFees ? this.trading.getFundingFees(symbol, sinceMs) : Promise.reject(new Error("funding fees not supported by the trading exchange"));
  }
  prepareSymbol(symbol: string, leverage: number) { return this.trading.prepareSymbol(symbol, leverage); }
  marketOrder(p: Parameters<Exchange["marketOrder"]>[0]) { return this.trading.marketOrder(p); }
  placeStop(p: Parameters<Exchange["placeStop"]>[0]) { return this.trading.placeStop(p); }
  cancelStop(symbol: string, id: string) { return this.trading.cancelStop(symbol, id); }
  getOpenStops(symbol: string) { return this.trading.getOpenStops(symbol); }
  getFills(symbol: string, sinceMs: number) { return this.trading.getFills(symbol, sinceMs); }
  // Optional account reads (src/engine/pnl.ts). Without these forwards the engine saw neither the entry
  // order nor the stop record on the testnet rehearsal (found by the PnL audit, 2026-12-02).
  getOrder(symbol: string, clientOrderId: string) { return this.trading.getOrder ? this.trading.getOrder(symbol, clientOrderId) : Promise.resolve(null); }
  describeStop(symbol: string, id: string) { return this.trading.describeStop ? this.trading.describeStop(symbol, id) : Promise.resolve(null); }
  getIncome(sinceMs: number, untilMs: number, deadline?: number) {
    return this.trading.getIncome ? this.trading.getIncome(sinceMs, untilMs, deadline) : Promise.reject(new Error("income history not supported by the trading exchange"));
  }
}
