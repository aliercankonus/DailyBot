"""Round 43: 1h extreme-move reversal on BTC/ETH perpetuals (rules: PROGRESS.md round 43, pre-registered).

  python3 -I research/round43/r43.py --data DATA --engines1x E1.json --engines2x E2.json --end 2026-11-01 --out results.json
(DATA / E1 / E2 as in research/lib/README.md.)
"""
import argparse, bisect, csv, datetime as dt, json, os, sys
from collections import defaultdict
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
from common import Data, engine_returns, halves, metrics, p3, H4, W, START, SPLIT

H1 = 3600_000
a = argparse.ArgumentParser()
for k in ("data", "engines1x", "engines2x", "end", "out"): a.add_argument(f"--{k}", required=True)
args = a.parse_args()
end = dt.date.fromisoformat(args.end)
END = int(dt.datetime(end.year, end.month, end.day, tzinfo=dt.timezone.utc).timestamp() * 1000)
d = Data(args.data, END)
SYMS2 = ["BTCUSDT", "ETHUSDT"]

bars = {}
for s in SYMS2:
    rows = [r for r in csv.DictReader(open(f"{args.data}/{s}-1h.csv")) if int(r["openTime"]) + H1 <= END]
    bars[s] = [(int(r["openTime"]), float(r["open"]), float(r["close"])) for r in rows]


def signals(s):
    """(signal bar index, side) with side +1 long / -1 short. Threshold from the previous 720 bars only."""
    b = bars[s]; out = []
    absr = [None] + [abs(b[i][2] / b[i - 1][2] - 1) for i in range(1, len(b))]
    for i in range(721, len(b)):
        if b[i][0] - b[i - 1][0] != H1: continue  # gap in data: no signal on a non-consecutive bar
        window = sorted(absr[i - 720:i])
        thr = window[int(0.95 * 720)]  # 95th percentile (nearest rank)
        r = b[i][2] / b[i - 1][2] - 1
        if abs(r) > thr: out.append((i, -1 if r > 0 else 1))
    return out


SIG = {s: signals(s) for s in SYMS2}


def mark(s, t, fallback):
    return d.MK[s].get(t // H1 * H1) or fallback


def candidate(hold, fee):
    """Trades and 4h-grid returns of the sleeve."""
    trades = []
    for s in SYMS2:
        b = bars[s]; busy_until = -1
        for i, side in SIG[s]:
            if i + 1 + hold >= len(b) or i < busy_until: continue
            ei, xi = i + 1, i + 1 + hold
            if b[xi][0] - b[ei][0] != hold * H1: continue  # gap inside the hold: skip
            busy_until = xi
            trades.append({"s": s, "side": side, "e": b[ei][0], "x": b[xi][0], "pe": b[ei][1], "px": b[xi][1]})
    trades.sort(key=lambda t: (t["e"], t["s"]))
    # Sequential equity: notional 0.5 x equity at entry, PnL booked at exit.
    events = sorted([(t["e"], 0, k) for k, t in enumerate(trades)] + [(t["x"], 1, k) for k, t in enumerate(trades)])
    eq = 1.0; booked = defaultdict(float); open_q = {}
    for time, kind, k in events:
        t = trades[k]
        if kind == 0:
            q = 0.5 * eq / t["pe"] * t["side"]; open_q[k] = q
            eq -= abs(q) * t["pe"] * fee; booked[time] -= abs(q) * t["pe"] * fee
        else:
            q = open_q.pop(k)
            pnl = q * (t["px"] - t["pe"]) - abs(q) * t["px"] * fee
            lo = bisect.bisect_right(d.FT[t["s"]], t["e"]); hi = bisect.bisect_right(d.FT[t["s"]], t["x"])
            fund = sum(-q * rate * mark(t["s"], ft, t["pe"]) for ft, rate in d.F[t["s"]][lo:hi])
            t["net"] = (pnl + fund - abs(q) * t["pe"] * fee) / (abs(q) * t["pe"])
            t["gross"] = t["side"] * (t["px"] / t["pe"] - 1)
            eq += pnl + fund; booked[time] += pnl + fund
    # Map booked PnL to the first 4h grid point at or after it, as returns on the equity before that bar.
    cr = {}; e = 1.0; items = sorted(booked.items()); j = 0
    for i in range(1, len(d.grid)):
        T1 = d.grid[i]; pnl = 0.0
        while j < len(items) and items[j][0] <= T1:
            if items[j][0] > d.grid[i - 1] or i == 1: pnl += items[j][1]
            j += 1
        cr[T1] = pnl / e; e += pnl
    return trades, cr


def idle_weeks(path):
    eng = json.load(open(path)); busy = set()
    for b in ("A", "GC", "TS"):
        for t in eng[b]["trades"]:
            for wk in range((t["e"] - START) // W, (t["x"] - START) // W + 1): busy.add(wk)
    return busy


rows = []
for fl, fee, epath in (("1x", 0.001, args.engines1x), ("2x", 0.002, args.engines2x)):
    R = engine_returns(d, epath)
    pr, _, _ = p3(d, None, fee)
    base = {t: 0.3 * (R["A"][t] + R["GC"][t] + R["TS"][t]) + 0.1 * pr[t] for t in d.grid[1:]}
    busy = idle_weeks(epath)
    for hold in (2, 4):
        trades, cr = candidate(hold, fee)
        port = {t: 0.9 * base[t] + 0.1 * cr[t] for t in d.grid[1:]}
        for h, lo, hi in halves(d):
            tr = [t for t in trades if lo <= t["x"] < hi]
            idle = [t for t in tr if (t["e"] - START) // W not in busy]
            days = (hi - lo) / 86_400_000
            rows.append({"cost": fl, "hold": hold, "half": h, "trades": len(tr), "per30d": len(tr) / days * 30,
                         "gross_mean": sum(t["gross"] for t in tr) / len(tr) if tr else None,
                         "net_mean": sum(t["net"] for t in tr) / len(tr) if tr else None,
                         "win": sum(t["net"] > 0 for t in tr) / len(tr) if tr else None,
                         "cand": metrics(d, cr, lo, hi), "base4": metrics(d, base, lo, hi), "port": metrics(d, port, lo, hi),
                         "idle_trades": len(idle), "idle_net_sum": sum(t["net"] for t in idle) * 0.5,
                         "idle_weeks": len({(t["e"] - START) // W for t in idle})})
json.dump({"rows": rows}, open(args.out, "w"))
for r in rows:
    c, b, p = r["cand"], r["base4"], r["port"]
    print(f"{r['cost']} {r['hold']}h {r['half']}: {r['trades']} trades ({r['per30d']:.1f}/30d), gross/trade {r['gross_mean']:+.3%}, net/trade {r['net_mean']:+.3%}, win {r['win']:.0%} | cand {c['ret']:+.1%} dd {c['dd']:.1%} | base4 r/dd {b['ret_dd']:.2f} -> with {p['ret_dd']:.2f} (ret {b['ret']:+.1%} -> {p['ret']:+.1%}) | idle weeks {r['idle_weeks']}, trades {r['idle_trades']}, net {r['idle_net_sum']:+.1%} of sleeve")
