import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

describe("config", () => {
  it("defaults to paper with safe limits and ignores empty values", () => {
    const c = loadConfig({ BINANCE_BASE_URL: "", API_TOKEN: "" });
    expect(c.MODE).toBe("paper");
    expect(c.RISK_PER_TRADE).toBe(0.005);
    expect(c.baseUrl).toBe("https://fapi.binance.com");
    expect(c.intervalMs).toBe(4 * 3600_000);
    expect(c.BINANCE_STOP_API).toBe("auto");
  });
  it("live needs explicit confirmation and keys", () => {
    expect(() => loadConfig({ MODE: "live", BINANCE_API_KEY: "k", BINANCE_API_SECRET: "s" })).toThrow(/CONFIRM_LIVE/);
    expect(() => loadConfig({ MODE: "testnet" })).toThrow(/API_KEY/);
    expect(() => loadConfig({ MODE: "testnet" }, "engine")).toThrow(/API_KEY/);
  });
  it("refuses risky settings", () => {
    expect(() => loadConfig({ RISK_PER_TRADE: "0.05" })).toThrow();
    expect(() => loadConfig({ MAX_LEVERAGE: "20" })).toThrow();
  });
  it("validates role-specific requirements per process", () => {
    // api and migrate never receive Binance keys or CONFIRM_LIVE.
    expect(loadConfig({ MODE: "live", API_TOKEN: "a".repeat(24) }, "api").MODE).toBe("live");
    expect(loadConfig({ MODE: "live", DATABASE_URL: "postgres://x@db/y" }, "migrate").DATABASE_URL).toBe("postgres://x@db/y");
    expect(() => loadConfig({ MODE: "paper" }, "api")).toThrow(/API_TOKEN/);
    expect(() => loadConfig({ API_TOKEN: "short" }, "api")).toThrow();
  });
  it("accepts every stop API mode", () => {
    for (const v of ["algo", "legacy", "auto"]) expect(loadConfig({ BINANCE_STOP_API: v }).BINANCE_STOP_API).toBe(v);
    expect(() => loadConfig({ BINANCE_STOP_API: "other" })).toThrow();
  });
  it("validates interval and numeric bounds", () => {
    expect(() => loadConfig({ INTERVAL: "toString" })).toThrow(/interval/);
    expect(() => loadConfig({ INTERVAL: "constructor" })).toThrow(/interval/);
    expect(loadConfig({ INTERVAL: "1h" }).intervalMs).toBe(3_600_000);
    expect(() => loadConfig({ TAKER_FEE: "0.02" })).toThrow();
    expect(loadConfig({ TAKER_FEE: "0.01" }).TAKER_FEE).toBe(0.01);
    expect(() => loadConfig({ SLIPPAGE: "0.06" })).toThrow();
    expect(() => loadConfig({ API_PORT: "0" })).toThrow();
    expect(() => loadConfig({ API_PORT: "65536" })).toThrow();
    expect(loadConfig({ API_PORT: "8081" }).API_PORT).toBe(8081);
  });
});

describe("environment isolation (2026-11-30)", () => {
  const keys = { BINANCE_API_KEY: "k", BINANCE_API_SECRET: "s", ALLOW_UNREGISTERED_ACCOUNT: "1" };
  it("bug: testnet refuses the production trading endpoint", () => {
    expect(() => loadConfig({ MODE: "testnet", ...keys, BINANCE_BASE_URL: "https://fapi.binance.com" })).toThrow(/testnet/);
  });
  it("checks the parsed origin, not a substring", () => {
    for (const u of [
      "https://demo-fapi.binance.com.evil.example", "https://evil.example/demo-fapi.binance.com",
      "https://user:pw@demo-fapi.binance.com", "http://demo-fapi.binance.com", "https://demo-fapi.binance.com:8443",
      "https://demo-fapi.binance.com/fapi", "https://demo-fapi.binance.com/?x=1",
    ]) expect(() => loadConfig({ MODE: "testnet", ...keys, BINANCE_BASE_URL: u }), u).toThrow();
    expect(loadConfig({ MODE: "testnet", ...keys, BINANCE_BASE_URL: "https://demo-fapi.binance.com" }).baseUrl).toBe("https://demo-fapi.binance.com");
    expect(loadConfig({ MODE: "testnet", ...keys, BINANCE_BASE_URL: "https://demo-fapi.binance.com/" }).baseUrl).toBe("https://demo-fapi.binance.com");
    expect(loadConfig({ MODE: "testnet", ...keys }).baseUrl).toBe("https://demo-fapi.binance.com");
  });
  it("live trades only on the production endpoint and still needs the explicit confirmation", () => {
    const live = { MODE: "live", ...keys, CONFIRM_LIVE: "I_UNDERSTAND_REAL_MONEY" };
    expect(loadConfig(live).baseUrl).toBe("https://fapi.binance.com");
    expect(() => loadConfig({ ...live, BINANCE_BASE_URL: "https://demo-fapi.binance.com" })).toThrow(/live/);
    expect(() => loadConfig({ ...live, BINANCE_BASE_URL: "https://example.com" })).toThrow();
    expect(() => loadConfig({ ...live, CONFIRM_LIVE: "yes" })).toThrow(/CONFIRM_LIVE/);
  });
  it("paper never trades: a trading endpoint setting is refused rather than silently ignored", () => {
    expect(() => loadConfig({ MODE: "paper", BINANCE_BASE_URL: "https://demo-fapi.binance.com" })).toThrow(/paper/);
  });
  it("market data for testnet must be a known Binance origin over https", () => {
    expect(loadConfig({ MODE: "testnet", ...keys, MARKET_DATA_BASE_URL: "https://fapi.binance.com" }).MARKET_DATA_BASE_URL).toBe("https://fapi.binance.com");
    expect(() => loadConfig({ MODE: "testnet", ...keys, MARKET_DATA_BASE_URL: "https://fapi.binance.com.evil.example" })).toThrow();
    expect(() => loadConfig({ MODE: "testnet", ...keys, MARKET_DATA_BASE_URL: "http://fapi.binance.com" })).toThrow();
  });
});
