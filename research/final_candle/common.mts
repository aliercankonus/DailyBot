// Shared loading for the final-candle studies (R2b/R3/R4). Same inputs and backtest settings as
// research/lib/engines.mts (A / GC / TS on BTC+ETH, real funding with the 1h mark at settlement).
import { readFileSync } from "node:fs";
import { DEFAULT_BACKTEST, type BacktestConfig } from "../../src/backtest/engine.js";
import { getStrategy } from "../../src/strategy/registry.js";
import { loadCsv } from "../../src/data/klines.js";
import { attachFunding } from "../../src/data/funding.js";
import type { Candle } from "../../src/core/types.js";
import type { FundingPoint } from "../../src/exchange/types.js";

export const OOS = Date.UTC(2025, 0, 1);
export const SYMS = ["BTCUSDT", "ETHUSDT"];
export const RUNS: [string, string][] = [["A", "trendlvfcd+timestop+befee"], ["GC", "gcross1h+be2"], ["TS", "tsmom4h"]];

export function funding(dir: string, sym: string): FundingPoint[] {
  const mark = new Map<number, number>();
  for (const l of readFileSync(`${dir}/${sym}-mark1h.csv`, "utf8").trim().split("\n").slice(1)) { const [t, o] = l.split(","); mark.set(Number(t), Number(o)); }
  return readFileSync(`${dir}/${sym}-funding.csv`, "utf8").trim().split("\n").slice(1).map((l) => {
    const [t, r] = l.split(",").map(Number);
    const m = mark.get(Math.floor(t! / 3_600_000) * 3_600_000);
    return { time: t!, rate: r!, ...(m && m > 0 ? { markPrice: m } : {}) };
  });
}

export async function loadRun(dir: string, name: string) {
  const entry = getStrategy(name);
  const probe = entry.create();
  const interval = probe.interval;
  // needsFunding lives on the strategy object (like src/backtest/catalog.ts), not on the registry entry.
  // Fixed 2026-12-08: reading it from the entry left A's funding-crowding filter without data (see AGAP report).
  const needsFunding = probe.needsFunding === true;
  const fundingRates: Record<string, FundingPoint[]> = {};
  const data: Record<string, Candle[]> = {};
  for (const s of SYMS) {
    fundingRates[s] = funding(dir, s);
    let c = await loadCsv(`${dir}/${s}-${interval}.csv`);
    if (needsFunding) c = attachFunding(c, fundingRates[s]!);
    data[s] = c;
  }
  const cfg: BacktestConfig = { ...DEFAULT_BACKTEST, riskPerTrade: entry.defaultRisk ?? 0.01, maxOpenPositions: entry.defaultMaxOpen ?? 2, fundingRates };
  return { entry, interval, data, cfg, needsFunding };
}

export type Bar = { open: number; high: number; low: number; close: number };
export function head1m(dir: string, sym: string): Map<number, Bar> {
  const m = new Map<number, Bar>();
  for (const l of readFileSync(`${dir}/${sym}-1m-head.csv`, "utf8").trim().split("\n").slice(1)) {
    const [t, o, h, lo, c] = l.split(",").map(Number);
    m.set(t!, { open: o!, high: h!, low: lo!, close: c! });
  }
  return m;
}
