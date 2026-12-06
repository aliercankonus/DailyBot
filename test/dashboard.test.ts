import { describe, expect, it } from "vitest";
import { thin, markPriceFeed } from "../src/dashboard/data.js";
import { buildDashboard } from "../src/dashboard/server.js";

const app = () => buildDashboard({ engines: [], prices: async () => ({ BTCUSDT: 1 }) });

describe("dashboard server", () => {
  it("opens without login (owner decision 2026-12-06) and sets security headers", async () => {
    const a = app();
    expect((await a.inject({ url: "/health" })).statusCode).toBe(200);
    const ok = await a.inject({ url: "/" });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers["www-authenticate"]).toBeUndefined();
    expect(ok.body).toContain("DailyBot");
    expect(ok.headers["x-robots-tag"]).toMatch(/noindex/);
    expect(ok.headers["content-security-policy"]).toMatch(/frame-ancestors 'none'/);
    expect((await a.inject({ url: "/api/overview" })).json().prices.BTCUSDT).toBe(1);
  });
  it("has no write endpoints", async () => {
    const a = app();
    for (const method of ["POST", "PUT", "DELETE", "PATCH"] as const) {
      expect((await a.inject({ method, url: "/api/overview" })).statusCode).toBe(404);
    }
  });
});

describe("dashboard data helpers", () => {
  it("thin keeps at most max points and the last one", () => {
    const r = thin(Array.from({ length: 1000 }, (_, i) => i), 100);
    expect(r).toHaveLength(100);
    expect(r.at(-1)).toBe(999);
  });
  it("mark price feed caches and survives failures", async () => {
    let calls = 0;
    const ok = (async () => { calls++; return new Response(JSON.stringify([{ symbol: "BTCUSDT", markPrice: "100" }, { symbol: "XRPUSDT", markPrice: "1" }])); }) as typeof fetch;
    const feed = markPriceFeed(["BTCUSDT"], ok, 15_000);
    expect(await feed(1_000_000)).toEqual({ BTCUSDT: 100 });
    await feed(1_005_000);
    expect(calls).toBe(1);
    const bad = markPriceFeed(["BTCUSDT"], (async () => { throw new Error("down"); }) as typeof fetch);
    expect(await bad(1)).toEqual({});
  });
});

describe("dashboard hardening", () => {
  it("hides database error details from the client", async () => {
    const pool = { query: async () => { throw new Error("connect ECONNREFUSED db:5432"); } } as never;
    const a = buildDashboard({ engines: [{ key: "A", label: "A", mode: "paper", strategy: "x", exitRule: "y", pool }], prices: async () => ({}) });
    const r = await a.inject({ url: "/api/overview" });
    expect(JSON.stringify(r.json())).not.toContain("ECONNREFUSED");
  });
});
