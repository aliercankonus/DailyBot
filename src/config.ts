import { z } from "zod";

const INTERVAL_MS: Record<string, number> = {
  "15m": 900_000, "30m": 1_800_000, "1h": 3_600_000, "2h": 7_200_000, "4h": 14_400_000, "6h": 21_600_000,
  "8h": 28_800_000, "12h": 43_200_000, "1d": 86_400_000,
};

const pct = z.coerce.number().gt(0).lt(1);

/**
 * Trading endpoints per mode, compared as exact parsed origins (scheme + host + port), never as
 * substrings. Testnet can never reach the production trading API, live never a demo one, and paper
 * places no orders at all.
 */
export const TRADING_ORIGINS = {
  testnet: ["https://demo-fapi.binance.com", "https://testnet.binancefuture.com"],
  live: ["https://fapi.binance.com"],
} as const;
/** Public market data (no API key is ever sent there). */
const MARKET_DATA_ORIGINS = ["https://fapi.binance.com", "https://demo-fapi.binance.com", "https://testnet.binancefuture.com"];

/** Exact origin of an endpoint URL; throws on anything but a bare https origin from `allowed`. */
export function checkedOrigin(name: string, raw: string, allowed: readonly string[]): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error(`${name} is not a valid URL`);
  }
  if (u.protocol !== "https:") throw new Error(`${name} must use https`);
  if (u.username || u.password) throw new Error(`${name} must not contain credentials`);
  if ((u.pathname !== "/" && u.pathname !== "") || u.search || u.hash) throw new Error(`${name} must be a bare origin (no path, query or fragment)`);
  if (!allowed.includes(u.origin)) throw new Error(`${name} origin ${u.origin} is not allowed here (allowed: ${allowed.join(", ")})`);
  return u.origin;
}

