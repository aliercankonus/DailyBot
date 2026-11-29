// Daily market brief for the report: where each engine's next trigger is, from the engines' own
// latest NO_SIGNAL decision text, plus the last 24 h of forced liquidations. Read-only, report only:
// nothing here feeds a trading decision.

export interface LatestDecision { bot: string; symbol: string; candleOpenTime: number; detail: string }
export interface LiqSum { symbol: string; side: string; notional: number; count: number }

const num = (s: string | undefined) => (s === undefined ? null : Number(s));
const pct = (x: number) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`;
const px = (x: number) => (x >= 1000 ? x.toFixed(0) : x.toFixed(2));

/** A (trend breakout): trigger prices from "close C; trend T (...); 20-bar high H (...), low L (...); ...; atr P%". */
export function breakoutTriggers(detail: string, marginAtr = 0.25) {
  const close = num(detail.match(/close ([\d.]+)/)?.[1]);
  const trend = detail.match(/trend (up|down|flat)/)?.[1] ?? null;
  const high = num(detail.match(/20-bar high ([\d.]+)/)?.[1]);
  const low = num(detail.match(/low ([\d.]+) \(/)?.[1]);
  const atrPct = num(detail.match(/atr ([\d.]+)%/)?.[1]);
  const funding = detail.match(/funding (-?[\d.]+%)/)?.[1] ?? null;
  if (close === null || high === null || low === null || atrPct === null) return null;
  const atr = (atrPct / 100) * close;
  const shortBelow = low - marginAtr * atr, longAbove = high + marginAtr * atr;
  return { close, trend, high, low, atrPct, funding, shortBelow, longAbove, toShort: shortBelow / close - 1, toLong: longAbove / close - 1 };
}

/** One line per engine and symbol; unknown formats fall back to the raw decision text. */
export function briefLines(decisions: LatestDecision[], liq: LiqSum[], now: number): string[] {
  const out: string[] = [];
  const age = (t: number) => `${Math.max(0, Math.round((now - t) / 3_600_000))}h ago`;
  for (const d of [...decisions].sort((a, b) => a.bot.localeCompare(b.bot) || a.symbol.localeCompare(b.symbol))) {
    const head = `${d.bot} ${d.symbol} (candle ${age(d.candleOpenTime)})`;
    const b = breakoutTriggers(d.detail);
    if (b) {
      const side = b.trend === "down" ? `short below ${px(b.shortBelow)} (${pct(b.toShort)})`
        : b.trend === "up" ? `long above ${px(b.longAbove)} (${pct(b.toLong)})`
        : `no trend: short below ${px(b.shortBelow)} / long above ${px(b.longAbove)}`;
      out.push(`${head}: close ${px(b.close)}, trend ${b.trend}, range ${px(b.low)}-${px(b.high)}; next entry ${side}; atr ${b.atrPct}%${b.funding ? `, funding ${b.funding}` : ""}`);
      continue;
    }
    const gap = d.detail.match(/gap (-?[\d.]+)%/)?.[1];
    if (gap !== undefined) { out.push(`${head}: EMA50/200 gap ${gap}% (${Number(gap) < 0 ? "golden cross -> long when it reaches 0" : "death cross -> short when it reaches 0"})`); continue; }
    const mom = d.detail.match(/momentum score (-?[\d.]+) \(entry >= ([\d.]+)\)/);
    if (mom) { out.push(`${head}: momentum ${mom[1]} (long at >= ${mom[2]})`); continue; }
    out.push(`${head}: ${d.detail.slice(0, 160)}`);
  }
  const bySym = new Map<string, { long: number; short: number; n: number }>();
  for (const l of liq) {
    const s = bySym.get(l.symbol) ?? { long: 0, short: 0, n: 0 };
    if (l.side === "SELL") s.long += l.notional; else s.short += l.notional; // SELL = a long was liquidated
    s.n += l.count; bySym.set(l.symbol, s);
  }
  const m = (x: number) => `${(x / 1e6).toFixed(1)}M`;
  for (const [sym, s] of [...bySym].sort()) out.push(`liquidations 24h ${sym}: longs ${m(s.long)} / shorts ${m(s.short)} USDT (${s.n} orders, lower bound)`);
  if (!liq.length) out.push("liquidations 24h: no data");
  return out;
}
