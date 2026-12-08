// A engine/backtest gap (owner 2026-12-08): why did the R2b reference engine make fewer entries (367) than the
// baseline backtest has trades (408)? For every backtest trade the real Engine runs over the same window as
// in r2b.mts (same candles, funding, clock, reads at +1/+61/+121 s, all reads final), and the result on the
// trade's signal candle (= backtest entry candle - 1 interval) is classified from the engine's own records.
// Each trade is also run with test/helpers.ts primed() (first read is the confirming one, i.e. the old
// decide-on-first-read timing): if both runs give the same class, the gap is not caused by the final-candle rule.
// Usage: npx tsx research/final_candle/agap.mts --data DIR --out FILE [--bot A]
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runBacktest, type BacktestTrade } from "../../src/backtest/engine.js";
import type { Candle } from "../../src/core/types.js";
import { MemoryRepo } from "../../src/db/repo.js";
import { Engine, type EngineConfig } from "../../src/engine/engine.js";
import { STRATEGY_WINDOW } from "../../src/strategy/types.js";
import { FakeExchange, primed } from "../../test/helpers.ts";
import { loadRun, RUNS } from "./common.mts";

const { values } = parseArgs({ options: { data: { type: "string" }, out: { type: "string" }, bot: { type: "string" }, "fill-as-backtest": { type: "boolean" } } });
if (!values.data || !values.out) throw new Error("usage: --data DIR --out FILE [--bot A]");
const BOT = values.bot ?? "A";
const IV_MS: Record<string, number> = { "1h": 3_600_000, "4h": 14_400_000 };
const realLog = console.log;
console.log = () => {};

const [, name] = RUNS.find(([b]) => b === BOT)!;
const { entry, interval, data, cfg: bcfg } = await loadRun(values.data, name);
const iv = IV_MS[interval]!;
const base = runBacktest(entry.create(), data, bcfg);

