// Candle-aligned extra ticks (GC +24 h finding 2026-12-11: confirm delay p50 89 s / p95 121 s).
// The regular tick runs every TICK_SECONDS from process start, so its phase relative to the candle close
// is arbitrary, and the two reads of the 30/15 rule (candleConfirm.ts) land on consecutive ticks:
// ~60-120 s after the close. Two extra ticks at fixed offsets after each close let the first read happen
// at +32 s and the confirming read at +50 s. The 30/15 rule itself is unchanged; these ticks only change
// WHEN the engine looks. A skipped extra tick (another tick still running) costs nothing: the regular
// tick still confirms as before.
//
// Offsets: the first read only has to come after the close; +32 s leaves 2 s for clock skew against
// MIN_SETTLE_MS. The confirming read needs >= 15 s after the first read's end (server time); +50 s
// leaves ~3 s for the first read's latency and skew.
export const CANDLE_TICK_OFFSETS_MS = [32_000, 50_000] as const;

/**
 * Milliseconds from `now` until the next candle-aligned tick, for candles of `intervalMs` that close on
 * multiples of intervalMs (Binance klines are aligned to the epoch). Always > 0.
 */
export function msUntilNextCandleTick(now: number, intervalMs: number, offsets: readonly number[] = CANDLE_TICK_OFFSETS_MS): number {
  if (!(Number.isFinite(now) && Number.isFinite(intervalMs) && intervalMs > 0)) throw new Error(`invalid schedule input now=${now} interval=${intervalMs}`);
  if (offsets.length === 0 || offsets.some((o) => !(Number.isFinite(o) && o >= 0 && o < intervalMs))) throw new Error("invalid candle tick offsets");
  const boundary = Math.floor(now / intervalMs) * intervalMs;
  let best = Infinity;
  for (const base of [boundary, boundary + intervalMs]) {
    for (const o of offsets) {
      const d = base + o - now;
      if (d > 0 && d < best) best = d;
    }
  }
  return best;
}

/**
 * Timer delay for the next candle tick: the slot is searched from `from` (the CLI passes now + 1 s when
 * re-arming, so a timer that fired a little early never re-arms its own slot), the delay is measured from
 * `now`. Never negative.
 */
export function delayUntilNextCandleTick(now: number, from: number, intervalMs: number): number {
  return Math.max(0, from + msUntilNextCandleTick(from, intervalMs) - now);
}
