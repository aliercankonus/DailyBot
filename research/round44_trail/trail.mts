// Round 44 (pre-registered 2026-12-06, RESEARCH ONLY): A live strategy with trailAtr 2 / 2.5 / 3 / 3.5 / 4.
// Everything else identical (entries, sizing, costs, real funding). IS 2020-2024, OOS 2025-01-01..end.
// Usage: npx tsx research/round44_trail/trail.mts --data DIR --end 2026-11-01 --out FILE
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runBacktest, DEFAULT_BACKTEST, type BacktestTrade } from "../../src/backtest/engine.js";
import { computeMetrics } from "../../src/backtest/metrics.js";
import { getStrategy } from "../../src/strategy/registry.js";
import { STRATEGY_WINDOW } from "../../src/strategy/types.js";
import { loadCsv } from "../../src/data/klines.js";
import { attachFunding } from "../../src/data/funding.js";
import type { FundingPoint } from "../../src/exchange/types.js";

const { values } = parseArgs({ options: { data: { type: "string" }, end: { type: "string" }, out: { type: "string" } } });
if (!values.data || !values.end || !values.out) throw new Error("usage: --data DIR --end YYYY-MM-DD --out FILE");
const DIR = values.data, END = Date.parse(values.end + "T00:00:00Z"), SPLIT = Date.parse("2025-01-01T00:00:00Z");
const NAME = "trendlvfcd+timestop+befee", SYMS = ["BTCUSDT", "ETHUSDT"], TRAILS = [2, 2.5, 3, 3.5, 4];

function funding(sym: string): FundingPoint[] {
  const mark = new Map<number, number>();
  for (const l of readFileSync(`${DIR}/${sym}-mark1h.csv`, "utf8").trim().split("\n").slice(1)) {
    const [t, o] = l.split(","); mark.set(Number(t), Number(o));
  }
  return readFileSync(`${DIR}/${sym}-funding.csv`, "utf8").trim().split("\n").slice(1).map((l) => {
    const [t, r] = l.split(",").map(Number);
    const m = mark.get(Math.floor(t! / 3_600_000) * 3_600_000);
    return { time: t!, rate: r!, ...(m && m > 0 ? { markPrice: m } : {}) };
  }).filter((f) => f.time < END);
}
const entry = getStrategy(NAME);
const all: Record<string, any[]> = {}, fundingRates: Record<string, FundingPoint[]> = {};
for (const s of SYMS) {
  fundingRates[s] = funding(s);
  all[s] = attachFunding((await loadCsv(`${DIR}/${s}-4h.csv`)).filter((c) => c.openTime < END), fundingRates[s]!);
}
const cfg = { ...DEFAULT_BACKTEST, riskPerTrade: entry.defaultRisk ?? 0.01, maxOpenPositions: entry.defaultMaxOpen ?? 2, fundingRates };
const slice = (start: number, end: number) => Object.fromEntries(Object.entries(all).map(([s, cs]) => {
  const i0 = cs.findIndex((c) => c.openTime >= start);
  return [s, cs.slice(Math.max(0, i0 - STRATEGY_WINDOW)).filter((c) => c.openTime < end)];
}));
const median = (x: number[]) => { const s = [...x].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2) : NaN; };
function stats(ts: BacktestTrade[]) {
  const win = ts.filter((t) => t.netPnl > 0), big = ts.filter((t) => (t.mfeR ?? 0) >= 1);
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  return {
    avgWinR: win.length ? sum(win.map((t) => t.r)) / win.length : NaN,
    captureAll: sum(ts.map((t) => t.r)) / sum(ts.map((t) => t.mfeR ?? 0)),
    captureWin: sum(win.map((t) => t.r)) / sum(win.map((t) => t.mfeR ?? 0)),
    givebackMedian: median(big.map((t) => ((t.mfeR ?? 0) - t.r) / (t.mfeR ?? 1))), nMfe1: big.length,
  };
}
function run(trail: number, start: number, end: number) {
  const strat = entry.create({ trailAtr: trail });
  const res = runBacktest(strat, slice(start, end), { ...cfg, tradeFromMs: start });
  res.equityCurve = res.equityCurve.filter((p) => p.time >= start);
  const m = computeMetrics(res, cfg.initialEquity);
  const years: Record<string, { n: number; pf: number }> = {};
  for (const y of [...new Set(res.trades.map((t) => new Date(t.entryTime).getUTCFullYear()))]) {
    const ts = res.trades.filter((t) => new Date(t.entryTime).getUTCFullYear() === y);
    const gw = ts.filter((t) => t.netPnl > 0).reduce((a, t) => a + t.netPnl, 0), gl = -ts.filter((t) => t.netPnl <= 0).reduce((a, t) => a + t.netPnl, 0);
    years[y] = { n: ts.length, pf: gl > 0 ? gw / gl : Infinity };
  }
  return { n: m.trades, win: m.winRate, pf: m.profitFactor, e: m.expectancyR, dd: m.maxDrawdownPct, ...stats(res.trades), years };
}
const out: Record<string, unknown> = { strategy: NAME, end: values.end, split: "2025-01-01" };
for (const t of TRAILS) out[String(t)] = { is: run(t, 0, SPLIT), oos: run(t, SPLIT, END) };
writeFileSync(values.out, JSON.stringify(out, null, 1));
const f = (x: number, d = 2) => Number.isFinite(x) ? x.toFixed(d) : String(x);
for (const t of TRAILS) for (const h of ["is", "oos"] as const) {
  const r = (out[String(t)] as any)[h];
  console.log(`trail ${t} ${h.padEnd(3)} n ${r.n} win ${f(r.win * 100, 1)}% PF ${f(r.pf)} E ${f(r.e, 3)}R DD ${f(r.dd * 100, 1)}% avgWin ${f(r.avgWinR)}R capAll ${f(r.captureAll)} capWin ${f(r.captureWin)} giveback(med, MFE>=1R n=${r.nMfe1}) ${f(r.givebackMedian)} | ${Object.entries(r.years).map(([y, v]: any) => `${y} ${v.n}/${f(v.pf)}`).join(" ")}`);
}
