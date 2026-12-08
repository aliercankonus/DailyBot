// Pure unit tests of the final-candle rule, plus a replay of real R0 revision sequences.
import { describe, expect, it } from "vitest";
import type { Candle } from "../src/core/types.js";
import { candlePayload, confirmStep, MIN_GAP_MS, MIN_SETTLE_MS, type ConfirmState } from "../src/engine/candleConfirm.js";

const H1 = 3_600_000;
const OPEN = Date.UTC(2026, 11, 6, 19);
const BOUNDARY = OPEN + H1;
const k = (o: Partial<Candle> = {}, openTime = OPEN): Candle => ({
  openTime, closeTime: openTime + H1 - 1, open: 100, high: 110, low: 90, close: 105, volume: 10,
  quoteVolume: 1000, trades: 50, takerBuyVolume: 5, takerBuyQuoteVolume: 500, ...o,
});
type Read = { c: Candle; t: number; to?: number };
/** Runs reads (t = ms after the close) and returns each step kind plus the final state. */
function run(reads: Read[], start: ConfirmState | null = null) {
  let st = start;
  const kinds: string[] = [];
  for (const r of reads) {
    const from = r.c.closeTime + 1 + r.t;
    const step = confirmStep(st, "BTCUSDT", "1h", r.c, from, from + (r.to ?? 0));
    kinds.push(step.kind);
    if ("state" in step) st = step.state;
  }
  return { kinds, st };
}

