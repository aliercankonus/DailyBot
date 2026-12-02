// Owner 2026-12-02 (B): wallet reconciliation from the exchange's account ledger, every movement by category.
import { describe, expect, it } from "vitest";
import { MemoryRepo } from "../src/db/repo.js";
import { Engine, type EngineConfig } from "../src/engine/engine.js";
import { BinanceFutures } from "../src/exchange/binanceFutures.js";
import type { IncomeRow } from "../src/exchange/types.js";
import { reconcileWallet, reconLines } from "../src/report/walletRecon.js";
import { createTrendBreakout } from "../src/strategy/trendBreakout.js";
import { candlesFromCloses, FakeExchange, H4, uptrend } from "./helpers.js";

const r = (type: string, amount: number, time = 10, asset = "USDT"): IncomeRow => ({ time, type, asset, amount, symbol: "BTCUSDT", tranId: `${type}${time}${amount}`, tradeId: "" });

describe("reconcileWallet", () => {
  it("explains the wallet change by category: realized + funding - fees + deposits - withdrawals + other", () => {
    const rows = [r("REALIZED_PNL", 62.5), r("REALIZED_PNL", -20.6), r("COMMISSION", -1.2), r("COMMISSION", -0.8), r("FUNDING_FEE", 0.12), r("FUNDING_FEE", -0.11),
      r("TRANSFER", 100), r("TRANSFER", -30), r("INSURANCE_CLEAR", -0.5), r("COMMISSION", -0.01, 10, "BNB"), r("REALIZED_PNL", 999, 99)];
    const w = reconcileWallet(rows, { since: 0, until: 50, walletStart: 5000, walletEnd: 5109.41 });
    expect(w.realized).toBeCloseTo(41.9, 9);
    expect(w.fees).toBeCloseTo(2, 9);
    expect(w.funding).toBeCloseTo(0.01, 9);
    expect([w.deposits, w.withdrawals]).toEqual([100, 30]);
    expect(w.other).toEqual({ INSURANCE_CLEAR: -0.5 });
    expect(w.otherAssets).toEqual({ BNB: { COMMISSION: -0.01 } }); // listed, never mixed into the USDT wallet
    expect(w.tradeNet).toBeCloseTo(39.91, 9);
    expect(w.residual).toBeCloseTo(0, 9); // the row at t=99 is outside the window
    const lines = reconLines(w, { net: 39.91, comparable: true, why: null });
    expect(lines[0]).toContain("every movement explained");
    expect(lines[0]).toContain("deposits 100.00 - withdrawals 30.00");
    expect(lines[1]).toContain("BNB");
    expect(lines[2]).toContain("| matches");
  });

  it("a deposit makes a plain wallet match impossible to fake: the transfer is shown, the trade part is compared alone", () => {
    // Wallet +38.59 from trades and a 50 USDT deposit: the old check (wallet change vs booked) would say 88.59 vs 38.59.
    const w = reconcileWallet([r("REALIZED_PNL", 40), r("COMMISSION", -1.41), r("TRANSFER", 50)], { since: 0, until: 50, walletStart: 5000, walletEnd: 5088.59 });
    expect(w.residual).toBeCloseTo(0, 9);
    expect(reconLines(w, { net: 38.59, comparable: true, why: null })[1]).toContain("| matches");
    // An unexplained movement (no income row for it) is flagged.
    const bad = reconcileWallet([r("REALIZED_PNL", 40), r("COMMISSION", -1.41)], { since: 0, until: 50, walletStart: 5000, walletEnd: 5088.59 });
    expect(bad.residual).toBeCloseTo(50, 9);
    expect(reconLines(bad, { net: 38.59, comparable: true, why: null })[0]).toContain("CHECK: unexplained wallet movement");
    expect(reconLines(bad, { net: 30, comparable: true, why: null })[1]).toContain("CHECK: does not match");
  });
});

describe("Binance income history", () => {
  it("reads all types and assets in 7-day windows, pages at the last time without losing or repeating rows", async () => {
    const now = Date.now(), since = now - 10 * 86_400_000;
    const calls: URLSearchParams[] = [];
    const page1 = Array.from({ length: 1000 }, (_, i) => ({ incomeType: "COMMISSION", asset: "USDT", income: "-0.01", time: since + i, tranId: i, tradeId: i, symbol: "BTCUSDT" }));
    const impl = (async (url: string) => {
      const u = new URL(url);
      const p = u.searchParams;
      calls.push(p);
      const start = Number(p.get("startTime"));
      let body: unknown[] = [];
      if (start === since) body = page1;
      else if (start === since + 999) body = [page1[999], { incomeType: "TRANSFER", asset: "USDT", income: "25", time: since + 999, tranId: 5000, symbol: "" }];
      else if (start > since + 7 * 86_400_000 - 2) body = [{ incomeType: "FUNDING_FEE", asset: "USDT", income: "0.3", time: start + 5, tranId: 9, symbol: "ETHUSDT" }];
      return new Response(JSON.stringify(body), { status: 200 });
    }) as unknown as typeof fetch;
    const c = new BinanceFutures({ apiKey: "k", apiSecret: "s", baseUrl: "https://x.test", fetchImpl: impl, sleepImpl: async () => {} });
    const rows = await c.getIncome(since, now);
    expect(calls.every((p) => !p.has("incomeType") && !p.has("symbol"))).toBe(true);
    expect(rows).toHaveLength(1002); // 1000 + the transfer sharing the last millisecond + funding in the 2nd window
    expect(rows.filter((x) => x.type === "TRANSFER")[0]!.amount).toBe(25);
    expect(rows.at(-1)!.type).toBe("FUNDING_FEE");
  });

  it("refuses an unreadable row instead of reconciling around it, and reports the wallet balance", async () => {
    const impl = (async (url: string) => new Response(JSON.stringify(url.includes("/income") ? [{ incomeType: "X", asset: "USDT", income: "abc", time: 1 }]
      : { totalMarginBalance: "5040", availableBalance: "5000", totalWalletBalance: "5038.59" }), { status: 200 })) as unknown as typeof fetch;
    const c = new BinanceFutures({ apiKey: "k", apiSecret: "s", baseUrl: "https://x.test", fetchImpl: impl, sleepImpl: async () => {} });
    await expect(c.getIncome(Date.now() - 1000, Date.now())).rejects.toThrow(/unreadable/);
    expect(await c.getBalance()).toEqual({ equity: 5040, available: 5000, wallet: 5038.59 });
    await expect(c.getIncome(Date.now() - 1000, Date.now(), Date.now() - 1)).rejects.toThrow(/time budget/);
  });
});