const Env = z.object({
  MODE: z.enum(["paper", "testnet", "live"]).default("paper"),
  CONFIRM_LIVE: z.string().optional(),
  BINANCE_API_KEY: z.string().default(""),
  BINANCE_API_SECRET: z.string().default(""),
  BINANCE_BASE_URL: z.string().url().optional(),
  /**
   * Testnet only: read candles and funding (the strategy's inputs) from this public market-data URL
   * (e.g. https://fapi.binance.com) instead of the demo exchange; orders, stops and the account stay
   * on BINANCE_BASE_URL. Unset = everything from BINANCE_BASE_URL.
   */
  MARKET_DATA_BASE_URL: z.string().url().optional(),
  BINANCE_STOP_API: z.enum(["algo", "legacy", "auto"]).default("auto"),
  SYMBOLS: z.string().default("BTCUSDT,ETHUSDT,SOLUSDT,BNBUSDT,XRPUSDT"),
  INTERVAL: z.string().refine((v) => Object.hasOwn(INTERVAL_MS, v), "unsupported interval").default("4h"),
  /**
   * Which strategy the engine trades: a trades strategy from src/strategy/registry.ts (presets
   * allowed, e.g. "trendlv+timestop"; its interval overrides INTERVAL) or a weight strategy from
   * src/strategy/weightRegistry.ts (e.g. "donchianls"). Validated when the engine starts.
   */
  STRATEGY: z.string().regex(/^[a-z0-9+]+$/, "STRATEGY must be a strategy name").default("trend"),
  /** Shown in notifications so several engines can share one Telegram chat. */
  BOT_NAME: z.string().max(32).optional(),
  /** Main database holding engine_accounts; testnet/live engines register their API key there. */
  REGISTRY_DATABASE_URL: z.string().optional(),
  /** "1" skips the one-account-per-engine check in testnet/live (logged at start). Not recommended. */
  ALLOW_UNREGISTERED_ACCOUNT: z.enum(["0", "1"]).default("0"),
  RISK_PER_TRADE: pct.max(0.02, "risk per trade above 2% is refused").default(0.005),
  MAX_LEVERAGE: z.coerce.number().int().min(1).max(5).default(3),
  MAX_OPEN_POSITIONS: z.coerce.number().int().min(1).max(10).default(3),
  DAILY_LOSS_LIMIT: pct.default(0.03),
  MAX_DRAWDOWN: pct.default(0.15),
  PAPER_START_BALANCE: z.coerce.number().positive().default(10_000),
  TAKER_FEE: z.coerce.number().min(0).max(0.01, "TAKER_FEE above 1% is not plausible").default(0.0005),
  SLIPPAGE: z.coerce.number().min(0).max(0.05, "SLIPPAGE above 5% is not plausible").default(0.0005),
  DATABASE_URL: z.string().default("postgres://trader:trader@localhost:5432/trader"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  API_TOKEN: z.string().min(24, "API_TOKEN must be at least 24 characters").optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
  TICK_SECONDS: z.coerce.number().int().min(15).default(60),
  /** Dead man's switch (e.g. healthchecks.io): pinged after a successful tick, at most every 5 minutes. */
  HEALTHCHECK_URL: z.string().url().refine((u) => u.startsWith("https://"), "HEALTHCHECK_URL must be https").optional(),
});

/**
 * Which process is loading the config. Each container only receives the secrets it needs
 * (see docker-compose.vps.yml), so role-specific requirements are checked per role:
 * - engine: MODE=live needs CONFIRM_LIVE; testnet/live need Binance keys.
 * - api: needs API_TOKEN.
 * - migrate: only DATABASE_URL.
 */
export type ConfigRole = "engine" | "api" | "migrate";

export type AppConfig = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env, role: ConfigRole = "engine") {
  // Treat empty values (KEY= in .env) as unset.
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ""));
  const e = Env.parse(cleaned);
  if (role === "engine") {
    if (e.MODE === "live" && e.CONFIRM_LIVE !== "I_UNDERSTAND_REAL_MONEY") {
      throw new Error("MODE=live requires CONFIRM_LIVE=I_UNDERSTAND_REAL_MONEY");
    }
    if (e.MODE !== "paper" && (!e.BINANCE_API_KEY || !e.BINANCE_API_SECRET)) {
      throw new Error(`MODE=${e.MODE} requires BINANCE_API_KEY and BINANCE_API_SECRET`);
    }
    if (e.MODE !== "paper" && e.ALLOW_UNREGISTERED_ACCOUNT !== "1" && (!e.REGISTRY_DATABASE_URL || !e.BOT_NAME)) {
      throw new Error(`MODE=${e.MODE} requires REGISTRY_DATABASE_URL and BOT_NAME (one Binance account per engine); set ALLOW_UNREGISTERED_ACCOUNT=1 only for a single engine`);
    }
  }
  if (e.MARKET_DATA_BASE_URL && e.MODE !== "testnet") {
    throw new Error("MARKET_DATA_BASE_URL is for MODE=testnet only (paper and live already read real market data)");
  }
  const marketData = e.MARKET_DATA_BASE_URL ? checkedOrigin("MARKET_DATA_BASE_URL", e.MARKET_DATA_BASE_URL, MARKET_DATA_ORIGINS) : undefined;
  if (role === "api" && !e.API_TOKEN) throw new Error("API_TOKEN is required for the API process");
  // Paper reads public data from a fixed origin (src/cli/runtime.ts) and never trades: refuse a
  // trading endpoint instead of silently ignoring it.
  if (e.MODE === "paper" && e.BINANCE_BASE_URL) throw new Error("BINANCE_BASE_URL is not used in MODE=paper (no orders are sent); remove it");
  const baseUrl = e.MODE === "paper" ? "https://fapi.binance.com"
    : e.BINANCE_BASE_URL ? checkedOrigin(`BINANCE_BASE_URL (MODE=${e.MODE})`, e.BINANCE_BASE_URL, TRADING_ORIGINS[e.MODE])
    : TRADING_ORIGINS[e.MODE][0];
  return {
    ...e,
    MARKET_DATA_BASE_URL: marketData,
    baseUrl,
    symbols: e.SYMBOLS.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean),
    intervalMs: INTERVAL_MS[e.INTERVAL]!,
  };
}

export { INTERVAL_MS };
