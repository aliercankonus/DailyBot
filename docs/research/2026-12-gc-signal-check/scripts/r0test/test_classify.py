# Unit tests of r0_probe's pure functions: classify_time / obs_interval (boundaries), clock_step (wall vs monotonic),
# record_error / manifest_error (schemas). No network, files or clock.
# Usage: python3 -I test_classify.py PATH/TO/r0_probe.py   (exit 0 = all as expected)
import importlib.util, sys
spec = importlib.util.spec_from_file_location("r0_probe", sys.argv[1]); r0 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r0)
NAN, INF = float("nan"), float("inf")
T, W = 0.25, 1.5            # early_tol, window as in R0; for o = 5: w_lo = 4.75, w_hi = 6.5 (exact in binary)
cases = [  # (name, lo, hi, o, expected)
    ("hi = 0",                          -1.0, 0.0,  0, "BEFORE_CLOSE"),
    ("lo = hi = 0",                      0.0, 0.0,  0, "BEFORE_CLOSE"),
    ("lo = 0, hi > 0 (o = 0)",           0.0, 0.5,  0, "TIME_UNCERTAIN"),
    ("lo < 0 < hi (o = 0)",             -0.1, 0.5,  0, "TIME_UNCERTAIN"),
    ("hi = w_lo, positive width",        4.5, 4.75, 5, "TIME_UNCERTAIN"),
    ("hi just below w_lo",               4.5, 4.74, 5, "EARLY"),
    ("lo = w_lo, hi inside",             4.75, 5.0, 5, "VALID"),
    ("lo = hi = w_lo",                   4.75, 4.75, 5, "VALID"),
    ("hi = w_hi, lo inside",             6.0, 6.5,  5, "VALID"),
    ("lo = hi = w_hi",                   6.5, 6.5,  5, "VALID"),
    ("lo = w_hi, hi outside",            6.5, 6.75, 5, "TIME_UNCERTAIN"),
    ("lo just above w_hi",               6.51, 6.6, 5, "LATE"),
    ("interval wider than the window",   4.7, 6.6,  5, "TIME_UNCERTAIN"),
    ("lo NaN",                           NAN, 5.0,  5, "INVALID_TIME"),
    ("hi NaN",                           5.0, NAN,  5, "INVALID_TIME"),
    ("hi +inf",                          5.0, INF,  5, "INVALID_TIME"),
    ("lo -inf",                         -INF, 5.0,  5, "INVALID_TIME"),
    ("lo > hi (impossible interval)",    5.2, 5.1,  5, "INVALID_TIME"),
]
bad = 0
for name, lo, hi, o, exp in cases:
    got = r0.classify_time(lo, hi, o, T, W)
    ok = got == exp; bad += not ok
    print("%-4s %-34s lo=%-6s hi=%-6s o=%s -> %-14s (expected %s)" % ("ok" if ok else "FAIL", name, lo, hi, o, got, exp))
# obs_interval arithmetic and invalid inputs (times in ms, close at 0)
iv = [("interval arithmetic", (1000, 1010, -5, 3, 0), (0.995, 1.013)),
      ("serverTime NaN -> NaN offsets", (1000, 1010, NAN, NAN, 0), "nan"),
      ("send_ms missing (None)", (None, 1010, -5, 3, 0), "nan"),
      ("recv_ms text", (1000, "x", -5, 3, 0), "nan")]
for name, args, exp in iv:
    lo, hi = r0.obs_interval(*args)
    if exp == "nan":
        ok = lo != lo and hi != hi and r0.classify_time(lo, hi, 1, T, W) == "INVALID_TIME"
    else:
        ok = abs(lo - exp[0]) < 1e-12 and abs(hi - exp[1]) < 1e-12
    bad += not ok
    print("%-4s %-34s -> (%s, %s)" % ("ok" if ok else "FAIL", name, lo, hi))