describe("engine wallet reconciliation", () => {
  const cfg: EngineConfig = {
    symbols: ["BTCUSDT"], interval: "4h", intervalMs: H4, riskPerTrade: 0.01, maxLeverage: 3,
    maxOpenPositions: 3, dailyLossLimit: 0.03, maxDrawdown: 0.15, maxCandleDelayMs: 15 * 60_000, roundTripCostPct: 0.002,
  };
  const candles = candlesFromCloses(uptrend());
  function setup(income: IncomeRow[], wallet: number) {
    const ex = new FakeExchange() as FakeExchange & { getIncome?: (a: number, b: number) => Promise<IncomeRow[]> };
    ex.candles.BTCUSDT = candles;
    ex.now = candles.at(-1)!.closeTime + 60_000;
    ex.balance = { equity: wallet, available: wallet, wallet };
    const asked: [number, number][] = [];
    // Rows are placed inside the asked window (the reconciliation drops rows outside it).
    ex.getIncome = async (a, b) => { asked.push([a, b]); return income.map((x) => ({ ...x, time: a + 1000 })); };
    const repo = new MemoryRepo();
    repo.equity.push({ time: ex.now - 5 * 86_400_000, equity: 5000 });
    const strategy = { ...createTrendBreakout(), evaluate: () => null };
    const e = new Engine({ exchange: ex, repo, strategy, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => "P1", sleep: async () => {} });
    return { ex, repo, e, asked };
  }
  const recon = (repo: MemoryRepo) => repo.events.filter((x) => x.kind === "WALLET_RECON");

  it("records every category from the first equity snapshot to the balance read, once a day", async () => {
    const { ex, repo, e, asked } = setup([r("REALIZED_PNL", 41), r("COMMISSION", -2.41), r("TRANSFER", -10)], 5028.59);
    await e.tick();
    expect(recon(repo)).toHaveLength(1);
    const ev = recon(repo)[0]!;
    expect(ev.level).toBe("info");
    expect((ev.data as any).residual).toBeCloseTo(0, 9);
    expect((ev.data as any).withdrawals).toBe(10);
    expect((ev.data as any).incomeRows).toHaveLength(3); // raw rows kept with the event
    expect(asked[0]![0]).toBe(repo.equity[0]!.time);
    ex.now += 3600_000;
    await e.tick();
    expect(recon(repo)).toHaveLength(1); // not again within a day
    ex.now += 86_400_000;
    await e.tick();
    expect(recon(repo)).toHaveLength(2);
    // A restarted engine keeps the daily rhythm (last attempt in bot_state): no burst of reads on restart.
    const again = new Engine({ exchange: ex, repo, strategy: { ...createTrendBreakout(), evaluate: () => null }, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => "P2", sleep: async () => {} });
    ex.now += 60_000;
    await again.tick();
    expect(asked).toHaveLength(2);
  });

  it("warns on an unexplained movement and when a position was open at the starting snapshot", async () => {
    const a = setup([r("REALIZED_PNL", 41)], 5028.59);
    await a.e.tick();
    expect(recon(a.repo)[0]!.level).toBe("warn");
    const b = setup([], 5000);
    b.repo.positions.push({ id: "old", symbol: "BTCUSDT", side: "LONG", status: "CLOSED", quantity: 1, entryPrice: 1, entryTime: b.repo.equity[0]!.time - 1,
      entryCandleOpenTime: 0, initialStop: 0.5, stop: 0.5, stopOrderId: null, leverage: 1, riskAmount: 1, exitPrice: 1, exitTime: b.repo.equity[0]!.time + 1,
      exitReason: "X", realizedPnl: 0, fees: 0, strategy: "t", plannedRisk: null, entryQuantity: 1 });
    await b.e.tick();
    const ev = recon(b.repo)[0]!;
    expect(ev.level).toBe("warn");
    expect((ev.data as any).heldAtStart).toBe(true);
  });

  it("an income read failure does not degrade the tick", async () => {
    const { ex, repo, e } = setup([], 5000);
    ex.getIncome = async () => { throw new Error("418 banned"); };
    const res = await e.tick();
    expect(repo.events.some((x) => x.kind === "WALLET_RECON_FAILED")).toBe(true);
    expect(res.healthy).toBe(true);
    expect(res.status).toBe("healthy");
  });

  it("is skipped without the exchange's wallet balance (paper)", async () => {
    const { ex, repo, e } = setup([], 5000);
    ex.balance = { equity: 5000, available: 5000 };
    await e.tick();
    expect(recon(repo)).toHaveLength(0);
  });
});
