"""Round 39: funding ranking (daily-equivalent) as an idle-period complement to A/GC/TS. See PROGRESS.md."""
import csv, glob, json, bisect, math, sys
from collections import defaultdict
H4 = 4 * 3600_000; D = 86_400_000; W = 7 * D
START = 1583107200000  # 2020-03-02 00:00 UTC (Monday)
END = 1795392000000    # 2026-11-22 00:00 UTC
SPLIT = 1735689600000  # 2025-01-01
SC = "/tmp/claude-0/-home-user-DailyBot/7db34d0b-85c0-55ad-8a92-ef983a4d5f7c/scratchpad"
SYMS = ["BTCUSDT", "ETHUSDT", "ADAUSDT", "AVAXUSDT", "BNBUSDT", "DOGEUSDT", "LINKUSDT", "LTCUSDT", "SOLUSDT", "XRPUSDT"]

def kl(s):
    p = f"{SC}/bt/{s}-4h.csv" if s in ("BTCUSDT", "ETHUSDT") else f"{SC}/multi/{s}-4h.csv"
    out = {}
    for r in csv.DictReader(open(p)):
        t = int(r["openTime"]); out[t + H4] = float(r["close"])  # price at the bar boundary
        out.setdefault(t, float(r["open"]))
    return out
def marks(s):
    m = {}
    for p in glob.glob(f"{SC}/mark/{s}-*.csv"):
        for r in csv.reader(open(p)):
            if r and r[0].isdigit(): m[int(r[0])] = float(r[1])
    return m
