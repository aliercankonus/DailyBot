"""Round 40: diversifiers for A/GC/TS. See PROGRESS.md round 40."""
import sys, math, json, bisect
from collections import defaultdict
sys.path.insert(0, "/tmp/claude-0/-home-user-DailyBot/7db34d0b-85c0-55ad-8a92-ef983a4d5f7c/scratchpad")
from r39lib import *  # grid, P, F, FT, settle_mark, R (engine returns), candidate (P3), metrics, START, END, SPLIT, H4, D, W, markCount

def p1(look, entry, fee):
    """ETH/BTC ratio mean reversion; returns per-bar returns of the candidate account."""
    E, B = P["ETHUSDT"], P["BTCUSDT"]
    s = [math.log(E[T]) - math.log(B[T]) for T in grid]
    eq = 1.0; pos = 0; qe = qb = 0.0; bars = 0; out = {}
    for i in range(1, len(grid)):
        T0, T1 = grid[i - 1], grid[i]
        e0 = eq; pnl = 0.0
        # decision from bar i-1 close (= T0), filled at T0 (the next bar's open)
        if i - 1 >= look:
            w = s[i - 1 - look + 1:i]  # last `look` values up to T0 inclusive
            m = sum(w) / look; sd = math.sqrt(sum((x - m) ** 2 for x in w) / look)
            z = (s[i - 1] - m) / sd if sd > 0 else 0
            want = pos
            if pos == 0:
                if z > entry: want = -1
                elif z < -entry: want = 1
            else:
                if (pos == -1 and z <= 0) or (pos == 1 and z >= 0) or abs(z) > 3.5 or bars >= 60: want = 0
            if want != pos:
                # close old, open new (each leg 0.5 of equity)
                cost = (abs(qe) * E[T0] + abs(qb) * B[T0]) * fee
                qe = qb = 0.0
                if want != 0:
                    qe = want * 0.5 * eq / E[T0]; qb = -want * 0.5 * eq / B[T0]
                    cost += (abs(qe) * E[T0] + abs(qb) * B[T0]) * fee
                pnl -= cost; pos = want; bars = 0
        if pos != 0:
            bars += 1
            pnl += qe * (E[T1] - E[T0]) + qb * (B[T1] - B[T0])
            for sym, q in (("ETHUSDT", qe), ("BTCUSDT", qb)):
                lo = bisect.bisect_right(FT[sym], T0); hi = bisect.bisect_right(FT[sym], T1)
                for j in range(lo, hi):
                    t, rate, api = F[sym][j]; pnl -= q * rate * settle_mark(sym, t, api)
        eq = e0 + pnl; out[T1] = pnl / e0
    return out

def p2(thresh, fee_mult):
    """Cash-and-carry on BTC and ETH, half the capital each; perfect hedge assumed."""
    per_side = (0.001 + 0.0005 + 0.0005 + 0.0005) * fee_mult  # spot 0.1% + perp 0.05% + slippage 0.05% per leg
    eq = 1.0; legs = {"BTCUSDT": 0.0, "ETHUSDT": 0.0}; out = {}
    for i in range(1, len(grid)):
        T0, T1 = grid[i - 1], grid[i]
        e0 = eq; pnl = 0.0
        if (T0 - START) % W == 0:
            for sym in legs:
                v = daily_equiv(sym, T0, 7)
                on = v is not None and v > thresh
                # Notional stays 0.8 x capital (pre-registered): resize every Monday while on, paying
                # costs on the change; without it the notional drifts with price far above capital.
                target = 0.8 * 0.5 * eq / P[sym][T0] if on else 0.0
                if target != legs[sym]:
                    pnl -= abs(target - legs[sym]) * P[sym][T0] * per_side
                    legs[sym] = target
        for sym, q in legs.items():
            if q == 0: continue
            lo = bisect.bisect_right(FT[sym], T0); hi = bisect.bisect_right(FT[sym], T1)
            for j in range(lo, hi):
                t, rate, api = F[sym][j]; pnl += q * rate * settle_mark(sym, t, api)  # short perp receives
        eq = e0 + pnl; out[T1] = pnl / e0
    return out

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
    cands[("P1", fl)] = p1(120, 2.0, fee)
    cands[("P1nbr", fl)] = p1(240, 2.5, fee)
    cands[("P2", fl)] = p2(0.0, fm)
    cands[("P2nbr", fl)] = p2(0.0001, fm)
    cands[("P3", fl)] = candidate(7, fee, False)[0]
rows = []
for (name, fl), cr in cands.items():
    port = {t: (R["A"][t] + R["GC"][t] + R["TS"][t] + cr[t]) / 4 for t in grid[1:]}
    for h, lo, hi in HALVES:
        b = metrics(base, lo, hi); p = metrics(port, lo, hi); c = metrics(cr, lo, hi)
        rho = corr(daily(cr, lo, hi), daily(base, lo, hi))
        rows.append(dict(cand=name, fee=fl, half=h, cand_ret=c[0], cand_dd=c[1], corr=rho,
                         base_ret=b[0], base_dd=b[1], base_wk=b[2], base_rdd=b[3],
                         port_ret=p[0], port_dd=p[1], port_wk=p[2], port_rdd=p[3]))
json.dump(rows, open("/tmp/claude-0/-home-user-DailyBot/7db34d0b-85c0-55ad-8a92-ef983a4d5f7c/scratchpad/r40.json", "w"))
for r in rows:
    print(f"{r['cand']:>6} {r['fee']} {r['half']}: cand {r['cand_ret']:+.1%} dd {r['cand_dd']:.1%} corr {r['corr']:+.2f} | base {r['base_ret']:+.1%} dd {r['base_dd']:.1%} r/dd {r['base_rdd']:.2f} | port {r['port_ret']:+.1%} dd {r['port_dd']:.1%} wk {r['port_wk']:+.1%} r/dd {r['port_rdd']:.2f}")
