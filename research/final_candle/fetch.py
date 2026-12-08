"""Data for the final-candle studies R2b/R3/R4 (2026-12-08). Reuses research/lib/fetch_data.py.

Writes into --out (BTCUSDT and ETHUSDT only):
  <SYM>-4h.csv, <SYM>-1h.csv, <SYM>-funding.csv, <SYM>-mark1h.csv   same format as research/lib/fetch_data.py
  <SYM>-1m-head.csv   openTime,open,high,low,close   the first three 1m klines of every hour (minutes 0,1,2):
                      the price at +60 s / +120 s after a 1h or 4h close, and the path in between
Usage: python3 -I research/final_candle/fetch.py --out DIR --end 2026-11-01
"""
import argparse, datetime as dt, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import fetch_data as fd  # noqa: E402

SYMS = ["BTCUSDT", "ETHUSDT"]

def main():
    a = argparse.ArgumentParser(); a.add_argument("--out", required=True); a.add_argument("--end", required=True)
    args = a.parse_args(); os.makedirs(args.out, exist_ok=True)
    end = dt.date.fromisoformat(args.end)
    end_ms = int(dt.datetime(end.year, end.month, end.day, tzinfo=dt.timezone.utc).timestamp() * 1000)
    for s in SYMS:
        for iv in ["4h", "1h"]:
            rows = [r for r in fd.klines("klines", s, iv, end) if int(r[0]) < end_ms]
            with open(f"{args.out}/{s}-{iv}.csv", "w") as f:
                f.write("openTime,open,high,low,close,volume,closeTime\n")
                for r in rows: f.write(",".join(r[:7]) + "\n")
        fr = [x for x in fd.funding(s, end) if x[0] < end_ms]
        with open(f"{args.out}/{s}-funding.csv", "w") as f:
            f.write("time,rate\n"); f.writelines(f"{t},{r}\n" for t, r in fr)
        mk = [r for r in fd.klines("markPriceKlines", s, "1h", end) if int(r[0]) < end_ms]
        with open(f"{args.out}/{s}-mark1h.csv", "w") as f:
            f.write("openTime,open\n"); f.writelines(f"{r[0]},{r[1]}\n" for r in mk)
        # 1m: month by month, keeping only minutes 0-2 of each hour (memory and disk stay small).
        months, days = fd.periods(end)
        urls = [f"{fd.BASE}/monthly/klines/{s}/1m/{s}-1m-{y}-{m:02d}.zip" for y, m in months]
        urls += [f"{fd.BASE}/daily/klines/{s}/1m/{s}-1m-{d.isoformat()}.zip" for d in days]
        n = 0
        with open(f"{args.out}/{s}-1m-head.csv", "w") as f:
            f.write("openTime,open,high,low,close\n")
            for u in urls:
                for l in fd.fetch_lines(u):
                    p = l.split(",")
                    t = int(p[0])
                    if t < end_ms and t % 3_600_000 < 180_000:
                        f.write(",".join(p[:5]) + "\n"); n += 1
        print(s, "ok: funding", len(fr), "mark", len(mk), "1m-head rows", n, flush=True)

if __name__ == "__main__":
    main()