def funding(s):
    p = f"{SC}/bt/{s}-funding.csv" if s in ("BTCUSDT", "ETHUSDT") else f"{SC}/multi/{s}-funding.csv"
    pts = []
    for r in csv.DictReader(open(p)):
        # The archive has no API markPrice per settlement. The BTC/ETH CSV markPrice column was filled
        # from 1h mark-price klines (round 39 prep), so it is NOT an API value: marks come from MK below.
        api = None
        pts.append((int(r["time"]) // 60_000 * 60_000, float(r["rate"]), api))
    return sorted(pts)

P0 = {s: kl(s) for s in SYMS}
# Forward-fill each symbol's price onto the 4h grid (exchange data gaps keep the last price; no new info).
P = {}
for _s in SYMS:
    _ks = sorted(P0[_s]); _d = {}; _j = 0; _last = None
    for _T in range(START - 70 * D, END + H4, H4):
        while _j < len(_ks) and _ks[_j] <= _T: _last = P0[_s][_ks[_j]]; _j += 1
        if _last is not None: _d[_T] = _last
    P[_s] = _d
MK = {s: marks(s) for s in SYMS}
F = {s: funding(s) for s in SYMS}
FT = {s: [x[0] for x in F[s]] for s in SYMS}
first = {s: min(P0[s]) for s in SYMS}
grid = list(range(START, END + 1, H4))
markCount = {"api": 0, "kline1h": 0, "candleOpen": 0}

def settle_mark(s, t, api):
    if api is not None and api > 0: markCount["api"] += 1; return api
    m = MK[s].get(t // 3600_000 * 3600_000)
    if m: markCount["kline1h"] += 1; return m
    markCount["candleOpen"] += 1
    ks = sorted(k for k in P[s] if k <= t); return P[s][ks[-1]]

def daily_equiv(s, t, days):
    lo = bisect.bisect_right(FT[s], t - days * D); hi = bisect.bisect_right(FT[s], t)
    if hi - lo == 0: return None
    return sum(F[s][i][1] for i in range(lo, hi)) / days

# ---- idle bars from the engines' real trades
eng = json.load(open(f"{SC}/engines39.json"))
iv = sorted((t["e"], t["x"]) for b in ("A", "GC", "TS") for t in eng[b]["trades"])
busy = set()
for e, x in iv:
    k = max(START, (e // H4) * H4)
    while k < x and k <= END:
        busy.add(k); k += H4
idle = {T: (T not in busy) for T in grid}

# ---- engine equity at grid points
def eq_at(curve):
    ts = [p["time"] for p in curve]; vs = [p["equity"] for p in curve]
    return {T: vs[max(0, bisect.bisect_right(ts, T) - 1)] for T in grid}
EQ = {b: eq_at(eng[b]["equity"]) for b in ("A", "GC", "TS")}
def rets(series):
    return {grid[i]: series[grid[i]] / series[grid[i - 1]] - 1 for i in range(1, len(grid))}
R = {b: rets(EQ[b]) for b in EQ}

def candidate(days, fee, idle_only):
    """Bar returns of the candidate account; idle_only flattens during busy bars."""
    eq = 1.0; qty = {s: 0.0 for s in SYMS}; target_w = {}
    out = {}; contrib_idle = {}
    for i in range(1, len(grid)):
        T0, T1 = grid[i - 1], grid[i]
        # decide holdings for (T0, T1]
        if (T0 - START) % W == 0:
            sc = {}
            for s in SYMS:
                if first[s] > T0 - 60 * D or T0 not in P[s] or T1 not in P[s]: continue
                v = daily_equiv(s, T0, days)
                if v is not None: sc[s] = v
            target_w = {}
            if len(sc) >= 6:
                order = sorted(sc, key=sc.get)
                for s in order[:3]: target_w[s] = 1 / 6
                for s in order[-3:]: target_w[s] = -1 / 6
        hold = target_w if (not idle_only or idle[T0]) else {}
        e0 = eq
        # trade to target at T0 prices (quantities from current equity)
        cost = 0.0
        newq = {s: (hold.get(s, 0.0) * eq / P[s][T0] if s in hold and T0 in P[s] else 0.0) for s in SYMS}
        # in always-on mode keep weekly quantities fixed between rebalances (no daily re-sizing)
        if not idle_only and (T0 - START) % W != 0: newq = qty
        if idle_only and (T0 - START) % W != 0 and all((abs(qty[s]) > 0) == (s in hold) for s in SYMS) and hold:
            newq = qty  # already holding this week's set: do not resize
        for s in SYMS:
            d = abs(newq[s] - qty[s])
            if d > 0: cost += d * P[s][T0] * fee
        qty = newq
        pnl = -cost
        for s in SYMS:
            q = qty[s]
            if q == 0: continue
            if T1 in P[s] and T0 in P[s]: pnl += q * (P[s][T1] - P[s][T0])
            lo = bisect.bisect_right(FT[s], T0); hi = bisect.bisect_right(FT[s], T1)
            for j in range(lo, hi):
                t, rate, api = F[s][j]
                pnl -= q * rate * settle_mark(s, t, api)
        eq = e0 + pnl
        out[T1] = pnl / e0
        contrib_idle[T1] = pnl / e0 if idle[T0] else 0.0
    return out, contrib_idle

def metrics(rets_by_t, lo, hi):
    ts = [t for t in grid[1:] if lo <= t < hi]
    eq = 1.0; peak = 1.0; mdd = 0.0; weekly = defaultdict(lambda: 1.0)
    for t in ts:
        eq *= 1 + rets_by_t[t]; peak = max(peak, eq); mdd = max(mdd, 1 - eq / peak)
        wk = (t - START - 1) // W; weekly[wk] *= 1 + rets_by_t[t]
    worst = min(weekly.values()) - 1 if weekly else 0
    ret = eq - 1
    return ret, mdd, worst, (ret / mdd if mdd > 0 else float("inf"))

HALVES = [("2020-24", START + H4, SPLIT), ("2025-26", SPLIT, END + 1)]
base = {t: (R["A"][t] + R["GC"][t] + R["TS"][t]) / 3 for t in grid[1:]}
idle_share = {h: sum(idle[T] for T in grid if lo <= T < hi) / sum(1 for T in grid if lo <= T < hi) for h, lo, hi in HALVES}
res = {"idle_share": idle_share, "rows": []}
for fee, fl in ((0.001, "1x"), (0.002, "2x")):
    for days in (7, 21):
        for mode in ("C", "I"):
            markCount.update(api=0, kline1h=0, candleOpen=0)
            cr, ci = candidate(days, fee, mode == "I")
            port = {t: (R["A"][t] + R["GC"][t] + R["TS"][t] + cr[t]) / 4 for t in grid[1:]}
            for h, lo, hi in HALVES:
                b = metrics(base, lo, hi); p = metrics(port, lo, hi); c = metrics(cr, lo, hi)
                idle_contrib = sum(ci[t] for t in grid[1:] if lo <= t < hi) / 4  # in portfolio terms (1/4 weight)
                months = defaultdict(float)
                for t in grid[1:]:
                    if lo <= t < hi: months[(t - 1) // (30.4375 * D)] += ci[t]
                mpos = sum(v > 0 for v in months.values()) / len(months)
                res["rows"].append(dict(fee=fl, days=days, mode=mode, half=h,
                    base_ret=b[0], base_dd=b[1], base_wk=b[2], base_rdd=b[3],
                    port_ret=p[0], port_dd=p[1], port_wk=p[2], port_rdd=p[3],
                    cand_ret=c[0], cand_dd=c[1], idle_contrib=idle_contrib, months_pos=mpos))
            res.setdefault("marks", {})[f"{fl}-{days}-{mode}"] = dict(markCount)
json.dump(res, open(f"{SC}/r39.json", "w"))
print("idle share", {k: round(v, 3) for k, v in idle_share.items()})
for r in res["rows"]:
    print(f"{r['fee']} {r['days']:>2}d {r['mode']} {r['half']}: base {r['base_ret']:+.1%} dd {r['base_dd']:.1%} wk {r['base_wk']:+.1%} r/dd {r['base_rdd']:.2f} | +cand {r['port_ret']:+.1%} dd {r['port_dd']:.1%} wk {r['port_wk']:+.1%} r/dd {r['port_rdd']:.2f} | cand {r['cand_ret']:+.1%} dd {r['cand_dd']:.1%} | idle contrib {r['idle_contrib']:+.2%} months+ {r['months_pos']:.0%}")
print("marks", res["marks"])
