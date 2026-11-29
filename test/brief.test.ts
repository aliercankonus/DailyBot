import { describe, expect, it } from "vitest";
import { breakoutTriggers, briefLines } from "../src/report/brief.js";

const A = "close 59803.30; trend down (ema50 61110.20 vs ema200 68426.76); 20-bar high 62206.90 (4.02% away), low 57256.50 (4.26% away); break -2.36 ATR; atr 1.80% (ok, max 3.00%); funding 0.0083% (ok); short needs close below the low by 0.25 ATR";
const GC = "ema50 60318.57 below ema200 61149.91 (gap -1.36%); trades only on the bar where ema50 crosses ema200 (next: golden cross -> long)";
const TS = "momentum score -0.78 (entry >= 0.6); up vs 1/9 lookbacks [20]";
const H = 3_600_000, NOW = Date.UTC(2026, 10, 28, 8);

describe("market brief", () => {
  it("derives A's trigger prices from its decision text (low/high -/+ 0.25 ATR)", () => {
    const b = breakoutTriggers(A)!;
    const atr = 0.018 * 59803.3;
    expect(b.trend).toBe("down");
    expect(b.shortBelow).toBeCloseTo(57256.5 - 0.25 * atr, 6);
    expect(b.longAbove).toBeCloseTo(62206.9 + 0.25 * atr, 6);
    expect(b.toShort).toBeCloseTo(b.shortBelow / 59803.3 - 1, 9);
    expect(b.funding).toBe("0.0083%");
    expect(breakoutTriggers(GC)).toBeNull();
  });

  it("prints one line per engine and symbol plus liquidations, and never throws on unknown text", () => {
    const lines = briefLines(
      [
        { bot: "A", symbol: "BTCUSDT", candleOpenTime: NOW - 4 * H, detail: A },
        { bot: "GC", symbol: "BTCUSDT", candleOpenTime: NOW - H, detail: GC },
        { bot: "TS", symbol: "ETHUSDT", candleOpenTime: NOW - 4 * H, detail: TS },
        { bot: "X", symbol: "BTCUSDT", candleOpenTime: NOW, detail: "something new" },
      ],
      [{ symbol: "BTCUSDT", side: "SELL", notional: 3_000_000, count: 40 }, { symbol: "BTCUSDT", side: "BUY", notional: 1_000_000, count: 10 }],
      NOW,
    );
    expect(lines[0]).toMatch(/^A BTCUSDT \(candle 4h ago\): close 59803, trend down, range 57257-62207; next entry short below 56987 \(-4\.7%\); atr 1\.8%, funding 0\.0083%$/);
    expect(lines[1]).toMatch(/GC BTCUSDT .*gap -1\.36% \(golden cross -> long/);
    expect(lines[2]).toMatch(/TS ETHUSDT .*momentum -0\.78 \(long at >= 0\.6\)/);
    expect(lines[3]).toBe("X BTCUSDT (candle 0h ago): something new");
    expect(lines[4]).toBe("liquidations 24h BTCUSDT: longs 3.0M / shorts 1.0M USDT (50 orders, lower bound)");
    expect(briefLines([], [], NOW)).toEqual(["liquidations 24h: no data"]);
  });
});
