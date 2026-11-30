"""Download everything the research scripts need from data.binance.vision (public archive, no keys).

Usage: python3 -I research/lib/fetch_data.py --out DATA_DIR --end 2026-11-01

Writes, per symbol, into DATA_DIR:
  <SYM>-4h.csv, <SYM>-1h.csv (BTC/ETH only)  repo kline format: openTime,open,high,low,close,volume,closeTime
  <SYM>-funding.csv                         time,rate          every real settlement (funding_interval honoured)
  <SYM>-mark1h.csv                          openTime,open      1h mark-price klines (settlement mark approximation)
Only data strictly before --end is kept. The funding archive is published per complete month, so --end
should be the first day of a month for funding-based studies (otherwise the last month has no funding).
"""
import argparse, io, os, sys, zipfile, urllib.request, datetime as dt
from concurrent.futures import ThreadPoolExecutor

SYMS = ["BTCUSDT", "ETHUSDT", "ADAUSDT", "AVAXUSDT", "BNBUSDT", "DOGEUSDT", "LINKUSDT", "LTCUSDT", "SOLUSDT", "XRPUSDT"]
BASE = "https://data.binance.vision/data/futures/um"

def fetch_lines(url):
    for _ in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                z = zipfile.ZipFile(io.BytesIO(r.read()))
                return [l for n in z.namelist() for l in z.open(n).read().decode().splitlines() if l[:1].isdigit()]
        except urllib.error.HTTPError as e:
            if e.code == 404: return []
        except Exception:
            pass
    raise RuntimeError(f"download failed: {url}")

def periods(end):
    months = [(y, m) for y in range(2020, end.year + 1) for m in range(1, 13) if dt.date(y, m, 1) < dt.date(end.year, end.month, 1)]
    days = [dt.date(end.year, end.month, d) for d in range(1, end.day)]  # partial month before `end`
    return months, days

def klines(kind, sym, interval, end):
    months, days = periods(end)
    urls = [f"{BASE}/monthly/{kind}/{sym}/{interval}/{sym}-{interval}-{y}-{m:02d}.zip" for y, m in months]
    urls += [f"{BASE}/daily/{kind}/{sym}/{interval}/{sym}-{interval}-{d.isoformat()}.zip" for d in days]
    with ThreadPoolExecutor(8) as ex: parts = list(ex.map(fetch_lines, urls))
    rows = {}
    for p in parts:
        for l in p:
            f = l.split(","); rows[int(f[0])] = f
    return [rows[k] for k in sorted(rows)]

def funding(sym, end):
    months, _ = periods(end)
    urls = [f"{BASE}/monthly/fundingRate/{sym}/{sym}-fundingRate-{y}-{m:02d}.zip" for y, m in months]
    with ThreadPoolExecutor(8) as ex: parts = list(ex.map(fetch_lines, urls))
    # columns: calc_time, funding_interval_hours, last_funding_rate
    return sorted({(int(l.split(",")[0]), l.split(",")[-1]) for p in parts for l in p})

def main():
    a = argparse.ArgumentParser(); a.add_argument("--out", required=True); a.add_argument("--end", required=True)
    args = a.parse_args(); os.makedirs(args.out, exist_ok=True)
    end = dt.date.fromisoformat(args.end)
    end_ms = int(dt.datetime(end.year, end.month, end.day, tzinfo=dt.timezone.utc).timestamp() * 1000)
    for s in SYMS:
        for iv in (["4h", "1h"] if s in ("BTCUSDT", "ETHUSDT") else ["4h"]):
            rows = [r for r in klines("klines", s, iv, end) if int(r[0]) < end_ms]
            with open(f"{args.out}/{s}-{iv}.csv", "w") as f:
                f.write("openTime,open,high,low,close,volume,closeTime\n")
                for r in rows: f.write(",".join(r[:7]) + "\n")
        fr = [x for x in funding(s, end) if x[0] < end_ms]
        with open(f"{args.out}/{s}-funding.csv", "w") as f:
            f.write("time,rate\n"); f.writelines(f"{t},{r}\n" for t, r in fr)
        mk = [r for r in klines("markPriceKlines", s, "1h", end) if int(r[0]) < end_ms]
        with open(f"{args.out}/{s}-mark1h.csv", "w") as f:
            f.write("openTime,open\n"); f.writelines(f"{r[0]},{r[1]}\n" for r in mk)
        print(s, "klines ok, funding", len(fr), "mark", len(mk), flush=True)

if __name__ == "__main__":
    main()
