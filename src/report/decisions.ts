// Distinct "why no order" reasons from the signals table (decision log): every number in the detail
// is replaced by '#', so candles that failed for the same reason collapse into one line with a count,
// the first and last candle, and the most recent concrete example.

export interface DecisionRow {
  symbol: string;
  gate: string | null;
  detail: string;
  candleOpenTime: number;
}

export interface DecisionGroup {
  symbol: string;
  gate: string;
  template: string;
  count: number;
  firstCandle: number;
  lastCandle: number;
  example: string;
}

export const reasonTemplate = (detail: string) =>
  detail.replace(/\[[\d,\s]*\]/g, "[#]").replace(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi, "#");

export function distinctReasons(rows: DecisionRow[]): DecisionGroup[] {
  const groups = new Map<string, DecisionGroup>();
  for (const r of [...rows].sort((a, b) => a.candleOpenTime - b.candleOpenTime)) {
    const gate = r.gate ?? "-";
    const template = reasonTemplate(r.detail);
    const key = `${r.symbol}\u0000${gate}\u0000${template}`;
    const g = groups.get(key);
    if (g) {
      g.count++;
      g.lastCandle = r.candleOpenTime;
      g.example = r.detail;
    } else {
      groups.set(key, { symbol: r.symbol, gate, template, count: 1, firstCandle: r.candleOpenTime, lastCandle: r.candleOpenTime, example: r.detail });
    }
  }
  return [...groups.values()].sort((a, b) => a.symbol.localeCompare(b.symbol) || b.count - a.count);
}

/** Why-no-order categories for the trend breakout (A); one candle can carry several. */
export function decisionTags(detail: string): string[] {
  const tags: string[] = [];
  if (/BLOCKED: weak break/.test(detail)) tags.push("weak break");
  if (/BLOCKED: \w+ side crowded/.test(detail)) tags.push("funding block");
  if (/atr [\d.]+% \(BLOCKED/.test(detail)) tags.push("atr block");
  if (/trend mixed/.test(detail)) tags.push("no trend");
  if (!tags.length && /needs close (above|below)/.test(detail)) tags.push("no break");
  return tags.length ? tags : ["other"];
}

export function tagCounts(rows: DecisionRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) for (const t of decisionTags(r.detail)) out[t] = (out[t] ?? 0) + 1;
  return out;
}

export interface Coverage {
  symbol: string;
  intervalMs: number;
  /** Closed candles that need an entry decision row (all expected candles minus those skipped in a position). */
  expected: number;
  /** Expected candles that have a decision row (NO_SIGNAL, a signal, or a gate rejection). */
  present: number;
  /** Candles the engine recorded as skipped because a position was open (gate IN_POSITION). */
  inPosition: number;
  /** Candles without any row that the positions table shows were closed while a position was open (rows from before IN_POSITION existed). */
  inPositionInferred: number;
  /** Missing candle open times, collapsed into [first, last] ranges. */
  gaps: [number, number][];
}

export const IN_POSITION = "IN_POSITION";

/**
 * Decision-log coverage against a fixed candle calendar: for every configured symbol, every candle of the
 * engine's interval that closed after `start` (engine start) and at least `graceMs` before `now` must have
 * a signals row. A row with gate IN_POSITION means the engine skipped the entry decision because a position
 * was open. A candle with no row is MISSING unless the positions table shows a position still open at that
 * candle's close (entry before the close, exit after it) AND the candle closed before `inferBefore` - the
 * fallback only for history written before the engine recorded IN_POSITION rows. After that, a missing
 * IN_POSITION row is MISSING like any other.
 */
export function decisionCoverage(p: {
  symbols: string[];
  intervalMs: number;
  start: number;
  now: number;
  rows: { symbol: string; candleOpenTime: number; gate: string | null }[];
  holds?: { symbol: string; entryTime: number; exitTime: number | null }[];
  /** Positions-table inference applies only to candles closed before this time (the IN_POSITION release). */
  inferBefore?: number;
  graceMs?: number;
}): Coverage[] {
  const { intervalMs: I, now } = p;
  const grace = p.graceMs ?? 5 * 60_000;
  const first = Math.floor(p.start / I) * I; // first candle closing after the engine started
  const last = Math.floor((now - grace) / I) * I - I; // newest candle closed at least `grace` ago
  const out: Coverage[] = [];
  for (const symbol of [...p.symbols].sort()) {
    const rows = new Map<number, string | null>();
    for (const r of p.rows) if (r.symbol === symbol && (!rows.has(r.candleOpenTime) || r.gate !== IN_POSITION)) rows.set(r.candleOpenTime, r.gate);
    const holds = (p.holds ?? []).filter((h) => h.symbol === symbol);
    const c: Coverage = { symbol, intervalMs: I, expected: 0, present: 0, inPosition: 0, inPositionInferred: 0, gaps: [] };
    for (let t = first; t <= last; t += I) {
      const close = t + I;
      if (rows.has(t)) {
        if (rows.get(t) === IN_POSITION) c.inPosition++;
        else { c.expected++; c.present++; }
        continue;
      }
      if (close < (p.inferBefore ?? -Infinity) && holds.some((h) => h.entryTime < close && (h.exitTime === null || h.exitTime > close))) { c.inPositionInferred++; continue; }
      c.expected++;
      const g = c.gaps.at(-1);
      if (g && g[1] === t - I) g[1] = t; else c.gaps.push([t, t]);
    }
    out.push(c);
  }
  return out;
}
