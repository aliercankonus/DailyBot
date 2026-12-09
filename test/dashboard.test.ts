import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { thin, markPriceFeed } from "../src/dashboard/data.js";
import { buildDashboard } from "../src/dashboard/server.js";

const basic = (u: string, p: string) => `Basic ${Buffer.from(`${u}:${p}`).toString("base64")}`;
const app = () => buildDashboard({ engines: [], user: "admin", password: "correct-horse-battery", prices: async () => ({ BTCUSDT: 1 }) });

describe("dashboard server", () => {
  it("bug: an empty password no longer opens the dashboard; it refuses to start", () => {
    expect(() => buildDashboard({ engines: [], user: "admin", password: "", prices: async () => ({}) })).toThrow(/DASHBOARD_PASSWORD/);
  });
  it("refuses a short password (strong random passwords only)", () => {
    expect(() => buildDashboard({ engines: [], user: "a", password: "short", prices: async () => ({}) })).toThrow(/16 characters/);
    expect(() => buildDashboard({ engines: [], user: "a", password: "a".repeat(15), prices: async () => ({}) })).toThrow(/16 characters/);
  });
  it("unauthenticated pages are refused but still get the security headers", async () => {
    const r = await app().inject({ url: "/" });
    expect(r.statusCode).toBe(401);
    expect(r.headers["x-robots-tag"]).toMatch(/noindex/);
  });
  it("requires basic auth everywhere except /health, and sets security headers", async () => {
    const a = app();
    expect((await a.inject({ url: "/health" })).statusCode).toBe(200);
    const denied = await a.inject({ url: "/" });
    expect(denied.statusCode).toBe(401);
    expect(denied.headers["www-authenticate"]).toMatch(/Basic/);
    expect((await a.inject({ url: "/api/overview", headers: { authorization: basic("admin", "wrong-password-xx") } })).statusCode).toBe(401);
    const ok = await a.inject({ url: "/", headers: { authorization: basic("admin", "correct-horse-battery") } });
    expect(ok.statusCode).toBe(200);
    expect(ok.body).toContain("DailyBot");
    expect(ok.headers["content-security-policy"]).toMatch(/frame-ancestors 'none'/);
    const ov = await a.inject({ url: "/api/overview", headers: { authorization: basic("admin", "correct-horse-battery") } });
    expect(ov.json().prices.BTCUSDT).toBe(1);
  });
  it("locks out an IP after repeated failures", async () => {
    const a = app();
    for (let i = 0; i < 10; i++) await a.inject({ url: "/", headers: { authorization: basic("admin", "nope-nope-nope") } });
    expect((await a.inject({ url: "/", headers: { authorization: basic("admin", "correct-horse-battery") } })).statusCode).toBe(429);
  });
  it("has no write endpoints, even when logged in", async () => {
    const a = app();
    for (const method of ["POST", "PUT", "DELETE", "PATCH"] as const) {
      expect((await a.inject({ method, url: "/api/overview", headers: { authorization: basic("admin", "correct-horse-battery") } })).statusCode).toBe(404);
    }
  });
  it("HEAD, OPTIONS and unknown methods need the login too", async () => {
    const a = app();
    for (const method of ["HEAD", "OPTIONS", "POST", "DELETE"] as const) {
      expect((await a.inject({ method, url: "/" })).statusCode, method).toBe(401);
    }
  });
  it("the dashboard process refuses to start with a missing or short password and never logs it", () => {
    for (const pw of [undefined, "", "tooShortPw1", "a".repeat(15)]) {
      const env: Record<string, string> = { PATH: process.env.PATH ?? "", DASH_DB_A: "postgres://x@127.0.0.1:1/x" };
      if (pw !== undefined) env.DASHBOARD_PASSWORD = pw;
      const r = spawnSync("npx", ["tsx", "src/cli/dashboard.ts"], { env, encoding: "utf8", timeout: 30_000 });
      expect(r.status, String(pw)).toBe(1);
      expect(r.stderr).toMatch(/refusing to start without login/);
      if (pw) expect(r.stdout + r.stderr).not.toContain(pw);
    }
  }, 60_000);
  it("login restored (owner 2026-12-09): no page or API route is open without it", async () => {
    const a = app();
    for (const url of ["/", "/api/overview", "/index.html", "/api/overview?x=1", "/healthz", "/health/../"]) {
      expect((await a.inject({ url })).statusCode, url).toBe(401);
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
  it("a spoofed X-Forwarded-For does not reset the lockout (one trusted hop)", async () => {
    const a = app();
    for (let i = 0; i < 10; i++) {
      await a.inject({ url: "/", remoteAddress: "10.0.0.2", headers: { "x-forwarded-for": `1.2.3.${i}, 9.9.9.9`, authorization: basic("admin", "nope-nope-nope") } });
    }
    const r = await a.inject({ url: "/", remoteAddress: "10.0.0.2", headers: { "x-forwarded-for": "5.5.5.5, 9.9.9.9", authorization: basic("admin", "correct-horse-battery") } });
    expect(r.statusCode).toBe(429);
  });
  it("hides database error details from the client", async () => {
    const pool = { query: async () => { throw new Error("connect ECONNREFUSED db:5432"); } } as never;
    const a = buildDashboard({ engines: [{ key: "A", label: "A", mode: "paper", strategy: "x", exitRule: "y", pool }], user: "admin", password: "correct-horse-battery", prices: async () => ({}) });
    const r = await a.inject({ url: "/api/overview", headers: { authorization: basic("admin", "correct-horse-battery") } });
    expect(JSON.stringify(r.json())).not.toContain("ECONNREFUSED");
  });
});
