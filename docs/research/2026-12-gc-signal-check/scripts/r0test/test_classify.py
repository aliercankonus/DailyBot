# Unit tests of r0_probe's pure functions: classify_time / obs_interval (boundaries), clock_step (wall vs monotonic),
# record_error / manifest_error (schemas), kline_row_error / kline_body_rows (Binance kline body), sha256_file /
# file_error (unreadable files; uses a temporary directory only). No network or clock.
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
        "mono_send_ms": 10.0, "mono_recv_ms": 11.0, "mono_send_unc_ms": 0.01, "mono_recv_unc_ms": 0.01, "planned_ms": 1.0, "lag_ms": 0.0, "status": 200, "hdr": {},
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
      ("open_ms not close - 1h", mut(open_ms=0), "open_ms"), ("open_ms 4h on a 1h record", mut(open_ms=7200000 - 4 * 3600000), "open_ms"),
      ("valid 4h record", mut(interval="4h", close_ms=14400000, open_ms=0), None),
      ("uncertainty missing", drop("mono_recv_unc_ms"), "mono_recv_unc_ms"), ("uncertainty negative", mut(mono_send_unc_ms=-1.0), "negative"),
      ("time record, start read", {**{k: good[k] for k in ("run_id", "seq", "path", "body", "send_ms", "recv_ms", "mono_send_ms", "mono_recv_ms", "mono_send_unc_ms", "mono_recv_unc_ms")}, "kind": "time", "close_ms": None, "offset_s": None}, None),
      ("time record, half null", {**{k: good[k] for k in ("run_id", "seq", "path", "body", "send_ms", "recv_ms", "mono_send_ms", "mono_recv_ms", "mono_send_unc_ms", "mono_recv_unc_ms")}, "kind": "time", "close_ms": 5, "offset_s": None}, "both")]
for name, rec, exp in sc:
    got = r0.record_error(rec); ok = (got is None) if exp is None else (got is not None and exp in got); bad += not ok
    print("%-4s record_error %-28s -> %s" % ("ok" if ok else "FAIL", name, got))
gm = {"run_id": "R", "offsets": [0, 1], "planned_closes": [1796547600000], "symbols": ["BTCUSDT"], "exchange_info": {}}
ms = [("valid manifest", gm, None), ("a list", [], "not an object"), ("exchange_info text", {**gm, "exchange_info": "x"}, "exchange_info"),
      ("planned_closes floats", {**gm, "planned_closes": [1.5]}, "planned_closes"), ("symbols empty", {**gm, "symbols": []}, "symbols"),
      ("close in 1970", {**gm, "planned_closes": [3600000]}, "hourly closes"), ("close 2**63", {**gm, "planned_closes": [2**63 - 1]}, "hourly closes"),
      ("close not on the hour", {**gm, "planned_closes": [1796547600001]}, "hourly closes"),
      ("closes with a gap", {**gm, "planned_closes": [1796547600000, 1796554800000]}, "consecutive"),
      ("closes more than hours", {**gm, "hours": 1, "planned_closes": [1796547600000 + i * 3600000 for i in range(3)]}, "hours allow")]
# check_params bounds (run start and manifest)
O9 = [0, 1, 2]
cpc = [("valid", (48, O9, 30, 15), None), ("hours 1e308", (1e308, O9, 30, 15), "hours"), ("hours 169", (169, O9, 30, 15), "hours"),
       ("hours 168 allowed", (168, O9, 30, 15), None), ("201 offsets", (1, list(range(201)), 30, 15), "at most 200"),
       ("offset 3001", (1, [0, 3001], 30, 15), "0..3000"), ("offset 3000 allowed", (1, [0, 3000], 30, 15), None),
       ("offset 10**30", (1, [0, 10**30], 30, 15), "0..3000"), ("offset bool", (1, [0, True], 30, 15), "integers"),
       ("settle 601", (1, O9, 601, 15), "rule settle"), ("gap 1e308", (1, O9, 30, 1e308), "rule gap"),
       ("too many observations", (168, list(range(200)), 30, 15), "too many planned observations"),
       ("production plan 48 h", (48, list(range(61)) + [120, 300, 600], 30, 15), None)]
for name, args, exp in cpc:
    got = r0.check_params(*args); got = "; ".join(got) or None
    ok = (got is None) if exp is None else (got is not None and exp in got); bad += not ok
    print("%-4s check_params %-26s -> %s" % ("ok" if ok else "FAIL", name, got))
