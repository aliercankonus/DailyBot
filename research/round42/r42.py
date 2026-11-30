"""Round 42: P3 funding ranking with a per-position stop. See PROGRESS.md round 42."""
import sys, csv, math, json, bisect
from collections import defaultdict
sys.path.insert(0, "/tmp/claude-0/-home-user-DailyBot/7db34d0b-85c0-55ad-8a92-ef983a4d5f7c/scratchpad")
from r39lib import *

# 4h bar open/high/low by bar open time (repo-format CSVs in bt/ for all 10 coins)
BAR = {}
for s in SYMS:
    d = {}
    for r in csv.DictReader(open(f"{SC}/bt/{s}-4h.csv")):
        d[int(r["openTime"])] = (float(r["open"]), float(r["high"]), float(r["low"]))
    BAR[s] = d

def p3(stop, fee):
    """stop = None (no stop) or fraction (0.30). Returns bar returns, stats."""
    eq = 1.0; qty = {s: 0.0 for s in SYMS}; entry = {}; out = {}
    stops = 0; worst_pos = 0.0; week_pnl = defaultdict(float); week_base = {}
    for i in range(1, len(grid)):
        T0, T1 = grid[i - 1], grid[i]
        e0 = eq; pnl = 0.0
        if (T0 - START) % W == 0:
            # close last week's positions' bookkeeping (worst single-position weekly loss as a fraction of equity)
            for s, v in week_pnl.items():
                worst_pos = min(worst_pos, v / week_base.get(s, 1))
            week_pnl = defaultdict(float)
            sc = {}
            for s in SYMS:
                if first[s] > T0 - 60 * D or T0 not in P[s]: continue
                v = daily_equiv(s, T0, 7)
                if v is not None: sc[s] = v
            w = {}
            if len(sc) >= 6:
                o = sorted(sc, key=sc.get)
                for s in o[:3]: w[s] = 1 / 6
                for s in o[-3:]: w[s] = -1 / 6
            newq = {s: (w[s] * eq / P[s][T0] if s in w else 0.0) for s in SYMS}
            for s in SYMS:
                if newq[s] != qty[s]:
                    c = abs(newq[s] - qty[s]) * P[s][T0] * fee; pnl -= c; week_pnl[s] -= c
            qty = newq; entry = {s: P[s][T0] for s in SYMS if qty[s] != 0}
            week_base = {s: eq for s in SYMS}
        for s in SYMS:
            q = qty[s]
            if q == 0: continue
            exit_px = None
            if stop is not None and T0 in BAR[s]:
                o, h, l = BAR[s][T0]; e = entry[s]
                if q < 0 and h >= e * (1 + stop): exit_px = max(o, e * (1 + stop))
                if q > 0 and l <= e * (1 - stop): exit_px = min(o, e * (1 - stop))
            end_px = exit_px if exit_px is not None else P[s][T1]
            g = q * (end_px - P[s][T0])
            lo = bisect.bisect_right(FT[s], T0); hi = bisect.bisect_right(FT[s], T1)
            for j in range(lo, hi):
                t, rate, api = F[s][j]; g -= q * rate * settle_mark(s, t, api)
            if exit_px is not None:
                g -= abs(q) * exit_px * fee; qty[s] = 0.0; stops += 1
            pnl += g; week_pnl[s] += g
        eq = e0 + pnl; out[T1] = pnl / e0
    return out, {"stops": stops, "worst_position_week": worst_pos}

HALVES = [("2020-24", START + H4, SPLIT), ("2025-26", SPLIT, END + 1)]
base = {t: (R["A"][t] + R["GC"][t] + R["TS"][t]) / 3 for t in grid[1:]}
rows = []
for fl, fee in (("1x", 0.001), ("2x", 0.002)):
    for stop in (None, 0.30, 0.20, 0.40):
        cr, st = p3(stop, fee)
        port = {t: 0.3 * (R["A"][t] + R["GC"][t] + R["TS"][t]) + 0.1 * cr[t] for t in grid[1:]}
        for h, lo, hi in HALVES:
            c = metrics(cr, lo, hi); p = metrics(port, lo, hi); b = metrics(base, lo, hi)
            nst = None
            rows.append(dict(stop=stop, fee=fl, half=h, cand_ret=c[0], cand_dd=c[1], cand_wk=c[2],
                             port_ret=p[0], port_dd=p[1], port_rdd=p[3], base_ret=b[0], base_rdd=b[3],
                             stops_total=st["stops"], worst_pos_week=st["worst_position_week"]))
json.dump(rows, open(f"{SC}/r42.json", "w"))
for r in rows:
    tag = "none" if r["stop"] is None else f"{int(r['stop']*100)}%"
    print(f"stop {tag:>4} {r['fee']} {r['half']}: P3 {r['cand_ret']:+.1%} dd {r['cand_dd']:.1%} wk {r['cand_wk']:+.1%} | port(10%) {r['port_ret']:+.1%} dd {r['port_dd']:.1%} r/dd {r['port_rdd']:.2f} (base {r['base_ret']:+.1%} r/dd {r['base_rdd']:.2f}) | stops {r['stops_total']} worst pos-week {r['worst_pos_week']:+.1%}")
