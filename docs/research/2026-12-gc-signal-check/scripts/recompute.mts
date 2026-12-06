// Prints recomputed decisions for every closed 1h candle in [from, to) in the same format as the hPanel SELECT.
import { readFileSync, readdirSync } from "node:fs";
import { getStrategy } from "/home/user/DailyBot/src/strategy/registry.ts";
import { STRATEGY_WINDOW } from "/home/user/DailyBot/src/strategy/types.ts";
const [dir, from, to] = [process.argv[2]!, Number(process.argv[3]), Number(process.argv[4])]; const H = 3_600_000;
const st = getStrategy("gcross1h+be2").create();
for (const sym of ["BTCUSDT", "ETHUSDT"]) {
  const m = new Map<number, any>();
  for (const f of readdirSync(dir).filter((f) => f.startsWith(sym + "-1h-")).sort())
    for (const l of readFileSync(`${dir}/${f}`, "utf8").split("\n")) { const c = l.split(","); if (/^\d+$/.test(c[0] ?? "")) m.set(+c[0]!, { openTime: +c[0]!, open: +c[1]!, high: +c[2]!, low: +c[3]!, close: +c[4]!, volume: +c[5]!, closeTime: +c[0]! + H - 1 }); }
  const all = [...m.values()].sort((a, b) => a.openTime - b.openTime);
  for (let i = 0; i < all.length; i++) {
    const t = all[i].openTime; if (t < from || t >= to) continue;
    const w = all.slice(i + 1 - STRATEGY_WINDOW, i + 1);
    const ok = w.length === STRATEGY_WINDOW && w.every((k, j) => j === 0 || k.openTime - w[j - 1].openTime === H);
    if (!ok) { console.log(`${sym}|${t}|DATA_INCOMPLETE||||`); continue; }
    const sig = st.evaluate(sym, w); const e = st.explain!(w);
    const mm = e.match(/ema50 ([0-9.]+) \w+ ema200 ([0-9.]+) \(gap (-?[0-9.]+)%\)/)!;
    console.log(`${sym}|${t}|${sig ? "ACCEPTED" : "NO_SIGNAL"}|${sig ? sig.side : ""}|${mm[1]}|${mm[2]}|${mm[3]}`);
  }
}
