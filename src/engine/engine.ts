// Live engine. One tick per minute:
//   1. reconcile every symbol (the exchange is the source of truth),
//   2. when a new candle has closed: trail the stop of an open position, or evaluate an entry.
// The same Strategy object is used by the backtester, and both give it the last
// STRATEGY_WINDOW closed candles.
import type { Candle, OpenPositionView, Side, Signal } from "../core/types.js";
import type { CandleConfirmationRow, PositionRow, Repo } from "../db/repo.js";
import { createHash } from "node:crypto";
import { CONFIRM_METHOD, confirmStep, validAuditStats, validConfirmState, type AuditStats, type ConfirmState } from "./candleConfirm.js";
import { closingSide, openingSide, type AccountBalance, type Exchange, type ExchangePosition, type Fill, type OrderRecord, type StopOrder, type StopRecord } from "../exchange/types.js";
import { evaluateGates } from "../risk/gates.js";
import { sizePosition } from "../risk/sizing.js";
import { floorToStep } from "../risk/precision.js";
import { STRATEGY_WINDOW, type Strategy } from "../strategy/types.js";
import { attachFunding } from "../data/funding.js";
import { ASSET_TOLERANCE, reconcileAssets, reconcileWallet, type BalanceSnapshot } from "../report/walletRecon.js";
import { evidenceChecks, type TradeEvidence } from "../report/tradeEvidence.js";
import { APPROVED_PNL_CORRECTIONS, CORRECTION_TOLERANCE, PNL_CALC_VERSION, type ApprovedCorrection } from "./pnlCorrections.js";
import { entryClientIds, FILL_SKEW_MS, nextPosition, positionIds, positionPnl, verifiedEntryQty, type PositionPnl } from "./pnl.js";
import type { Notifier } from "../notify/notifier.js";

export interface EngineConfig {
  symbols: string[];
  interval: string;          // Binance interval, e.g. "4h"
  intervalMs: number;
  riskPerTrade: number;
  maxLeverage: number;
  maxOpenPositions: number;
  dailyLossLimit: number;
  maxDrawdown: number;
  /** A closed candle older than this (after its close) is considered stale. */
  maxCandleDelayMs: number;
  /** Expected fees + slippage for entry and exit, as a fraction of price. Counted as risk when sizing. */
  roundTripCostPct: number;
  /**
   * Expected slippage per fill (fraction of price), the same value the backtest models. The entry is
   * sized at the expected fill price (signal close +/- slippage), as the backtest sizes at its fill.
   * Default 0.
   */
  slippage?: number;
}

export interface EngineDeps {
  exchange: Exchange;
  repo: Repo;
  strategy: Strategy;
  notifier: Notifier;
  cfg: EngineConfig;
  now?: () => number;
  newId?: () => string;
  /**
   * Client-id prefix of this engine's orders (default "te-"). Engines that could share a Binance
   * account use distinct prefixes (src/cli/engine.ts: "t<BOT_NAME>-") so none adopts or cancels
   * another engine's stops.
   */
  clientPrefix?: string;
  /** Owner-approved PnL corrections (default: pnlCorrections.ts; tests pass their own). */
  approvedCorrections?: ApprovedCorrection[];
  /** Short waits while re-checking a fresh fill (tests pass an instant one). */
  sleep?: (ms: number) => Promise<void>;
  /**
   * Upper bound for any single database call made by the engine (default 5 s). A stalled
   * PostgreSQL connection then fails fast instead of delaying protection or an emergency close.
   */
  dbTimeoutMs?: number;
}

/**
 * What one tick achieved. `completed` = the tick ran to the end (process liveness). `ready` = it is
 * safe to keep trading (healthy or degraded). Status, worst first:
 * - execution_unsafe: exposure without verified protection or ownership, a halt, a failed close;
 * - database_unavailable: a database call failed or timed out (protection continued exchange-side);
 * - exchange_unavailable: an exchange call failed and left work undone;
 * - degraded: a minor problem that does not threaten open positions;
 * - healthy.
 */
export type TickStatus = "healthy" | "degraded" | "execution_unsafe" | "exchange_unavailable" | "database_unavailable";
export interface TickResult { status: TickStatus; ready: boolean; completed: true; healthy: boolean; problems: string[] }

export interface KillSwitch { on: boolean; reason: string; at: number; source?: "engine" | "manual" }
interface DayStart { day: string; equity: number }

/**
 * Written BEFORE the entry order is sent. If the process dies between the fill and the
 * database insert, reconcile() finds this record, adopts the live position and protects it.
 */
export interface PendingEntry {
  side: Side;
  clientOrderId: string;
  candleOpenTime: number;
  /** Close-to-stop distance of the signal; used only for pending entries saved before `stop` existed. */
  stopDistance: number;
  /** The strategy's stop price. Kept as is, exactly as the backtest keeps it (parity, 2026-11-30). */
  stop?: number;
  /** Risk (USDT) the order was sized for: quantity x |expected fill - stop|. */
  plannedRisk?: number;
  leverage: number;
  startedAt: number;
  reason: string;
}

const CLIENT_PREFIX = "te-";
/** How long a pending entry may be adopted after it was sent. */
const PENDING_ENTRY_TTL_MS = 60 * 60_000;
/** How long to wait for exit fills to appear after a position disappears from the exchange. */
const EXIT_FILLS_GRACE_MS = 10 * 60_000;
/** A stop-breach sighting older than this is stale (engine or API was down) and starts a new count. */
const BREACH_MAX_AGE_MS = 5 * 60_000;
/** Bounded recovery: stop placements per protection attempt, market-close attempts per emergency close. */
const MAX_STOP_ATTEMPTS = 2;
const MAX_CLOSE_ATTEMPTS = 2;
/** A fill may carry up to this multiple of the planned risk (fees/rounding) before it is reduced. */
const RISK_TOLERANCE = 1.25;

/**
 * A position-level action that must finish even if it spans ticks (review f37a80f P1 #1/#2): a strategy
 * exit whose market close only partly filled, or a risk reduction that did not reach the planned risk.
 * Stored in bot_state under `obligation:<symbol>`; serviced after reconcile on every tick; while it is
 * open the symbol reports an issue (no new entries anywhere, tick degraded).
 */
export type Obligation =
  | { positionId: string; kind: "EXIT"; reason: string; since: number }
  | { positionId: string; kind: "REDUCE"; plannedRisk: number; since: number };
const obligationKey = (symbol: string) => `obligation:${symbol}`;
/** Short deterministic tag of a quantity for client ids (base36 of 1e-8 units, at most 9 chars). */
const qtyTag = (q: number) => Math.round(q * 1e8).toString(36).slice(-9);
/** The same alert is re-sent at most this often while a problem persists. */
const ALERT_REPEAT_MS = 10 * 60_000;

/** Deterministic Binance client id (max 36 chars, [A-Za-z0-9._:/-]). Times are base36 to stay short. */
export function clientId(symbol: string, candleOpenTime: number, suffix: string, prefix = CLIENT_PREFIX): string {
  const id = `${prefix}${symbol}-${candleOpenTime.toString(36)}-${suffix}`;
  if (id.length > 36) throw new Error(`client id too long: ${id}`);
  return id;
}

/**
 * Per-engine prefix "t<tag>-" for a 1-2 character alphanumeric bot tag, else the legacy "te-".
 * "e" is refused: its prefix would be the legacy one, shared with every untagged engine.
 */
export function clientPrefixFor(botName: string | undefined): string {
  if (botName === "e") throw new Error('BOT_NAME "e" would reuse the legacy client-id prefix "te-"; choose another');
  return botName && /^[A-Za-z0-9]{1,2}$/.test(botName) ? `t${botName}-` : CLIENT_PREFIX;
}

/** Longest client id this engine can build for `symbol` (emergency close: X/Y + base36 ms time). */
export function longestClientId(symbol: string, prefix: string): number {
  const far = Date.UTC(2099, 0, 1);
  return `${prefix}${symbol}-${far.toString(36)}-X${far.toString(36)}`.length; // same layout as clientId()
}

/** Binance -2021 / paper: a stop that would trigger immediately, i.e. price is already through it. */
const wouldTriggerNow = (e: unknown) => /-2021|immediately trigger/i.test(errMsg(e));

