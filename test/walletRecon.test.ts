// Owner 2026-12-02 (B): wallet reconciliation from the exchange's account ledger, every movement by category.
import { describe, expect, it } from "vitest";
import { MemoryRepo } from "../src/db/repo.js";
import { Engine, type EngineConfig } from "../src/engine/engine.js";
import { BinanceFutures } from "../src/exchange/binanceFutures.js";
import type { IncomeRow } from "../src/exchange/types.js";
import { incomeCoverage, reconcileAssets, reconcileWallet, reconLines, type ReconContext } from "../src/report/walletRecon.js";
import { createTrendBreakout } from "../src/strategy/trendBreakout.js";
import { candlesFromCloses, FakeExchange, H4, uptrend, primed } from "./helpers.js";

const r = (type: string, amount: number, time = 10, asset = "USDT", tradeId = ""): IncomeRow => ({ time, type, asset, amount, symbol: "BTCUSDT", tranId: `${type}${time}${amount}`, tradeId });
const full = (o: Partial<ReconContext> = {}): ReconContext => ({ bookedNet: 0, notComparable: null, coverage: { matched: 1, fills: 1, missing: [], mismatched: [], unattributed: [] }, truncated: false, ...o });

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
    const lines = reconLines(w, full({ bookedNet: 39.91 }));
    expect(lines[0]).toContain("residual 0.00");
    expect(lines[0]).toContain("deposits 100.00 - withdrawals 30.00");
    expect(lines[1]).toContain("BNB");
    // A BNB commission is never converted or added: the verdict is not a match.
    expect(lines.at(-1)).toMatch(/NOT MATCHED .*BNB not reconciled \(no BNB wallet balance\)/);
  });

  it("a deposit makes a plain wallet match impossible to fake: the transfer is shown, the trade part is compared alone", () => {
    // Wallet +38.59 from trades and a 50 USDT deposit: the old check (wallet change vs booked) would say 88.59 vs 38.59.
    const w = reconcileWallet([r("REALIZED_PNL", 40), r("COMMISSION", -1.41), r("TRANSFER", 50)], { since: 0, until: 50, walletStart: 5000, walletEnd: 5088.59 });
    expect(w.residual).toBeCloseTo(0, 9);
    expect(reconLines(w, full({ bookedNet: 38.59 })).at(-1)).toMatch(/^  verdict: MATCH/);
    // An unexplained movement (no income row for it) is flagged.
    const bad = reconcileWallet([r("REALIZED_PNL", 40), r("COMMISSION", -1.41)], { since: 0, until: 50, walletStart: 5000, walletEnd: 5088.59 });
    expect(bad.residual).toBeCloseTo(50, 9);
    expect(reconLines(bad, full({ bookedNet: 38.59 }))[0]).toContain("CHECK: unexplained wallet movement");
    expect(reconLines(bad, full({ bookedNet: 38.59 })).at(-1)).toMatch(/NOT MATCHED/);
    expect(reconLines(w, full({ bookedNet: 30 })).at(-1)).toMatch(/NOT MATCHED .*booked net differs/);
    expect(reconLines(w, full({ bookedNet: 38.59, truncated: true })).at(-1)).toMatch(/NOT MATCHED .*truncated/);
    expect(reconLines(w, full({ bookedNet: 38.59, coverage: null })).at(-1)).toMatch(/NOT MATCHED/);
    expect(reconLines(w, full({ bookedNet: 38.59, notComparable: "1 position(s) open" })).at(-1)).toMatch(/NOT MATCHED .*position/);
  });
});

