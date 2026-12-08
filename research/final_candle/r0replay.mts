// R0 full replay, step 2 (designed 2026-12-08). Input: the JSON written by r0_extract.py (every VALID R0 kline
// observation with its server-time interval and all ten kline fields; the extraction already reproduced the
// sealed R0 statistics). Drives the engine's real confirmStep (src/engine/candleConfirm.ts, 30 s / 15 s) and
// compares every CONFIRMED candle with the R0 reference snapshot on all nine fingerprint fields.
//   Mode A "R0 reads": every candle's VALID reads in offset order (reference and near-reference reads excluded,
//     as in R0's own two-read test), each at its real server-time interval [lo, hi].
//   Mode B "engine cadence": reads every 60 s at phases 0..59 s after the close; the content of a read at time t
//     is the newest R0 observation with mid <= t (versions between R0's slots are not visible: limitation).
// Pass criterion (fixed before the real data is seen): 0 confirmations differing from the reference in any of
// the nine fields, in both modes, over all comparable candles. Candles without a reference are listed, never PASS.
// --time-scale is for the mock self-test only (stretches the scaled mock schedule onto 30/15 s); output is
// marked TEST when it is not 1.
// Usage: npx tsx research/final_candle/r0replay.mts --in EXTRACT.json --out REPORT.json [--time-scale K]
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { Candle } from "../../src/core/types.js";
import { candlePayload, confirmStep, MIN_GAP_MS, MIN_SETTLE_MS, type ConfirmState } from "../../src/engine/candleConfirm.js";

const { values } = parseArgs({ options: { in: { type: "string" }, out: { type: "string" }, "time-scale": { type: "string" } } });
if (!values.in || !values.out) throw new Error("usage: --in EXTRACT.json --out REPORT.json [--time-scale K]");
const K = values["time-scale"] ? Number(values["time-scale"]) : 1;
const FIELDS = ["open", "high", "low", "close", "volume", "quoteVolume", "trades", "takerBuyVolume", "takerBuyQuoteVolume"];

interface Read { o: number; lo: number; hi: number; mid: number; fp: (string | number)[] }
interface Cand { symbol: string; interval: string; openTime: number; closeMs: number; status: string; reads: Read[]; reference?: (string | number)[] }
const ex = JSON.parse(readFileSync(values.in, "utf8")) as { manifestSha256?: string; meta: { ref_o: number; near_o: number; run_id: string }; stats: Record<string, number>; rawSha256: string; candles: Cand[] };

// R0 fp = kline fields 1..10: open, high, low, close, volume, closeTime, quoteVol, trades, takerBase, takerQuote.
function candleOf(c: Cand, fp: (string | number)[]): Candle {
  const n = (i: number) => Number(fp[i]);
  return { openTime: c.openTime, closeTime: c.closeMs - 1, open: n(0), high: n(1), low: n(2), close: n(3), volume: n(4),
    quoteVolume: n(6), trades: n(7), takerBuyVolume: n(8), takerBuyQuoteVolume: n(9) };
}
const payloadOf = (c: Cand, fp: (string | number)[]) => candlePayload(candleOf(c, fp));
function fieldDiff(a: number[] | null, b: number[] | null): string[] {
  if (!a || !b) return ["INVALID_PAYLOAD"];
  return FIELDS.filter((_, i) => a[i] !== b[i]);
}

type Outcome = { confirmed: boolean; wrong: string[]; delayS: number | null; revisedAfterConfirm: number; invalid: number };
function drive(c: Cand, reads: { from: number; to: number; fp: (string | number)[] }[]): Outcome {
  const ref = payloadOf(c, c.reference!);
  let st: ConfirmState | null = null, out: Outcome = { confirmed: false, wrong: [], delayS: null, revisedAfterConfirm: 0, invalid: 0 };
  for (const r of reads) {
    const s = confirmStep(st, c.symbol, c.interval, candleOf(c, r.fp), r.from, r.to);
    if (s.kind === "INVALID" || s.kind === "IGNORED_OLDER") { out.invalid++; continue; }
    st = s.state;
    if (s.kind === "REVISED" && s.afterConfirm) out.revisedAfterConfirm++;
    if (s.kind === "CONFIRMED" && !out.confirmed) {
      out = { ...out, confirmed: true, wrong: fieldDiff(s.state.payload, ref), delayS: (r.from - c.closeMs) / 1000 };
    }
  }
  return out;
}

