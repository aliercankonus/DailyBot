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

describe("decisionCoverage", () => {
  const H = 3_600_000, T0 = Date.UTC(2026, 10, 19, 12);
  const rows = (sym: string, step: number, n: number, skip: number[] = []) =>
    Array.from({ length: n }, (_, i) => i).filter((i) => !skip.includes(i)).map((i) => ({ symbol: sym, candleOpenTime: T0 + i * step }));
  it("reports full coverage up to the newest closed candle", () => {
    const now = T0 + 10 * 4 * H + 10 * 60_000; // 10 candles closed, the 10th closed 10 min ago
    const [c] = decisionCoverage(rows("BTCUSDT", 4 * H, 10), now);
    expect(c).toMatchObject({ intervalMs: 4 * H, expected: 10, present: 10, gaps: [] });
  });
  it("collapses missing candles into ranges and catches a stopped engine", () => {
    const now = T0 + 30 * H + 10 * 60_000;
    const [c] = decisionCoverage(rows("ETHUSDT", H, 25, [5, 6, 7, 12]), now);
    expect(c!.gaps).toEqual([[T0 + 5 * H, T0 + 7 * H], [T0 + 12 * H, T0 + 12 * H], [T0 + 25 * H, T0 + 29 * H]]);
    expect(c!.expected).toBe(30);
  });
  it("does not flag the candle that closed within the grace period", () => {
    const now = T0 + 10 * 4 * H + 60_000; // the 10th candle closed 1 min ago, not logged yet
    const [c] = decisionCoverage(rows("BTCUSDT", 4 * H, 9), now);
    expect(c!.gaps).toEqual([]);
    expect(c!.expected).toBe(9);
  });
});

describe("decisionCoverage with positions", () => {
  const H = 3_600_000, T0 = Date.UTC(2026, 10, 20, 0);
  it("does not count candles closed while a position was open as missing", () => {
    // Signal candle 0 logged, entry right after its close, exit 2 min after the close of candle 3.
    const rows = [0, 4, 5].map((i) => ({ symbol: "ETHUSDT", candleOpenTime: T0 + i * 4 * H }));
    rows.push({ symbol: "ETHUSDT", candleOpenTime: T0 - 4 * H });
    const holds = [{ symbol: "ETHUSDT", entryTime: T0 + 4 * H + 30_000, exitTime: T0 + 16 * H + 120_000 }];
    const [c] = decisionCoverage(rows, T0 + 24 * H + 10 * 60_000, undefined, holds);
    expect(c).toMatchObject({ inPosition: 3, gaps: [] });
    const [noHold] = decisionCoverage(rows, T0 + 24 * H + 10 * 60_000);
    expect(noHold!.gaps).toEqual([[T0 + 4 * H, T0 + 12 * H]]);
  });
});
