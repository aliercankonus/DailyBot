import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deviations, EXPECTATIONS, paperStats, postMortemDue , splitPending, walletCheck } from "../src/report/paperStats.js";

const D = 86_400_000;

describe("paper stats", () => {
  const equity = [10_000, 10_200, 9_900, 10_500, 10_400, 10_800, 11_000].map((e, i) => ({ time: i * D, equity: e }));
  const trades = [
    { realizedPnl: 300, riskAmount: 100, fees: 2, exitTime: D },
    { realizedPnl: -100, riskAmount: 100, fees: 2, exitTime: 2 * D },
    { realizedPnl: -50, riskAmount: 100, fees: 2, exitTime: 3 * D },
  ];

  it("computes return, drawdown, trade stats and R", () => {
    const s = paperStats(trades, equity);
    expect(s.returnPct).toBeCloseTo(0.1);
    expect(s.maxDrawdown).toBeCloseTo(300 / 10_200);
    expect(s.trades).toBe(3);
    expect(s.winRate).toBeCloseTo(1 / 3);
    expect(s.profitFactor).toBeCloseTo(2);
    expect(s.avgR).toBeCloseTo(0.5);
    expect(s.fees).toBe(6);
    expect(s.annualVol).not.toBeNull();
  });

  it("handles an engine with no trades yet", () => {
    const s = paperStats([], [{ time: 0, equity: 10_000 }]);
    expect(s.trades).toBe(0);
    expect(s.winRate).toBeNull();
    expect(s.returnPct).toBe(0);
  });

  it("flags a drawdown beyond the backtest and a losing profit factor after 30 trades", () => {
    const crash = [10_000, 6_000].map((e, i) => ({ time: i * D, equity: e }));
    const losers = Array.from({ length: 30 }, (_, i) => ({ realizedPnl: i % 3 ? -100 : 50, riskAmount: 100, fees: 1, exitTime: i }));
    const f = deviations(paperStats(losers, crash), EXPECTATIONS.ST);
    expect(f.join(" ")).toMatch(/drawdown/);
    expect(f.join(" ")).toMatch(/profit factor/);
    expect(postMortemDue(30)).toBe(true);
    expect(postMortemDue(31)).toBe(false);
  });
});

describe("expectations cover the deployed engines", () => {
  it("every BOT_NAME in docker-compose.vps.yml has a finite backtest expectation", () => {
    const names = [...readFileSync("docker-compose.vps.yml", "utf8").matchAll(/^\s+BOT_NAME: (\w+)$/gm)].map((m) => m[1]!);
    expect(names).toEqual(["A", "GC", "TS"]);
    for (const n of names) {
      const e = EXPECTATIONS[n]!;
      expect(e).toBeDefined();
      for (const v of [e.tradesPer30d, e.winRate, e.profitFactor, e.avgR, e.annualVol, e.maxDrawdown]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v!).toBeGreaterThan(0);
      }
    }
  });
});

describe("validation 3c08e28: pending trades and the wallet", () => {
  const t = (realizedPnl: number | null, exitTime = 10) => ({ realizedPnl, riskAmount: 10, fees: 0, exitTime });

  it("a pending trade enters no statistic, under any value of its other fields", () => {
    const { booked, pending } = splitPending([t(20), t(null), t(-10), t(Number.NaN)]);
    expect(pending).toBe(2);
    const s = paperStats(booked, [{ time: 0, equity: 100 }, { time: 20, equity: 110 }]);
    expect(s.trades).toBe(2);
    expect(s.winRate).toBe(0.5);
    expect(s.profitFactor).toBe(2);
  });

  it("the booked sum is compared with the wallet only when nothing is open or pending", () => {
    const eq = [{ time: 5, equity: 1000 }, { time: 50, equity: 1010 }];
    expect(walletCheck([t(4, 1), t(10, 20)], eq, 0, 0)).toMatchObject({ walletChange: 10, bookedNet: 10, diff: 0, comparable: true }); // trade before the first snapshot excluded
    expect(walletCheck([t(7, 20)], eq, 0, 0)).toMatchObject({ diff: 3, comparable: true });
    expect(walletCheck([t(10, 20)], eq, 0, 1)).toMatchObject({ comparable: false, why: "1 trade(s) pending" });
    expect(walletCheck([t(10, 20)], eq, 1, 0)!.comparable).toBe(false);
  });
});