const comparable = ex.candles.filter((c) => c.status === "COMPARABLE");
const notComparable = ex.candles.filter((c) => c.status !== "COMPARABLE").map((c) => `${c.symbol} ${c.interval} ${new Date(c.openTime).toISOString()} ${c.status}`);
const changedFields: Record<string, number> = {};
let changed = 0, stringOnlyDiffs = 0;
const A = { confirmed: 0, unconfirmed: 0, wrong: 0, wrongFields: {} as Record<string, number>, revisedAfterConfirm: 0, delays: [] as number[], examples: [] as string[] };
const B = { runs: 0, confirmed: 0, wrong: 0, wrongFields: {} as Record<string, number>, revisedAfterConfirm: 0, delays: [] as number[], candlesWithWrong: new Set<string>() };
const perCandle: unknown[] = [];
for (const c of comparable) {
  const label = `${c.symbol} ${c.interval} ${new Date(c.openTime).toISOString()}`;
  const ref = payloadOf(c, c.reference!);
  // Which fields ever differed from the reference (numerically, as the engine compares them).
  const diffs = new Set<string>();
  for (const r of c.reads) {
    for (const f of fieldDiff(payloadOf(c, r.fp), ref)) diffs.add(f);
    if (JSON.stringify(r.fp) !== JSON.stringify(c.reference) && fieldDiff(payloadOf(c, r.fp), ref).length === 0) stringOnlyDiffs++;
  }
  if (diffs.size) { changed++; for (const f of diffs) changedFields[f] = (changedFields[f] ?? 0) + 1; }
  const early = c.reads.filter((r) => r.o !== ex.meta.ref_o && r.o !== ex.meta.near_o).sort((a, b) => a.o - b.o);
  // Mode A
  const a = drive(c, early.map((r) => ({ from: c.closeMs + Math.round(r.lo * 1000 * K), to: c.closeMs + Math.round(r.hi * 1000 * K), fp: r.fp })));
  if (a.confirmed) { A.confirmed++; A.delays.push(a.delayS!); } else A.unconfirmed++;
  if (a.wrong.length) { A.wrong++; for (const f of a.wrong) A.wrongFields[f] = (A.wrongFields[f] ?? 0) + 1; if (A.examples.length < 10) A.examples.push(`${label}: ${a.wrong.join(",")}`); }
  A.revisedAfterConfirm += a.revisedAfterConfirm;
  // Mode B
  const last = early.at(-1)?.mid ?? 0;
  for (let ph = 0; ph < 60; ph++) {
    const reads: { from: number; to: number; fp: (string | number)[] }[] = [];
    for (let t = ph; t <= last * K + 60; t += 60) {
      const seen = early.filter((r) => r.mid * K <= t).at(-1);
      if (seen) reads.push({ from: c.closeMs + t * 1000, to: c.closeMs + t * 1000, fp: seen.fp });
    }
    const b = drive(c, reads);
    B.runs++;
    if (b.confirmed) { B.confirmed++; B.delays.push(b.delayS!); }
    if (b.wrong.length) { B.wrong++; B.candlesWithWrong.add(label); for (const f of b.wrong) B.wrongFields[f] = (B.wrongFields[f] ?? 0) + 1; }
    B.revisedAfterConfirm += b.revisedAfterConfirm;
  }
  perCandle.push({ candle: label, reads: c.reads.length, fieldsThatChanged: [...diffs], modeA: a });
}
const q = (x: number[], p: number) => { if (!x.length) return null; const s = [...x].sort((m, n) => m - n); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const pass = A.wrong === 0 && B.wrong === 0;
const report = {
  kind: K === 1 ? "R0_FULL_REPLAY" : "TEST (time-scaled mock, not R0)", timeScale: K, rule: { settleMs: MIN_SETTLE_MS, gapMs: MIN_GAP_MS },
  runId: ex.meta.run_id, rawSha256: ex.rawSha256, extractionStats: ex.stats,
  comparableCandles: comparable.length, candlesWithAChange: changed, fieldsChangedInCandles: changedFields, stringOnlyDifferences: stringOnlyDiffs,
  notComparable,
  modeA_R0Reads: { confirmed: A.confirmed, neverConfirmed: A.unconfirmed, confirmedWrong: A.wrong, wrongByField: A.wrongFields, revisedAfterConfirm: A.revisedAfterConfirm,
    confirmDelayS: { median: q(A.delays, 0.5), p90: q(A.delays, 0.9), max: q(A.delays, 1) }, examples: A.examples },
  modeB_EngineCadence: { runs: B.runs, confirmed: B.confirmed, confirmedWrong: B.wrong, candlesWithWrong: [...B.candlesWithWrong], wrongByField: B.wrongFields,
    revisedAfterConfirm: B.revisedAfterConfirm, confirmDelayS: { median: q(B.delays, 0.5), p90: q(B.delays, 0.9), max: q(B.delays, 1) } },
  // Three separate results (owner 2026-12-08: never mixed).
  INTEGRITY: ex.manifestSha256 ? "PASS (uploaded files matched the sealed hashes, COMPLETED seal and counts; checked by r0_extract.py before extraction)" : "UNKNOWN (extract has no verification record)",
  REPLAY: pass ? "PASS: no confirmation differs from the reference in any of the nine fields" : "FAIL: at least one confirmation differs from the reference",
  FINALITY: "NOT PROVEN (the reference is R0's +600 s read; nothing after it is visible; a replay PASS does not change this)",
  r0AnalysisIntegrity: "unchanged from the sealed R0 analysis: INCOMPLETE (2 candles without a valid +600 s reference, not comparable)",
  note: "The reference is R0's +600 s read; it is not proof of finality. Versions between R0's read slots are not visible.",
  perCandle,
};
writeFileSync(values.out, JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...report, perCandle: undefined }, null, 1));
console.log(`\nINTEGRITY: ${report.INTEGRITY.split(" ")[0]}\nREPLAY: ${pass ? "PASS" : "FAIL"}\nFINALITY: NOT PROVEN`);
process.exitCode = pass ? 0 : 1;