export class Engine {
  private readonly now: () => number;
  private readonly newId: () => string;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly prefix: string;
  /**
   * Orders this engine manages: its own prefix, plus legacy "te-" ids (orders placed before
   * per-engine prefixes existed). Legacy ids are only ever touched where they cannot belong to
   * another engine: on a symbol the exchange shows FLAT (any reduce-only stop there is stale and
   * would wrongly close the next position), or for a position this engine holds an OPEN row for
   * (one-way mode: one position per symbol per account). An exchange position without our row is
   * an unknown position: the kill switch trips and no stop is touched.
   */
  private readonly isOurs = (id: string) => id.startsWith(this.prefix) || id.startsWith(CLIENT_PREFIX);
  private cid(symbol: string, t: number, suffix: string) { return clientId(symbol, t, suffix, this.prefix); }
  /**
   * Execution problems found in the current tick, by symbol (reconcile failed, a fill or a stop
   * not recorded, a position not protected). While any is present no new entry is opened.
   */
  private issues = new Map<string, string>();
  /** Protection and the emergency close both failed and the kill switch could not be stored. */
  private halt: string | null = null;
  private lastAlert = new Map<string, number>();
  /** Symbols with exposure whose protection or ownership could not be verified this tick. */
  private unsafe = new Set<string>();
  /** A database / exchange call failed (or timed out) during this tick. */
  private dbFailed = false;
  private exFailed = false;
  /** Tick counter: a late failure of a call started in an earlier tick must not mark this one. */
  private gen = 0;
  private reconcileFailed = 0;
  /**
   * Last verified state of this engine's open positions (from the database), so an existing
   * position can stay protected while PostgreSQL is unavailable. Lives only as long as the
   * process: after a restart without the database, ownership is unknown and nothing is touched.
   */
  private known = new Map<string, PositionRow>();
  private readonly d: EngineDeps;
  constructor(deps: EngineDeps) {
    const d = deps;
    const dbMs = deps.dbTimeoutMs ?? 5_000;
    // Every repo call is bounded and every failure recorded; methods are looked up per call so a
    // repo patched after construction (tests) is still used.
    const repo = new Proxy(deps.repo, {
      get: (target, prop, recv) => {
        const v = Reflect.get(target, prop, recv);
        if (typeof v !== "function") return v;
        return (...args: unknown[]) => {
          const gen = this.gen;
          const p = Promise.resolve().then(() => (v as (...a: unknown[]) => unknown).apply(target, args));
          let timer: ReturnType<typeof setTimeout> | undefined;
          const timeout = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error(`database call ${String(prop)} timed out after ${dbMs} ms`)), dbMs); });
          return Promise.race([p, timeout]).catch((e) => { if (gen === this.gen) this.dbFailed = true; throw e; }).finally(() => clearTimeout(timer));
        };
      },
    });
    const exchange = new Proxy(deps.exchange, {
      get: (target, prop, recv) => {
        const v = Reflect.get(target, prop, recv);
        if (typeof v !== "function") return v;
        // Funding reads are informational (their failure is handled and flagged where used).
        const informational = prop === "getFundingHistory" || prop === "getFundingFees" || prop === "getIncome";
        return (...args: unknown[]) => {
          const gen = this.gen;
          return Promise.resolve().then(() => (v as (...a: unknown[]) => unknown).apply(target, args))
            .catch((e) => { if (!informational && gen === this.gen) this.exFailed = true; throw e; });
        };
      },
    });
    this.d = { ...deps, repo, exchange };
    this.now = d.now ?? Date.now;
    this.newId = d.newId ?? (() => crypto.randomUUID());
    this.sleep = d.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.prefix = d.clientPrefix ?? CLIENT_PREFIX;
  }

  // ---------- public ----------

  async tick(): Promise<TickResult> {
    this.issues = new Map();
    this.unsafe = new Set();
    this.gen++;
    this.dbFailed = false;
    this.exFailed = false;
    this.reconcileFailed = 0;
    if (this.halt) {
      // The kill switch could not be stored earlier: try again; once stored, it governs.
      try {
        await this.tripKillSwitch(this.halt);
        this.halt = null;
      } catch (e) {
        console.error(JSON.stringify({ level: "fatal", msg: "kill switch still not stored", reason: this.halt, error: errMsg(e) }));
      }
    }
    let balance: AccountBalance | null = null;
    const balanceAt = this.now();
    try {
      balance = await this.d.exchange.getBalance();
      await this.trackEquity(balance);
    } catch (e) {
      await this.event("error", "BALANCE_ERROR", null, errMsg(e));
    }
    // 1) Reconcile every symbol first, even without a balance: protecting positions comes first,
    //    and an entry on one symbol must not happen while another symbol's state is unknown.
    const failed = new Set<string>();
    for (const symbol of this.d.cfg.symbols) {
      try {
        const issue = await this.reconcile(symbol);
        if (issue) this.issues.set(symbol, issue);
        else {
          const ob = await this.serviceObligation(symbol);
          // While an exit/reduction sent an order this tick, the row quantity may lag the exchange until
          // the next reconcile: skip this tick's candle work for the symbol (no second order at a stale
          // size). The candle is not marked processed; the stop keeps protecting.
          if (ob.issue) this.issues.set(symbol, ob.issue);
          if (ob.skipCandle) failed.add(symbol);
        }
      } catch (e) {
        failed.add(symbol);
        this.reconcileFailed++;
        this.issues.set(symbol, `reconcile failed: ${errMsg(e)}`);
        await this.event("error", "SYMBOL_ERROR", symbol, errMsg(e));
      }
    }
    try { await this.bookPendingPnl(); } catch (e) { await this.event("warn", "PNL_SWEEP_FAILED", null, errMsg(e)); }
    if (!balance) return this.tickResult(false);
    // 2) Candle work (exits, trailing stops, entries). Entries are gated on this.issues.
    for (const symbol of this.d.cfg.symbols) {
      if (failed.has(symbol)) continue;
      try {
        await this.onCandle(symbol, balance);
      } catch (e) {
        // Keep a more specific issue (e.g. DB_WRITE_FAILED) if one was recorded on the way.
        if (!this.issues.has(symbol)) this.issues.set(symbol, `candle handling failed: ${errMsg(e)}`);
        await this.event("error", "SYMBOL_ERROR", symbol, errMsg(e));
      }
    }
    // After the candle work, and only on a clean tick (security review 10cd897): never delays exits or
    // stops, never adds load while the exchange is failing.
    if (!failed.size && !this.exFailed) {
      try { await this.auditPnl(); } catch (e) { await this.event("warn", "PNL_AUDIT_FAILED", null, errMsg(e)); }
      if (!this.exFailed && !this.pnlReadFailed) {
        try { await this.reconcileWallet(balance, balanceAt); } catch (e) { await this.event("warn", "WALLET_RECON_FAILED", null, errMsg(e)); }
      }
    }
    return this.tickResult(true);
  }

  /** Classify the tick (see TickResult). */
  private tickResult(balanceOk: boolean): TickResult {
    const problems: string[] = [];
    if (!balanceOk) problems.push("balance unavailable");
    if (this.halt) problems.push(`halted: ${this.halt}`);
    for (const [symbol, issue] of this.issues) problems.push(`${symbol}: ${issue}`);
    const status: TickStatus = this.halt || this.unsafe.size ? "execution_unsafe"
      : this.dbFailed ? "database_unavailable"
      // The exchange failed AND left essential work undone (no balance, a symbol not reconciled).
      : this.exFailed && (!balanceOk || this.reconcileFailed > 0) ? "exchange_unavailable"
      : problems.length || this.exFailed ? "degraded"
      : "healthy";
    return { status, ready: status === "healthy" || status === "degraded", completed: true, healthy: status === "healthy", problems };
  }

  /** Why new entries are unsafe right now, or null. */
  private executionIssue(): string | null {
    if (this.halt) return `halted: ${this.halt}`;
    for (const [symbol, issue] of this.issues) return `${symbol}: ${issue}`;
    return null;
  }

  async setKillSwitch(on: boolean, reason: string): Promise<void> {
    await this.d.repo.setState<KillSwitch>("killSwitch", { on, reason, at: this.now(), source: "engine" });
    await this.event(on ? "error" : "info", on ? "KILL_SWITCH_ON" : "KILL_SWITCH_OFF", null, reason);
    await this.notify(on ? "error" : "info", `Kill switch ${on ? "ON" : "OFF"}: ${reason}`);
  }

  /** Turn the kill switch on unless it already is (avoids an alert every minute). */
  private async tripKillSwitch(reason: string): Promise<void> {
    const ks = await this.d.repo.getState<KillSwitch>("killSwitch");
    if (ks?.on) return;
    await this.setKillSwitch(true, reason);
  }

  // ---------- reconciliation ----------

  /**
   * Make the database agree with the exchange and make sure every open position has a valid stop.
   * Returns null when the symbol's execution state is consistent, otherwise why it is not.
   */
  async reconcile(symbol: string): Promise<string | null> {
    const ex = this.d.exchange;
    const { repo } = this.d;
    // Exchange first: what is exposed must be known even when the database is not (F03).
    const live = await ex.getPosition(symbol);
    let db: PositionRow | null;
    try {
      db = await repo.getOpenPosition(symbol);
    } catch (e) {
      return this.reconcileWithoutDb(symbol, live, e);
    }
    const pendingKey = `pendingEntry:${symbol}`;

    if (!db && !live) {
      this.known.delete(symbol);
      const pending = await repo.getState<PendingEntry>(pendingKey);
      const fresh = !!pending && this.now() - pending.startedAt <= 10 * 60_000;
      if (pending && !fresh) await repo.setState(pendingKey, null);
      await this.cancelOurStops(symbol, await ex.getOpenStops(symbol));
      // A fresh pending entry with no position means no exposure: the entry is retried with the same
      // client id (idempotent), and a late fill is adopted from the pending record. Not an issue.
      return null;
    }

    if (db && !live) {
      this.known.delete(symbol);
      await this.recordExchangeClose(db);
      return null;
    }

    if (!db && live) {
      const pending = await repo.getState<PendingEntry>(pendingKey);
      if (pending && pending.side === live.side && this.now() - pending.startedAt <= PENDING_ENTRY_TTL_MS) {
        await this.event("warn", "ENTRY_ADOPTED", symbol, `live ${live.side} ${live.quantity} found without a row; adopting pending entry ${pending.clientOrderId}`);
        await this.openPosition(symbol, pending, live.entryPrice, live.quantity);
        await repo.setState(pendingKey, null);
        return null;
      }
      this.unsafe.add(symbol);
      await this.tripKillSwitch(`Unknown ${live.side} position on ${symbol} (qty ${live.quantity}). Not opened by the bot; manual action required.`);
      return `unknown ${live.side} position`;
    }

    // Both exist.
    const pos = db!;
    const lp = live!;
    if (pos.side !== lp.side) {
      this.unsafe.add(symbol);
      await this.tripKillSwitch(`${symbol}: database says ${pos.side}, exchange says ${lp.side}.`);
      return `side mismatch (db ${pos.side}, exchange ${lp.side})`;
    }
    let qtyIssue: string | null = null;
    if (Math.abs(pos.quantity - lp.quantity) > 1e-12) {
      await this.event("warn", "QTY_MISMATCH", symbol, `db ${pos.quantity} vs exchange ${lp.quantity}; adopting exchange quantity`);
      // Protect the real exposure first; recording it must not stand in the way (F03).
      pos.quantity = lp.quantity;
      try {
        await repo.updatePosition(pos.id, { quantity: lp.quantity });
      } catch (e) {
        await this.persistFailure(symbol, `exchange quantity ${lp.quantity} not recorded`, e);
        qtyIssue = `quantity ${lp.quantity} not recorded`;
      }
    }
    this.known.set(symbol, { ...pos });
    // 1) Protection, exchange-side, before anything else that needs the database.
    const protIssue = await this.ensureProtection(pos);
    if (pos.status === "CLOSED") { this.known.delete(symbol); return protIssue; }
    this.known.set(symbol, { ...pos });
    // 2) Backstop. Its bookkeeping lives in the database; if that fails the protection above stands.
    try {
      const r = await this.backstop(pos, lp);
      if (r !== undefined) return r;
    } catch (e) {
      return protIssue ?? qtyIssue ?? `backstop check skipped: ${errMsg(e)}`;
    }
    return protIssue ?? qtyIssue;
  }

  /** Close at market when the mark price stays through the stop (the exchange stop did not fire). undefined = nothing to report. */
  private async backstop(pos: PositionRow, lp: ExchangePosition): Promise<string | null | undefined> {
    const { repo, exchange: ex } = this.d;
    const symbol = pos.symbol;
    // The position is visible again: a stale "waiting for exit fills" marker from a momentary blank
    // read must not shorten the grace period of a later real exit.
    const waitKey = `exitWait:${pos.id}`;
    if ((await repo.getState<number>(waitKey)) != null) await repo.setState(waitKey, null);
    // Backstop for a stop that did not fire (e.g. Binance priceProtect suppresses STOP_MARKET while
    // mark and last price diverge in a crash, or an exchange glitch): if the mark price is through
    // the stop on two consecutive checks (>= one tick apart, so a stop that is filling right now
    // is not raced), close at market.
    const breachKey = `stopBreach:${pos.id}`;
    const breached = lp.markPrice !== undefined && pos.stop > 0 && (pos.side === "LONG" ? lp.markPrice <= pos.stop : lp.markPrice >= pos.stop);
    if (breached) {
      const firstSeen = await repo.getState<number>(breachKey);
      // A sighting older than BREACH_MAX_AGE_MS (engine or API was down in between) does not count.
      if (firstSeen === null || firstSeen === undefined || this.now() - firstSeen > BREACH_MAX_AGE_MS) {
        await repo.setState(breachKey, this.now());
        await this.event("warn", "STOP_BREACHED", symbol, `mark ${lp.markPrice} is through the stop ${pos.stop}; closing at market if it persists`);
      } else if (this.now() > firstSeen) {
        await this.event("error", "STOP_NOT_TRIGGERED", symbol, `mark ${lp.markPrice} still through the stop ${pos.stop}; closing at market`);
        await repo.setState(breachKey, null);
        // The stop may fill right now: re-read, and if the position is gone let the next reconcile book it.
        if (!(await ex.getPosition(symbol))) return null;
        const closed = await this.closeAtMarket(pos, "STOP_NOT_TRIGGERED", { recheckOnFailure: true });
        return closed ? null : "backstop close failed";
      }
    } else if ((await repo.getState<number>(breachKey)) != null) {
      await repo.setState(breachKey, null);
    }
    return undefined;
  }

  /**
   * Make sure one valid stop of ours protects `pos` (adopting an existing one, never duplicating),
   * placing one or closing at market if none can be placed. Returns null when protected or flat.
   */
  private async ensureProtection(pos: PositionRow): Promise<string | null> {
    const { repo, exchange: ex } = this.d;
    const symbol = pos.symbol;
    // Protection check: one of OUR stops on the closing side must cover the whole quantity at a
    // trigger price at least as protective as the recorded stop. Quantity alone is not enough
    // (a leftover stop far away would otherwise count). A valid stop is adopted, never duplicated.
    const tick = (await ex.getFilters(symbol)).tickSize;
    const open = await ex.getOpenStops(symbol);
    const valid = validStops(open, pos, pos.stop, tick, this.isOurs);
    if (valid.length) {
      const best = valid[0]!;
      if (pos.stopOrderId !== best.id || Math.abs(pos.stop - best.stopPrice) > tick / 2) {
        try {
          await repo.updatePosition(pos.id, { stop: best.stopPrice, stopOrderId: best.id });
        } catch (e) {
          await this.persistFailure(symbol, `stop ${best.id} protects the position but could not be recorded`, e);
          return `stop ${best.id} not recorded`;
        }
        await this.event("info", "STOP_ADOPTED", symbol, `adopted existing stop ${best.id} @ ${best.stopPrice} (recorded ${pos.stopOrderId ?? "none"} @ ${pos.stop})`);
        pos.stop = best.stopPrice;
        pos.stopOrderId = best.id;
      }
      // Other stops of ours are superseded (looser, too small or stale): remove them, but only now
      // that the best one is recorded. A failed cancel is retried on the next tick.
      await this.cancelOurStops(symbol, open.filter((s) => s.id !== best.id));
      return null;
    }
    const ours = open.filter((s) => this.isOurs(s.clientId));
    await this.event("warn", "STOP_MISSING", symbol,
      `no valid stop covers the position (${ours.length} of ours open, none covering ${pos.quantity} at or inside ${pos.stop}); placing one`);
    const issue = await this.protectOrClose(pos, pos.stop, `R${this.now().toString(36)}`);
    // Superseded stops of ours (wrong price or too small) are cancelled only once a valid one exists.
    if (issue === null && pos.status === "OPEN") {
      await this.cancelOurStops(symbol, ours.filter((s) => s.id !== pos.stopOrderId));
    }
    return issue;
  }

  /**
   * The database could not be read (F03). Protection continues exchange-side for positions this
   * process verified earlier (this.known). A position whose ownership cannot be verified is never
   * touched: it is reported and entries are blocked.
   */
  private async reconcileWithoutDb(symbol: string, live: ExchangePosition | null, err: unknown): Promise<string> {
    const ex = this.d.exchange;
    const why = `database unavailable (${errMsg(err)})`;
    if (!live) { this.known.delete(symbol); return why; } // nothing exposed: forget any stale ownership
    const known = this.known.get(symbol);
    if (!known || known.side !== live.side) {
      this.unsafe.add(symbol);
      await this.alert(`own:${symbol}`, "error", `${symbol}: ${live.side} ${live.quantity} on the exchange while the database is unavailable; ownership cannot be verified, nothing is touched. Entries are blocked.`);
      return `${why}; ownership of ${live.side} ${live.quantity} unverified`;
    }
    const pos: PositionRow = { ...known, quantity: live.quantity };
    const tick = (await ex.getFilters(symbol)).tickSize;
    const valid = validStops(await ex.getOpenStops(symbol), pos, pos.stop, tick, this.isOurs);
    if (valid.length) return `${why}; position protected by stop ${valid[0]!.id}`;
    await this.event("warn", "STOP_MISSING", symbol, `database unavailable; restoring the stop at ${pos.stop} from the last verified state`);
    const placed = await this.placeProtection(pos, pos.stop, `R${this.now().toString(36)}`);
    if (placed) {
      this.known.set(symbol, { ...pos, stop: placed.stopPrice, stopOrderId: placed.id });
      return `${why}; stop ${placed.id} restored (not recorded yet)`;
    }
    const r = await this.closeCore(pos, "STOP_PLACEMENT_FAILED", { emergency: true });
    if (r.flat) {
      this.known.delete(symbol);
      return `${why}; unprotectable position closed (booked from the fills when the database returns)`;
    }
    this.unsafe.add(symbol);
    return `${why}; position unprotected`;
  }

  /** The exchange no longer has the position: book the exit from the account's fills (positionPnl). */
  private async recordExchangeClose(db: PositionRow): Promise<void> {
    const { exchange: ex, repo } = this.d;
    const symbol = db.symbol;
    const pnl = await this.computePnl(db, true); // fills unreadable: throws, retried next tick
    const waitKey = `exitWait:${db.id}`;

    if (!pnl!.flat) {
      // Exit fills can lag the position update. Do not invent an exit price; wait, then flag.
      const firstSeen = (await repo.getState<number>(waitKey)) ?? this.now();
      if (this.now() - firstSeen < EXIT_FILLS_GRACE_MS) {
        if (firstSeen === this.now()) {
          await repo.setState(waitKey, firstSeen);
          await this.event("warn", "EXIT_FILLS_PENDING", symbol, `position gone on exchange but exit fills show ${pnl!.exitQty} of ${pnl!.entryQty}; waiting`);
        }
        return;
      }
      const none = pnl!.exitQty <= 0;
      await repo.updatePosition(db.id, {
        status: "CLOSED", exitTime: pnl!.exitTime ?? firstSeen, exitPrice: pnl!.exitPrice, realizedPnl: null, fees: null,
        exitReason: none ? "EXCHANGE_CLOSE_NO_FILLS" : "EXCHANGE_CLOSE",
      });
      await repo.setState(waitKey, null);
      await this.cancelOurStops(symbol, await ex.getOpenStops(symbol));
      const msg = `${symbol} ${db.side} closed on exchange but its exit fills show ${pnl!.exitQty} of ${pnl!.entryQty}; PnL pending (booked once the fills add up), check Binance trade history`;
      await this.event("error", "POSITION_CLOSED_UNKNOWN", symbol, msg);
      await this.notify("warn", msg);
      return;
    }

    await repo.updatePosition(db.id, {
      status: "CLOSED", exitPrice: pnl!.exitPrice, exitTime: pnl!.exitTime, exitReason: "EXCHANGE_CLOSE", realizedPnl: pnl!.net, fees: pnl!.fees,
    });
    await repo.setState(waitKey, null);
    await this.cancelOurStops(symbol, await ex.getOpenStops(symbol));
    if (pnl!.net === null) await this.event("warn", "PNL_PENDING", symbol, `position ${db.id}: funding unknown; PnL booked once it can be read`);
    const msg = `${symbol} ${db.side} closed on exchange @ ${pnl!.exitPrice!.toFixed(4)}, pnl ${pnl!.net === null ? "pending" : `${pnl!.net.toFixed(2)} USDT`}`;
    await this.event("info", "POSITION_CLOSED", symbol, msg);
    await this.notify("info", msg);
  }

  /**
   * The one PnL computation (src/engine/pnl.ts) from the exchange's persisted fills and funding rows.
   * Null when the fills cannot be read (rethrown when `rethrow`); funding unreadable -> net null.
   */
  private async computePnl(pos: PositionRow, rethrow = false, next: PositionRow | null = null, quiet = false): Promise<PositionPnl | null> {
    const ex = this.d.exchange;
    const ev = quiet ? async () => {} : this.event.bind(this);
    // A triggered algo stop fills through an order with the exchange's own client id; its record (by the
    // stop id stored on the row) ties that fill to the stop's client id, also after a restart.
    let stop: StopRecord | null = null;
    if (pos.stopOrderId && typeof ex.describeStop === "function") {
      try { stop = await ex.describeStop(pos.symbol, pos.stopOrderId); } catch (e) {
        // Once per position and process: the PnL simply stays pending if the stop's fill cannot be tied.
        if (!this.stopUnknownLogged.has(pos.id)) {
          this.stopUnknownLogged.add(pos.id);
          await ev("info", "PNL_STOP_UNKNOWN", pos.symbol, `position ${pos.id}: stop ${pos.stopOrderId} record unavailable (${errMsg(e)})`);
        }
      }
    }
    let fills;
    try {
      fills = await ex.getFills(pos.symbol, pos.entryTime - FILL_SKEW_MS);
    } catch (e) {
      if (rethrow) throw e;
      this.pnlReadFailed = true;
      await ev("warn", "PNL_PENDING", pos.symbol, `position ${pos.id}: fills unavailable (${errMsg(e)}); PnL booked once they can be read`);
      return null;
    }
    let funding = null;
    if (typeof ex.getFundingFees === "function") {
      try { funding = await ex.getFundingFees(pos.symbol, pos.entryTime); } catch (e) {
        await ev("warn", "FUNDING_UNKNOWN", pos.symbol, `position ${pos.id}: funding history unavailable (${errMsg(e)}); PnL booked once it can be read`);
      }
    } else {
      await ev("warn", "FUNDING_UNKNOWN", pos.symbol, "this exchange does not report funding");
    }
    const iv = this.d.cfg.intervalMs;
    const owner = positionIds(pos, this.prefix, iv);
    // Rows written before the entry fill was stored: the exchange's record of the entry order.
    let entryOrder: OrderRecord | null = null;
    if (!(pos.entryQuantity && pos.entryQuantity > 0) && typeof ex.getOrder === "function") {
      try {
        for (const cid of entryClientIds(pos, this.prefix, iv)) if ((entryOrder = await ex.getOrder(pos.symbol, cid)) !== null) break;
      } catch (e) {
        this.pnlReadFailed = true;
        await ev("warn", "PNL_PENDING", pos.symbol, `position ${pos.id}: entry order unavailable (${errMsg(e)}); PnL booked once it can be read`);
      }
    }
    const entryQty = verifiedEntryQty(pos, entryOrder);
    let pnl = positionPnl(pos, fills, funding, {
      owner, entryQty,
      nextEntryTime: next?.entryTime ?? Infinity, nextOwner: next ? positionIds(next, this.prefix, iv) : undefined,
    });
    // The stop that actually fired can be an older one (triggered while a trail/resize replaced it, or a
    // stop id the row never stored): describe the stop named on the exit fill, if it is this position's.
    const firedAlgo = pnl.fills.find((f) => f.algoId && f.algoId !== stop?.id && f.side !== openingSide(pos.side))?.algoId;
    if (firedAlgo && typeof ex.describeStop === "function") {
      try {
        const rec = await ex.describeStop(pos.symbol, firedAlgo);
        if (rec && rec.clientId && owner(rec.clientId) === "own") stop = rec;
      } catch { /* stays unproven: the chain check keeps the PnL pending and the sweep retries */ }
    }
    this.lastEvidence = {
      position: pos.id, symbol: pos.symbol, side: pos.side, verifiedEntryQty: entryQty,
      entryQtySource: pos.entryQuantity && pos.entryQuantity > 0 ? "row" : entryOrder ? `order ${entryOrder.clientOrderId} ${entryOrder.status}` : "none",
      stop: stop ? { id: stop.id, clientId: stop.clientId, status: stop.status, triggeredOrderId: stop.triggeredOrderId } : null,
      ambiguous: pnl.ambiguous, flat: pnl.flat, net: pnl.net, realized: pnl.realized, fees: pnl.fees, feesOther: pnl.feesOther, funding: pnl.funding,
      entryOrderIds: [...new Set(pnl.fills.filter((f) => f.side === openingSide(pos.side)).map((f) => f.orderId ?? null))],
      exitOrderIds: [...new Set(pnl.fills.filter((f) => f.side !== openingSide(pos.side)).map((f) => f.orderId ?? null))],
      fills: pnl.fills.map((f) => ({ time: f.time, tradeId: f.tradeId ?? null, orderId: f.orderId ?? null, clientOrderId: f.clientOrderId ?? null, algoId: f.algoId ?? null, side: f.side, qty: f.qty, price: f.price, realizedPnl: f.realizedPnl, commission: f.commission, commissionAsset: f.commissionAsset ?? null, commissionAmount: f.commissionAmount ?? null })),
      fundingRows: funding === null || pnl.exitTime === null ? null
        : funding.filter((x) => x.time >= pos.entryTime && x.time <= pnl.exitTime!).map((x) => ({ id: x.id ?? null, time: x.time, amount: x.amount })),
      calcVersion: PNL_CALC_VERSION,
    };
    // Owner 2026-12-02: a number is final only when every link of the exchange chain holds (algo stop ->
    // actualOrderId -> exit fill -> clientAlgoId -> position; ids, quantities, commissions, funding).
    // One missing link keeps it pending, so the statistics never contain a number the chain cannot prove.
    if (pnl.net !== null && !pnl.ambiguous) {
      const issues = evidenceChecks(this.lastEvidence as unknown as TradeEvidence, { requireTradeIds: pnl.fills.some((f) => f.tradeId !== undefined) });
      if (issues.length) {
        pnl = { ...pnl, ambiguous: `exchange chain incomplete: ${issues.join("; ")}`, net: null };
        this.lastEvidence = { ...this.lastEvidence, ambiguous: pnl.ambiguous, net: null };
      }
    }
    if (pnl.ambiguous) await ev("warn", "PNL_AMBIGUOUS", pos.symbol, `position ${pos.id}: PENDING_RECONCILIATION ${pnl.ambiguous}; PnL stays pending`, this.lastEvidence);
    // The fills behind every booked number, to compare with the exchange's own order history.
    else if (pnl.net !== null) await ev("info", "PNL_FILLS", pos.symbol, `position ${pos.id}: net ${pnl.net.toFixed(4)} from ${pnl.fills.length} fills`, this.lastEvidence);
    return pnl;
  }
  private lastEvidence: Record<string, unknown> | null = null;
  private stopUnknownLogged = new Set<string>();

  /**
   * Once per process start, read-only: recompute the PnL of the recent closed rows from the exchange's
   * fills and print it next to the booked number with the fills, their order/client/algo ids and the
   * stop record. Lets the accounting be compared one to one with the exchange's order history.
   */
  private audited = false;
  private async auditPnl(): Promise<void> {
    if (this.audited) return;
    this.audited = true;
    const closed = await this.d.repo.listClosedSince(this.now() - PNL_AUDIT_WINDOW_MS);
    const all = [...closed, ...(await this.d.repo.listOpenPositions())];
    // Compared with the number the statistics use: the latest audited correction, else the booked one.
    // A correction whose booked row or record changed since it was written is stale: not used, reported.
    const corrections = await this.d.repo.listPnlCorrections();
    const latest = new Map(corrections.map((c) => [c.positionId, c]));
    const corrected = new Map([...latest.values()].filter((c) => c.valid !== false).map((c) => [c.positionId, c.newPnl]));
    for (const c of latest.values()) {
      if (c.valid === false) await this.event("warn", "PNL_CORRECTION_STALE", null, `position ${c.positionId}: the booked row or the correction record changed after the correction (${c.calcVersion}, ${new Date(c.createdAt).toISOString()}); not applied, the booked number is used until the owner decides again`);
    }
    this.pnlReadFailed = false;
    for (const p of closed.slice(-PNL_AUDIT_MAX)) {
      this.lastEvidence = null;
      const pnl = await this.computePnl(p, false, nextPosition(p, all), true);
      if (this.pnlReadFailed) { console.log(JSON.stringify({ level: "warn", msg: "PNL_AUDIT stopped: an exchange read failed", position: p.id })); break; }
      const effective = corrected.get(p.id) ?? p.realizedPnl;
      const diff = pnl?.net != null && effective !== null ? pnl.net - effective : null;
      const line = { level: "info", msg: "PNL_AUDIT", booked: p.realizedPnl, corrected: corrected.get(p.id) ?? null, recomputed: pnl?.net ?? null, diff, exitReason: p.exitReason, ...(this.lastEvidence ?? { position: p.id, symbol: p.symbol, fills: "unavailable" }) };
      console.log(JSON.stringify(line));
      const ok = diff !== null && Math.abs(diff) < 0.01;
      await this.event(ok || p.realizedPnl === null ? "info" : "warn", "PNL_AUDIT", p.symbol,
        `position ${p.id}: booked ${p.realizedPnl ?? "pending"}${corrected.has(p.id) ? ` corrected ${corrected.get(p.id)}` : ""} recomputed ${pnl?.net ?? "pending"}${pnl?.ambiguous ? ` (${pnl.ambiguous})` : ""}`, line);
      try { await this.applyApprovedCorrection(p, pnl, this.lastEvidence); } catch (e) {
        await this.event("warn", "PNL_CORRECTION_FAILED", p.symbol, `position ${p.id}: ${errMsg(e)} (retried at the next start)`);
      }
    }
  }

  /**
   * Wallet reconciliation from the exchange's account ledger (owner, 2026-12-02): once per start and then
   * daily, read every income row since the first equity snapshot and explain the wallet change by
   * category (realized, funding, fees, deposits/withdrawals, other). Read-only; the report prints it next
   * to the booked trades. Needs the exchange's wallet balance and income history (Binance), else skipped.
   */
  private walletReconAt: number | null = null;
  private async reconcileWallet(balance: AccountBalance, balanceAt: number): Promise<void> {
    const ex = this.d.exchange;
    if (!ex.getIncome || balance.wallet === undefined) return;
    // The last attempt is kept in bot_state too: a restart loop never repeats the (weight-30 per page) reads.
    this.walletReconAt ??= (await this.d.repo.getState<{ at: number }>(WALLET_RECON_STATE))?.at ?? 0;
    if (balanceAt - this.walletReconAt < WALLET_RECON_EVERY_MS) return;
    this.walletReconAt = balanceAt; // a failure is retried at the next interval, never every tick
    await this.d.repo.setState(WALLET_RECON_STATE, { at: balanceAt });
    const anchor = await this.d.repo.firstEquity();
    if (!anchor) return;
    if (balanceAt - anchor.time > INCOME_HISTORY_MS) {
      await this.event("warn", "WALLET_RECON_SKIPPED", null, `first equity snapshot ${new Date(anchor.time).toISOString()} is older than the exchange's income history (3 months)`);
      return;
    }
    // The first snapshot is a wallet balance only if no position was open then (equity = wallet + unrealized).
    const open = await this.d.repo.listOpenPositions();
    // Bounded: a slow (not failing) exchange must not hold the tick and the next stop/exit work.
    const rows = await ex.getIncome(anchor.time, balanceAt, this.now() + WALLET_RECON_BUDGET_MS);
    // USDT start (security review f29bcbb): the first equity snapshot is account equity, which can hold
    // another asset's USD value. With per-asset balances a USDT-only start is recorded once; the equity
    // snapshot stays the start only while it is provably USDT-only (no other asset held when the USDT
    // start was recorded and no other-asset income before it), else the recorded USDT balance is used.
    let usdtStart = await this.d.repo.getState<UsdtAnchor>(WALLET_USDT_STATE);
    // Recorded only while flat (re-review f7bbdd9): no trade straddles the start (its entry fee before,
    // its exit after) and no funding or commission can land between the clock read and the balance read.
    // A position closed in this tick (after the balance read) also straddles: wait for a quieter tick.
    if (!usdtStart && balance.assets && open.length === 0 && (await this.d.repo.listClosedSince(balanceAt - 60_000)).length === 0) {
      usdtStart = { at: balanceAt, usdt: balance.assets.USDT ?? 0, otherHeld: Object.entries(balance.assets).some(([a, v]) => a !== "USDT" && v !== 0) };
      await this.d.repo.setState(WALLET_USDT_STATE, usdtStart);
    }
    const legacyOk = !usdtStart || (!usdtStart.otherHeld && !rows.some((r) => r.asset !== "USDT" && r.time <= usdtStart!.at));
    const start = legacyOk ? { time: anchor.time, wallet: anchor.equity } : { time: usdtStart!.at + 1, wallet: usdtStart!.usdt };
    const heldAtStart = [...(await this.d.repo.listClosedSince(start.time)), ...open].some((p) => p.entryTime < start.time);
    const w = reconcileWallet(rows, { since: start.time, until: balanceAt, walletStart: start.wallet, walletEnd: balance.wallet });
    // Other assets (BNB commission) in their own units, between the previous balance snapshot and now
    // (owner 2026-12-03: per-asset reconciliation, never converted into USDT).
    const prev = await this.d.repo.getState<BalanceSnapshot>(WALLET_ASSETS_STATE);
    const assetRecons = reconcileAssets(rows, { fetchedSince: anchor.time, until: balanceAt, prev, balances: balance.assets });
    const assetsOk = assetRecons.every((r) => r.status === "reconciled" && Math.abs(r.residual) < ASSET_TOLERANCE);
    const ok = !heldAtStart && Math.abs(w.residual) < WALLET_RECON_TOLERANCE && assetsOk;
    const others = assetRecons.map((r) => `; ${r.asset}: ${r.status === "reconciled" ? `residual ${(Math.abs(r.residual) < 5e-9 ? 0 : r.residual).toFixed(8)} ${r.asset}` : r.status}`).join("");
    await this.event(ok ? "info" : "warn", "WALLET_RECON", null,
      `wallet ${w.walletStart.toFixed(2)} -> ${w.walletEnd.toFixed(2)} = realized ${w.realized.toFixed(4)} + funding ${w.funding.toFixed(4)} - fees ${w.fees.toFixed(4)} + deposits ${w.deposits.toFixed(2)} - withdrawals ${w.withdrawals.toFixed(2)} + other ${w.otherTotal.toFixed(4)}, residual ${w.residual.toFixed(4)}${heldAtStart ? " (NOT comparable: a position was open at the starting snapshot)" : ""}${others}`,
      // All rows are kept (the report matches them one by one against the booked fills); a cut list is
      // flagged and keeps the newest rows (the trades the report checks are the recent ones).
      { ...w, assetRecons, usdtStart: legacyOk ? "first equity snapshot" : "USDT wallet balance", openPositions: open.length, heldAtStart, incomeRows: rows.slice(-INCOME_ROWS_KEPT), incomeRowsTruncated: rows.length > INCOME_ROWS_KEPT });
    // The per-asset start moves on only after a clean interval, and only once the event is written
    // (security review ab11979): an unexplained movement stays in every later interval until it is
    // explained, never absorbed into the next starting balance. A first or unusable start is set.
    const fresh = !prev || assetRecons.some((r) => r.status === "no starting balance");
    if (balance.assets && (fresh ? assetRecons.every((r) => r.status !== "reconciled" || Math.abs(r.residual) < ASSET_TOLERANCE) : assetsOk)) {
      await this.d.repo.setState(WALLET_ASSETS_STATE, { at: balanceAt, balances: balance.assets });
    }
  }

  /**
   * An owner-approved correction (pnlCorrections.ts) is written as an audited pnl_corrections row, only
   * when this fresh computation is verified (flat, unambiguous, funding known, entry quantity verified)
   * and reproduces the approved number. The booked row is never changed; a repeat writes nothing.
   */
  private async applyApprovedCorrection(p: PositionRow, pnl: PositionPnl | null, evidence: Record<string, unknown> | null): Promise<void> {
    const approved = (this.d.approvedCorrections ?? APPROVED_PNL_CORRECTIONS).find((a) => a.positionId === p.id);
    if (!approved || p.realizedPnl === null) return;
    // Written once, ever: the marker outlives the row, so a deleted correction is reported, never recreated.
    const marker = `pnlCorrection:${p.id}:${PNL_CALC_VERSION}`;
    const existing = (await this.d.repo.listPnlCorrections()).some((c) => c.positionId === p.id && c.calcVersion === PNL_CALC_VERSION);
    if (existing) {
      if (!(await this.d.repo.getState(marker))) await this.d.repo.setState(marker, { at: this.now() });
      return;
    }
    if (await this.d.repo.getState(marker)) {
      await this.event("warn", "PNL_CORRECTION_MISSING", p.symbol, `position ${p.id}: the correction written earlier (${PNL_CALC_VERSION}) is gone from pnl_corrections; not recreated, the booked number is used until the owner decides again`);
      return;
    }
    if (!pnl || pnl.net === null || !pnl.flat || pnl.ambiguous !== null || evidence?.verifiedEntryQty == null) {
      await this.event("warn", "PNL_CORRECTION_REFUSED", p.symbol, `position ${p.id}: approved correction not applied, the fills do not verify now (${pnl?.ambiguous ?? "pending"})`, evidence);
      return;
    }
    if (Math.abs(pnl.net - approved.expectedNet) > CORRECTION_TOLERANCE) {
      await this.event("warn", "PNL_CORRECTION_REFUSED", p.symbol, `position ${p.id}: recomputed ${pnl.net} differs from the approved ${approved.expectedNet}; not applied`, evidence);
      return;
    }
    const written = await this.d.repo.recordPnlCorrection({
      positionId: p.id, calcVersion: PNL_CALC_VERSION, oldPnl: p.realizedPnl, newPnl: pnl.net, delta: pnl.net - p.realizedPnl,
      oldFees: p.fees, newFees: pnl.fees, evidence, approvedBy: approved.approvedBy, createdAt: this.now(),
    });
    if (written) {
      await this.d.repo.setState(marker, { at: this.now() });
      await this.event("info", "PNL_CORRECTED", p.symbol, `position ${p.id}: ${p.realizedPnl} -> ${pnl.net} (${(pnl.net - p.realizedPnl).toFixed(8)}), ${PNL_CALC_VERSION}, ${approved.approvedBy}; booked row kept`, evidence);
    }
  }

  /**
   * Closed rows whose PnL could not be computed when they closed (fills/funding unreadable, exit fills
   * late): retried every few minutes for two weeks from the same persisted fills, so a restart or a
   * failure at the close never leaves a different number than an uninterrupted run would book.
   */
  private lastPnlSweep = 0;
  /** Set when an exchange read for the PnL failed: the sweep stops for this round (no load during a rate limit). */
  private pnlReadFailed = false;
  private expiredReported = new Set<string>();
  private async bookPendingPnl(): Promise<void> {
    if (this.now() - this.lastPnlSweep < PNL_SWEEP_MS) return;
    this.lastPnlSweep = this.now();
    const closed = await this.d.repo.listClosedSince(this.now() - PNL_RETRY_WINDOW_MS);
    const all = [...closed, ...(await this.d.repo.listOpenPositions())];
    this.pnlReadFailed = false;
    // Owner 2026-12-13: a trade whose PnL never got its proof stays pending and is never booked by default;
    // once it leaves the retry window it is reported (once per position and process), so it is not forgotten.
    {
      const inWindow = new Set(closed.map((p) => p.id));
      for (const p of (await this.d.repo.listClosedSince(0)).filter((x) => x.realizedPnl === null && !inWindow.has(x.id) && !this.expiredReported.has(x.id))) {
        this.expiredReported.add(p.id);
        await this.event("warn", "PNL_PENDING_EXPIRED", p.symbol, `position ${p.id}: PENDING_RECONCILIATION past the ${PNL_RETRY_WINDOW_MS / 86_400_000}-day retry window; PnL not booked, not retried, needs a manual check against the exchange`);
      }
    }
    for (const p of closed.filter((x) => x.realizedPnl === null)) {
      if (this.pnlReadFailed) break;
      // Bounded by the next position's entry on the symbol: its fills never complete this row.
      const pnl = await this.computePnl(p, false, nextPosition(p, all));
      if (pnl?.net === null || pnl?.net === undefined) continue;
      await this.d.repo.updatePosition(p.id, { realizedPnl: pnl.net, fees: pnl.fees, exitPrice: pnl.exitPrice, exitTime: pnl.exitTime });
      await this.event("info", "PNL_BOOKED", p.symbol, `position ${p.id}: pnl ${pnl.net.toFixed(2)} USDT from ${pnl.fills.length} fills (fees ${pnl.fees.toFixed(2)}, funding ${pnl.funding!.toFixed(2)})`);
    }
  }

  // ---------- candle close ----------

  async onCandle(symbol: string, balance: AccountBalance): Promise<void> {
    const { cfg, strategy, exchange: ex, repo } = this.d;
    const read = await ex.getClosedCandlesObserved(symbol, cfg.interval, STRATEGY_WINDOW);
    let candles = read.candles;
    const last = candles.at(-1);
    if (!last) return;
    const lastKey = `lastProcessed:${symbol}`;
    const lastProcessed = (await repo.getState<number>(lastKey)) ?? 0;
    if (last.openTime <= lastProcessed) return;
    // Final-candle rule (src/engine/candleConfirm.ts): no candle-driven decision (entry, strategy exit, trail,
    // break-even, IN_POSITION record) before the candle is confirmed. lastProcessed is NOT advanced while it
    // waits, so a provisional read can never be marked processed. Protection (reconcile, stops, obligations,
    // reductions) ran before this and never waits for it.
    if (!(await this.confirmCandle(symbol, last, read.observedFrom, read.observedTo))) return;

    if (strategy.needsFunding) {
      // Same attachment rule as the backtest: the last rate settled at or before each close.
      // A failed funding fetch must not stop position management: continue without funding
      // (funding-based filters never block on missing data) and record why.
      try {
        const funding = await ex.getFundingHistory(symbol, candles[0]!.openTime - 8 * 3600_000);
        candles = attachFunding(candles, funding);
      } catch (e) {
        await this.event("warn", "FUNDING_UNAVAILABLE", symbol, `funding history failed, deciding without it: ${errMsg(e)}`);
      }
    }

    const pos = await repo.getOpenPosition(symbol);
    if (pos) {
      // Decision log: this closed candle gets no entry decision because a position is open. Recorded
      // explicitly so the report can tell "skipped (in position)" from "not evaluated / row not written".
      // Diagnostics only, not awaited (like events): it never delays stop management; the repo proxy
      // bounds it and a failure is still counted as a database problem for the tick status.
      void repo.recordSignal({
        symbol, candleOpenTime: last.openTime, side: null, accepted: false, gate: "IN_POSITION",
        detail: `position open (${pos.side}): entry not evaluated`, createdAt: this.now(),
      }).catch((e) => console.error(JSON.stringify({ level: "error", msg: "in-position record failed", symbol, error: errMsg(e) })));
      const view: OpenPositionView = {
        side: pos.side, entryPrice: pos.entryPrice, stop: pos.stop, initialStop: pos.initialStop,
        entryCandleOpenTime: pos.entryCandleOpenTime,
      };
      // Same order as the backtest: a strategy exit takes precedence over a stop update.
      if (strategy.shouldExit?.(view, candles)) {
        await this.event("info", "STRATEGY_EXIT", symbol, `strategy exit on candle ${new Date(last.openTime).toISOString()}`);
        // The exit decision is made once per candle; store it so a partial fill or a failed order is
        // finished on the next ticks instead of waiting for the next candle (serviceObligation).
        await repo.setState<Obligation>(obligationKey(symbol), { positionId: pos.id, kind: "EXIT", reason: "STRATEGY_EXIT", since: this.now() });
        if (await this.closeAtMarket(pos, "STRATEGY_EXIT")) await repo.setState(obligationKey(symbol), null);
      } else {
        await this.trailStop(pos, candles);
      }
      await repo.setState(lastKey, last.openTime);
      return;
    }

    const signal = strategy.evaluate(symbol, candles);
    const kill = (await repo.getState<KillSwitch>("killSwitch"))?.on ?? false;
    const peak = (await repo.getState<number>("equityPeak")) ?? balance.equity;
    const day = await repo.getState<DayStart>("dayStart");
    const gate = evaluateGates({
      killSwitch: kill,
      executionIssue: this.executionIssue(),
      dataFresh: candles.length >= strategy.warmup && this.now() - last.closeTime <= cfg.maxCandleDelayMs,
      hasSignal: signal !== null,
      symbolHasPosition: false,
      openPositions: (await repo.listOpenPositions()).length,
      maxOpenPositions: cfg.maxOpenPositions,
      dayPnlPct: day && day.equity > 0 ? (balance.equity - day.equity) / day.equity : 0,
      dailyLossLimit: cfg.dailyLossLimit,
      drawdownPct: peak > 0 ? Math.max(0, (peak - balance.equity) / peak) : 0,
      maxDrawdown: cfg.maxDrawdown,
    });

    // EXECUTION_UNSAFE is temporary (state not yet consistent), not a decision about this candle:
    // keep the candle open so the entry is retried once state is consistent. DATA_STALE then bounds
    // how long a retry can happen after the close.
    const retryLater = !!signal && !gate.ok && gate.gate === "EXECUTION_UNSAFE";
    if (signal) {
      // One signal row per candle, even when the entry is retried on later ticks.
      const sigKey = `signalLogged:${symbol}`;
      if ((await repo.getState<number>(sigKey)) !== last.openTime && !(retryLater && (await repo.getState<number>(`signalDeferred:${symbol}`)) === last.openTime)) {
        await repo.recordSignal({
          symbol, candleOpenTime: last.openTime, side: signal.side, accepted: gate.ok,
          gate: gate.ok ? null : gate.gate, detail: gate.ok ? signal.reason : gate.detail, createdAt: this.now(),
        });
        if (!retryLater) await repo.setState(sigKey, last.openTime);
      }
    }
    // A held signal is logged once per candle, not every tick while the issue lasts.
    const deferKey = `signalDeferred:${symbol}`;
    const firstDefer = retryLater && (await repo.getState<number>(deferKey)) !== last.openTime;
    if (!signal && strategy.explain) {
      // Diagnostics only: why this closed candle gave no entry (once per candle). Logged and stored
      // in the signals table (gate NO_SIGNAL) for the dashboard; a storage failure must not stop the tick.
      let why: string;
      try {
        why = strategy.explain(candles);
      } catch (e) {
        why = `explain failed: ${errMsg(e)}`;
      }
      console.log(JSON.stringify({ level: "info", msg: "no signal", symbol, candle: new Date(last.openTime).toISOString(), why, time: new Date(this.now()).toISOString() }));
      await repo.recordSignal({ symbol, candleOpenTime: last.openTime, side: null, accepted: false, gate: "NO_SIGNAL", detail: why, createdAt: this.now() })
        .catch((e) => console.error(JSON.stringify({ level: "error", msg: "no-signal record failed", symbol, error: errMsg(e) })));
    }
    if (gate.ok && signal) {
      // Throws on transient failure: lastProcessed is NOT advanced, so the next tick retries
      // (the deterministic client order id prevents a double entry).
      await this.enter(signal, last);
    }
    if (retryLater) {
      if (firstDefer) {
        await repo.setState(deferKey, last.openTime);
        await this.event("warn", "ENTRY_DEFERRED", symbol, `signal held until execution state is consistent: ${!gate.ok ? gate.detail : ""}`);
      }
      return;
    }
    await repo.setState(lastKey, last.openTime);
  }

  /**
   * One read of the newest closed candle through the confirmation rule; true when it is confirmed. The
   * state is stored in bot_state (survives a restart, so a confirmed-but-not-yet-decided candle is not
   * re-confirmed and a pending run continues). A failed state read/write throws: no decision this tick.
   */
  private async confirmCandle(symbol: string, last: Candle, from: number, to: number): Promise<boolean> {
    const { cfg, repo } = this.d;
    const key = `candleConfirm:${symbol}:${cfg.interval}`;
    const stored = await repo.getState<unknown>(key);
    const prev = validConfirmState(stored) ? stored : null;
    if (stored !== null && !prev) await this.warnOnce(`${key}:bad-state`, "CANDLE_STATE_INVALID", symbol, "stored confirmation state is inconsistent; confirmation starts over");
    const r = confirmStep(prev, symbol, cfg.interval, last, from, to);
    const at = new Date(last.openTime).toISOString();
    if (r.kind === "INVALID" || r.kind === "IGNORED_OLDER") {
      // Once per candle and reason (review a33b443: no event every tick). A read that stays unusable past the
      // stale limit is reported like any unconfirmed candle; the state is not changed.
      if (r.kind === "INVALID") await this.warnOnce(`${key}:${last.openTime}:invalid:${r.reason.replace(/\[.*\]/, "")}`, "CANDLE_READ_INVALID", symbol, `candle ${at} not confirmable: ${r.reason}`);
      else await this.warnOnce(`${key}:${last.openTime}:older`, "CANDLE_READ_OLDER", symbol, `read returned candle ${at}, older than the tracked ${new Date(prev!.openTime).toISOString()}; ignored`);
      if (from - (last.closeTime + 1) > cfg.maxCandleDelayMs) await this.warnOnce(`${key}:${last.openTime}:unconfirmed`, "CANDLE_UNCONFIRMED", symbol, `candle ${at} not confirmed ${Math.round(cfg.maxCandleDelayMs / 60_000)} min after its close (unusable reads): no decision until it is; the exchange stop keeps protecting`);
      return false;
    }
    let state = r.state;
    if (r.kind === "STARTED" && r.superseded && r.superseded.confirmedAt === null) {
      await this.audit(r.superseded, "SUPERSEDED");
      await this.event("warn", "CANDLE_UNCONFIRMED", symbol, `candle ${new Date(r.superseded.openTime).toISOString()} superseded before confirmation (${r.superseded.reads} reads, ${r.superseded.changes} changes): no decision on it`);
    }
    if (r.kind === "REVISED") {
      const msg = `candle ${new Date(last.openTime).toISOString()} changed at +${((from - state.boundary) / 1000).toFixed(1)}s (change ${state.changes})`;
      await this.event(r.afterConfirm ? "error" : "info", r.afterConfirm ? "CANDLE_REVISED_AFTER_CONFIRM" : "CANDLE_REVISED", symbol, msg, { previous: r.previous, current: state.fingerprint });
      if (r.afterConfirm) await this.audit(state, "REVISED_AFTER_CONFIRM");
    }
    const confirmed = r.kind === "CONFIRMED";
    if (!confirmed && !state.unconfirmedLogged && from - state.boundary > cfg.maxCandleDelayMs) {
      state = { ...state, unconfirmedLogged: true };
      await this.audit(state, "UNCONFIRMED");
      await this.event("warn", "CANDLE_UNCONFIRMED", symbol, `candle ${new Date(last.openTime).toISOString()} not confirmed ${Math.round(cfg.maxCandleDelayMs / 60_000)} min after its close (${state.reads} reads, ${state.changes} changes): no decision until it is; the exchange stop keeps protecting`);
    }
    // The CONFIRMED row is written before the state that records it and retried on every later confirmed read
    // of the same candle (review a33b443). Fail-open by design: a failed audit write never blocks the decision.
    // If the decision then completes (lastProcessed advances) the candle is not read again, so the row stays
    // missing and CANDLE_AUDIT_FAILED is the record of that gap.
    if (confirmed && !state.auditedConfirmed && (await this.audit(state, state.revisedAfterConfirm ? "RECONFIRMED" : "CONFIRMED"))) state = { ...state, auditedConfirmed: true };
    await repo.setState(key, state);
    await this.flushAuditStats(symbol);
    return confirmed;
  }

  /**
   * Cumulative count of confirmation-record writes and failures per symbol, persisted in bot_state
   * `candleAuditStats:<symbol>:<interval>` (owner 2026-12-08: audit failures may not block, but their number and
   * rate must be measured, never silently lost). Increments made while the database is unreachable stay in
   * memory and are added on the next successful write; only a process exit before that loses them, and each
   * failure is also written to stderr (container log).
   */
  private auditStats = new Map<string, { base: AuditStats | null; delta: AuditStats }>();
  private statsFor(symbol: string) {
    let s = this.auditStats.get(symbol);
    if (!s) { s = { base: null, delta: { attempts: 0, failures: 0, lastFailureAt: null } }; this.auditStats.set(symbol, s); }
    return s;
  }
  private async flushAuditStats(symbol: string): Promise<void> {
    const s = this.statsFor(symbol);
    if (s.delta.attempts === 0 && s.base !== null) return;
    const key = `candleAuditStats:${symbol}:${this.d.cfg.interval}`;
    try {
      if (s.base === null) {
        const stored = await this.d.repo.getState<unknown>(key);
        s.base = validAuditStats(stored) ? stored : { attempts: 0, failures: 0, lastFailureAt: null };
        if (stored !== null && !validAuditStats(stored)) await this.warnOnce(`${key}:bad`, "CANDLE_STATE_INVALID", symbol, "stored audit counters are inconsistent; counting restarts from 0");
      }
      const next: AuditStats = {
        attempts: s.base.attempts + s.delta.attempts, failures: s.base.failures + s.delta.failures,
        lastFailureAt: s.delta.lastFailureAt ?? s.base.lastFailureAt,
      };
      await this.d.repo.setState(key, next);
      s.base = next;
      s.delta = { attempts: 0, failures: 0, lastFailureAt: null };
    } catch (e) {
      if (s.delta.attempts > 0) console.error(JSON.stringify({ level: "error", msg: "candle audit counters not persisted (kept in memory)", symbol, pending: s.delta, error: errMsg(e) }));
    }
  }

  /** In-memory dedupe of repeating diagnostics (a restart may repeat one once). */
  private warned = new Set<string>();
  private async warnOnce(dedupe: string, kind: string, symbol: string, message: string): Promise<void> {
    if (this.warned.has(dedupe)) return;
    if (this.warned.size > 1000) this.warned.clear();
    this.warned.add(dedupe);
    await this.event("warn", kind, symbol, message);
  }

  /** Diagnostics: never blocks the tick; a failure is recorded as an event. */
  private async audit(s: ConfirmState, status: CandleConfirmationRow["status"]): Promise<boolean> {
    const hash = (p: number[]) => createHash("sha256").update(p.map(String).join("|")).digest("hex");
    try {
      await this.d.repo.recordCandleConfirmation({
        engine: this.d.strategy.name, symbol: s.symbol, interval: s.interval, candleOpenTime: s.openTime, status, method: CONFIRM_METHOD,
        firstObservedAt: s.firstFrom, confirmedAt: s.confirmedAt, confirmDelayMs: s.confirmedAt === null ? null : s.confirmedAt - s.boundary,
        firstPayload: s.firstPayload, firstPayloadHash: hash(s.firstPayload), lastPayload: s.payload, lastPayloadHash: hash(s.payload),
        reads: s.reads, changes: s.changes, updatedAt: this.now(),
      });
      this.statsFor(s.symbol).delta.attempts++;
      return true;
    } catch (e) {
      const st = this.statsFor(s.symbol).delta;
      st.attempts++; st.failures++; st.lastFailureAt = this.now();
      console.error(JSON.stringify({ level: "warn", msg: "CANDLE_AUDIT_FAILED", symbol: s.symbol, candleOpenTime: s.openTime, status, error: errMsg(e) }));
      await this.event("warn", "CANDLE_AUDIT_FAILED", s.symbol, `confirmation record of ${new Date(s.openTime).toISOString()} (${status}) not written: ${errMsg(e)}`);
      return false;
    }
  }

  // ---------- orders ----------

  private async enter(signal: Signal, candle: Candle): Promise<void> {
    const { exchange: ex, cfg, repo } = this.d;
    // Fresh balance: an earlier entry in this tick may already use margin.
    const balance = await ex.getBalance();
    const filters = await ex.getFilters(signal.symbol);
    // Parity with the backtest: size at the expected fill price against the strategy's stop.
    const slip = cfg.slippage ?? 0;
    const expectedFill = signal.side === "LONG" ? signal.refPrice * (1 + slip) : signal.refPrice * (1 - slip);
    const size = sizePosition({
      equity: balance.equity, availableBalance: balance.available, entryPrice: expectedFill,
      stopPrice: signal.stop, riskPerTrade: cfg.riskPerTrade, maxLeverage: cfg.maxLeverage, filters,
      roundTripCostPct: cfg.roundTripCostPct,
    });
    if (!size.ok) {
      await this.event("warn", "SIZING_REJECTED", signal.symbol, size.reason);
      return;
    }

    await ex.prepareSymbol(signal.symbol, size.leverage);
    const pendingKey = `pendingEntry:${signal.symbol}`;
    const pending: PendingEntry = {
      side: signal.side,
      clientOrderId: this.cid(signal.symbol, candle.openTime, "E"),
      candleOpenTime: candle.openTime,
      stopDistance: Math.abs(signal.refPrice - signal.stop),
      stop: signal.stop,
      plannedRisk: size.quantity * Math.abs(expectedFill - signal.stop),
      leverage: size.leverage,
      startedAt: this.now(),
      reason: signal.reason,
    };
    await repo.setState(pendingKey, pending);

    let fill;
    try {
      fill = await ex.marketOrder({
        symbol: signal.symbol, side: openingSide(signal.side), quantity: size.quantity, reduceOnly: false,
        clientOrderId: pending.clientOrderId,
      });
    } catch (e) {
      if (/CLIENT_ID_SPENT/.test(errMsg(e))) {
        // An earlier attempt for this candle was rejected/cancelled. Skip this candle.
        await repo.setState(pendingKey, null);
        await this.event("warn", "ENTRY_NOT_FILLED", signal.symbol, errMsg(e));
        return;
      }
      // Ambiguous (timeout, 5xx, lost response): the order may have filled. If the exchange shows
      // the position (reconcile found none before this entry), protect it now instead of a tick later.
      const live = await ex.getPosition(signal.symbol).catch(() => null);
      if (live && live.side === signal.side) {
        await this.event("warn", "ENTRY_ADOPTED", signal.symbol, `entry response lost (${errMsg(e)}); exchange shows ${live.side} ${live.quantity}; protecting it now`);
        await this.openPosition(signal.symbol, pending, live.entryPrice, live.quantity);
        await repo.setState(pendingKey, null);
        return;
      }
      throw e; // pending stays: reconcile adopts the position if the order did fill
    }
    if (!(fill.executedQty > 0)) {
      await repo.setState(pendingKey, null);
      await this.event("warn", "ENTRY_NOT_FILLED", signal.symbol, `status ${fill.status}`);
      return;
    }
    // A REUSED client id returns the existing order, which may be an OLD fill (e.g. a retry after an
    // emergency flatten whose row could not be stored). Only then is the position re-checked: a
    // fresh fill is protected at once, without waiting for the position endpoint to catch up.
    let visible = fill.reused ? await ex.getPosition(signal.symbol) : true;
    for (let i = 0; !visible && i < 3; i++) {
      await this.sleep(500); // the position endpoint can lag the order response briefly
      visible = await ex.getPosition(signal.symbol);
    }
    if (!visible) {
      // Possibly a real fill whose position the exchange has not shown yet: protect it now on the
      // exchange (deterministic S0 id), without a row. If the position appears, reconcile adopts it
      // and this stop; if it never does (an old fill), reconcile removes the stop on the flat symbol.
      const px = fill.avgPrice > 0 ? fill.avgPrice : signal.refPrice;
      const provisional = this.buildRow(signal.symbol, pending, px, fill.executedQty);
      const placed = await this.placeProtection(provisional, provisional.stop, "S0");
      await this.event("warn", "ENTRY_FILL_NOT_VISIBLE", signal.symbol,
        `order ${fill.clientOrderId} reports ${fill.executedQty} filled but the exchange shows no position; ${placed ? `provisional stop ${placed.id} placed` : "provisional stop could not be placed"}, not recorded until the position is visible`);
      this.issues.set(signal.symbol, `fill ${fill.clientOrderId} not visible on the exchange`);
      return;
    }
    let entryPrice = fill.avgPrice;
    if (!(entryPrice > 0)) {
      // Never derive the stop from a missing price (2026-11-19 demo incident: avgPrice 0 -> stop 1955 on BTC).
      const live = await ex.getPosition(signal.symbol).catch(() => null);
      const fromExchange = !!live && live.entryPrice > 0;
      entryPrice = fromExchange ? live!.entryPrice : signal.refPrice;
      await this.event("error", "FILL_PRICE_MISSING", signal.symbol,
        `entry fill reported without a price; using the ${fromExchange ? "exchange position entry" : "signal price"} ${entryPrice}`);
    }
    const held = await this.openPosition(signal.symbol, pending, entryPrice, fill.executedQty);
    await repo.setState(pendingKey, null);
    // F04: protect the exposure the exchange actually shows, not only what the order reported.
    const after = await ex.getPosition(signal.symbol).catch(() => null);
    if (after && (after.side !== signal.side || Math.abs(after.quantity - held) > QTY_EPS)) {
      await this.event("warn", "ENTRY_EXPOSURE_MISMATCH", signal.symbol, `order filled ${fill.executedQty}, exchange shows ${after.side} ${after.quantity}; reconciling now`);
      const issue = await this.reconcile(signal.symbol);
      if (issue) this.issues.set(signal.symbol, issue);
    }
  }

  private buildRow(symbol: string, p: PendingEntry, entryPrice: number, quantity: number): PositionRow {
    // The strategy's stop is kept where the strategy put it (as in the backtest). Pending entries saved
    // before that rule existed fall back to the old close-to-stop distance.
    const stop = p.stop !== undefined && p.stop > 0 ? p.stop : p.side === "LONG" ? entryPrice - p.stopDistance : entryPrice + p.stopDistance;
    return {
      id: this.newId(), symbol, side: p.side, status: "OPEN",
      // The fill happens during the candle after the signal candle, as in the backtest.
      quantity, entryPrice, entryTime: p.startedAt, entryCandleOpenTime: p.candleOpenTime + this.d.cfg.intervalMs,
      initialStop: stop, stop, stopOrderId: null, leverage: p.leverage, riskAmount: Math.abs(entryPrice - stop) * quantity,
      entryQuantity: quantity, // the filled entry, before any risk reduction (verified total for the PnL)
      plannedRisk: p.plannedRisk !== undefined && p.plannedRisk > 0 ? p.plannedRisk : null,
      exitPrice: null, exitTime: null, exitReason: null, realizedPnl: null, fees: null, strategy: this.d.strategy.name,
    };
  }

  /**
   * A confirmed fill: protect it on the exchange FIRST, independent of the database. If no stop can
   * be placed, close at market immediately (F01): the database is written afterwards and never
   * delays the close. A protected fill whose row cannot be stored stays protected: the pending
   * entry is kept and reconcile adopts the position and its stop. Notifications come last.
   */
  /** Returns the quantity finally held (after any risk reduction), 0 when flattened. */
  private async openPosition(symbol: string, p: PendingEntry, entryPrice: number, quantity: number): Promise<number> {
    const row = this.buildRow(symbol, p, entryPrice, quantity);
    // The fill is already beyond the strategy's stop (the backtest skips such an entry): flatten now.
    if (p.side === "LONG" ? entryPrice <= row.stop : entryPrice >= row.stop) {
      await this.event("warn", "FILLED_THROUGH_STOP", symbol, `${p.side} filled @ ${entryPrice}, beyond the strategy stop ${row.stop}; closing at market`);
      const r = await this.closeCore(row, "FILLED_THROUGH_STOP", { emergency: true });
      if (!r.flat) this.known.set(symbol, { ...row });
      try {
        await this.d.repo.insertPosition(r.flat && r.patch ? { ...row, ...r.patch } : row);
      } catch (e) {
        await this.persistFailure(symbol, `${p.side} ${quantity} filled through its stop ${r.flat ? "and closed" : "and NOT closed"}; row not stored`, e);
        if (!r.flat) throw e;
      }
      return r.flat ? 0 : quantity;
    }
    const placed = await this.placeProtection(row, row.stop, "S0");
    if (!placed) {
      const r = await this.closeCore(row, "STOP_PLACEMENT_FAILED", { emergency: true });
      if (!r.flat) this.known.set(symbol, { ...row }); // still exposed: keep ownership for protection retries
      try {
        await this.d.repo.insertPosition(r.flat && r.patch ? { ...row, ...r.patch } : row);
      } catch (e) {
        await this.persistFailure(symbol, r.flat ? `${p.side} ${quantity} was closed at market but its row could not be stored` : `unprotected ${p.side} ${quantity} could not be recorded`, e);
        if (!r.flat) throw e; // pending stays: reconcile adopts and retries protection
      }
      return r.flat ? 0 : quantity;
    }
    row.stop = placed.stopPrice;
    row.stopOrderId = placed.id;
    // The strategy's stop does not move with the fill, so a fill farther from the stop than expected
    // carries more risk than the order was sized for. Reduce to the planned risk at once (what the
    // backtest would have sized at this fill); flatten if the remainder is below the minimum.
    await this.capRisk(row, p);
    if (row.status === "CLOSED") {
      try { await this.d.repo.insertPosition(row); } catch (e) { await this.persistFailure(symbol, `${p.side} closed for exceeding its planned risk; row not stored`, e); }
      return 0;
    }
    this.known.set(symbol, { ...row });
    try {
      await this.d.repo.insertPosition(row);
    } catch (e) {
      await this.persistFailure(symbol, `${p.side} ${quantity} @ ${entryPrice} is protected by stop ${placed.id} but its row could not be stored; reconcile adopts it`, e);
      throw e;
    }
    const msg = `${symbol} ${p.side} ${quantity} @ ${entryPrice} | stop ${row.stop.toFixed(4)} | ${p.leverage}x | risk ${row.riskAmount.toFixed(2)} USDT`;
    await this.event("info", "POSITION_OPENED", symbol, msg, { reason: p.reason });
    await this.notify("info", `Opened ${msg}`);
    return row.quantity;
  }

  /** See openPosition. Mutates `row` (quantity, riskAmount, or CLOSED with exit fields). */
  private async capRisk(row: PositionRow, p: PendingEntry): Promise<void> {
    const planned = p.plannedRisk;
    const dist = Math.abs(row.entryPrice - row.stop);
    if (!(planned! > 0) || !(dist > 0) || row.riskAmount <= planned! * RISK_TOLERANCE) return;
    const ex = this.d.exchange;
    const f = await ex.getFilters(row.symbol);
    const keep = floorToStep(planned! / dist, f.marketStepSize);
    const excess = Number((row.quantity - keep).toFixed(12));
    await this.event("warn", "RISK_ABOVE_PLAN", row.symbol,
      `fill ${row.entryPrice} vs stop ${row.stop}: risk ${row.riskAmount.toFixed(2)} > planned ${planned!.toFixed(2)}; reducing ${row.quantity} -> ${keep}`);
    if (!(keep >= f.minQty) || !(keep * row.entryPrice >= f.minNotional)) {
      const r = await this.closeCore(row, "RISK_ABOVE_PLAN", { emergency: true });
      if (r.flat && r.patch) Object.assign(row, r.patch);
      if (!r.flat) await this.storeObligation(row.symbol, { positionId: row.id, kind: "EXIT", reason: "RISK_ABOVE_PLAN", since: this.now() });
      return;
    }
    try {
      const fill = await ex.marketOrder({
        symbol: row.symbol, side: closingSide(row.side), quantity: excess, reduceOnly: true,
        // Deterministic per size (review 6238360 SEC-02): a retry at the same quantity finds the same
        // order instead of reducing twice; a later reduction from a smaller size gets a new id.
        clientOrderId: this.cid(row.symbol, row.entryCandleOpenTime, `T${qtyTag(row.quantity)}`),
      });
      row.quantity = Number((row.quantity - fill.executedQty).toFixed(12));
      row.riskAmount = row.quantity * dist;
      if (!(fill.executedQty > 0)) throw new Error(`reduction not filled (${fill.status})`);
      // The S0 stop was sized for the full fill. A reduce-only stop larger than the position may be
      // cancelled by the exchange, so place one for the reduced size FIRST, then cancel the old one.
      const old = row.stopOrderId;
      const resized = await this.placeProtection(row, row.stop, `S${qtyTag(row.quantity)}`); // one stop id per size
      if (resized) {
        row.stopOrderId = resized.id;
        row.stop = resized.stopPrice;
        if (old && old !== resized.id) await ex.cancelStop(row.symbol, old).catch((e) => this.event("warn", "CANCEL_OLD_STOP_FAILED", row.symbol, errMsg(e)));
      } else {
        // Keep the old stop (it may still stand); reconcile verifies protection on the next tick.
        this.issues.set(row.symbol, "stop not resized after the risk reduction");
      }
      // Resized for what is actually held; a partly filled reduction is reported after that.
      if (fill.executedQty < excess - QTY_EPS) throw new Error(`reduced ${fill.executedQty} of ${excess}`);
    } catch (e) {
      // Still protected by its stop; only the size is above plan. Reconcile adopts the real quantity and
      // serviceObligation keeps reducing until the planned risk is reached (or the position closes).
      this.issues.set(row.symbol, `risk above plan, reduction failed: ${errMsg(e)}`);
      await this.alert(`risk:${row.symbol}`, "error", `${row.symbol}: position risk ${row.riskAmount.toFixed(2)} USDT exceeds the planned ${planned!.toFixed(2)}; reducing it failed (${errMsg(e)}). It is protected by its stop.`);
    }
  }

  /** Store an obligation; a storage failure is an issue (the action is still retried in memory this tick only). */
  private async storeObligation(symbol: string, ob: Obligation): Promise<void> {
    try {
      const cur = await this.d.repo.getState<Obligation>(obligationKey(symbol));
      if (cur && cur.positionId === ob.positionId && cur.kind === ob.kind) return; // already pending (keeps `since`)
      await this.d.repo.setState<Obligation>(obligationKey(symbol), ob);
      await this.event("warn", "OBLIGATION_OPEN", symbol, `${ob.kind}${ob.kind === "EXIT" ? ` (${ob.reason})` : ` to planned risk ${ob.plannedRisk.toFixed(2)}`} pending for position ${ob.positionId}`);
    } catch (e) {
      await this.persistFailure(symbol, `${ob.kind} obligation not stored`, e);
    }
  }

  /**
   * Finish what a position still owes (called after a clean reconcile, so the row quantity is the
   * exchange quantity): a stored EXIT obligation, or a reduction to the risk the entry was planned for
   * (the target lives on the position row, so it survives failed writes and restarts). Returns the
   * issue while unfinished, and whether this tick's candle work must be skipped for the symbol.
   */
  private async serviceObligation(symbol: string): Promise<{ issue: string | null; skipCandle: boolean }> {
    const repo = this.d.repo;
    const key = obligationKey(symbol);
    const none = { issue: null, skipCandle: false };
    let ob = await repo.getState<Obligation>(key);
    const pos = await repo.getOpenPosition(symbol);
    if (ob && (!pos || pos.id !== ob.positionId)) {
      await repo.setState(key, null);
      await this.event("info", "OBLIGATION_DONE", symbol, `${ob.kind} for position ${ob.positionId}: position closed`);
      ob = null;
    }
    if (!pos) return none;
    if (ob?.kind === "EXIT") {
      if (await this.closeAtMarket(pos, ob.reason, { recheckOnFailure: true })) {
        await repo.setState(key, null);
        await this.event("info", "OBLIGATION_DONE", symbol, `EXIT (${ob.reason}) finished`);
        return none;
      }
      return { issue: `exit (${ob.reason}) pending since ${new Date(ob.since).toISOString()}: ${pos.quantity} still open`, skipCandle: true };
    }
    // Reduction target: the row's planned risk (legacy: a stored REDUCE obligation).
    const planned = pos.plannedRisk && pos.plannedRisk > 0 ? pos.plannedRisk : ob?.kind === "REDUCE" ? ob.plannedRisk : null;
    const clear = async (why: string) => {
      if (ob) { await repo.setState(key, null); await this.event("info", "OBLIGATION_DONE", symbol, why); }
      return none;
    };
    if (!planned) return clear("REDUCE: no planned risk");
    // Signed: a stop trailed past the entry locks in profit and carries no risk.
    const riskOf = () => pos.quantity * Math.max(0, pos.side === "LONG" ? pos.entryPrice - pos.stop : pos.stop - pos.entryPrice);
    if (riskOf() <= planned * RISK_TOLERANCE) return clear(`REDUCE: risk ${riskOf().toFixed(2)} within planned ${planned.toFixed(2)}`);
    const above = () => `risk ${riskOf().toFixed(2)} above planned ${planned.toFixed(2)}`;
    // Never waits for a candle decision or the final-candle confirmation (owner 2026-12-08, review S1):
    // risk reduction is protection, like stops. An unfinished reduction skips this tick's candle work
    // (below), and a finished one updates the row first, so a strategy exit decided later in the same
    // tick closes only the remaining quantity (reduce-only orders cannot over-close).
    pos.riskAmount = riskOf();
    const before = { ...pos };
    await this.capRisk(pos, { plannedRisk: planned } as PendingEntry);
    const patch: Partial<PositionRow> = pos.status === "CLOSED"
      ? { status: "CLOSED", exitPrice: pos.exitPrice, exitTime: pos.exitTime, exitReason: pos.exitReason, realizedPnl: pos.realizedPnl, fees: pos.fees }
      : { quantity: pos.quantity, riskAmount: pos.quantity * Math.abs(pos.entryPrice - pos.stop), stop: pos.stop, stopOrderId: pos.stopOrderId };
    let unrecorded = false;
    if (pos.status === "CLOSED" || pos.quantity !== before.quantity || pos.stopOrderId !== before.stopOrderId) {
      try {
        await repo.updatePosition(pos.id, patch);
      } catch (e) {
        unrecorded = true;
        await this.persistFailure(symbol, "risk reduction not recorded; reconcile adopts the exchange quantity", e);
      }
    }
    // The row lags the exchange (review SEC-S1-01): no candle work at a stale size this tick; the next
    // reconcile adopts the exchange quantity first.
    const after = async (why: string) => { await clear(why); return unrecorded ? { issue: this.issues.get(symbol) ?? why, skipCandle: true } : none; };
    if (pos.status === "CLOSED") { this.known.delete(symbol); return after("REDUCE: position closed"); }
    if (riskOf() <= planned * RISK_TOLERANCE) {
      await this.event("info", "RISK_REDUCED", symbol, `reduced to risk ${riskOf().toFixed(2)} (planned ${planned.toFixed(2)})`);
      return after("REDUCE finished");
    }
    return { issue: `${above()} (reduction pending)`, skipCandle: true };
  }

  private async trailStop(pos: PositionRow, candles: Candle[]): Promise<void> {
    const view: OpenPositionView = {
      side: pos.side, entryPrice: pos.entryPrice, stop: pos.stop, initialStop: pos.initialStop,
      entryCandleOpenTime: pos.entryCandleOpenTime,
    };
    const next = this.d.strategy.updateStop(view, candles);
    const tick = (await this.d.exchange.getFilters(pos.symbol)).tickSize;
    const improves = pos.side === "LONG" ? next >= pos.stop + tick : next <= pos.stop - tick;
    if (!improves) return;
    const old = pos.stopOrderId;
    let placed: StopOrder;
    try {
      placed = await this.d.exchange.placeStop({
        symbol: pos.symbol, side: closingSide(pos.side), quantity: pos.quantity, stopPrice: next,
        clientId: this.cid(pos.symbol, pos.entryCandleOpenTime, `S${candles.at(-1)!.openTime.toString(36)}`),
      });
    } catch (e) {
      if (wouldTriggerNow(e)) {
        // Price already moved through the new stop level: exit now, as the backtest would at the next open.
        await this.event("info", "TRAIL_THROUGH_PRICE", pos.symbol, `new stop ${next} already crossed; closing at market`);
        await this.closeAtMarket(pos, "TRAIL_STOP_CROSSED");
      } else {
        // The old stop is still in place and valid; try again on the next candle.
        await this.event("warn", "TRAIL_FAILED", pos.symbol, `keeping stop ${pos.stop}: ${errMsg(e)}`);
      }
      return;
    }
    // Verified state for DB-less protection follows the exchange immediately (F03).
    this.known.set(pos.symbol, { ...pos, stop: placed.stopPrice, stopOrderId: placed.id });
    await this.d.repo.updatePosition(pos.id, { stop: placed.stopPrice, stopOrderId: placed.id });
    pos.stop = placed.stopPrice;
    pos.stopOrderId = placed.id;
    if (old && old !== placed.id) {
      try {
        await this.d.exchange.cancelStop(pos.symbol, old);
      } catch (e) {
        await this.event("warn", "CANCEL_OLD_STOP_FAILED", pos.symbol, errMsg(e));
      }
    }
  }

  /**
   * Make sure the position is protected by a reduce-only stop at `stopPrice`. If that is impossible
   * (price already through the stop, exchange error), close it at market instead; if that fails too,
   * raise a critical alert and halt entries. A database failure after the stop was placed never
   * closes the position. Returns null when the position is protected or flat, else why not.
   */
  private async protectOrClose(pos: PositionRow, stopPrice: number, suffix: string): Promise<string | null> {
    const placed = await this.placeProtection(pos, stopPrice, suffix);
    if (placed) {
      pos.stop = placed.stopPrice;
      pos.stopOrderId = placed.id;
      try {
        await this.d.repo.updatePosition(pos.id, { stop: placed.stopPrice, stopOrderId: placed.id });
      } catch (e) {
        await this.persistFailure(pos.symbol, `stop ${placed.id} placed @ ${placed.stopPrice} but not recorded; the next reconcile adopts it`, e);
        return `stop ${placed.id} not recorded`;
      }
      return null;
    }
    const closed = await this.closeAtMarket(pos, "STOP_PLACEMENT_FAILED", { emergency: true });
    return closed ? null : "position unprotected and the emergency close failed";
  }

  /**
   * Exchange part of protection, no database access. A stop with this client id that already exists
   * (lost response, process restart) is reused. Each failed placement is followed by a lookup, as the
   * exchange may have accepted it. Lookups distinguish PRESENT, ABSENT and UNKNOWN (the query itself
   * failed): UNKNOWN is never read as "no stop"; it is re-queried once and, if still unknown, reported
   * (PROTECTION_UNKNOWN) and treated as unprotected, so the caller closes (fail-safe: flat is safe).
   * On Binance a retry with the same client id cannot create a second stop (duplicate id rejected,
   * then found by the adapter). At most MAX_STOP_ATTEMPTS placements.
   */
  private async placeProtection(pos: PositionRow, stopPrice: number, suffix: string): Promise<StopOrder | null> {
    const ex = this.d.exchange;
    const id = this.cid(pos.symbol, pos.entryCandleOpenTime, suffix);
    const lookup = async (): Promise<{ state: "PRESENT"; stop: StopOrder } | { state: "ABSENT" } | { state: "UNKNOWN"; error: unknown }> => {
      try {
        const stop = (await ex.getOpenStops(pos.symbol)).find((s) => s.clientId === id && s.side === closingSide(pos.side) && s.quantity >= pos.quantity - QTY_EPS);
        return stop ? { state: "PRESENT", stop } : { state: "ABSENT" };
      } catch (error) {
        return { state: "UNKNOWN", error };
      }
    };
    const pre = await lookup();
    if (pre.state === "PRESENT") return pre.stop;
    let unknown: unknown = null;
    for (let attempt = 1; attempt <= MAX_STOP_ATTEMPTS; attempt++) {
      try {
        return await ex.placeStop({ symbol: pos.symbol, side: closingSide(pos.side), quantity: pos.quantity, stopPrice, clientId: id });
      } catch (e) {
        await this.event("error", "STOP_FAILED", pos.symbol, `stop @ ${stopPrice} attempt ${attempt}/${MAX_STOP_ATTEMPTS} failed: ${errMsg(e)}`);
        let after = await lookup();
        if (after.state === "UNKNOWN") after = await lookup(); // one bounded re-query
        if (after.state === "PRESENT") {
          await this.event("warn", "STOP_FOUND_AFTER_ERROR", pos.symbol, `stop ${after.stop.id} exists despite the error; using it`);
          return after.stop;
        }
        unknown = after.state === "UNKNOWN" ? after.error : null;
        if (wouldTriggerNow(e)) break; // price is already through the stop: retrying cannot help
      }
    }
    if (unknown !== null) {
      await this.event("error", "PROTECTION_UNKNOWN", pos.symbol, `stop ${id} could not be verified (${errMsg(unknown)}); treating the position as unprotected`);
    }
    return null;
  }

  /** A database write failed while the exchange side is fine: log loudly, alert, block entries. */
  private async persistFailure(symbol: string, what: string, e: unknown): Promise<void> {
    const text = `DB_WRITE_FAILED ${symbol}: ${what}: ${errMsg(e)}`;
    console.error(JSON.stringify({ level: "error", msg: text, time: new Date(this.now()).toISOString() }));
    this.issues.set(symbol, text);
    await this.event("error", "DB_WRITE_FAILED", symbol, text);
    await this.alert(`db:${symbol}`, "error", text);
  }

  /** Protection and the emergency close both failed. Alert first: the database may be down too. */
  private async criticalFailure(symbol: string, what: string): Promise<void> {
    const text = `CRITICAL ${symbol}: ${what}. The position may be unprotected; manual action required.`;
    console.error(JSON.stringify({ level: "fatal", msg: text, time: new Date(this.now()).toISOString() }));
    this.issues.set(symbol, text);
    this.unsafe.add(symbol);
    await this.alert(`critical:${symbol}`, "error", text);
    try {
      await this.tripKillSwitch(text);
    } catch (e) {
      // Kill switch not stored: hold entries in memory and retry storing it every tick.
      this.halt = text;
      console.error(JSON.stringify({ level: "fatal", msg: "kill switch could not be stored; entries halted in memory", error: errMsg(e) }));
    }
  }

  /** Notify, repeating the same key at most every ALERT_REPEAT_MS. */
  private async alert(key: string, level: "warn" | "error", text: string): Promise<void> {
    const last = this.lastAlert.get(key);
    if (last !== undefined && this.now() - last < ALERT_REPEAT_MS) return;
    this.lastAlert.set(key, this.now());
    await this.notify(level, text);
  }

  /** Volume-weighted price of the account fills of one order (last 5 minutes), or null. Never mixes in other orders. */
  private async orderFillPrice(symbol: string, side: "BUY" | "SELL", orderId: string): Promise<number | null> {
    const fills = (await this.d.exchange.getFills(symbol, this.now() - 5 * 60_000).catch(() => [])).filter((f) => f.side === side && f.orderId === orderId);
    const qty = fills.reduce((a, f) => a + f.qty, 0);
    return qty > 0 ? fills.reduce((a, f) => a + f.price * f.qty, 0) / qty : null;
  }

  /**
   * Close the position at market. Returns true when the position is flat afterwards.
   * - emergency: the position is (or may be) unprotected: up to MAX_CLOSE_ATTEMPTS attempts, the
   *   remainder of a partial fill is retried, and total failure raises a critical alert.
   * - persist=false: there is no row to update (the fill was never recorded).
   * A database failure after a successful close never turns it into a "close failed": the next
   * reconcile books the exit from the account's fills.
   */
  async closeAtMarket(pos: PositionRow, reason: string, opts: { recheckOnFailure?: boolean; emergency?: boolean; persist?: boolean } = {}): Promise<boolean> {
    const r = await this.closeCore(pos, reason, opts);
    if (r.flat) this.known.delete(pos.symbol);
    if (!r.flat || !r.patch) return r.flat;
    if (opts.persist !== false) {
      try {
        await this.d.repo.updatePosition(pos.id, r.patch);
      } catch (e) {
        await this.persistFailure(pos.symbol, `closed on the exchange (${reason}) but not recorded; reconcile books it from the fills`, e);
      }
    } else {
      await this.event("error", "CLOSED_UNRECORDED", pos.symbol, `${pos.side} closed at market (${reason}) @ ${r.patch.exitPrice ?? "unknown"}; no position row exists`);
    }
    return true;
  }

  /**
   * Exchange part of a market close, with no database write except best-effort events. Returns
   * whether the position is flat and, when this engine closed it, the row patch (net PnL).
   */
  private async closeCore(pos: PositionRow, reason: string, opts: { recheckOnFailure?: boolean; emergency?: boolean } = {}): Promise<{ flat: boolean; patch: Partial<PositionRow> | null }> {
    const ex = this.d.exchange;
    const attempts = opts.emergency ? MAX_CLOSE_ATTEMPTS : 1;
    let lastErr: unknown = null;
    // Fills across attempts (an emergency retry after a partial fill), for the exit price and PnL.
    let doneQty = 0, doneValue = 0, unpriced = false;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      let fill: Fill;
      try {
        fill = await ex.marketOrder({
          symbol: pos.symbol, side: closingSide(pos.side), quantity: pos.quantity, reduceOnly: true,
          // Unique per attempt: a spent id from an earlier failed close must not block this one.
          // Same length for every attempt (36-char limit): X for the first, Y for the retry.
          clientOrderId: this.cid(pos.symbol, pos.entryCandleOpenTime, `${attempt > 1 ? "Y" : "X"}${this.now().toString(36)}`),
        });
      } catch (e) {
        lastErr = e;
        await this.event("error", "CLOSE_FAILED", pos.symbol, `market close (${reason}) attempt ${attempt}/${attempts} failed: ${errMsg(e)}`);
        if (opts.recheckOnFailure || opts.emergency) {
          // E.g. the exchange stop filled first and the reduce-only order was rejected: nothing to do.
          const still = await ex.getPosition(pos.symbol).catch(() => undefined);
          if (still === null) {
            await this.event("warn", "CLOSE_RACED", pos.symbol, `market close (${reason}) rejected but the position is already gone: ${errMsg(e)}`);
            return { flat: true, patch: null };
          }
        }
        continue;
      }
      const px = fill.executedQty > 0 ? (fill.avgPrice > 0 ? fill.avgPrice : await this.orderFillPrice(pos.symbol, closingSide(pos.side), fill.orderId)) : null;
      if (fill.executedQty > 0 && px === null) unpriced = true;
      doneQty += fill.executedQty;
      doneValue += (px ?? 0) * fill.executedQty;
      if (fill.executedQty < pos.quantity - QTY_EPS) {
        await this.event("error", "PARTIAL_CLOSE", pos.symbol, `closed ${fill.executedQty} of ${pos.quantity}`);
        if (opts.emergency && fill.executedQty > 0 && attempt < attempts) {
          pos.quantity -= fill.executedQty; // retry the unprotected remainder
          continue;
        }
        // Keep the row open; reconcile adopts the remaining quantity and re-protects it.
        this.issues.set(pos.symbol, `partial close ${fill.executedQty} of ${pos.quantity}`);
        if (opts.emergency) await this.criticalFailure(pos.symbol, `emergency close (${reason}) only partly filled`);
        return { flat: false, patch: null };
      }
      await this.cancelOurStops(pos.symbol, await ex.getOpenStops(pos.symbol).catch(() => [] as StopOrder[]));
      const exitPrice: number | null = unpriced || !(doneQty > 0) ? null : doneValue / doneQty;
      if (exitPrice === null) {
        await this.event("error", "FILL_PRICE_MISSING", pos.symbol, `market close (${reason}) filled without a price; PnL unknown, check the exchange trade history`);
      }
      // The one PnL computation from the exchange's fills: partial exits and earlier reductions included.
      const pnl = await this.computePnl(pos);
      const booked = pnl !== null && pnl.flat && pnl.net !== null;
      if (pnl !== null && !pnl.flat) await this.event("warn", "PNL_PENDING", pos.symbol, `position ${pos.id}: exit fills ${pnl.exitQty} of ${pnl.entryQty} visible; PnL booked once they add up`);
      const realizedPnl = booked ? pnl.net : null;
      const fees = booked ? pnl.fees : null;
      const exitTime = booked ? pnl.exitTime! : this.now();
      const bookedExit = booked ? pnl.exitPrice : exitPrice;
      pos.status = "CLOSED";
      await this.notify("warn", `${pos.symbol} closed at market (${reason}) @ ${exitPrice ?? "unknown price"}`);
      return { flat: true, patch: { status: "CLOSED", exitPrice: bookedExit, exitTime, exitReason: reason, realizedPnl, fees } };
    }
    if (opts.emergency) {
      await this.criticalFailure(pos.symbol, `stop placement and ${attempts} market close attempts failed (${reason}): ${errMsg(lastErr)}`);
    } else {
      // Could not close and could not protect: stop all trading and alert a human.
      await this.tripKillSwitch(`${pos.symbol}: market close failed (${reason}): ${errMsg(lastErr)}`);
    }
    return { flat: false, patch: null };
  }

  private async cancelOurStops(symbol: string, stops: StopOrder[]): Promise<void> {
    for (const s of stops.filter((x) => this.isOurs(x.clientId))) {
      try {
        await this.d.exchange.cancelStop(symbol, s.id);
      } catch (e) {
        await this.event("warn", "CANCEL_STOP_FAILED", symbol, errMsg(e));
      }
    }
  }

  // ---------- bookkeeping ----------

  private async trackEquity(b: AccountBalance): Promise<void> {
    const { repo, cfg } = this.d;
    const now = this.now();
    // A null peak (e.g. reset when the kill switch is turned off) is re-seeded from current equity.
    const peak = Math.max((await repo.getState<number>("equityPeak")) ?? b.equity, b.equity);
    await repo.setState("equityPeak", peak);
    const today = new Date(now).toISOString().slice(0, 10);
    const day = await repo.getState<DayStart>("dayStart");
    if (!day || day.day !== today) await repo.setState<DayStart>("dayStart", { day: today, equity: b.equity });
    const bucket = Math.floor(now / 900_000) * 900_000; // one equity point per 15 minutes
    await repo.recordEquity(bucket, b.equity);
    if (peak > 0 && (peak - b.equity) / peak >= cfg.maxDrawdown) {
      await this.tripKillSwitch(`Max drawdown reached: equity ${b.equity.toFixed(2)} vs peak ${peak.toFixed(2)}`);
    }
  }

  /** Never throws: a logging failure must not abort position handling. */
  /**
   * Never throws and never blocks: the write is started and not awaited (the repo call is bounded),
   * so a stalled database cannot delay protection or an emergency close. Errors are logged.
   */
  private async event(level: "info" | "warn" | "error", kind: string, symbol: string | null, message: string, data?: unknown) {
    try {
      void this.d.repo.recordEvent({ level, kind, symbol, message, data, createdAt: this.now() })
        .catch((e) => console.error(JSON.stringify({ level: "error", msg: "event write failed", kind, symbol, message, error: errMsg(e) })));
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "event write failed", kind, symbol, message, error: errMsg(e) }));
    }
  }

  /** Never throws and never blocks trading for long (the notifier has its own timeout). */
  private async notify(level: "info" | "warn" | "error", text: string) {
    try {
      await this.d.notifier.send(level, text);
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "notify failed", text, error: errMsg(e) }));
    }
  }
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