for name, m, exp in ms:
    got = r0.manifest_error(m); ok = (got is None) if exp is None else (got is not None and exp in got); bad += not ok
    print("%-4s manifest_error %-26s -> %s" % ("ok" if ok else "FAIL", name, got))
# clock sampling: a 20 ms pause of the process between the first monotonic read and the wall read at the send edge.
# v6 sampled mono once before the wall read: mono 0, wall 20 -> a false 20 ms "step". v7 brackets the wall read:
# mono reads 0 and 20 -> midpoint 10, uncertainty 10; the pause is inside the uncertainty, no step.
cu = [("v6 sampling, 20 ms pause",        (0, 1000, 0, 1020), 0.0,  True),
      ("v7 bracketed, 20 ms pause",       (0, 1000, 10, 1020), 10.0, False),
      ("v7 bracketed, real 800 ms step",  (0, 1800, 10, 1020), 10.0, True),
      ("v7 bracketed, 16 ms jump > 5+10", (0, 1026, 10, 1020), 10.0, True),
      ("negative uncertainty",            (0, 1000, 0, 1000), -1.0, True)]
for name, args, u, exp in cu:
    got = r0.clock_step(*args, 5.0, 500.0, u); ok = got == exp; bad += not ok
    print("%-4s clock_step %-30s -> %s (expected %s)" % ("ok" if ok else "FAIL", name, got, exp))
H = 3600000; OT = 7200000
row = lambda **kw: [kw.get("ot", OT), kw.get("o", "100.5"), kw.get("h", "101"), kw.get("l", "99"), kw.get("c", "100.7"), kw.get("v", "5"),
                    kw.get("ct", OT + H - 1), kw.get("qv", "500"), kw.get("n", 10), kw.get("tb", "2"), kw.get("tq", "200"), "0"]
kr = [("valid 1h row", row(), None), ("11 fields", row()[:11], "12 fields"), ("13 fields", row() + ["x"], "12 fields"),
      ("not a list", "abc", "12 fields"), ("open time text", row(ot=str(OT)), "open time"),
      ("close time wrong", row(ct=OT + H), "close time"), ("close time float", row(ct=float(OT + H - 1)), "close time"),
      ("close NaN", row(c="NaN"), "plain decimal"), ("high Infinity", row(h="Infinity"), "plain decimal"),
      ("price zero", row(l="0"), "out of range"), ("volume negative", row(v="-1"), "plain decimal"),
      ("price text", row(o="abc"), "plain decimal"), ("price as number", row(c=100.7), "plain decimal"),
      ("underscore 1_0", row(c="1_0"), "plain decimal"), ("leading space", row(c=" 1"), "plain decimal"),
      ("trailing newline", row(c="1.0\n"), "plain decimal"), ("Arabic-Indic digit", row(c="\u0661"), "plain decimal"),
      ("full-width digit", row(v="\uff11"), "plain decimal"), ("exponent 1e3", row(c="1e3"), "plain decimal"),
      ("plus sign", row(c="+1"), "plain decimal"), ("trailing dot 1.", row(c="1."), "plain decimal"),
      ("leading dot .5", row(c=".5"), "plain decimal"), ("two dots", row(c="1.2.3"), "plain decimal"),
      ("empty string", row(v=""), "plain decimal"), ("ignore as object", row()[:11] + [{}], "ignore"),
      ("ignore as number", row()[:11] + [0], "ignore"), ("ignore text", row()[:11] + ["x"], "ignore"),
      ("trades float", row(n=10.5), "trades"), ("trades text", row(n="10"), "trades"), ("trades negative", row(n=-1), "trades"),
      ("trades bool", row(n=True), "trades"), ("volume zero allowed", row(v="0"), None),
      ("real Binance BTCUSDT 1h row", [OT, "56094.10", "56210.00", "55980.30", "56120.70", "1532.417", OT + H - 1,
                                      "85980611.12350", 24871, "781.213", "43832012.45810", "0"], None),
      ("zeros with decimals", row(v="0.000", qv="0.00000", tb="0.000", tq="0.00000"), None),
      ("OHLC high below low", row(o="100", h="90", l="95", c="110"), "OHLC"), ("OHLC high below close", row(h="100.6"), "OHLC"),
      ("OHLC low above open", row(l="100.6"), "OHLC"), ("OHLC flat candle", row(o="5", h="5", l="5", c="5"), None),
      ("OHLC exact decimals 0.1+0.2", row(o="0.3", h="0.30", l="0.1", c="0.300"), None)]
