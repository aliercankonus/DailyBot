// Backtest vs live engine parity (A, GC, TS): same closed candles, balance, fees, slippage and
// exchange filters; the live fill is placed at the price the backtest models (next open + slippage),
// so only the engines' own entry logic differs. Decision parity is asserted. Sizing/stop parity is
// a KNOWN gap (2026-11-30 review): `it.fails` documents it with numbers until it is fixed, and
// will start failing (i.e. must be flipped to `it`) the moment the engines agree.
import { describe, expect, it } from "vitest";
import type { Candle } from "../src/core/types.js";
import { DEFAULT_BACKTEST, runBacktest, type BacktestTrade } from "../src/backtest/engine.js";
import { MemoryRepo, type PositionRow } from "../src/db/repo.js";
import { Engine } from "../src/engine/engine.js";
import { getStrategy } from "../src/strategy/registry.js";
import { STRATEGY_WINDOW } from "../src/strategy/types.js";
import { candlesFromCloses, FakeExchange, FILTERS, uptrend } from "./helpers.js";

const FEE = 0.0005, SLIP = 0.0005;
const BOTS = [["A", "trendlvfcd+timestop+befee"], ["GC", "gcross1h+be2"], ["TS", "tsmom4h"]] as const;

function fixture(bot: string, iv: number): Candle[] {
  // GC needs EMA50 below EMA200 first (decline), then a golden cross (rise).
  const closes = bot === "GC"
    ? [...Array(300).keys()].map((i) => 150 - i * 0.15).concat([...Array(200).keys()].map((i) => 105 + i * 0.4))
    : uptrend(400, 80);
  return candlesFromCloses(closes, Date.UTC(2024, 0, 1), iv);
}

interface Run { signalIdx: number; bt: BacktestTrade | undefined; live: PositionRow | undefined }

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
  await new Engine({
    exchange: ex, repo, strategy: getStrategy(name).create(), notifier: { send: async () => {} }, sleep: async () => {}, now: () => ex.now,
    cfg: { symbols: ["BTCUSDT"], interval: strat.interval, intervalMs: iv, riskPerTrade: 0.01, maxLeverage: 3, maxOpenPositions: 3,
      dailyLossLimit: 0.03, maxDrawdown: 0.15, maxCandleDelayMs: 15 * 60_000, roundTripCostPct: 2 * (FEE + SLIP) },
  }).tick();
  return { signalIdx: sig, bt, live: repo.positions[0] };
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

  it.fails("KNOWN GAP: same quantity and initial stop without a price gap", async () => {
    const r = await run(bot, name, 0);
    expect(Math.abs(r.live!.quantity / r.bt!.quantity - 1)).toBeLessThan(0.002);
    expect(r.live!.initialStop).toBeCloseTo(r.bt!.initialStop, 6);
  });

  it.fails("KNOWN GAP: same quantity and initial stop after a +2% gap at the next open", async () => {
    const r = await run(bot, name, 0.02);
    expect(Math.abs(r.live!.quantity / r.bt!.quantity - 1)).toBeLessThan(0.002);
    expect(r.live!.initialStop).toBeCloseTo(r.bt!.initialStop, 6);
  });
});
