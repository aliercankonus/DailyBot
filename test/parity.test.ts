// Backtest vs live engine parity (A, GC, TS): same closed candles, balance, fees, slippage and
// exchange filters; the live fill is placed at the price the backtest models (next open + slippage),
// so only the engines' own entry logic differs. Decision, quantity and initial-stop parity are
// asserted (sizing/stop gap fixed 2026-11-30). The one inherent difference (quantity after a gap)
// is documented with `it.fails`.
import { describe, expect, it } from "vitest";
import type { Candle } from "../src/core/types.js";
import type { StopOrder } from "../src/exchange/types.js";
import { DEFAULT_BACKTEST, runBacktest, type BacktestTrade } from "../src/backtest/engine.js";
import { MemoryRepo, type PositionRow } from "../src/db/repo.js";
import { Engine } from "../src/engine/engine.js";
import { getStrategy } from "../src/strategy/registry.js";
import { STRATEGY_WINDOW } from "../src/strategy/types.js";
import { candlesFromCloses, FakeExchange, FILTERS, uptrend, primed } from "./helpers.js";

const FEE = 0.0005, SLIP = 0.0005;
const BOTS = [["A", "trendlvfcd+timestop+befee"], ["GC", "gcross1h+be2"], ["TS", "tsmom4h"]] as const;

function fixture(bot: string, iv: number): Candle[] {
  // GC needs EMA50 below EMA200 first (decline), then a golden cross (rise).
  const closes = bot === "GC"
    ? [...Array(300).keys()].map((i) => 150 - i * 0.15).concat([...Array(200).keys()].map((i) => 105 + i * 0.4))
    : uptrend(400, 80);
  return candlesFromCloses(closes, Date.UTC(2024, 0, 1), iv);
}

interface Run { signalIdx: number; gapCandleOpenTime: number; bt: BacktestTrade | undefined; live: PositionRow | undefined; stops: StopOrder[] }

async function run(bot: string, name: string, gap: number): Promise<Run> {
  const strat = getStrategy(name).create();
  const iv = strat.interval === "1h" ? 3_600_000 : 14_400_000;
  let candles = fixture(bot, iv);
  // First candle on which the strategy signals with the window both engines give it.
  let sig = -1;
  for (let i = strat.warmup - 1; i < candles.length - 2 && sig < 0; i++) {
    if (strat.evaluate("BTCUSDT", candles.slice(Math.max(0, i + 1 - STRATEGY_WINDOW), i + 1))) sig = i;
  }
  if (sig < 0) throw new Error(`${bot}: fixture never signals`);
  const next = candles[sig + 1]!, open = candles[sig]!.close * (1 + gap);
  candles[sig + 1] = { ...next, open, high: Math.max(next.high, open), low: Math.min(next.low, open) };
  candles = candles.slice(0, sig + 3);

  const bt = runBacktest(getStrategy(name).create(), { BTCUSDT: candles },
    { ...DEFAULT_BACKTEST, takerFee: FEE, slippage: SLIP, fundingPer8h: 0, filters: { BTCUSDT: FILTERS } }).trades[0];

  const ex = new FakeExchange();
  ex.candles.BTCUSDT = candles;
  ex.now = candles[sig]!.closeTime + 60_000;
  ex.mark.BTCUSDT = open * (1 + SLIP); // the live fill lands where the backtest fills
  const repo = new MemoryRepo();
  await primed(new Engine({
    exchange: ex, repo, strategy: getStrategy(name).create(), notifier: { send: async () => {} }, sleep: async () => {}, now: () => ex.now,
    cfg: { symbols: ["BTCUSDT"], interval: strat.interval, intervalMs: iv, riskPerTrade: 0.01, maxLeverage: 3, maxOpenPositions: 3,
      dailyLossLimit: 0.03, maxDrawdown: 0.15, maxCandleDelayMs: 15 * 60_000, roundTripCostPct: 2 * (FEE + SLIP), slippage: SLIP },
  })).tick();
  return { signalIdx: sig, gapCandleOpenTime: candles[sig + 1]!.openTime, bt, live: repo.positions[0], stops: ex.stops };
}

describe.each(BOTS)("parity %s (%s)", (bot, name) => {
  it("same entry decision: same side, same entry candle, same fill price", async () => {
    const r = await run(bot, name, 0);
    expect(r.bt).toBeDefined();
    expect(r.live).toBeDefined();
    expect(r.live!.side).toBe(r.bt!.side);
    expect(r.live!.entryCandleOpenTime).toBe(r.bt!.entryTime);
    expect(r.live!.entryPrice).toBeCloseTo(r.bt!.entryPrice, 9);
  });

  it("same quantity and initial stop without a price gap (fixed 2026-11-30)", async () => {
    const r = await run(bot, name, 0);
    expect(Math.abs(r.live!.quantity / r.bt!.quantity - 1)).toBeLessThan(0.002);
    expect(r.live!.initialStop).toBeCloseTo(r.bt!.initialStop, 6);
  });

  it("same initial stop after a +2% gap at the next open (the strategy's stop is never moved)", async () => {
    const r = await run(bot, name, 0.02);
    expect(r.live!.initialStop).toBeCloseTo(r.bt!.initialStop, 6);
  });

  // Inherent, not a bug: the live order is sized before its fill price is known, so after a gap the
  // quantity is sized at the expected fill (close + slippage) while the backtest sizes at the gapped
  // open. Real Binance 4h opens deviate > 0.2% from the previous close in 0-3 of 15 107 candles.
  it.fails("INHERENT: same quantity after a +2% gap (live sizes before it knows the fill)", async () => {
    const r = await run(bot, name, 0.02);
    expect(Math.abs(r.live!.quantity / r.bt!.quantity - 1)).toBeLessThan(0.002);
  });

  it("a fill beyond the strategy's stop is not kept (the backtest skips it; live closes at once)", async () => {
    const r = await run(bot, name, -0.2);
    // The backtest skips the gapped candle (a later signal may still enter on a later candle).
    expect(r.bt?.entryTime).not.toBe(r.gapCandleOpenTime);
    expect(r.live).toBeDefined();
    expect(r.live!.status).toBe("CLOSED");
    expect(r.live!.exitReason).toBe("FILLED_THROUGH_STOP");
  });
});

describe("risk stays within the plan when the fill lands farther from the stop", () => {
  it.each(BOTS)("%s: a +2% fill above the expected price is reduced to about the planned risk", async (bot, name) => {
    const r = await run(bot, name, 0.02);
    const risk = r.live!.quantity * Math.abs(r.live!.entryPrice - r.live!.initialStop);
    const planned = r.bt!.quantity * Math.abs(r.bt!.entryPrice - r.bt!.initialStop); // backtest sized at this fill
    expect(risk).toBeLessThanOrEqual(planned * 1.25 + 1e-9);
    expect(risk).toBeGreaterThan(planned * 0.5);
    // Exactly one stop remains and it is sized for the reduced position (an oversized reduce-only
    // stop may be cancelled by the exchange).
    expect(r.stops).toHaveLength(1);
    expect(r.stops[0]!.quantity).toBeCloseTo(r.live!.quantity, 9);
    expect(r.live!.stopOrderId).toBe(r.stops[0]!.id);
  });
});
