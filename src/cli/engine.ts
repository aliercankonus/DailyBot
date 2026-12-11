// Long-running engine process. Ticks every TICK_SECONDS, never overlapping.
// A Postgres advisory lock guarantees a single engine instance per database.
import { writeFile } from "node:fs/promises";
import { loadConfig } from "../config.js";
import { PgRepo } from "../db/pgRepo.js";
import { Engine } from "../engine/engine.js";
import { INTERVAL_MS } from "../config.js";
import { getStrategy } from "../strategy/registry.js";
import { delayUntilNextCandleTick } from "../engine/candleSchedule.js";
import { STRATEGY_WINDOW } from "../strategy/types.js";
import { DEFAULT_WEIGHTS_ENGINE, WeightsEngine } from "../engine/weightsEngine.js";
import { assessTick, HealthTracker } from "../engine/health.js";
import { clientPrefixFor, longestClientId, type TickResult } from "../engine/engine.js";
import { isWeightStrategy, validateEngineStrategy, WEIGHT_STRATEGIES } from "../strategy/weightRegistry.js";
import { makeExchange, makeNotifier, makePool } from "./runtime.js";
import { registerEngineAccount } from "../db/accountRegistry.js";

const ENGINE_LOCK_ID = 727_001;
/** mtime is checked by the compose healthcheck (stale after 5 minutes). */
/** Readiness: written only after a tick that left the engine ready to trade (the container healthcheck reads it). */
const HEARTBEAT_FILE = "/tmp/engine-heartbeat";
/** Liveness: written after every tick that ran to the end, whatever its status. */
const ALIVE_FILE = "/tmp/engine-alive";
const SHUTDOWN_DEADLINE_MS = 45_000;
const LOCK_CHECK_TIMEOUT_MS = 10_000;
const STARTUP_FAILURE_DELAY_MS = 30_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const log = (level: "info" | "warn" | "error" | "fatal", msg: string, extra: Record<string, unknown> = {}) =>
  (level === "info" ? console.log : console.error)(JSON.stringify({ level, msg, ...extra, time: new Date().toISOString() }));
function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let t: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error(`${what} timed out after ${ms}ms`)), ms); });
  return Promise.race([p, timeout]).finally(() => clearTimeout(t));
}

const cfg = loadConfig(process.env, "engine");
// Fail fast on a bad STRATEGY, before taking the lock or creating an exchange client. Wait before
// exiting so `restart: unless-stopped` does not turn a config error into a tight crash loop.
try {
  validateEngineStrategy(cfg.STRATEGY, cfg.MAX_LEVERAGE, (n) => getStrategy(n), cfg.MODE);
} catch (e) {
  console.error(JSON.stringify({ level: "fatal", msg: "invalid STRATEGY configuration", error: e instanceof Error ? e.message : String(e), time: new Date().toISOString() }));
  await new Promise((r) => setTimeout(r, 30_000));
  process.exit(1);
}
// A real exchange account may be traded by one engine only (see src/db/accountRegistry.ts).
if (cfg.MODE !== "paper" && cfg.ALLOW_UNREGISTERED_ACCOUNT === "1") {
  console.error(JSON.stringify({ level: "warn", msg: "ALLOW_UNREGISTERED_ACCOUNT=1: the one-account-per-engine check is OFF", time: new Date().toISOString() }));
} else if (cfg.MODE !== "paper") {
  const reg = makePool({ DATABASE_URL: cfg.REGISTRY_DATABASE_URL! });
  try {
    await registerEngineAccount(reg, cfg.BINANCE_API_KEY, cfg.BOT_NAME!, new URL(cfg.DATABASE_URL).pathname.slice(1));
  } catch (e) {
    console.error(JSON.stringify({ level: "fatal", msg: "account registry check failed", error: e instanceof Error ? e.message : String(e), time: new Date().toISOString() }));
    await new Promise((r) => setTimeout(r, 30_000));
    process.exit(1);
  } finally {
    await reg.end().catch(() => {});
  }
}
const baseNotifier = makeNotifier(cfg);
const notifier = cfg.BOT_NAME ? { send: (level: Parameters<typeof baseNotifier.send>[0], text: string) => baseNotifier.send(level, `[${cfg.BOT_NAME}] ${text}`) } : baseNotifier;
const pool = makePool(cfg, { bounded: true });
const lockClient = await pool.connect();
// If the session holding the advisory lock dies, the lock is gone: another engine may start.
lockClient.on("error", (e) => {
  log("fatal", "advisory-lock connection error; lock possibly lost, exiting", { error: errMsg(e) });
  process.exit(1);
});
const { rows } = await lockClient.query("SELECT pg_try_advisory_lock($1) AS ok", [ENGINE_LOCK_ID]);
if (!rows[0]?.ok) {
  console.error("Another engine instance holds the lock. Exiting.");
  process.exit(1);
}

