// Paper-vs-backtest report for every engine database named in REPORT_DB_<BOT>=<url> env vars
// (docker-compose.vps.yml: the one-shot `report` service, REPORT=1). Prints per engine: equity,
// drawdown, volatility, closed trades, win rate, profit factor, average R, open positions,
// recent errors and the kill switch, next to the backtest expectation, plus deviation flags and
// whether a 30-trade post-mortem is due.
import pg from "pg";
import { CLOSED_EFFECTIVE_SQL, CORRECTIONS_SQL } from "../db/corrections.js";
import { deviations, EXPECTATIONS, paperStats, POST_MORTEM_EVERY, splitPending, walletCheck, type PaperStats } from "../report/paperStats.js";
import { decisionCoverage, distinctReasons, IN_POSITION, tagCounts } from "../report/decisions.js";
import { INTERVAL_MS } from "../config.js";
import { getStrategy } from "../strategy/registry.js";
import { briefLines, type LatestDecision, type LiqSum } from "../report/brief.js";
import { BinanceFutures } from "../exchange/binanceFutures.js";
import { p3Report, pgP3Store } from "../report/p3Report.js";
import { incomeCoverage, reconLines, type AssetRecon, type IncomeCoverage, type WalletRecon } from "../report/walletRecon.js";
import type { IncomeRow } from "../exchange/types.js";
import { evidenceLines, type TradeEvidence } from "../report/tradeEvidence.js";
import { backupHealthLines, readBackupRuns } from "../report/backupHealth.js";

/** Trades closed after the evidence release are printed with their raw exchange fills and funding (owner, 2026-12-02). */
const EVIDENCE_SINCE = Date.UTC(2026, 11, 2, 22, 0);

const pct = (x: number | null, d = 1) => (x === null ? "n/a" : `${(x * 100).toFixed(d)}%`);
const num = (x: number | null, d = 2) => (x === null ? "n/a" : Number.isFinite(x) ? x.toFixed(d) : "inf");

const dbs = Object.entries(process.env)
  .filter(([k, v]) => k.startsWith("REPORT_DB_") && v)
  .map(([k, v]) => ({ bot: k.slice("REPORT_DB_".length), url: v! }))
  .sort((a, b) => a.bot.localeCompare(b.bot));
if (!dbs.length) throw new Error("set REPORT_DB_<BOT>=<postgres url> for each engine database");