describe("confirmStep", () => {
  it("the first read never confirms, even at +600 s", () => {
    expect(run([{ c: k(), t: 600_000 }]).kinds).toEqual(["STARTED"]);
  });
  it("settle and gap boundaries are inclusive and exact", () => {
    expect(run([{ c: k(), t: 1000 }, { c: k(), t: MIN_SETTLE_MS }]).kinds.at(-1)).toBe("CONFIRMED");
    expect(run([{ c: k(), t: 1000 }, { c: k(), t: MIN_SETTLE_MS - 1 }]).kinds.at(-1)).toBe("WAITING");
    expect(run([{ c: k(), t: 20_000 }, { c: k(), t: 20_000 + MIN_GAP_MS }]).kinds.at(-1)).toBe("CONFIRMED");
    expect(run([{ c: k(), t: 20_000 }, { c: k(), t: 20_000 + MIN_GAP_MS - 1 }]).kinds.at(-1)).toBe("WAITING");
  });
  it("the gap is measured from the END of the earlier read's time interval", () => {
    // earlier read observed in [+20 s, +25 s]; later at +39 s: only 14 s after the interval end.
    expect(run([{ c: k(), t: 20_000, to: 5_000 }, { c: k(), t: 39_000 }]).kinds.at(-1)).toBe("WAITING");
    expect(run([{ c: k(), t: 20_000, to: 5_000 }, { c: k(), t: 40_000 }]).kinds.at(-1)).toBe("CONFIRMED");
  });
  it("A -> B -> A: the identical run restarts at every change", () => {
    const a = k(), b = k({ close: 104.9 });
    const r = run([{ c: a, t: 400 }, { c: b, t: 1400 }, { c: a, t: 2400 }, { c: a, t: 17_000 }]);
    expect(r.kinds).toEqual(["STARTED", "REVISED", "REVISED", "WAITING"]);
    expect(r.st!.changes).toBe(2);
    expect(r.st!.runFrom).toBe(BOUNDARY + 2400);
  });
  it.each(["open", "high", "low", "close", "volume", "quoteVolume", "trades", "takerBuyVolume", "takerBuyQuoteVolume"] as const)("a change of %s is a revision", (f) => {
    const b = k({ [f]: (k()[f] as number) + 1 });
    expect(run([{ c: k(), t: 1000 }, { c: b, t: 40_000 }]).kinds.at(-1)).toBe("REVISED");
  });
  it("a change after confirmation is flagged and un-confirms", () => {
    const st = run([{ c: k(), t: 1000 }, { c: k(), t: 40_000 }]).st!;
    const step = confirmStep(st, "BTCUSDT", "1h", k({ trades: 51 }), BOUNDARY + 100_000, BOUNDARY + 100_000);
    expect(step.kind).toBe("REVISED");
    expect(step.kind === "REVISED" && step.afterConfirm).toBe(true);
    expect("state" in step && step.state.confirmedAt).toBeNull();
  });
  it("invalid inputs never confirm and never change state", () => {
    const st = run([{ c: k(), t: 1000 }]).st!;
    for (const [c, from, to] of [
      [k({ trades: undefined }), BOUNDARY + 40_000, BOUNDARY + 40_000],
      [k({ trades: 50.5 }), BOUNDARY + 40_000, BOUNDARY + 40_000],
      [k({ close: Number.NaN }), BOUNDARY + 40_000, BOUNDARY + 40_000],
      [k({ close: -1 }), BOUNDARY + 40_000, BOUNDARY + 40_000],
      [k(), Number.NaN, BOUNDARY + 40_000],
      [k(), BOUNDARY + 40_000, BOUNDARY + 39_000],
      [k(), BOUNDARY - 1, BOUNDARY - 1],
    ] as const) expect(confirmStep(st, "BTCUSDT", "1h", c, from, to).kind).toBe("INVALID");
  });
  it("an older candle is ignored; a newer one starts over and reports the superseded one", () => {
    const st = run([{ c: k(), t: 1000 }]).st!;
    expect(confirmStep(st, "BTCUSDT", "1h", k({}, OPEN - H1), BOUNDARY + 60_000, BOUNDARY + 60_000).kind).toBe("IGNORED_OLDER");
    const next = confirmStep(st, "BTCUSDT", "1h", k({}, OPEN + H1), BOUNDARY + H1 + 1000, BOUNDARY + H1 + 1000);
    expect(next.kind).toBe("STARTED");
    expect(next.kind === "STARTED" && next.superseded?.openTime).toBe(OPEN);
  });
  it("state of another symbol or interval is never used", () => {
    const st = run([{ c: k(), t: 1000 }]).st!;
    expect(confirmStep(st, "ETHUSDT", "1h", k(), BOUNDARY + 40_000, BOUNDARY + 40_000).kind).toBe("STARTED");
    expect(confirmStep(st, "BTCUSDT", "4h", k(), BOUNDARY + 40_000, BOUNDARY + 40_000).kind).toBe("STARTED");
  });
  it("stored state is validated: inconsistent state is treated as none", () => {
    const st = run([{ c: k(), t: 1000 }]).st!;
    // forged confirmation without the wait
    expect(confirmStep({ ...st, confirmedAt: st.runFrom }, "BTCUSDT", "1h", k(), BOUNDARY + 2000, BOUNDARY + 2000).kind).toBe("STARTED");
    // fingerprint not matching its payload, missing fields, wrong types
    expect(confirmStep({ ...st, fingerprint: "x" }, "BTCUSDT", "1h", k(), BOUNDARY + 40_000, BOUNDARY + 40_000).kind).toBe("STARTED");
    expect(confirmStep({ ...st, runTo: undefined } as unknown as ConfirmState, "BTCUSDT", "1h", k(), BOUNDARY + 40_000, BOUNDARY + 40_000).kind).toBe("STARTED");
    expect(confirmStep({ ...st, openTime: "1" } as unknown as ConfirmState, "BTCUSDT", "1h", k(), BOUNDARY + 40_000, BOUNDARY + 40_000).kind).toBe("STARTED");
    // a valid state still confirms
    expect(confirmStep(st, "BTCUSDT", "1h", k(), BOUNDARY + 40_000, BOUNDARY + 40_000).kind).toBe("CONFIRMED");
  });
  it("candlePayload needs all nine fields", () => {
    expect(candlePayload(k())).toHaveLength(9);
    expect(candlePayload(k({ takerBuyQuoteVolume: undefined }))).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------
// Replay of real R0 sequences (run 20261206T195454Z-a0b5205a, analysis log of 2026-12-08 19:10 UTC, sealed
// raw sha256 a546487023682cccc6e654010ce26ba7ffcd41bdbcd8f47b7667ca95095cd62b). The log lists, per candle,
// each version with its read-time range (s after close), close (c) and trade count (n). raw.jsonl itself
// is not reachable from this session (no read-only file access on the VPS), so the replay uses close and
// trades only, chosen as the hardest cases: most versions, latest changes (+6.4 s), A->B->A returns, a
// change of volume/trades with the same close, and the two 4h candles on which engine A decided on a
// provisional close (2026-12-08 08:00).
const R0: Record<string, string> = {
  "BTCUSDT 1h 12-06 23:00": "[+0.4..+0.4] c=46405.50 n=402677 | [+1.4..+1.4] c=46419.40 n=402308 | [+2.4..+2.4] c=46405.70 n=402687 | [+3.4..+4.4] c=46403.60 n=402639 | [+5.4..+6.4] c=46405.70 n=402687 | [+7.4..+600.4] c=46403.60 n=402712",
  "BTCUSDT 4h 12-06 20:00": "[+0.4..+0.4] c=46403.60 n=1356861 | [+1.4..+1.4] c=46405.70 n=1356909 | [+2.4..+2.4] c=46403.60 n=1356861 | [+3.4..+3.4] c=46405.70 n=1356909 | [+4.4..+4.4] c=46403.60 n=1356934 | [+5.4..+6.4] c=46405.70 n=1356909 | [+7.4..+600.4] c=46403.60 n=1356934",
  "ETHUSDT 4h 12-06 16:00": "[+0.4..+0.4] c=1449.99 n=1599855 | [+1.4..+1.4] c=1449.89 n=1599746 | [+2.4..+2.4] c=1449.88 n=1599753 | [+3.4..+3.4] c=1449.99 n=1599855 | [+4.4..+4.4] c=1449.89 n=1599925 | [+5.4..+5.4] c=1449.99 n=1599855 | [+6.4..+600.4] c=1449.88 n=1599927",
  "ETHUSDT 1h 12-06 19:00": "[+0.4..+0.4] c=1449.99 n=306879 | [+1.4..+1.4] c=1449.89 n=306949 | [+2.4..+2.4] c=1449.99 n=306879 | [+3.4..+600.4] c=1449.88 n=306951",
  "ETHUSDT 1h 12-06 21:00": "[+0.4..+0.4] c=1440.10 n=220971 | [+1.4..+1.4] c=1440.09 n=220977 | [+2.4..+5.4] c=1440.10 n=220971 | [+6.4..+600.4] c=1440.09 n=220977",
  "ETHUSDT 1h 12-07 01:00": "[+0.5..+0.5] c=1445.54 n=564298 | [+1.4..+1.4] c=1444.96 n=565048 | [+2.4..+2.4] c=1445.54 n=564298 | [+3.4..+3.4] c=1444.96 n=565048 | [+4.4..+4.4] c=1445.54 n=564298 | [+5.4..+600.4] c=1444.96 n=565048",
  "BTCUSDT 1h 12-07 10:00": "[+0.4..+0.4] c=47586.80 n=426316 | [+1.7..+1.7] c=47586.80 n=426323 | [+2.3..+2.3] c=47586.80 n=426286 | [+3.4..+3.4] c=47586.80 n=426323 | [+4.4..+4.4] c=47586.80 n=426324 | [+5.4..+5.4] c=47586.80 n=426323 | [+6.4..+600.4] c=47586.80 n=426324",
  "ETHUSDT 1h 12-08 09:00": "[+0.4..+0.4] c=1443.04 n=250557 | [+1.5..+1.5] c=1443.18 n=250717 | [+2.4..+3.4] c=1443.01 n=250607 | [+4.4..+4.4] c=1443.05 n=250759 | [+5.4..+5.4] c=1443.00 n=250608 | [+6.4..+6.4] c=1443.18 n=250717 | [+7.4..+600.4] c=1443.05 n=250759",
  "BTCUSDT 1h 12-08 18:00": "[+0.4..+0.4] c=47601.50 n=622444 | [+1.9..+1.9] c=47602.80 n=622464 | [+2.8..+4.4] c=47602.80 n=622502 | [+6.4..+6.4] c=47602.90 n=622490 | [+7.4..+600.4] c=47602.80 n=622502",
  "BTCUSDT 4h 12-08 08:00": "[+0.4..+0.4] c=47841.80 n=1131692 | [+1.4..+1.4] c=47840.10 n=1131529 | [+2.5..+2.5] c=47848.80 n=1131815 | [+3.4..+3.4] c=47841.80 n=1131695 | [+4.4..+4.4] c=47848.80 n=1131815 | [+5.4..+5.4] c=47845.30 n=1131752 | [+6.4..+600.4] c=47848.80 n=1131815",
  "ETHUSDT 4h 12-08 08:00": "[+0.4..+0.4] c=1457.86 n=1021646 | [+1.4..+1.4] c=1457.76 n=1021554 | [+2.5..+600.4] c=1458.06 n=1021777",
  "BTCUSDT 1h 12-06 22:00": "[+0.4..+0.4] c=45793.10 n=437877 | [+8.0..+600.4] c=45790.00 n=437966",
  "BTCUSDT 4h 12-08 04:00": "[+2.0..+2.0] c=47604.10 n=936612 | [+2.6..+2.6] c=47592.00 n=936801 | [+3.4..+3.4] c=47601.50 n=936647 | [+8.9..+600.4] c=47592.00 n=936801",
  "BTCUSDT 1h 12-08 15:00": "[+0.4..+0.4] c=46377.10 n=730696 | [+1.5..+600.2] c=46358.30 n=731879",
};
type Version = { a: number; b: number; c: number; n: number };
const parse = (s: string): Version[] => s.split(" | ").map((v) => {
  const m = /^\[\+([\d.]+)\.\.\+([\d.]+)\] c=([\d.]+) n=(\d+)$/.exec(v.trim());
  if (!m) throw new Error(`bad version: ${v}`);
  return { a: Number(m[1]), b: Number(m[2]), c: Number(m[3]), n: Number(m[4]) };
});
/** Value read at t seconds after the close; null = no R0 read covers t (R0 read every 1 s to +60 s, then +120/+300/+600). */
function valueAt(vs: Version[], t: number): Version | null {
  for (const v of vs) if (t >= v.a - 1e-9 && t <= v.b + 1e-9) return v;
  return null;
}
const candleOf = (v: Version, open: number, h: number): Candle => ({
  openTime: open, closeTime: open + h - 1, open: 1, high: 1e9, low: 0.5, close: v.c, volume: 1, quoteVolume: 1, trades: v.n, takerBuyVolume: 0, takerBuyQuoteVolume: 0,
});

describe("R0 replay (real revision sequences, close + trades)", () => {
  for (const [name, seq] of Object.entries(R0)) {
    const vs = parse(seq);
    const final = vs.at(-1)!;
    const h = name.includes(" 4h ") ? 4 * H1 : H1;
    it(`${name}: R0's own read times (every second) never confirm a provisional version`, () => {
      // Every read R0 actually made, in order: the integer-second grid inside each version range.
      const times: number[] = [];
      for (const v of vs) for (let t = v.a; t <= Math.min(v.b, 60.5); t = Math.round((t + 1) * 10) / 10) times.push(t);
      for (const extra of [120, 300, 600]) if (final.b >= extra) times.push(extra);
      let st: ConfirmState | null = null;
      let decided: Version | null = null;
      for (const t of times) {
        const v = valueAt(vs, t)!;
        const step = confirmStep(st, "X", name, candleOf(v, OPEN, h), OPEN + h + Math.round(t * 1000), OPEN + h + Math.round(t * 1000));
        if ("state" in step) st = step.state;
        if (step.kind === "CONFIRMED" && !decided) { decided = v; expect(t).toBeGreaterThanOrEqual(30); }
      }
      expect(decided).toEqual(final);
    });
    it(`${name}: engine cadence (one read per 60 s, every phase 0..59 s) decides only on the +600 s reference`, () => {
      for (let phase = 0; phase < 60; phase++) {
        let st: ConfirmState | null = null;
        let decided: Version | null = null;
        for (let t = phase + 0.4; t <= 600.4 && !decided; t += 60) {
          // Between +60 and +120 s R0 has no reads (unmeasured window, see report); the replay assumes the
          // +600 s reference there only when the last version already covers +60 s and +120 s.
          const v = valueAt(vs, t) ?? (t > final.a ? final : null);
          if (!v) continue;
          const step = confirmStep(st, "X", name, candleOf(v, OPEN, h), OPEN + h + Math.round(t * 1000), OPEN + h + Math.round(t * 1000));
          if ("state" in step) st = step.state;
          if (step.kind === "CONFIRMED") decided = v;
        }
        expect(decided, `phase ${phase}`).toEqual(final);
      }
    });
  }
});
