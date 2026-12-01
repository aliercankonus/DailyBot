import { describe, expect, it } from "vitest";
import { decisionCoverage, decisionTags, distinctReasons, reasonTemplate } from "../src/report/decisions.js";

describe("distinct decision reasons", () => {
  it("collapses candles with the same reason and keeps the latest example", () => {
    const rows = [
      { symbol: "BTCUSDT", gate: "NO_SIGNAL", candleOpenTime: 2, detail: "momentum score -0.78 (entry >= 0.6); up vs 1/9 lookbacks [5]" },
      { symbol: "BTCUSDT", gate: "NO_SIGNAL", candleOpenTime: 1, detail: "momentum score -0.56 (entry >= 0.6); up vs 2/9 lookbacks [5,10]" },
      { symbol: "BTCUSDT", gate: "NO_SIGNAL", candleOpenTime: 3, detail: "atr 3.15% (BLOCKED, max 3.00%)" },
      { symbol: "ETHUSDT", gate: "NO_SIGNAL", candleOpenTime: 3, detail: "atr 2.55% (ok, max 3.00%)" },
    ];
    const g = distinctReasons(rows);
    expect(g).toHaveLength(3);
    expect(g[0]).toMatchObject({ symbol: "BTCUSDT", count: 2, firstCandle: 1, lastCandle: 2 });
    expect(g[0]!.example).toContain("-0.78");
    expect(reasonTemplate("atr 3.15% (BLOCKED, max 3.00%)")).toBe("atr #% (BLOCKED, max #%)");
  });
});

describe("decision tags", () => {
  it("tags the reasons a candle carries", () => {
    expect(decisionTags("trend down; atr 3.15% (BLOCKED, max 3.00%); funding -0.01% (BLOCKED: short side crowded); short needs close below the low")).toEqual(["funding block", "atr block"]);
    expect(decisionTags("trend down; break 0.10 ATR; BLOCKED: weak break (close 1 below the low but above 0.9 = low - 0.25 ATR); short needs close below the low by 0.25 ATR")).toEqual(["weak break"]);
    expect(decisionTags("trend down; atr 2.4% (ok, max 3.00%); short needs close below the low")).toEqual(["no break"]);
    expect(decisionTags("momentum score -0.56 (entry >= 0.6)")).toEqual(["other"]);
  });
});

describe("decisionCoverage (fixed calendar)", () => {
  const H = 3_600_000, I = 4 * H, T0 = Date.UTC(2026, 10, 20, 0);
  const row = (symbol: string, i: number, gate: string | null = "NO_SIGNAL") => ({ symbol, candleOpenTime: T0 + i * I, gate });
  const base = { symbols: ["BTCUSDT", "ETHUSDT"], intervalMs: I, start: T0 + 60_000, now: T0 + 6 * I + 10 * 60_000 };
  // Candles 0..5 (opened T0..T0+20h) closed after the start and at least 5 min before now.

  it("reports a configured symbol with zero or one decision row (review finding 1)", () => {
    const [btc, eth] = decisionCoverage({ ...base, rows: [row("ETHUSDT", 0)] });
    expect(btc).toMatchObject({ symbol: "BTCUSDT", expected: 6, present: 0, gaps: [[T0, T0 + 5 * I]] });
    expect(eth).toMatchObject({ symbol: "ETHUSDT", expected: 6, present: 1, gaps: [[T0 + I, T0 + 5 * I]] });
  });

  it("does not mistake every second missing 4h row for an 8h interval (review finding 1)", () => {
    const rows = [0, 2, 4].map((i) => row("BTCUSDT", i));
    const [c] = decisionCoverage({ ...base, symbols: ["BTCUSDT"], rows });
    expect(c).toMatchObject({ expected: 6, present: 3, gaps: [[T0 + I, T0 + I], [T0 + 3 * I, T0 + 3 * I], [T0 + 5 * I, T0 + 5 * I]] });
  });

  it("flags a candle whose position closed one minute before the candle close (review finding 2)", () => {
    const rows = [0, 3, 4, 5].map((i) => row("BTCUSDT", i));
    // Entry after candle 0's close; exit one minute before candle 2 closes; candle 2 has no row.
    const holds = [{ symbol: "BTCUSDT", entryTime: T0 + I + 30_000, exitTime: T0 + 3 * I - 60_000 }];
    const [c] = decisionCoverage({ ...base, symbols: ["BTCUSDT"], rows, holds, inferBefore: base.now });
    expect(c).toMatchObject({ inPositionInferred: 1, gaps: [[T0 + 2 * I, T0 + 2 * I]] });
  });

  it("after the IN_POSITION release an open position no longer hides a missing row (review 31321ba #1)", () => {
    const rows = [0, 3, 4, 5].map((i) => row("BTCUSDT", i));
    const holds = [{ symbol: "BTCUSDT", entryTime: T0 + I + 30_000, exitTime: null }];
    // Release between candle 1 and candle 2 closes: candle 1 may be inferred, candle 2 must have its own row.
    const [c] = decisionCoverage({ ...base, symbols: ["BTCUSDT"], rows, holds, inferBefore: T0 + 2 * I + 60_000 });
    expect(c).toMatchObject({ inPositionInferred: 1, gaps: [[T0 + 2 * I, T0 + 2 * I]] });
  });

  it("counts explicit IN_POSITION rows as skipped, not as decisions", () => {
    const rows = [row("BTCUSDT", 0), row("BTCUSDT", 1, "IN_POSITION"), row("BTCUSDT", 2, "IN_POSITION"), ...[3, 4, 5].map((i) => row("BTCUSDT", i))];
    const [c] = decisionCoverage({ ...base, symbols: ["BTCUSDT"], rows });
    expect(c).toMatchObject({ expected: 4, present: 4, inPosition: 2, inPositionInferred: 0, gaps: [] });
  });

  it("ignores the candle that closed within the grace period and candles before the engine start", () => {
    const rows = [-1, 0, 1, 2, 3, 4, 5].map((i) => row("BTCUSDT", i));
    // Candle 5 closed 1 minute before now: not due yet. Candle -1 closed before the engine started.
    const [c] = decisionCoverage({ ...base, symbols: ["BTCUSDT"], rows: rows.filter((r) => r.candleOpenTime !== T0 + 5 * I), now: T0 + 6 * I + 60_000 });
    expect(c).toMatchObject({ expected: 5, present: 5, gaps: [] });
  });
});