async function runTrade(t: BacktestTrade, prime: boolean) {
  const S = t.symbol, all = data[S]!;
  const ei = all.findIndex((c) => c.openTime === t.entryTime);
  const xi = all.findIndex((c) => c.openTime >= t.exitTime);
  const from = ei - 1, to = Math.min(all.length - 2, (xi < 0 ? all.length - 2 : xi) + 1);
  const candles = all.slice(Math.max(0, from - STRATEGY_WINDOW - 5), to + 2);
  const ex = new FakeExchange();
  ex.candles[S] = candles;
  ex.funding[S] = (bcfg.fundingRates?.[S] ?? []).map((f) => ({ time: f.time, rate: f.rate }));
  ex.balance = { equity: 10_000, available: 10_000 };
  const repo = new MemoryRepo();
  const cfg: EngineConfig = {
    symbols: [S], interval, intervalMs: iv, riskPerTrade: entry.defaultRisk ?? 0.01, maxLeverage: 3, maxOpenPositions: 2,
    dailyLossLimit: 1, maxDrawdown: 1, maxCandleDelayMs: 15 * 60_000, roundTripCostPct: 0.002,
  };
  let n = 0;
  let engine = new Engine({ exchange: ex, repo, strategy: entry.create(), notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => `p${++n}`, sleep: async () => {} });
  if (prime) engine = primed(engine);
  let stopCandle: number | null = null;
  // Whole trade, same loop as r2b.mts: the exchange stop triggers when a closed candle's range crosses it.
  for (let i = from; i <= to; i++) {
    const c = all[i]!;
    const st = ex.stops.find((x) => x.symbol === S), ps = ex.positions[S];
    if (st && ps && (ps.side === "LONG" ? c.low <= st.stopPrice : c.high >= st.stopPrice)) { ex.now = c.closeTime; ex.triggerStop(S, st.stopPrice); stopCandle ??= c.openTime; }
    // --fill-as-backtest: the entry fills at the backtest's entry price (next open + slippage) instead of the
    // signal close, to test whether the remaining exit differences come only from the entry reference price.
    const m = values["fill-as-backtest"] && i === from ? t.entryPrice : c.close;
    for (const s of [1, 61, 121]) { ex.now = c.closeTime + 1 + s * 1000; ex.mark[S] = m; await engine.tick(); }
    if (i > ei + 1 && !ex.positions[S] && !(await repo.getOpenPosition(S))) break;
  }
  const sigOpen = all[from]!.openTime;
  const entryId = `-${sigOpen.toString(36)}-E`;
  const entered = ex.calls.some((x) => x.startsWith("market") && x.includes(" open ") && x.includes(entryId));
  const sig = repo.signals.filter((s) => s.candleOpenTime === sigOpen);
  const events = repo.events.filter((e) => !e.kind.startsWith("CANDLE_")).map((e) => `${e.kind}: ${e.message}`);
  let cls: string;
  if (entered) cls = "ENTERED";
  else if (!sig.length) cls = "NO_DECISION_ROW";
  else {
    const s = sig.at(-1)!;
    if (s.gate === "NO_SIGNAL") {
      const d = s.detail ?? "";
      cls = /funding[^)]*BLOCKED|crowded/.test(d) ? "NO_SIGNAL_FUNDING_CROWDED" : /atr [^(]*\(BLOCKED/.test(d) ? "NO_SIGNAL_ATR" : /weak break/.test(d) ? "NO_SIGNAL_WEAK_BREAK" : /funding n\/a/.test(d) ? "NO_SIGNAL_FUNDING_NA" : "NO_SIGNAL_OTHER";
    } else cls = `GATE_${s.gate ?? (s.accepted ? "ACCEPTED_NOT_FILLED" : "NULL")}`;
  }
  // Trade parity: side, initial stop, exit candle and exit kind of the engine's position vs the backtest trade.
  const pos = repo.positions.find((q) => q.entryCandleOpenTime === t.entryTime || q.entryCandleOpenTime === sigOpen) ?? repo.positions[0];
  let parity: string[] = [];
  if (entered && pos) {
    if (pos.side !== t.side) parity.push("SIDE");
    if (Math.abs(pos.initialStop - t.initialStop) > 1e-6 * t.initialStop) parity.push(`INITIAL_STOP ${pos.initialStop} vs ${t.initialStop}`);
    // Every engine close is booked as EXCHANGE_CLOSE (market close, then reconcile); the kind comes from what
    // happened: the exchange stop triggered (candle of the crossing) or a STRATEGY_EXIT event (decided on a
    // close, executed in the next candle = the backtest's exit candle).
    const sx = repo.events.find((e) => e.kind === "STRATEGY_EXIT");
    if (pos.exitTime === null) parity.push(`ENGINE_NOT_CLOSED (backtest ${t.exitReason} ${new Date(t.exitTime).toISOString()})`);
    else {
      const engStop = stopCandle !== null && (!sx || sx.createdAt > stopCandle + iv);
      const exitCandle = engStop ? stopCandle! : Math.floor(sx!.createdAt / iv) * iv;
      const btStop = t.exitReason === "STOP";
      if (engStop !== btStop) parity.push(`EXIT_KIND engine ${pos.exitReason} vs backtest ${t.exitReason}`);
      if (exitCandle !== t.exitTime) parity.push(`EXIT_CANDLE engine ${new Date(exitCandle).toISOString()} vs backtest ${new Date(t.exitTime).toISOString()}`);
    }
  }
  return { cls, signal: sig.at(-1) ?? null, events, calls: ex.calls, parity, engineExitReason: stopCandle !== null ? "STOP" : repo.events.some((e) => e.kind === "STRATEGY_EXIT") ? "SIGNAL" : null };
}

const rows: unknown[] = [];
const count: Record<string, Record<string, number>> = { reference: {}, primed: {} };
let sameClass = 0, parityOk = 0, sameParity = 0;
const parityCount: Record<string, number> = {};
const parityRows: unknown[] = [];
for (const t of base.trades) {
  const r = await runTrade(t, false), p = await runTrade(t, true);
  count.reference![r.cls] = (count.reference![r.cls] ?? 0) + 1;
  count.primed![p.cls] = (count.primed![p.cls] ?? 0) + 1;
  if (r.cls === p.cls) sameClass++;
  if (r.parity.length === 0 && r.cls === "ENTERED") parityOk++;
  for (const x of r.parity) { const k = x.split(" ")[0]!; parityCount[k] = (parityCount[k] ?? 0) + 1; }
  if (r.parity.length && parityRows.length < 40) parityRows.push({ symbol: t.symbol, entry: new Date(t.entryTime).toISOString(), side: t.side, btExit: t.exitReason, engineExit: r.engineExitReason, issues: r.parity, primedIssues: p.parity });
  if (JSON.stringify(r.parity) === JSON.stringify(p.parity)) sameParity++;
  if (r.cls !== "ENTERED" || p.cls !== "ENTERED") {
    rows.push({ symbol: t.symbol, side: t.side, signalCandle: new Date(t.entryTime - iv).toISOString(), btEntryPrice: t.entryPrice, btStop: t.initialStop,
      reference: r.cls, primed: p.cls, detail: r.signal?.detail ?? null, gateDetail: r.signal ? [r.signal.side, r.signal.accepted, r.signal.gate] : null, events: r.events.slice(0, 6) });
  }
}
const out = { fillAsBacktest: !!values["fill-as-backtest"], bot: BOT, strategy: name, backtestTrades: base.trades.length, count, sameClassRefVsPrimed: sameClass, tradeParityOk: parityOk, parityIssues: parityCount, sameParityRefVsPrimed: sameParity, parityRows, notEntered: rows };
writeFileSync(values.out, JSON.stringify(out, null, 1));
realLog(JSON.stringify({ count, sameClass, n: base.trades.length, parityOk, parityCount, sameParity }));
