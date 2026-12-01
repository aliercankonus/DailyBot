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
  expected: number;
  present: number;
  /** Closed candles skipped because a position was open on the symbol (no entry decision is made then). */
  inPosition: number;
  /** Missing candle open times, collapsed into [first, last] ranges. */
  gaps: [number, number][];
}

/**
 * Decision-log coverage: every closed candle from a symbol's first logged candle up to the latest candle
 * closed at least `graceMs` before `now` should have a signals row. The interval is the most common step
 * between logged candles (4h for A/TS, 1h for GC).
 */
export function decisionCoverage(
  rows: { symbol: string; candleOpenTime: number }[], now: number, graceMs = 5 * 60_000,
  /** Positions (entry/exit times; exit null while open): a candle closing in (entry, exit + grace] needs no row. */
  holds: { symbol: string; entryTime: number; exitTime: number | null }[] = [],
): Coverage[] {
  const by = new Map<string, Set<number>>();
  for (const r of rows) (by.get(r.symbol) ?? by.set(r.symbol, new Set()).get(r.symbol)!).add(r.candleOpenTime);
  const out: Coverage[] = [];
  for (const [symbol, set] of [...by].sort(([a], [b]) => a.localeCompare(b))) {
    const ts = [...set].sort((a, b) => a - b);
    const steps = new Map<number, number>();
    for (let i = 1; i < ts.length; i++) { const d = ts[i]! - ts[i - 1]!; steps.set(d, (steps.get(d) ?? 0) + 1); }
    const intervalMs = [...steps].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
    if (!intervalMs) continue;
    const last = Math.floor((now - graceMs) / intervalMs) * intervalMs - intervalMs; // newest candle closed before now - grace
    const gaps: [number, number][] = [];
    let expected = 0, inPosition = 0;
    const mine = holds.filter((h) => h.symbol === symbol);
    for (let t = ts[0]!; t <= last; t += intervalMs) {
      if (set.has(t)) { expected++; continue; }
      const close = t + intervalMs;
      if (mine.some((h) => h.entryTime < close && close <= (h.exitTime ?? now) + graceMs)) { inPosition++; continue; }
      expected++;
      const g = gaps.at(-1);
      if (g && g[1] === t - intervalMs) g[1] = t; else gaps.push([t, t]);
    }
    out.push({ symbol, intervalMs, expected, present: ts.filter((t) => t <= last).length, inPosition, gaps });
  }
  return out;
}