const QTY_EPS = 1e-9;
/** Closed rows without a PnL are retried this often, for this long. */
/** Startup PnL audit (read-only): closed rows of the last 30 days, at most 20. */
const PNL_AUDIT_WINDOW_MS = 30 * 86_400_000;
const PNL_AUDIT_MAX = 20;
const WALLET_RECON_EVERY_MS = 86_400_000;
/** Binance keeps income history for about 3 months. */
const INCOME_HISTORY_MS = 85 * 86_400_000;
const WALLET_RECON_TOLERANCE = 0.01;
const WALLET_RECON_BUDGET_MS = 20_000;
const INCOME_ROWS_KEPT = 5000;
const WALLET_RECON_STATE = "walletReconAt";
/** Per-asset wallet balances at the last reconciliation: the start of the next per-asset interval. */
const WALLET_ASSETS_STATE = "walletAssets";
/** USDT wallet balance (USDT asset only) at the first reconciliation with per-asset balances. Never moved. */
const WALLET_USDT_STATE = "walletUsdtStart";
interface UsdtAnchor { at: number; usdt: number; otherHeld: boolean }
const PNL_SWEEP_MS = 5 * 60_000;
const PNL_RETRY_WINDOW_MS = 14 * 86_400_000;
/**
 * Stops that really protect `pos`: placed by this bot (client id prefix), on the closing side,
 * covering the whole quantity, with a trigger at least as protective as `wanted` (one tick of
 * rounding allowed). Tightest first.
 */
export function validStops(stops: StopOrder[], pos: Pick<PositionRow, "side" | "quantity">, wanted: number, tick: number,
  isOurs: (clientId: string) => boolean = (id) => id.startsWith(CLIENT_PREFIX)): StopOrder[] {
  const side = closingSide(pos.side);
  const tol = tick * 1.01;
  return stops
    .filter((s) => isOurs(s.clientId) && s.side === side && s.quantity >= pos.quantity - QTY_EPS
      && Number.isFinite(s.stopPrice) && s.stopPrice > 0
      && (pos.side === "LONG" ? s.stopPrice >= wanted - tol : s.stopPrice <= wanted + tol))
    .sort((a, b) => (pos.side === "LONG" ? b.stopPrice - a.stopPrice : a.stopPrice - b.stopPrice));
}