let running = false;
let stopping = false;
const health = new HealthTracker(5);
let interval: NodeJS.Timeout | undefined;
/** Candle-aligned extra ticks (src/engine/candleSchedule.ts); candle engines only. */
let candleTimer: NodeJS.Timeout | undefined;
let persist: () => Promise<void> = async () => {};

async function persistSafely(context: string) {
  try {
    await withTimeout(persist(), 10_000, "persist");
    return true;
  } catch (e) {
    log("error", "persist failed", { context, error: errMsg(e) });
    return false;
  }
}

async function shutdown(sig: string) {
  if (stopping) return;
  stopping = true;
  if (interval) clearInterval(interval);
  if (candleTimer) clearTimeout(candleTimer);
  log("info", `${sig}: waiting for current tick, then exiting`);
  const deadline = setTimeout(() => {
    log("fatal", `SHUTDOWN DEADLINE EXCEEDED (${SHUTDOWN_DEADLINE_MS / 1000}s): tick still running, persisting and exiting with code 1`);
    void persistSafely("shutdown deadline").finally(() => process.exit(1));
  }, SHUTDOWN_DEADLINE_MS);
  while (running) await sleep(200);
  await persistSafely("shutdown");
  clearTimeout(deadline);
  lockClient.release();
  await pool.end().catch(() => {});
  process.exit(0);
}
// Registered right after taking the lock, so a stop during startup is handled too.
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

