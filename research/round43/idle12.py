"""How unusual are 12 days without GC/TS entries and with 3 A entries? Rolling 12-day windows over the
backtest entries of research/lib/engines.mts (1x export). Usage: python3 -I idle12.py E1.json [--days 12]"""
import json, sys, bisect
from collections import Counter
DAY = 86_400_000
eng = json.load(open(sys.argv[1])); days = 12
E = {b: sorted(t["e"] for t in eng[b]["trades"]) for b in ("A", "GC", "TS")}
START, SPLIT, END = 1583107200000, 1735689600000, 1793491200000  # 2020-03-02, 2025-01-01, 2026-11-01
def count(b, lo, hi): return bisect.bisect_left(E[b], hi) - bisect.bisect_left(E[b], lo)
out = {}
for name, lo, hi in (("2020-24", START, SPLIT), ("2025-26", SPLIT, END), ("all", START, END)):
    starts = range(lo, hi - days * DAY + 1, DAY)  # windows starting at every UTC midnight
    n = len(starts)
    gcts0 = sum(1 for s in starts if count("GC", s, s + days * DAY) == 0 and count("TS", s, s + days * DAY) == 0)
    all0 = sum(1 for s in starts if all(count(b, s, s + days * DAY) == 0 for b in E))
    a = Counter(count("A", s, s + days * DAY) for s in starts)
    a_ge3 = sum(v for k, v in a.items() if k >= 3)
    out[name] = {"windows": n, "gc_ts_zero": gcts0 / n, "all_zero": all0 / n,
                 "a_dist": {k: a[k] / n for k in sorted(a)}, "a_ge3": a_ge3 / n,
                 "a_mean": sum(k * v for k, v in a.items()) / n,
                 "entries_per_12d": {b: len([t for t in E[b] if lo <= t < hi]) / ((hi - lo) / DAY) * days for b in E}}
    o = out[name]
    print(f"{name}: {n} windows | GC+TS zero entries {o['gc_ts_zero']:.1%} | all three zero {o['all_zero']:.1%} | A entries mean {o['a_mean']:.2f}, P(A>=3) {o['a_ge3']:.1%}, dist " +
          ", ".join(f"{k}:{v:.0%}" for k, v in o["a_dist"].items()) + " | avg entries/12d " + ", ".join(f"{b} {v:.2f}" for b, v in o["entries_per_12d"].items()))
json.dump(out, open(sys.argv[2] if len(sys.argv) > 2 else "idle12.json", "w"), indent=1)