for name, rw, exp in kr:
    got = r0.kline_row_error(rw, OT, H); ok = (got is None) if exp is None else (got is not None and exp in got); bad += not ok
    print("%-4s kline_row_error %-24s -> %s" % ("ok" if ok else "FAIL", name, got))
import json as _j
other = row(ot=OT + H, ct=OT + 2 * H - 1)
kb = [("valid body", _j.dumps([row(), other]), "ok"), ("target absent", _j.dumps([other]), "none"), ("empty array", "[]", "none"),
      ("not JSON", "{oops", "bad"), ("object body", '{"code": -1}', "bad"), ("element not array", _j.dumps([row(), 5]), "bad"),
      ("element open time text", _j.dumps([other, ["x"]]), "bad"), ("target twice", _j.dumps([row(), row()]), "bad"),
      ("target 11 fields", _j.dumps([row()[:11]]), "bad")]
for name, body, exp in kb:
    got = r0.kline_body_rows(body, OT, H); ok = got[0] == exp; bad += not ok
    print("%-4s kline_body_rows %-24s -> %s" % ("ok" if ok else "FAIL", name, got[0] + ("" if got[0] != "bad" else ": " + got[1])))
import os, tempfile
with tempfile.TemporaryDirectory() as td:
    f = os.path.join(td, "f"); open(f, "w").write("x"); dd = os.path.join(td, "d"); os.mkdir(dd)
    ln = os.path.join(td, "broken"); os.symlink(os.path.join(td, "nowhere"), ln)
    fe = [("readable file", r0.file_error(f), None), ("directory", r0.file_error(dd), "not a regular file"),
          ("missing", r0.file_error(os.path.join(td, "no")), "missing"), ("broken symlink", r0.file_error(ln), "not a regular file"),
          ("sha256 of a directory", r0.sha256_file(dd), "None"), ("sha256 of a missing file", r0.sha256_file(os.path.join(td, "no")), "None")]
    for name, got, exp in fe:
        ok = (got is None and exp in (None, "None")) if exp in (None, "None") else (got is not None and exp in got); bad += not ok
        print("%-4s files %-30s -> %s" % ("ok" if ok else "FAIL", name, got))
# method_label: PRODUCTION only for the production source AND method
PM = {"base": "https://fapi.binance.com", "symbols": ["BTCUSDT", "ETHUSDT"], "offsets": list(range(61)) + [120, 300, 600],
      "rule_settle_s": 30, "rule_gap_s": 15, "exchange_info": {"contract_types": {"BTCUSDT": "PERPETUAL", "ETHUSDT": "PERPETUAL"}}}
mlc = [("production", PM, "PRODUCTION", None), ("mock base, defaults", {**PM, "base": "http://127.0.0.1:8901"}, "TEST", "base"),
       ("base with trailing slash", {**PM, "base": "https://fapi.binance.com/"}, "TEST", "base"),
       ("spot base", {**PM, "base": "https://api.binance.com"}, "TEST", "base"),
       ("symbols reordered", {**PM, "symbols": ["ETHUSDT", "BTCUSDT"]}, "TEST", "symbols"),
       ("extra symbol", {**PM, "symbols": ["BTCUSDT", "ETHUSDT", "XRPUSDT"]}, "TEST", "symbols"),
       ("not perpetual", {**PM, "exchange_info": {"contract_types": {"BTCUSDT": "", "ETHUSDT": "PERPETUAL"}}}, "TEST", "PERPETUAL"),
       ("scaled offsets", {**PM, "offsets": [0, 1, 2]}, "TEST", "offsets"), ("test rule", {**PM, "rule_settle_s": 4}, "TEST", "two-read")]
for name, m, exp, why in mlc:
    lab, diff = r0.method_label(m); ok = lab == exp and (why is None or any(why in d for d in diff)); bad += not ok
    print("%-4s method_label %-26s -> %s %s" % ("ok" if ok else "FAIL", name, lab, diff))
print("unit tests: %d cases, %d failed" % (len(cases) + len(iv) + len(ck) + len(sc) + len(ms) + len(cu) + len(kr) + len(kb) + len(fe) + len(cpc) + len(mlc), bad))
sys.exit(1 if bad else 0)