/** External dead man's switch: a missed ping (engine or VPS down) makes the monitoring service alert. */
const HEALTHCHECK_EVERY_MS = 5 * 60_000;
let lastPing = 0;
async function pingHealthcheck() {
  if (!cfg.HEALTHCHECK_URL || Date.now() - lastPing < HEALTHCHECK_EVERY_MS) return;
  lastPing = Date.now();
  try {
    const res = await fetch(cfg.HEALTHCHECK_URL, { method: "POST", body: `tick ok ${cfg.MODE}`, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) log("warn", "healthcheck ping failed", { status: res.status });
  } catch (e) {
    log("warn", "healthcheck ping failed", { error: e instanceof Error ? e.name : "error" });
  }
}

async function tick(engine: { tick(): Promise<TickResult | void> }) {
  if (running || stopping) return;
  running = true;
  const t0 = Date.now();
  let ok = false;
  let completed = false;
  let status = "failed";
  try {
    // Cheap liveness probe on the lock session: if it fails the lock may be lost.
    try {
      await withTimeout(lockClient.query("SELECT 1"), LOCK_CHECK_TIMEOUT_MS, "lock check");
    } catch (e) {
      log("fatal", "advisory-lock connection check failed; lock possibly lost, exiting", { error: errMsg(e) });
      await notifier.send("error", `Engine exiting: lock connection check failed (${errMsg(e)})`);
      process.exit(1);
    }
    const verdict = assessTick(await engine.tick());
    completed = true;
    ok = verdict.healthy;
    status = verdict.status;
    const h = health.record(verdict);
    if (!ok) log("error", "tick not ready", { status, problems: verdict.problems, consecutive: h.consecutive });
    if (h.alert === "unhealthy") await notifier.send("error", `Engine not ready for ${h.consecutive} ticks (${status}): ${verdict.problems.join("; ").slice(0, 500)}`);
    if (h.alert === "recovered") await notifier.send("info", "Engine healthy again");
  } catch (e) {
    const msg = errMsg(e);
    const h = health.record({ healthy: false, status: "failed", problems: [msg] });
    log("error", "tick failed", { error: msg, consecutive: h.consecutive });
    if (h.alert === "unhealthy") await notifier.send("error", `Engine: ${h.consecutive} consecutive tick failures. Last: ${msg}`);
  } finally {
    // Paper fills already happened in memory, so persist even after a failed tick. The heartbeat
    // and the external ping are written only for a HEALTHY tick (see src/engine/health.ts).
    const persisted = await persistSafely(ok ? "tick" : "failed tick");
    if (completed) await writeFile(ALIVE_FILE, String(Date.now())).catch((e) => log("error", "liveness write failed", { error: errMsg(e) }));
    if (ok && persisted) {
      await writeFile(HEARTBEAT_FILE, String(Date.now())).catch((e) => log("error", "heartbeat write failed", { error: errMsg(e) }));
      log("info", "tick", { ms: Date.now() - t0, mode: cfg.MODE, status });
      await pingHealthcheck();
    }
    running = false;
  }
}

try {
  const repo = new PgRepo(pool);
  const ex = await makeExchange(cfg, repo);
  persist = ex.persist;
  if (isWeightStrategy(cfg.STRATEGY)) {
    // Weight strategy (e.g. G-LS): daily rebalance to target weights, catastrophic stop per position.
    // Its stop handling has not had the 2026-11-30 execution-safety rework (it cancels the old stop
    // before placing the new one and protects only after the whole rebalance): paper only until it has.
    if (cfg.MODE !== "paper") throw new Error(`weight strategy ${cfg.STRATEGY} is allowed in MODE=paper only until WeightsEngine gets the execution-safety rework`);
    const strategy = WEIGHT_STRATEGIES[cfg.STRATEGY]!();
    const engine = new WeightsEngine({
      exchange: ex.exchange, repo, notifier, strategy,
      cfg: { ...DEFAULT_WEIGHTS_ENGINE, symbols: cfg.symbols, maxLeverage: cfg.MAX_LEVERAGE, maxDrawdown: cfg.MAX_DRAWDOWN },
    });
    await notifier.send("info", `Engine started: mode=${cfg.MODE} strategy=${strategy.name} symbols=${cfg.symbols.length} (daily rebalance)`);
    await tick(engine);
    if (!stopping) interval = setInterval(() => void tick(engine), cfg.TICK_SECONDS * 1000);
  } else {
  // The strategy decides its own candle interval, so live always matches what was backtested.
  const strategy = getStrategy(cfg.STRATEGY).create();
  const intervalMs = INTERVAL_MS[strategy.interval];
  if (!intervalMs) throw new Error(`strategy interval ${strategy.interval} is not supported`);
  // Partial take-profits exist only in the backtest so far; trading without them live would not
  // be the strategy that was tested.
  if (strategy.window !== undefined && strategy.window > STRATEGY_WINDOW) throw new Error(`strategy ${cfg.STRATEGY} needs ${strategy.window} candles (backtest-only research strategy)`);
  if (strategy.takeProfit) throw new Error(`strategy ${cfg.STRATEGY} uses partial take-profits, which the live engine does not support yet`);
  if (strategy.interval !== cfg.INTERVAL) log("info", `INTERVAL=${cfg.INTERVAL} ignored; strategy ${cfg.STRATEGY} uses ${strategy.interval}`);
  // Per-engine client-id prefix, so engines that might share an account never touch each other's orders.
  const clientPrefix = clientPrefixFor(cfg.BOT_NAME);
  for (const s of cfg.symbols) {
    if (longestClientId(s, clientPrefix) > 36) throw new Error(`symbol ${s} is too long for Binance client ids with prefix ${clientPrefix}`);
  }
  const engine = new Engine({
    exchange: ex.exchange, repo, notifier, strategy, clientPrefix,
    cfg: {
      symbols: cfg.symbols, interval: strategy.interval, intervalMs, riskPerTrade: cfg.RISK_PER_TRADE,
      maxLeverage: cfg.MAX_LEVERAGE, maxOpenPositions: cfg.MAX_OPEN_POSITIONS, dailyLossLimit: cfg.DAILY_LOSS_LIMIT,
      maxDrawdown: cfg.MAX_DRAWDOWN, maxCandleDelayMs: 15 * 60_000,
      roundTripCostPct: 2 * (cfg.TAKER_FEE + cfg.SLIPPAGE),
      slippage: cfg.SLIPPAGE,
    },
  });
  await notifier.send("info", `Engine started: mode=${cfg.MODE} strategy=${strategy.name} symbols=${cfg.symbols.join(",")} interval=${strategy.interval} risk=${cfg.RISK_PER_TRADE * 100}%`);
  await tick(engine);
  if (!stopping) interval = setInterval(() => void tick(engine), cfg.TICK_SECONDS * 1000);
  // Extra ticks right after each candle close so the 30/15 confirmation finishes ~50 s after the close
  // instead of on the next regular ticks. tick() never overlaps: a busy engine simply skips one. The next
  // slot is computed from now + 1 s so a timer that fires a little early never re-arms the same slot.
  const scheduleCandleTick = (from: number) => {
    if (stopping) return;
    candleTimer = setTimeout(() => {
      void tick(engine)
        .catch((e) => log("error", "candle tick failed", { error: errMsg(e) }))
        .finally(() => scheduleCandleTick(Date.now() + 1_000));
    }, delayUntilNextCandleTick(Date.now(), from, intervalMs));
  };
  scheduleCandleTick(Date.now());
  }
} catch (e) {
  // Delay before exiting so `restart: unless-stopped` does not turn this into a tight crash loop.
  log("fatal", "engine startup failed", { error: errMsg(e) });
  await notifier.send("error", `Engine startup failed: ${errMsg(e)}. Retrying in ${STARTUP_FAILURE_DELAY_MS / 1000}s.`);
  await sleep(STARTUP_FAILURE_DELAY_MS);
  if (!stopping) process.exit(1);
}