let total = { start: 0, end: 0 };
const latest: LatestDecision[] = [];
for (const { bot, url } of dbs) {
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  pool.on("error", () => {});
  try {
    // Statistics use the audited corrected PnL where one exists; the booked rows stay as they were.
    const closedRows = (await pool.query(`${CLOSED_EFFECTIVE_SQL} ORDER BY p.exit_time`)).rows
      .map((r) => ({ ...r, realized_pnl: r.effective_pnl, fees: r.effective_fees }));
    const corrections = (await pool.query(CORRECTIONS_SQL)).rows;
    // A stale correction is never applied silently: the statistics use the booked number and say so.
    const stale = closedRows.filter((r) => r.correction_stale === true);
    if (stale.length) console.log(`CHECK: ${stale.length} PnL correction(s) STALE (booked row or correction record changed after it was written): ${stale.map((r) => String(r.id).slice(0, 8)).join(", ")}; the statistics below use the BOOKED number for them until the owner decides`);
    // A closed trade whose PnL is still pending (fills not attributable yet) is not a zero: it is left out
    // of the statistics and counted on its own (review 9d53654).
    const split = splitPending(closedRows.map((r) => ({ realizedPnl: r.realized_pnl === null ? null : Number(r.realized_pnl), riskAmount: Number(r.risk_amount ?? 0), fees: Number(r.fees ?? 0), exitTime: Number(r.exit_time ?? 0) })));
    const pendingPnl = split.pending;
    const trades = split.booked;
    const equity = (await pool.query("SELECT time, equity FROM equity ORDER BY time")).rows.map((r) => ({ time: Number(r.time), equity: Number(r.equity) }));
    const open = (await pool.query("SELECT symbol, side, quantity, entry_price, stop FROM positions WHERE status = 'OPEN' ORDER BY symbol")).rows;
    const errors = (await pool.query("SELECT kind, symbol, message, created_at FROM events WHERE level = 'error' ORDER BY created_at DESC LIMIT 5")).rows;
    const kinds = (await pool.query("SELECT kind, count(*)::int AS n FROM events WHERE created_at > $1 GROUP BY kind ORDER BY n DESC LIMIT 8", [Date.now() - 7 * 86_400_000])).rows;
    const ks = (await pool.query("SELECT value FROM bot_state WHERE key = 'killSwitch'")).rows[0]?.value as { on?: boolean; reason?: string } | undefined;
    const s: PaperStats = paperStats(trades, equity);
    const e = EXPECTATIONS[bot];
    total = { start: total.start + s.startEquity, end: total.end + s.endEquity };

    console.log(`==================== ${bot} (${process.env[`REPORT_MODE_${bot}`] || "mode unknown"}): ${e?.label ?? "unknown engine"} ====================`);
    console.log(`period ${s.days.toFixed(1)} days | equity ${s.startEquity.toFixed(2)} -> ${s.endEquity.toFixed(2)} (${pct(s.returnPct, 2)}) | max DD ${pct(s.maxDrawdown)} (backtest max ${pct(e?.maxDrawdown ?? null)}) | vol ${pct(s.annualVol, 0)} (backtest ${pct(e?.annualVol ?? null, 0)})`);
    if (e?.tradesPer30d !== undefined || s.trades) {
      console.log(`closed trades ${s.trades} (${num(s.tradesPer30d, 1)}/30d, backtest ${num(e?.tradesPer30d ?? null, 1)}) | win ${pct(s.winRate)} (backtest ${pct(e?.winRate ?? null)}) | PF ${num(s.profitFactor)} (backtest ${num(e?.profitFactor ?? null)}) | avg R ${num(s.avgR)} (backtest ${num(e?.avgR ?? null)}) | fees ${s.fees.toFixed(2)}${pendingPnl ? ` | PnL pending: ${pendingPnl} closed trade(s) not in these numbers` : ""}`);
    }
    else if (pendingPnl) console.log(`PnL pending: ${pendingPnl} closed trade(s), not in the statistics`);
    console.log(`open positions: ${open.length ? open.map((p) => `${p.symbol} ${p.side} ${Number(p.quantity)} @ ${Number(p.entry_price)} stop ${Number(p.stop)}`).join(" | ") : bot === "GLS" ? "kept on the exchange only (weight engine; see the paper account)" : "none"}`);
    const w = walletCheck(trades, equity, open.length, pendingPnl);
    if (w) {
      const body = `wallet change ${w.walletChange.toFixed(2)} vs booked net ${w.bookedNet.toFixed(2)} (difference ${w.diff.toFixed(2)})`;
      console.log(`accounting (equity snapshots; not proof on its own if money moved in or out): ${body}${w.comparable ? (Math.abs(w.diff) < 0.5 ? " | matches" : " | CHECK: does not match") : ` | not comparable now (${w.why})`}`);
    }
    // Exchange ledger reconciliation (engine WALLET_RECON event, Binance income history): every wallet
    // movement by category, and the booked trades against the exchange's trade income.
    const reconEv = (await pool.query("SELECT data FROM events WHERE kind = 'WALLET_RECON' ORDER BY created_at DESC LIMIT 1")).rows[0]?.data as
      (WalletRecon & { assetRecons?: AssetRecon[]; openPositions: number; heldAtStart: boolean; incomeRows?: IncomeRow[]; incomeRowsTruncated?: boolean }) | undefined;
    if (reconEv) {
      const inWindow = closedRows.filter((r) => Number(r.exit_time) >= reconEv.since && Number(r.exit_time) <= reconEv.until);
      const pendingIn = inWindow.filter((r) => r.realized_pnl === null).length;
      const why = reconEv.heldAtStart ? "a position was open at the starting snapshot" : reconEv.openPositions ? `${reconEv.openPositions} position(s) open at the reconciliation` : pendingIn ? `${pendingIn} trade(s) pending` : null;
      // The latest exchange evidence (fills with trade ids, funding tranIds) of each trade in the window.
      const ids = inWindow.map((r) => String(r.id));
      const evRows = ids.length ? (await pool.query(
        `SELECT DISTINCT ON (data->>'position') data FROM events
          WHERE kind IN ('PNL_FILLS','PNL_AUDIT','PNL_AMBIGUOUS') AND data->>'position' = ANY($1) AND jsonb_typeof(data->'fills') = 'array'
          ORDER BY data->>'position', created_at DESC`, [ids])).rows.map((r) => r.data as TradeEvidence) : [];
      let coverage: IncomeCoverage | null = null;
      if (reconEv.incomeRows) {
        const fills = evRows.flatMap((e) => e.fills.map((f) => ({ position: e.position, tradeId: f.tradeId, commission: f.commission, commissionAsset: f.commissionAsset, commissionAmount: f.commissionAmount, realizedPnl: f.realizedPnl })));
        const funding = evRows.flatMap((e) => (e.fundingRows ?? []).map((x) => ({ position: e.position, id: x.id, amount: x.amount })));
        coverage = incomeCoverage(reconEv.incomeRows, fills, funding);
        for (const id of ids) if (!evRows.some((e) => e.position === id)) coverage.missing.push(`no fill evidence for trade ${id.slice(0, 8)}`);
      }
      for (const l of reconLines(reconEv, { bookedNet: inWindow.reduce((a, r) => a + Number(r.realized_pnl ?? 0), 0), notComparable: why, coverage, truncated: reconEv.incomeRowsTruncated === true, assetRecons: reconEv.assetRecons})) console.log(l);
    } else console.log("wallet reconciliation: no exchange income history (paper account, or not run yet)");
    for (const c of corrections) {
      console.log(`PnL correction ${String(c.position_id).slice(0, 8)} ${c.symbol ?? ""}: booked ${Number(c.old_pnl).toFixed(4)} -> ${Number(c.new_pnl).toFixed(4)} (${Number(c.delta) >= 0 ? "+" : ""}${Number(c.delta).toFixed(4)}) | ${c.calc_version} | ${new Date(Number(c.created_at)).toISOString()} | ${c.approved_by} | source ${c.source_hash ? String(c.source_hash).slice(0, 12) : "none"} ${c.valid ? "(booked row kept; statistics use the corrected number)" : "| CHECK: STALE, the booked row or the record changed after the correction; NOT applied, statistics use the booked number"}`);
    }
    // Raw exchange evidence of every trade closed since the evidence release (the first new stop close).
    const evid = (await pool.query(
      `SELECT DISTINCT ON (e.data->>'position') e.data, p.exit_reason FROM events e JOIN positions p ON p.id = e.data->>'position'
        WHERE e.kind IN ('PNL_FILLS','PNL_AMBIGUOUS') AND p.status = 'CLOSED' AND p.exit_time >= $1
        ORDER BY e.data->>'position', e.created_at DESC`, [EVIDENCE_SINCE])).rows;
    for (const r of evid) for (const l of evidenceLines(r.data as TradeEvidence, r.exit_reason)) console.log(l);
    const noEvid = closedRows.filter((r) => Number(r.exit_time) >= EVIDENCE_SINCE && !evid.some((x) => (x.data as TradeEvidence).position === r.id));
    for (const r of noEvid) console.log(`trade ${String(r.id).slice(0, 8)} ${r.symbol} closed ${new Date(Number(r.exit_time)).toISOString()}: no fill evidence recorded yet (PnL ${r.realized_pnl ?? "pending"})`);
    console.log(`kill switch: ${ks?.on ? `ON (${ks.reason})` : "off"}`);
    console.log(`events last 7 days: ${kinds.map((k) => `${k.kind} ${k.n}`).join(", ") || "none"}`);
    for (const r of errors) console.log(`  error ${new Date(Number(r.created_at)).toISOString()} ${r.kind} ${r.symbol ?? ""} ${r.message}`);
    const flags = deviations(s, e);
    console.log(flags.length ? `CHECK: ${flags.join("; ")}` : "no deviation from the backtest beyond the thresholds");
    // Decision log: distinct reasons why no order was placed (all candles in this database).
    const sig = (await pool.query("SELECT symbol, gate, detail, candle_open_time FROM signals WHERE accepted = false AND gate IS DISTINCT FROM '" + IN_POSITION + "' ORDER BY candle_open_time")).rows
      .map((r) => ({ symbol: String(r.symbol), gate: r.gate as string | null, detail: String(r.detail), candleOpenTime: Number(r.candle_open_time) }));
    const groups = distinctReasons(sig);
    const t = (ms: number) => new Date(ms).toISOString().slice(5, 16).replace("T", " ");
    const taken = Number((await pool.query("SELECT count(*)::int AS n FROM signals WHERE accepted = true")).rows[0]?.n ?? 0);
    const tags = Object.entries(tagCounts(sig)).map(([k, v]) => `${k} ${v}`).join(", ");
    console.log(`decisions without an order: ${sig.length} candles, ${groups.length} distinct reasons | taken ${taken} | ${tags}`);
    for (const g of groups) console.log(`  DECISION ${g.symbol} ${g.gate} x${g.count} [${t(g.firstCandle)} .. ${t(g.lastCandle)}] | ${g.example}`);
    // Decision-log coverage: one signals row per symbol per closed candle, no candle skipped.
    // Decision-log coverage against the engine's own candle calendar (REPORT_STRATEGY_<BOT> gives the
    // interval, REPORT_SYMBOLS the symbols, the first equity row the engine start).
    const stratName = process.env[`REPORT_STRATEGY_${bot}`];
    const symbols = (process.env.REPORT_SYMBOLS ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    const intervalMs = stratName ? INTERVAL_MS[getStrategy(stratName).interval] : undefined;
    // Decision rows are stored since the 2026-11-19 13:39 UTC release (6e5117e); candles closed before that
    // have no row by design, so the check starts at the later of the engine start and that release.
    const DECISION_LOG_SINCE = Date.UTC(2026, 10, 19, 13, 39);
    const start = equity[0] ? Math.max(equity[0].time, DECISION_LOG_SINCE) : undefined;
    if (!intervalMs || !symbols.length || start === undefined) {
      console.log(`decision log: CHECK NOT RUN (${!intervalMs ? `REPORT_STRATEGY_${bot} missing or unknown` : !symbols.length ? "REPORT_SYMBOLS missing" : "no equity row yet"})`);
    } else {
      const rows = (await pool.query("SELECT symbol, candle_open_time, gate FROM signals WHERE candle_open_time >= $1", [start - intervalMs])).rows
        .map((r) => ({ symbol: String(r.symbol), candleOpenTime: Number(r.candle_open_time), gate: r.gate as string | null }));
      const holds = (await pool.query("SELECT symbol, entry_time, exit_time FROM positions")).rows
        .map((r) => ({ symbol: String(r.symbol), entryTime: Number(r.entry_time), exitTime: r.exit_time === null ? null : Number(r.exit_time) }));
      // Engines record IN_POSITION since the 2026-12-01 22:07 UTC release (9430ac2): infer from positions only before it.
      const IN_POSITION_SINCE = Date.UTC(2026, 11, 1, 22, 8);
      for (const c of decisionCoverage({ symbols, intervalMs, start, now: Date.now(), rows, holds, inferBefore: IN_POSITION_SINCE })) {
        const gaps = c.gaps.map(([a, b]) => (a === b ? t(a) : `${t(a)}..${t(b)}`));
        const skipped = [c.inPosition ? `${c.inPosition} recorded IN_POSITION` : "", c.inPositionInferred ? `${c.inPositionInferred} inferred from the positions table` : ""].filter(Boolean).join(", ");
        console.log(`decision log ${c.symbol}: ${c.present}/${c.expected} closed ${c.intervalMs / 3_600_000}h candles with a decision row since ${t(start)}${skipped ? ` (+ not evaluated for entry, position open: ${skipped})` : ""}${gaps.length ? ` | MISSING ${gaps.length} range(s): ${gaps.slice(-5).join(", ")}` : " | none missing"}`);
        // MISSING = no decision row: the candle was not evaluated OR the row could not be written. Error
        // events around each gap help tell the two apart (none -> look at the engine log for the tick).
        for (const [a, b] of c.gaps.slice(-5)) {
          const ev = (await pool.query("SELECT kind, count(*)::int AS n FROM events WHERE level = 'error' AND (symbol = $1 OR symbol IS NULL) AND created_at >= $2 AND created_at < $3 GROUP BY kind ORDER BY n DESC",
            [c.symbol, a + c.intervalMs, b + 3 * c.intervalMs])).rows;
          console.log(`  MISSING ${c.symbol} ${a === b ? t(a) : `${t(a)}..${t(b)}`}: not evaluated or row not written; error events in the window: ${ev.map((r) => `${r.kind} ${r.n}`).join(", ") || "none (check the engine log for those ticks)"}`);
        }
      }
    }
    const last = (await pool.query("SELECT DISTINCT ON (symbol) symbol, detail, candle_open_time FROM signals WHERE gate = 'NO_SIGNAL' ORDER BY symbol, candle_open_time DESC")).rows;
    for (const r of last) latest.push({ bot, symbol: String(r.symbol), candleOpenTime: Number(r.candle_open_time), detail: String(r.detail) });
    if (s.trades >= POST_MORTEM_EVERY) console.log(`POST-MORTEM: ${s.trades} closed trades (one every ${POST_MORTEM_EVERY}); compare with the backtest before changing anything, one versioned change at a time`);
  } catch (e) {
    // One unreachable database must not hide the other engines' reports.
    console.log(`==================== ${bot}: report failed: ${e instanceof Error ? e.message : String(e)} ====================`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
if (dbs.length > 1 && total.start > 0) {
  const modes = [...new Set(dbs.map(({ bot }) => process.env[`REPORT_MODE_${bot}`] || "mode unknown"))].sort();
  console.log(`==================== sum of ${dbs.length} engine accounts (${modes.length > 1 ? `${modes.join(" and ")} mixed: read each engine's own return` : `all ${modes[0]}`}) ====================`);
  console.log(`equity ${total.start.toFixed(2)} -> ${total.end.toFixed(2)} (${pct(total.end / total.start - 1, 2)})`);
}
// Market brief: next trigger per engine/symbol + 24 h liquidations (REPORT_LIQ_DB = collector database).
let liq: LiqSum[] = [];
if (process.env.REPORT_LIQ_DB) {
  const lp = new pg.Pool({ connectionString: process.env.REPORT_LIQ_DB, max: 1 });
  lp.on("error", () => {});
  try {
    liq = (await lp.query("SELECT symbol, side, sum(notional)::float8 AS notional, count(*)::int AS n FROM liquidations WHERE trade_time > $1 GROUP BY symbol, side", [Date.now() - 86_400_000])).rows
      .map((r) => ({ symbol: String(r.symbol), side: String(r.side), notional: Number(r.notional), count: Number(r.n) }));
  } catch (e) {
    console.log(`liquidations query failed: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    await lp.end();
  }
}
// Database backup health (backup_runs in REPORT_LIQ_DB = the main database the backup service writes to).
console.log("==================== database backup ====================");
if (process.env.REPORT_LIQ_DB) {
  const bp = new pg.Pool({ connectionString: process.env.REPORT_LIQ_DB, max: 1 });
  bp.on("error", () => {});
  try {
    for (const line of backupHealthLines(await readBackupRuns(bp), new Date())) console.log(line);
  } catch (e) {
    console.log(`backup: CHECK: status query failed: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    await bp.end();
  }
} else console.log("backup: CHECK NOT RUN (REPORT_LIQ_DB missing)");
console.log("==================== market brief (report only, no trading effect) ====================");
for (const line of briefLines(latest, liq, Date.now())) console.log(line);

// P3 forward tracker (report only, public market data; the first basket is persisted in REPORT_LIQ_DB).
console.log("==================== P3 fonlama sıralaması ileri takip (rapor, işlem yok) ====================");
{
  const sp = process.env.REPORT_LIQ_DB ? new pg.Pool({ connectionString: process.env.REPORT_LIQ_DB, max: 1 }) : undefined;
  sp?.on("error", () => {});
  try {
    const md = new BinanceFutures({ apiKey: "", apiSecret: "", baseUrl: "https://fapi.binance.com", stopOrderApi: "legacy" });
    await p3Report(md, sp ? pgP3Store(sp) : undefined, Date.now(), (line) => console.log(line));
  } catch (e) {
    // Report-only section: print the failure, keep the run's exit status for the trading sections.
    console.log(`P3 takip başarısız: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    await sp?.end();
  }
}
