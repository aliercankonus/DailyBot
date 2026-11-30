"""Shared research code (rounds 39-42 and the P3 forward tracker's reference). Pure functions of a data
directory written by fetch_data.py and engine exports written by engines.mts; no hard-coded paths.

Price at a 4h grid point T = close of the bar ending at T (forward-filled over exchange gaps).
Settlement marks: open of the 1h mark-price kline at the settlement hour ("kline1h", an approximation);
the 4h price where no mark kline exists ("candle"). The archive carries no API markPrice ("api" = 0).
"""
import bisect, csv, json, math
from collections import defaultdict

H4 = 4 * 3600_000; D = 86_400_000; W = 7 * D
START = 1583107200000  # 2020-03-02 00:00 UTC, a Monday
SPLIT = 1735689600000  # 2025-01-01
SYMS = ["BTCUSDT", "ETHUSDT", "ADAUSDT", "AVAXUSDT", "BNBUSDT", "DOGEUSDT", "LINKUSDT", "LTCUSDT", "SOLUSDT", "XRPUSDT"]


class Data:
    def __init__(self, data_dir, end_ms):
        self.end = end_ms - H4  # last grid point with a complete bar before it
        self.grid = list(range(START, self.end + 1, H4))
        self.P, self.BAR, self.F, self.FT, self.MK, self.first = {}, {}, {}, {}, {}, {}
        for s in SYMS:
            bars = {}
            for r in csv.DictReader(open(f"{data_dir}/{s}-4h.csv")):
                t = int(r["openTime"])
                if t + H4 <= end_ms: bars[t] = (float(r["open"]), float(r["high"]), float(r["low"]), float(r["close"]))
            self.BAR[s] = bars
            self.first[s] = min(bars)
            px, last, ks, j = {}, None, sorted(bars), 0
            for T in range(START - 70 * D, self.end + H4, H4):
                while j < len(ks) and ks[j] + H4 <= T: last = bars[ks[j]][3]; j += 1
                if last is not None: px[T] = last
            self.P[s] = px
            self.F[s] = sorted((int(r["time"]) // 60_000 * 60_000, float(r["rate"])) for r in csv.DictReader(open(f"{data_dir}/{s}-funding.csv")) if int(r["time"]) < end_ms)
            self.FT[s] = [x[0] for x in self.F[s]]
            self.MK[s] = {int(r["openTime"]): float(r["open"]) for r in csv.DictReader(open(f"{data_dir}/{s}-mark1h.csv"))}
        self.marks = {"api": 0, "kline1h": 0, "candle": 0}

    def settle_mark(self, s, t, fallback):
        m = self.MK[s].get(t // 3600_000 * 3600_000)
        if m: self.marks["kline1h"] += 1; return m
        self.marks["candle"] += 1; return fallback

    def daily_equiv(self, s, t, days):
        lo = bisect.bisect_right(self.FT[s], t - days * D); hi = bisect.bisect_right(self.FT[s], t)
        return None if hi == lo else sum(self.F[s][i][1] for i in range(lo, hi)) / days

    def settlements(self, s, T0, T1):
        lo = bisect.bisect_right(self.FT[s], T0); hi = bisect.bisect_right(self.FT[s], T1)
        return self.F[s][lo:hi]


def basket(d, T, days=7):
    """P3 weights at Monday T: short the 3 highest, long the 3 lowest 7-day daily-equivalent funding."""
    sc = {}
    for s in SYMS:
        if d.first[s] > T - 60 * D or T not in d.P[s]: continue
        v = d.daily_equiv(s, T, days)
        if v is not None: sc[s] = v
    if len(sc) < 6: return {}
    o = sorted(sc, key=sc.get)
    return {**{s: 1 / 6 for s in o[:3]}, **{s: -1 / 6 for s in o[-3:]}}


def p3(d, stop=None, fee=0.001):
    """P3 bar returns, attribution and stop events (each with its hold-to-Monday counterfactual)."""
    eq, qty, entry, out = 1.0, {s: 0.0 for s in SYMS}, {}, {}
    attrib = defaultdict(float)  # price / funding / cost, in units of starting capital (simple sums)
    events, week_start = [], None
    for i in range(1, len(d.grid)):
        T0, T1 = d.grid[i - 1], d.grid[i]
        e0, pnl = eq, 0.0
        if (T0 - START) % W == 0:
            week_start = T0
            w = basket(d, T0)
            newq = {s: (w[s] * eq / d.P[s][T0] if s in w else 0.0) for s in SYMS}
            for s in SYMS:
                if newq[s] != qty[s]:
                    c = abs(newq[s] - qty[s]) * d.P[s][T0] * fee; pnl -= c; attrib["cost"] -= c / e0
            qty, entry = newq, {s: d.P[s][T0] for s in SYMS if newq[s] != 0}
        for s in SYMS:
            q = qty[s]
            if q == 0: continue
            exit_px = None
            if stop is not None and T0 in d.BAR[s]:
                o, h, l, _ = d.BAR[s][T0]; e = entry[s]
                if q < 0 and h >= e * (1 + stop): exit_px = max(o, e * (1 + stop))
                if q > 0 and l <= e * (1 - stop): exit_px = min(o, e * (1 - stop))
            end_px = exit_px if exit_px is not None else d.P[s][T1]
            price = q * (end_px - d.P[s][T0]); fund = 0.0
            for t, rate in d.settlements(s, T0, T1):
                fund -= q * rate * d.settle_mark(s, t, d.P[s][T0])
            pnl += price + fund; attrib["price"] += price / e0; attrib["funding"] += fund / e0
            if exit_px is not None:
                c = abs(q) * exit_px * fee; pnl -= c; attrib["cost"] -= c / e0
                events.append(stop_event(d, s, q, entry[s], exit_px, T0, week_start, fee, qty))
                qty[s] = 0.0
        eq = e0 + pnl; out[T1] = pnl / e0
    return out, dict(attrib), events


def stop_event(d, s, q, entry, exit_px, t_stop, week_start, fee, qty_after):
    """What the stop realised vs holding the same position to the next Monday (same week's prices/funding)."""
    week_end = min(week_start + W, d.end)
    stopped = q * (exit_px - entry) - abs(q) * exit_px * fee
    held = q * (d.P[s][week_end] - entry) - abs(q) * d.P[s][week_end] * fee
    for t, rate in d.settlements(s, t_stop + H4, week_end):
        held -= q * rate * d.settle_mark(s, t, d.P[s][week_end])
    longs = sum(1 for x, v in qty_after.items() if v > 0 and x != s); shorts = sum(1 for x, v in qty_after.items() if v < 0 and x != s)
    notional = abs(q) * entry
    return {"symbol": s, "side": "SHORT" if q < 0 else "LONG", "time": t_stop, "stopped": stopped / notional,
            "held_to_monday": held / notional, "reverted": held > stopped, "after_longs": longs, "after_shorts": shorts}


def engine_returns(d, path):
    eng = json.load(open(path)); R = {}
    for b in ("A", "GC", "TS"):
        ts = [p["time"] for p in eng[b]["equity"]]; vs = [p["equity"] for p in eng[b]["equity"]]
        e = {T: vs[max(0, bisect.bisect_right(ts, T) - 1)] for T in d.grid}
        R[b] = {d.grid[i]: e[d.grid[i]] / e[d.grid[i - 1]] - 1 for i in range(1, len(d.grid))}
    return R


def metrics(d, rets, lo, hi):
    eq = peak = 1.0; mdd = 0.0; weekly = defaultdict(lambda: 1.0)
    for t in d.grid[1:]:
        if not (lo <= t < hi): continue
        eq *= 1 + rets[t]; peak = max(peak, eq); mdd = max(mdd, 1 - eq / peak)
        weekly[(t - START - 1) // W] *= 1 + rets[t]
    worst = (min(weekly.values()) - 1) if weekly else 0.0
    return {"ret": eq - 1, "dd": mdd, "worst_week": worst, "ret_dd": (eq - 1) / mdd if mdd > 0 else float("inf")}


def halves(d):
    return [("2020-24", START + H4, SPLIT), ("2025-26", SPLIT, d.end + 1)]
