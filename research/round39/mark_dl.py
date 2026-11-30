import os, sys, urllib.request, zipfile, io, concurrent.futures as cf
base="https://data.binance.vision/data/futures/um"
def months():
    for y in range(2020,2027):
        for m in range(1,13):
            if (y,m) > (2026,10): return
            yield f"{y}-{m:02d}"
def get(sym, tag, daily=False):
    out=f"mark/{sym}-{tag}.csv"
    if os.path.exists(out): return out
    url=f"{base}/{'daily' if daily else 'monthly'}/markPriceKlines/{sym}/1h/{sym}-1h-{tag}.zip"
    for k in range(4):
        try:
            data=urllib.request.urlopen(url, timeout=60).read()
            z=zipfile.ZipFile(io.BytesIO(data)); open(out,"wb").write(z.read(z.namelist()[0])); return out
        except Exception as e:
            err=e
    print("FAIL", url, err, flush=True); return None
import sys
SYMS=sys.argv[1:]
jobs=[]
with cf.ThreadPoolExecutor(8) as ex:
    for s in SYMS:
        for t in months(): jobs.append(ex.submit(get, s, t))
        for d in range(1,23): jobs.append(ex.submit(get, s, f"2026-11-{d:02d}", True))
    ok=sum(1 for j in jobs if j.result())
print("files", ok, "of", len(jobs))
