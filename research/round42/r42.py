"""Round 42: P3 funding ranking with and without a 30% per-position stop (rules: PROGRESS.md round 42).

Reproduce in a fresh environment:
  python3 -I research/lib/fetch_data.py --out DATA --end 2026-11-01
  npx tsx research/lib/engines.mts --data DATA --cost 1 --out E1.json
  npx tsx research/lib/engines.mts --data DATA --cost 2 --out E2.json
  python3 -I research/round42/r42.py --data DATA --engines1x E1.json --engines2x E2.json --end 2026-11-01 --out results.json

At 2x cost every component pays double: A/GC/TS come from the 2x engine export, P3 pays 0.2%/side.
"""
import argparse, datetime as dt, json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
from common import Data, engine_returns, halves, metrics, p3

a = argparse.ArgumentParser()
for k in ("data", "engines1x", "engines2x", "end", "out"): a.add_argument(f"--{k}", required=True)
args = a.parse_args()
end = dt.date.fromisoformat(args.end)
d = Data(args.data, int(dt.datetime(end.year, end.month, end.day, tzinfo=dt.timezone.utc).timestamp() * 1000))

rows, events_out = [], {}
for fl, fee, epath in (("1x", 0.001, args.engines1x), ("2x", 0.002, args.engines2x)):
    R = engine_returns(d, epath)
    base = {t: (R["A"][t] + R["GC"][t] + R["TS"][t]) / 3 for t in d.grid[1:]}
    for stop in (None, 0.30, 0.20, 0.40):
        d.marks = {"api": 0, "kline1h": 0, "candle": 0}
        cr, attrib, events = p3(d, stop, fee)
        port = {t: 0.3 * (R["A"][t] + R["GC"][t] + R["TS"][t]) + 0.1 * cr[t] for t in d.grid[1:]}
        for h, lo, hi in halves(d):
            ev = [e for e in events if lo <= e["time"] < hi]
            rows.append({"stop": stop, "cost": fl, "half": h, "p3": metrics(d, cr, lo, hi), "base": metrics(d, base, lo, hi),
                         "portfolio_10pct": metrics(d, port, lo, hi), "stops": len(ev),
                         "stops_reverted": sum(e["reverted"] for e in ev),
                         "stop_avg_stopped": sum(e["stopped"] for e in ev) / len(ev) if ev else None,
                         "stop_avg_held": sum(e["held_to_monday"] for e in ev) / len(ev) if ev else None})
        rows[-1]["attribution_full_sample"] = attrib; rows[-1]["marks"] = dict(d.marks)
        if stop == 0.30: events_out[fl] = events
json.dump({"rows": rows, "stop30_events": events_out}, open(args.out, "w"))
for r in rows:
    tag = "none" if r["stop"] is None else f"{int(r['stop'] * 100)}%"
    p, b, q = r["p3"], r["base"], r["portfolio_10pct"]
    extra = f" | stops {r['stops']}, reverted {r['stops_reverted']}, avg stopped {r['stop_avg_stopped']:+.1%} vs held {r['stop_avg_held']:+.1%}" if r["stops"] else ""
    print(f"{tag:>4} {r['cost']} {r['half']}: P3 {p['ret']:+.1%} dd {p['dd']:.1%} wk {p['worst_week']:+.1%} | base {b['ret']:+.1%} r/dd {b['ret_dd']:.2f} | port {q['ret']:+.1%} dd {q['dd']:.1%} r/dd {q['ret_dd']:.2f}{extra}")
