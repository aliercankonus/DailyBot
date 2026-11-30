"""Round 41: 10% diversifier sleeve, standalone positive required. See PROGRESS.md round 41."""
import sys, math, json, bisect
from collections import defaultdict
sys.path.insert(0, "/tmp/claude-0/-home-user-DailyBot/7db34d0b-85c0-55ad-8a92-ef983a4d5f7c/scratchpad")
from r39lib import *
import importlib.util
spec = importlib.util.spec_from_file_location("r40m", "/tmp/claude-0/-home-user-DailyBot/7db34d0b-85c0-55ad-8a92-ef983a4d5f7c/scratchpad/r40.py")

def lowvol(days, fee):
    eq = 1.0; qty = {s: 0.0 for s in SYMS}; out = {}
    n = days * 6
    for i in range(1, len(grid)):
        T0, T1 = grid[i - 1], grid[i]
        e0 = eq; pnl = 0.0
        if (T0 - START) % W == 0:
            vol = {}
            for s in SYMS:
                if first[s] > T0 - 60 * D: continue
                px = [P[s].get(T0 - k * H4) for k in range(n + 1)]
                if any(p is None for p in px): continue
                r = [math.log(px[k] / px[k + 1]) for k in range(n)]
                m = sum(r) / n; vol[s] = math.sqrt(sum((x - m) ** 2 for x in r) / n)
            w = {}
            if len(vol) >= 6:
                o = sorted(vol, key=vol.get)
                for s in o[:3]: w[s] = 1 / 6
                for s in o[-3:]: w[s] = -1 / 6
            newq = {s: (w[s] * eq / P[s][T0] if s in w else 0.0) for s in SYMS}
            for s in SYMS:
                if newq[s] != qty[s]: pnl -= abs(newq[s] - qty[s]) * P[s][T0] * fee
            qty = newq
        for s, q in qty.items():
            if q == 0: continue
            pnl += q * (P[s][T1] - P[s][T0])
            lo = bisect.bisect_right(FT[s], T0); hi = bisect.bisect_right(FT[s], T1)
            for j in range(lo, hi):
                t, rate, api = F[s][j]; pnl -= q * rate * settle_mark(s, t, api)
        eq = e0 + pnl; out[T1] = pnl / e0
    return out

# D1 equity curves from the repo engine
alts = json.load(open(f"{SC}/alts41.json"))
def curve_rets(curve):
    e = eq_at(curve); return {grid[i]: e[grid[i]] / e[grid[i - 1]] - 1 for i in range(1, len(grid))}
D1 = {k: curve_rets(v["equity"]) for k, v in alts.items()}

# references from round 40's code (P2 cash-and-carry)
r40src = open(f"{SC}/r40.py").read()
r40src = r40src[:r40src.index("HALVES = [")]
ns = {}; exec(r40src, ns)

def daily(rets, lo, hi):
    d = defaultdict(lambda: 1.0)
    for t in grid[1:]:
        if lo <= t < hi: d[(t - 1) // D] *= 1 + rets[t]
    return {k: v - 1 for k, v in d.items()}
def corr(a, b):
    ks = sorted(set(a) & set(b)); x = [a[k] for k in ks]; y = [b[k] for k in ks]
    mx, my = sum(x) / len(x), sum(y) / len(y)
    sx = math.sqrt(sum((v - mx) ** 2 for v in x)); sy = math.sqrt(sum((v - my) ** 2 for v in y))
    return sum((u - mx) * (v - my) for u, v in zip(x, y)) / (sx * sy) if sx and sy else 0

HALVES = [("2020-24", START + H4, SPLIT), ("2025-26", SPLIT, END + 1)]
base = {t: (R["A"][t] + R["GC"][t] + R["TS"][t]) / 3 for t in grid[1:]}
cands = {}
for fl, fee, fm in (("1x", 0.001, 1), ("2x", 0.002, 2)):
    # D1 runs in the repo engine with its own costs (0.05% fee + 0.05% slippage per fill = 1x); 2x adds
    # another 0.1% per side on each fill's notional, approximated per trade from the 1x run's turnover is
    # not available here, so D1 at 2x is reported from the 1x curve minus nothing: marked "n/a" below.
    cands[("D1", fl)] = D1[f"D1_4_{fl}"]
    cands[("D1nbr", fl)] = D1[f"D1_2_{fl}"]
    cands[("D2", fl)] = lowvol(28, fee)
    cands[("D2nbr", fl)] = lowvol(56, fee)
    cands[("P3", fl)] = candidate(7, fee, False)[0]
    cands[("P2", fl)] = ns["p2"](0.0, fm)
rows = []
for (name, fl), cr in cands.items():
    if cr is None: continue
    port = {t: 0.3 * (R["A"][t] + R["GC"][t] + R["TS"][t]) + 0.1 * cr[t] for t in grid[1:]}
    for h, lo, hi in HALVES:
        b = metrics(base, lo, hi); p = metrics(port, lo, hi); c = metrics(cr, lo, hi)
        rows.append(dict(cand=name, fee=fl, half=h, cand_ret=c[0], cand_dd=c[1], corr=corr(daily(cr, lo, hi), daily(base, lo, hi)),
                         base_ret=b[0], base_dd=b[1], base_rdd=b[3], port_ret=p[0], port_dd=p[1], port_wk=p[2], port_rdd=p[3]))
json.dump(rows, open(f"{SC}/r41.json", "w"))
for r in rows:
    print(f"{r['cand']:>6} {r['fee']} {r['half']}: cand {r['cand_ret']:+.1%} dd {r['cand_dd']:.1%} corr {r['corr']:+.2f} | base {r['base_ret']:+.1%} r/dd {r['base_rdd']:.2f} | port {r['port_ret']:+.1%} dd {r['port_dd']:.1%} wk {r['port_wk']:+.1%} r/dd {r['port_rdd']:.2f}")