describe("ledger vs booked fills, one by one (partial data never matches)", () => {
  const fills = [
    { position: "p1", tradeId: "11", commission: 0.5, realizedPnl: 0 },
    { position: "p1", tradeId: "12", commission: 0.6, realizedPnl: 40 },
  ];
  const funding = [{ position: "p1", id: "F1", amount: -0.1 }];
  const ledger = () => [r("COMMISSION", -0.5, 1, "USDT", "11"), r("COMMISSION", -0.6, 2, "USDT", "12"), r("REALIZED_PNL", 40, 2, "USDT", "12"), { ...r("FUNDING_FEE", -0.1, 3), tranId: "F1" }];

  it("matches every booked fill and funding row to its ledger row", () => {
    expect(incomeCoverage(ledger(), fills, funding)).toEqual({ matched: 2, fills: 2, missing: [], mismatched: [], unattributed: [] });
  });

  it("a ledger page that came back short (rows missing) is named, so the verdict cannot be a match", () => {
    const short = ledger().filter((x) => !(x.type === "REALIZED_PNL"));
    const c = incomeCoverage(short, fills, funding);
    expect(c.missing).toEqual(["realized PnL row of trade 12"]);
    const noFunding = incomeCoverage(ledger().filter((x) => x.type !== "FUNDING_FEE"), fills, funding);
    expect(noFunding.missing).toEqual(["funding row F1"]);
    const w = reconcileWallet(short, { since: 0, until: 50, walletStart: 5000, walletEnd: 4998.8 });
    expect(w.residual).toBeCloseTo(0, 9); // the wallet sum alone would look fine with 40 USDT missing on both sides...
    expect(reconLines(w, full({ bookedNet: -1.2, coverage: c })).at(-1)).toMatch(/NOT MATCHED .*ledger and booked fills differ/); // ...the row match does not
  });

  it("names different amounts, ledger rows of no booked trade, and fills without ids", () => {
    const l = ledger();
    l[0] = { ...l[0]!, amount: -0.55 };
    l.push(r("COMMISSION", -0.2, 4, "USDT", "99"), { ...r("FUNDING_FEE", 0.3, 5), tranId: "F9" });
    const c = incomeCoverage(l, [...fills, { position: "p2", tradeId: null, commission: 0.1, realizedPnl: 0 }], funding);
    expect(c.mismatched).toEqual(["trade 11 commission 0.5 USDT vs ledger 0.55 USDT"]);
    expect(c.unattributed).toEqual(["ledger trade 99", "ledger funding F9 (BTCUSDT 0.3)"]);
    expect(c.missing).toEqual(["fill of p2 without a trade id"]);
  });

  it("a BNB-paid commission is compared in BNB, never mixed with USDT", () => {
    const c = incomeCoverage([r("COMMISSION", -0.001, 1, "BNB", "11")], [{ position: "p1", tradeId: "11", commission: 0, commissionAsset: "BNB", commissionAmount: 0.001, realizedPnl: 0 }], []);
    expect(c.matched).toBe(1);
    const w = reconcileWallet([r("COMMISSION", -0.001, 1, "BNB", "11")], { since: 0, until: 50, walletStart: 5000, walletEnd: 5000 });
    expect([w.fees, w.otherAssets]).toEqual([0, { BNB: { COMMISSION: -0.001 } }]);
  });
});