# clock_step(w0, w1, m0, m1, tol_ms=5, ppm=500): allowed |dwall - dmono| = 5 ms + 500 ppm of dmono
ck = [("no step",                       (0, 1000, 0, 1000),        False),
      ("4.9 ms difference over 0 s",     (0, 4.9, 0, 0),            False),
      ("5.1 ms difference over 0 s",     (0, 5.1, 0, 0),            True),
      ("exactly at tolerance (5 ms)",    (0, 5.0, 0, 0),            False),
      ("slew 500 ppm over 3000 s ok",    (0, 3001500, 0, 3000000),  False),
      ("slew 501 ppm over 3000 s + 5ms", (0, 3001508, 0, 3000000),  True),
      ("forward step +800 ms",           (0, 1800, 0, 1000),        True),
      ("backward step -800 ms",          (0, 200, 0, 1000),         True),
      ("NaN wall time",                  (0, NAN, 0, 1000),         True)]
for name, args, exp in ck:
    got = r0.clock_step(*args, 5.0, 500.0); ok = got == exp; bad += not ok
    print("%-4s clock_step %-30s -> %s (expected %s)" % ("ok" if ok else "FAIL", name, got, exp))
good = {"run_id": "R", "seq": 3, "kind": "kline", "path": "/k", "body": "[]", "send_ms": 1.0, "recv_ms": 2.0,
        "mono_send_ms": 10.0, "mono_recv_ms": 11.0, "planned_ms": 1.0, "lag_ms": 0.0, "status": 200, "hdr": {},
        "close_ms": 7200000, "offset_s": 4, "open_ms": 3600000, "symbol": "BTCUSDT", "interval": "1h", "slot_offset_ms": 0.5}
mut = lambda **kw: {**good, **kw}
drop = lambda k: {x: v for x, v in good.items() if x != k}
sc = [("valid kline record", good, None), ("a list", [], "not an object"), ("a number", 5, "not an object"),
      ("seq as text", mut(seq="3"), "seq"), ("seq 0", mut(seq=0), "seq"), ("seq true", mut(seq=True), "seq"),
      ("recv_ms missing", drop("recv_ms"), "recv_ms"), ("send_ms NaN", mut(send_ms=NAN), "send_ms"),
      ("mono missing", drop("mono_send_ms"), "mono_send_ms"), ("mono backwards", mut(mono_recv_ms=9.0), "backwards"),
      ("status text", mut(status="200"), "status"), ("hdr list", mut(hdr=[]), "hdr"),
      ("unknown kind", mut(kind="x"), "unknown kind"), ("interval 5m", mut(interval="5m"), "interval"),
      ("close_ms float", mut(close_ms=1.5), "close_ms"),
      ("time record, start read", {**{k: good[k] for k in ("run_id", "seq", "path", "body", "send_ms", "recv_ms", "mono_send_ms", "mono_recv_ms")}, "kind": "time", "close_ms": None, "offset_s": None}, None),
      ("time record, half null", {**{k: good[k] for k in ("run_id", "seq", "path", "body", "send_ms", "recv_ms", "mono_send_ms", "mono_recv_ms")}, "kind": "time", "close_ms": 5, "offset_s": None}, "both")]
for name, rec, exp in sc:
    got = r0.record_error(rec); ok = (got is None) if exp is None else (got is not None and exp in got); bad += not ok
    print("%-4s record_error %-28s -> %s" % ("ok" if ok else "FAIL", name, got))
gm = {"run_id": "R", "offsets": [0, 1], "planned_closes": [3600000], "symbols": ["BTCUSDT"], "exchange_info": {}}
ms = [("valid manifest", gm, None), ("a list", [], "not an object"), ("exchange_info text", {**gm, "exchange_info": "x"}, "exchange_info"),
      ("planned_closes floats", {**gm, "planned_closes": [1.5]}, "planned_closes"), ("symbols empty", {**gm, "symbols": []}, "symbols")]
for name, m, exp in ms:
    got = r0.manifest_error(m); ok = (got is None) if exp is None else (got is not None and exp in got); bad += not ok
    print("%-4s manifest_error %-26s -> %s" % ("ok" if ok else "FAIL", name, got))
print("unit tests: %d cases, %d failed" % (len(cases) + len(iv) + len(ck) + len(sc) + len(ms), bad))
sys.exit(1 if bad else 0)
