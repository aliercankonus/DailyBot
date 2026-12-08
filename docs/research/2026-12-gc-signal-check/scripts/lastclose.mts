// For each mismatched row: is there ONE change of the decision candle's close that reproduces BOTH recorded EMA values?
import { readFileSync, readdirSync } from "node:fs";
import { getStrategy } from "/home/user/DailyBot/src/strategy/registry.ts";
const dir = process.argv[2]!; const H = 3_600_000; const st = getStrategy("gcross1h+be2").create();
const load = (sym: string) => { const m = new Map<number, any>(); for (const f of readdirSync(dir).filter((f) => f.startsWith(sym + "-1h-")).sort()) for (const l of readFileSync(`${dir}/${f}`, "utf8").split("\n")) { const c = l.split(","); if (/^\d+$/.test(c[0] ?? "")) m.set(+c[0]!, { openTime: +c[0]!, open: +c[1]!, high: +c[2]!, low: +c[3]!, close: +c[4]!, volume: +c[5]!, closeTime: +c[0]! + H - 1 }); } return [...m.values()].sort((a, b) => a.openTime - b.openTime); };
const D: Record<string, any[]> = { BTCUSDT: load("BTCUSDT"), ETHUSDT: load("ETHUSDT") };
const rec = readFileSync(process.argv[3]!, "utf8").trim().split("\n").map((l) => l.split("|"));
const got = new Map(readFileSync(process.argv[4]!, "utf8").trim().split("\n").map((l) => [l.split("|").slice(0, 2).join("|"), l]));
const vals = (w: any[]) => { const m = st.explain!(w).match(/ema50 ([0-9.]+) \w+ ema200 ([0-9.]+) \(gap (-?[0-9.]+)%\)/)!; return [m[1], m[2], m[3]]; };
for (const r of rec) {
  const key = r.slice(0, 2).join("|"); if (got.get(key) === r.join("|")) continue;
  const all = D[r[0]!]!; const i = all.findIndex((k) => k.openTime === +r[1]!); const base = all.slice(i - 999, i + 1);
  const tick = r[0] === "BTCUSDT" ? 0.1 : 0.01; const found: number[] = [];
  for (let s = -3000; s <= 3000; s++) { const d = +(s * tick).toFixed(2); const w = base.slice(); w[999] = { ...w[999], close: +(w[999].close + d).toFixed(2) };
    const v = vals(w); if (v[0] === r[4] && v[1] === r[5] && v[2] === r[6]) found.push(d); }
  const c = base[999]; const pct = found.length ? (found[0]! / c.close * 100).toFixed(3) : "-";
  console.log(r[0], new Date(+r[1]!).toISOString().slice(0, 16), "archive close", c.close, "| close change reproducing both values:", found.length ? `${found[0]} .. ${found.at(-1)} (${found.length} ticks, ${pct}%)` : "NONE",
    "| within candle range:", found.length ? (c.close + found[0]! >= c.low && c.close + found.at(-1)! <= c.high) : "-");
}