describe("per-asset reconciliation (owner 2026-12-03: BNB is its own wallet, never valued in USDT)", () => {
  const bnb = (amount: number, time: number, type = "COMMISSION", tradeId = "11") => r(type, amount, time, "BNB", tradeId);
  const usdt = reconcileWallet([], { since: 0, until: 100, walletStart: 5000, walletEnd: 5000 });

  it("explains the BNB wallet change between two snapshots by its own rows; MATCH only when every asset adds up", () => {
    const rows = [bnb(-0.001, 5), bnb(0.5, 20, "TRANSFER", ""), bnb(-0.0015, 30), bnb(-0.002, 60, "COMMISSION", "12")];
    const [a, ...rest] = reconcileAssets(rows, { fetchedSince: 0, until: 50, prev: { at: 10, balances: { USDT: 5000, BNB: 0.1 } }, balances: { USDT: 5000, BNB: 0.5985 } });
    expect(rest).toEqual([]);
    expect(a!.status).toBe("reconciled");
    if (a!.status !== "reconciled") return;
    // Only the rows after the previous snapshot and up to now: the row at t=5 is already in the 0.1, t=60 is later.
    expect(a!.rows).toBe(2);
    expect([a!.deposits, a!.fees]).toEqual([0.5, 0.0015]);
    expect(a!.residual).toBeCloseTo(0, 12);
    const w = { ...usdt, otherAssets: { BNB: { COMMISSION: -0.0015, TRANSFER: 0.5 } } };
    const lines = reconLines(w, full({ assetRecons: [a!] }));
    expect(lines.join("\n")).toMatch(/BNB wallet \(own asset, not converted.*0\.1 -> 0\.5985.*fees 0\.0015.*residual 0$/m);
    expect(lines.at(-1)).toMatch(/verdict: MATCH/);
    // One BNB satoshi-scale gap beyond the tolerance is not explained: no match.
    const off = reconcileAssets(rows, { fetchedSince: 0, until: 50, prev: { at: 10, balances: { BNB: 0.1 } }, balances: { BNB: 0.5975 } })[0]!;
    expect(reconLines(w, full({ assetRecons: [off] })).at(-1)).toMatch(/NOT MATCHED \(unexplained BNB wallet movement\)/);
  });

  it("missing data never matches: no starting balance, no balance reported, rows without any per-asset result", () => {
    const rows = [bnb(-0.001, 30)];
    const first = reconcileAssets(rows, { fetchedSince: 0, until: 50, prev: null, balances: { BNB: 0.099 } });
    expect(first).toEqual([{ asset: "BNB", status: "no starting balance", rows: 1 }]);
    const w = { ...usdt, otherAssets: { BNB: { COMMISSION: -0.001 } } };
    expect(reconLines(w, full({ assetRecons: first })).at(-1)).toMatch(/NOT MATCHED \(BNB not reconciled \(no starting balance\)\)/);
    expect(reconcileAssets(rows, { fetchedSince: 0, until: 50, prev: { at: 10, balances: {} }, balances: undefined })[0]!.status).toBe("no balance reported");
    // A snapshot older than the rows read cannot anchor them.
    expect(reconcileAssets(rows, { fetchedSince: 20, until: 50, prev: { at: 10, balances: { BNB: 0.1 } }, balances: { BNB: 0.099 } })[0]!.status).toBe("no starting balance");
    expect(reconLines(w, full()).at(-1)).toMatch(/NOT MATCHED \(BNB not reconciled \(no BNB wallet balance\)\)/);
    // No BNB at all (balances zero, no rows): nothing to reconcile, nothing reported.
    expect(reconcileAssets([], { fetchedSince: 0, until: 50, prev: null, balances: { USDT: 5000, BNB: 0 } })).toEqual([]);
  });

  it("the ledger match compares a BNB fee in BNB; a fee booked in one asset and charged in another is named", () => {
    const fill = { position: "p1", tradeId: "11", commission: 0, commissionAsset: "BNB", commissionAmount: 0.001, realizedPnl: 0 };
    expect(incomeCoverage([bnb(-0.0011, 1)], [fill], []).mismatched).toEqual(["trade 11 commission 0.001 BNB vs ledger 0.0011 BNB"]);
    expect(incomeCoverage([bnb(-0.001, 1)], [{ ...fill, commissionAmount: null }], []).missing).toEqual(["BNB commission amount of trade 11"]);
    const wrong = incomeCoverage([r("COMMISSION", -0.6, 1, "USDT", "11")], [fill], []);
    expect(wrong.matched).toBe(0);
    expect(wrong.mismatched.join(" | ")).toMatch(/booked in BNB but the ledger has it in USDT/);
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

  it("windows are contiguous (a row at a window's last millisecond and at the next one are both read), pages in any order", async () => {
    const WEEK = 7 * 86_400_000, now = Date.now(), since = now - 10 * 86_400_000;
    const all = [since + WEEK - 1, since + WEEK].map((time, i) => ({ incomeType: "FUNDING_FEE", asset: "USDT", income: "0.1", time, tranId: i, symbol: "X" }));
    // A full first page returned newest-first: paging must continue from the newest time, not the last element.
    const page1 = Array.from({ length: 1000 }, (_, i) => ({ incomeType: "COMMISSION", asset: "USDT", income: "-0.01", time: since + 999 - i, tranId: 100 + i, tradeId: 100 + i, symbol: "X" }));
    const impl = (async (url: string) => {
      const p = new URL(url).searchParams;
      const a = Number(p.get("startTime")), b = Number(p.get("endTime"));
      let body: unknown[] = all.filter((x) => x.time >= a && x.time <= b);
      if (a === since) body = page1;
      else if (a === since + 999) body = [page1[0], ...body];
      return new Response(JSON.stringify(body), { status: 200 });
    }) as unknown as typeof fetch;
    const c = new BinanceFutures({ apiKey: "k", apiSecret: "s", baseUrl: "https://x.test", fetchImpl: impl, sleepImpl: async () => {} });
    const rows = await c.getIncome(since, now);
    expect(rows.filter((x) => x.type === "FUNDING_FEE").map((x) => x.time)).toEqual([since + WEEK - 1, since + WEEK]);
    expect(rows.filter((x) => x.type === "COMMISSION")).toHaveLength(1000);
  });

  it("never truncates: more pages than the limit throws", async () => {
    const impl = (async (url: string) => {
      const a = Number(new URL(url).searchParams.get("startTime"));
      return new Response(JSON.stringify(Array.from({ length: 1000 }, (_, i) => ({ incomeType: "COMMISSION", asset: "USDT", income: "-1", time: a + i + 1, tranId: `${a}-${i}` }))), { status: 200 });
    }) as unknown as typeof fetch;
    const c = new BinanceFutures({ apiKey: "k", apiSecret: "s", baseUrl: "https://x.test", fetchImpl: impl, sleepImpl: async () => {} });
    await expect(c.getIncome(Date.now() - 86_400_000, Date.now())).rejects.toThrow(/page limit/);
  });

  it("refuses an unreadable row instead of reconciling around it, and reports the wallet balance", async () => {
    const impl = (async (url: string) => new Response(JSON.stringify(url.includes("/income") ? [{ incomeType: "X", asset: "USDT", income: "abc", time: 1 }]
      : { totalMarginBalance: "5040", availableBalance: "5000", totalWalletBalance: "5038.59" }), { status: 200 })) as unknown as typeof fetch;
    const multi = (async () => new Response(JSON.stringify({ totalMarginBalance: "5100", availableBalance: "5000", totalWalletBalance: "5098.59",
      assets: [{ asset: "USDT", walletBalance: "5038.59" }, { asset: "BNB", walletBalance: "0.1" }] }), { status: 200 })) as unknown as typeof fetch;
    // Multi-asset: the USDT wallet is the USDT asset's balance (the total includes BNB's USD value); BNB kept in BNB.
    expect(await new BinanceFutures({ apiKey: "k", apiSecret: "s", baseUrl: "https://x.test", fetchImpl: multi, sleepImpl: async () => {} }).getBalance())
      .toEqual({ equity: 5100, available: 5000, wallet: 5038.59, assets: { USDT: 5038.59, BNB: 0.1 } });
    const noUsdt = (async () => new Response(JSON.stringify({ totalMarginBalance: "60", availableBalance: "60", totalWalletBalance: "60", assets: [{ asset: "BNB", walletBalance: "0.1" }] }), { status: 200 })) as unknown as typeof fetch;
    expect((await new BinanceFutures({ apiKey: "k", apiSecret: "s", baseUrl: "https://x.test", fetchImpl: noUsdt, sleepImpl: async () => {} }).getBalance()).wallet).toBe(0);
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
    const e = primed(new Engine({ exchange: ex, repo, strategy, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => "P1", sleep: async () => {} }));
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
    const again = primed(new Engine({ exchange: ex, repo, strategy: { ...createTrendBreakout(), evaluate: () => null }, notifier: { send: async () => {} }, cfg, now: () => ex.now, newId: () => "P2", sleep: async () => {} }));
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

  it("reconciles BNB per asset from the previous day's snapshot; the first day names the missing start", async () => {
    const { ex, repo, e } = setup([], 5000);
    let rows: IncomeRow[] = [];
    ex.getIncome = async (a, b) => rows.map((x) => ({ ...x, time: b - 1000 }));
    ex.balance = { equity: 5000, available: 5000, wallet: 5000, assets: { USDT: 5000, BNB: 0.1 } };
    await e.tick();
    const d1 = recon(repo)[0]!;
    expect(d1.level).toBe("warn"); // BNB held but no starting snapshot yet: not a match
    expect((d1.data as any).assetRecons).toEqual([{ asset: "BNB", status: "no starting balance", rows: 0 }]);
    rows = [r("COMMISSION", -0.001, 0, "BNB", "11")];
    ex.balance = { ...ex.balance, assets: { USDT: 5000, BNB: 0.099 } };
    ex.now += 86_400_000;
    await e.tick();
    const d2 = recon(repo)[1]!;
    expect((d2.data as any).assetRecons[0]).toMatchObject({ asset: "BNB", status: "reconciled", walletStart: 0.1, walletEnd: 0.099, fees: 0.001 });
    expect((d2.data as any).fees).toBe(0); // never in the USDT sum
    expect(d2.message).toMatch(/BNB: residual 0\.00000000 BNB/);
    // BNB held: the equity snapshot may include its value, so USDT starts from the recorded USDT-only
    // balance (day 1) and both assets can match (no permanent NOT MATCHED while BNB is held).
    expect((d2.data as any).usdtStart).toBe("USDT wallet balance");
    expect((d2.data as any).since).toBe((await repo.getState<any>("walletUsdtStart")).at + 1);
    expect(d2.level).toBe("info");
    expect(reconLines(d2.data as any, full({ assetRecons: (d2.data as any).assetRecons })).at(-1)).toMatch(/verdict: MATCH/);
  });

  it("USDT-only account: the first equity snapshot stays the USDT start (history kept)", async () => {
    const { ex, repo, e } = setup([r("REALIZED_PNL", 41), r("COMMISSION", -2.41)], 5038.59);
    ex.balance = { ...ex.balance, assets: { USDT: 5038.59, BNB: 0 } };
    await e.tick();
    const d = recon(repo)[0]!.data as any;
    expect([d.usdtStart, d.since, recon(repo)[0]!.level]).toEqual(["first equity snapshot", repo.equity[0]!.time, "info"]);
    // Other-asset income before the USDT start was recorded: the equity snapshot is no longer provably USDT-only.
    const b = setup([r("COMMISSION", -0.001, 0, "BNB", "1")], 5000);
    b.ex.balance = { ...b.ex.balance, assets: { USDT: 5000 } };
    await b.e.tick();
    expect((recon(b.repo)[0]!.data as any).usdtStart).toBe("USDT wallet balance");
  });

  it("the USDT-only start is recorded only while flat (no trade straddles it)", async () => {
    const { ex, repo, e } = setup([], 5000);
    ex.balance = { ...ex.balance, assets: { USDT: 5000, BNB: 0.1 } };
    repo.positions.push({ id: "open", symbol: "ETHUSDT", side: "LONG", status: "OPEN", quantity: 1, entryPrice: 1, entryTime: ex.now - 1000,
      entryCandleOpenTime: 0, initialStop: 0.5, stop: 0.5, stopOrderId: null, leverage: 1, riskAmount: 1, exitPrice: null, exitTime: null,
      exitReason: null, realizedPnl: null, fees: null, strategy: "t", plannedRisk: null, entryQuantity: 1 });
    await e.tick();
    expect(await repo.getState("walletUsdtStart")).toBeNull();
    // Closed in this very tick (after the balance read): still straddles, not recorded.
    Object.assign(repo.positions[0]!, { status: "CLOSED", exitPrice: 1, exitTime: ex.now + 86_400_000, exitReason: "X", realizedPnl: 0, fees: 0 });
    ex.now += 86_400_000;
    await e.tick();
    expect(await repo.getState("walletUsdtStart")).toBeNull();
    ex.now += 86_400_000;
    await e.tick();
    expect(await repo.getState("walletUsdtStart")).toMatchObject({ usdt: 5000, otherHeld: true });
  });

  it("an unexplained BNB movement is never absorbed into the next day's start (security review ab11979)", async () => {
    const { ex, repo, e } = setup([], 5000);
    let rows: IncomeRow[] = [];
    ex.getIncome = async (a, b) => rows.map((x) => ({ ...x, time: b - 1000 }));
    ex.balance = { equity: 5000, available: 5000, wallet: 5000, assets: { USDT: 5000, BNB: 0.1 } };
    await e.tick(); // day 1: start snapshot
    ex.balance = { ...ex.balance, assets: { USDT: 5000, BNB: 0.05 } }; // 0.05 BNB gone without an income row
    ex.now += 86_400_000;
    await e.tick();
    expect((recon(repo)[1]!.data as any).assetRecons[0].residual).toBeCloseTo(-0.05, 12);
    ex.now += 86_400_000;
    await e.tick(); // day 3: nothing new happened, still measured from the day-1 start
    const d3 = recon(repo)[2]!.data as any;
    expect(d3.assetRecons[0]).toMatchObject({ status: "reconciled", walletStart: 0.1, walletEnd: 0.05 });
    expect(d3.assetRecons[0].residual).toBeCloseTo(-0.05, 12);
    // Once explained (the missing row appears), the interval adds up and the start moves on.
    rows = [r("TRANSFER", -0.05, 0, "BNB")];
    ex.now += 86_400_000;
    await e.tick();
    expect((recon(repo)[3]!.data as any).assetRecons[0].residual).toBeCloseTo(0, 12);
    expect((await repo.getState<any>("walletAssets")).balances.BNB).toBe(0.05);
  });

  it("is skipped without the exchange's wallet balance (paper)", async () => {
    const { ex, repo, e } = setup([], 5000);
    ex.balance = { equity: 5000, available: 5000 };
    await e.tick();
    expect(recon(repo)).toHaveLength(0);
  });
});
