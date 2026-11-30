// P3 forward-tracker section of the daily report: fetches public 4h candles and funding (with the API
// markPrice), simulates both frozen versions, and persists the forward start + first basket once.
import type { Exchange } from "../exchange/types.js";
import {
  DAY, H4, P3_FORWARD_START, P3_RULES, P3_SIM_FROM, P3_SYMBOLS, P3_VERSIONS,
  p3Lines, qualityLines, sameBasket, simulateP3, summarizeP3, type StoredStart,
} from "./p3Tracker.js";

export interface P3Store {
  get(): Promise<StoredStart | undefined>;
  /** Writes only when no record exists (never overwrites). */
  insertIfAbsent(v: StoredStart): Promise<void>;
}

export type P3MarketData = Pick<Exchange, "getClosedCandles" | "getFundingHistory">;

/** Returns the report lines; `emit` (if given) receives each line as soon as it is known, so a later failure keeps them. */
export async function p3Report(md: P3MarketData, store: P3Store | undefined, now: number, emit?: (line: string) => void): Promise<string[]> {
  const L: string[] = [];
  const out = (...xs: string[]) => { for (const x of xs) { emit?.(x); L.push(x); } };
  const dataFrom = P3_SIM_FROM - 8 * DAY;
  const limit = Math.min(1499, Math.ceil((now - dataFrom) / H4) + 2);
  const candles: Record<string, Awaited<ReturnType<P3MarketData["getClosedCandles"]>>> = {};
  const funding: Record<string, Awaited<ReturnType<P3MarketData["getFundingHistory"]>>> = {};
  for (const s of P3_SYMBOLS) {
    candles[s] = await md.getClosedCandles(s, "4h", limit);
    funding[s] = await md.getFundingHistory(s, dataFrom);
  }
  let stored = store ? await store.get() : undefined;
  let quality: string[] = [];
  for (const v of P3_VERSIONS) {
    const r = simulateP3({ symbols: P3_SYMBOLS, candles, funding, from: P3_SIM_FROM, to: now, forwardStart: P3_FORWARD_START, stop: v.stop });
    const first = r.weeks.find((w) => w.start === P3_FORWARD_START);
    if (v.stop === null && store) {
      if (!stored && first && first.basket.length === 6) {
        await store.insertIfAbsent({
          rules: P3_RULES, startTime: P3_FORWARD_START, storedAt: now,
          firstBasket: first.basket.map(({ symbol, side, weight, entry }) => ({ symbol, side, weight, entry })),
        });
        stored = await store.get();
        if (stored) out(`İleri takip başlangıcı ve ilk sepet kaydedildi (${new Date(stored.storedAt).toISOString()}).`);
      }
      if (stored) {
        if (stored.startTime !== P3_FORWARD_START || stored.rules !== P3_RULES) out(`UYARI: kayıtlı başlangıç/kurallar koddakiyle farklı (kayıt ${new Date(stored.startTime).toISOString()}, ${stored.rules})`);
        else if (!first || !sameBasket(stored.firstBasket, first.basket)) out("UYARI: kayıtlı ilk sepet yeniden hesaplananla aynı değil (veri revizyonu?); kayıt esas alınır, fark incelenmeli");
        else out(`İlk sepet kaydı doğrulandı (kayıt ${new Date(stored.storedAt).toISOString().slice(0, 16)} UTC).`);
      } else if (now >= P3_FORWARD_START) out("UYARI: ileri takip başladı ama ilk sepet kaydedilemedi (veri eksik veya veritabanı yok)");
    }
    out(...p3Lines(v, r, summarizeP3(r, P3_FORWARD_START), P3_FORWARD_START));
    quality = qualityLines(r.quality, r.end);
  }
  out(...quality);
  return L;
}

/** bot_state-backed store (key 'p3Forward'); insert uses ON CONFLICT DO NOTHING so the first record wins. */
export function pgP3Store(pool: { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> }): P3Store {
  return {
    async get() {
      const r = await pool.query("SELECT value FROM bot_state WHERE key = 'p3Forward'");
      return r.rows[0]?.value as StoredStart | undefined;
    },
    async insertIfAbsent(v) {
      await pool.query("INSERT INTO bot_state (key, value) VALUES ('p3Forward', $1::jsonb) ON CONFLICT (key) DO NOTHING", [JSON.stringify(v)]);
    },
  };
}
