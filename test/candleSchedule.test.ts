import { describe, expect, it } from "vitest";
import { CANDLE_TICK_OFFSETS_MS, delayUntilNextCandleTick, msUntilNextCandleTick } from "../src/engine/candleSchedule.js";
import { MIN_GAP_MS, MIN_SETTLE_MS } from "../src/engine/candleConfirm.js";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 11, 22, 0, 0); // an hour boundary

describe("msUntilNextCandleTick", () => {
  it("offsets satisfy the 30/15 rule with margin (first read after settle, gap >= 15 s plus latency)", () => {
    const [a, b] = CANDLE_TICK_OFFSETS_MS;
    expect(a).toBeGreaterThan(MIN_SETTLE_MS);
    expect(b - a).toBeGreaterThan(MIN_GAP_MS + 2_000);
  });
  it("just after the close: next slot is +32 s", () => {
    expect(msUntilNextCandleTick(T0 + 1, H)).toBe(32_000 - 1);
  });
  it("between the two slots: next slot is +50 s", () => {
    expect(msUntilNextCandleTick(T0 + 40_000, H)).toBe(10_000);
  });
  it("exactly on a slot: never 0, moves to the next slot", () => {
    expect(msUntilNextCandleTick(T0 + 32_000, H)).toBe(18_000);
    expect(msUntilNextCandleTick(T0 + 50_000, H)).toBe(H - 50_000 + 32_000);
  });
  it("after both slots: first slot of the next candle", () => {
    expect(msUntilNextCandleTick(T0 + 30 * 60_000, H)).toBe(30 * 60_000 + 32_000);
  });
  it("works for 4h candles aligned to the epoch", () => {
    const H4 = 4 * H;
    const b = Math.floor(T0 / H4) * H4;
    expect(msUntilNextCandleTick(b + 5_000, H4)).toBe(27_000);
  });
  it("re-arming from now + 1 s after a slot skips that slot (no double tick)", () => {
    const fired = T0 + 32_000 - 1; // a timer that fires 1 ms early
    const next = fired + 1_000 + msUntilNextCandleTick(fired + 1_000, H);
    expect(next).toBe(T0 + 50_000);
  });
  it.each([[NaN, H], [T0, 0], [T0, -1], [T0, NaN]])("rejects invalid input now=%s interval=%s", (now, iv) => {
    expect(() => msUntilNextCandleTick(now, iv)).toThrow();
  });
  it("rejects offsets outside the interval", () => {
    expect(() => msUntilNextCandleTick(T0, H, [])).toThrow();
    expect(() => msUntilNextCandleTick(T0, H, [H])).toThrow();
    expect(() => msUntilNextCandleTick(T0, H, [-1])).toThrow();
  });
});

describe("delayUntilNextCandleTick", () => {
  it("first arm: delay from now to the next slot", () => {
    expect(delayUntilNextCandleTick(T0 + 10_000, T0 + 10_000, H)).toBe(22_000);
  });
  it("re-arm from now + 1 s right after a slot fired: goes to the following slot", () => {
    const now = T0 + 32_100;
    expect(delayUntilNextCandleTick(now, now + 1_000, H)).toBe(T0 + 50_000 - now);
  });
  it("a long tick that passed both slots re-arms on the next candle, never negative", () => {
    const now = T0 + 70_000;
    expect(delayUntilNextCandleTick(now, now + 1_000, H)).toBe(H + 32_000 - 70_000);
    expect(delayUntilNextCandleTick(T0 + 40_000, T0 + 10_000, H)).toBe(0);
  });
});
