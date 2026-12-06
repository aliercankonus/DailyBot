#!/usr/bin/env python3
"""R0: read-only probe of Binance USD-M kline finality. Python 3.8+ stdlib only.

Measures the SAME feed the engines use: Binance USD-M futures (fapi.binance.com, /fapi/v1/klines), with the
server time from the same API (/fapi/v1/time). Public endpoints only (+ /fapi/v1/exchangeInfo once, for the
rate limit). No API key, no orders, no DB, no engine.
Safety: the probe STOPS for good (exit code 3) on HTTP 418, 429 or 403, on a Retry-After header, when the IP's
used weight (X-MBX-USED-WEIGHT-1M, engines included) exceeds WEIGHT_STOP_FRACTION of the limit, or after 10
consecutive network errors. The reason is written to DIR/STOPPED.
  run:     python3 -I r0_probe.py run --hours 48 [--out DIR]
  analyze: python3 -I r0_probe.py analyze [--out DIR]
Raw responses are stored verbatim as JSON lines in DIR/raw-*.jsonl (one file per close hour).
"""
import argparse, glob, hashlib, json, os, statistics, sys, time, urllib.error, urllib.request

BASE = "https://fapi.binance.com"
SYMBOLS = ["BTCUSDT", "ETHUSDT"]
H, H4 = 3_600_000, 4 * 3_600_000
OFFSETS = list(range(0, 61)) + [120, 300, 600]  # seconds after the close
HDRS = ("X-MBX-USED-WEIGHT-1M", "Date", "Retry-After")
WEIGHT_STOP_FRACTION = 0.5
DEFAULT_LIMIT = 2400  # used only if exchangeInfo cannot be read; the real value is logged


class Stop(Exception):
    pass


def check(rec, state):
    """Raises Stop on any sign of rate-limit pressure; never retries."""
    st, h = rec["status"], rec.get("hdr") or {}
    if st in (403, 418, 429) or h.get("Retry-After"):
        raise Stop("HTTP %s Retry-After=%s at %s" % (st, h.get("Retry-After"), rec["path"]))
    w = h.get("X-MBX-USED-WEIGHT-1M")
    if w and int(w) > WEIGHT_STOP_FRACTION * state["limit"]:
        raise Stop("used weight %s > %.0f%% of limit %d" % (w, WEIGHT_STOP_FRACTION * 100, state["limit"]))
    state["errs"] = state["errs"] + 1 if st is None else 0
    if state["errs"] >= 10:
        raise Stop("10 consecutive network errors")


def get(path, out_f, kind, extra):
    t0 = time.time() * 1000
    status, body, hdr = None, "", {}
    try:
        with urllib.request.urlopen(urllib.request.Request(BASE + path, headers={"User-Agent": "r0-probe"}), timeout=5) as r:
            status, body = r.status, r.read().decode()
            hdr = {k: r.headers.get(k) for k in HDRS}
    except urllib.error.HTTPError as e:
        status, body = e.code, e.read().decode(errors="replace")
        hdr = {k: e.headers.get(k) for k in HDRS}
    except Exception as e:  # network error: recorded, never fatal
        body = "ERR " + repr(e)
    t1 = time.time() * 1000
    if kind == "exchangeInfo" and status == 200:
        try:
            j = json.loads(body)
            body = json.dumps({"serverTime": j.get("serverTime"), "rateLimits": j.get("rateLimits"),
                               "symbols": [x for x in j.get("symbols", []) if x.get("symbol") in SYMBOLS]})
        except Exception:
            pass
    rec = {"kind": kind, "path": path, "send_ms": round(t0, 1), "recv_ms": round(t1, 1), "status": status, "hdr": hdr, "body": body, **extra}
    out_f.write(json.dumps(rec) + "\n")
    out_f.flush()
    return rec


def server_offset(out_f, extra):
    rec = get("/fapi/v1/time", out_f, "time", extra)
    try:
        st = json.loads(rec["body"])["serverTime"]
        return st - (rec["send_ms"] + rec["recv_ms"]) / 2, rec
    except Exception:
        return None, rec


def run(a):
    os.makedirs(a.out, exist_ok=True)
    try:
        _run(a)
    except Stop as e:
        with open(os.path.join(a.out, "STOPPED"), "a") as f:
            f.write("%s UTC  %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime()), e))
        print("STOPPED:", e, file=sys.stderr)
        sys.exit(3)


def _run(a):
    offsets = [int(x) for x in a.offsets.split(",")] if a.offsets else OFFSETS
    end_local = time.time() + a.hours * 3600
    log = open(os.path.join(a.out, "requests.log"), "a")
    state = {"limit": DEFAULT_LIMIT, "errs": 0}
    with open(os.path.join(a.out, "raw-start.jsonl"), "a") as f:
        r = get("/fapi/v1/exchangeInfo", f, "exchangeInfo", {"close_ms": None, "offset_s": None})
        check(r, state)
        try:
            info = json.loads(r["body"])
            lim = [x for x in info["rateLimits"] if x["rateLimitType"] == "REQUEST_WEIGHT" and x["interval"] == "MINUTE"][0]
            state["limit"] = int(lim["limit"]) // int(lim.get("intervalNum", 1))
            syms = {x["symbol"]: x.get("contractType") for x in info["symbols"]}
            log.write("exchangeInfo: REQUEST_WEIGHT/min %d; %s\n" % (state["limit"], {s: syms.get(s) for s in SYMBOLS}))
            if any(syms.get(s) != "PERPETUAL" for s in SYMBOLS):
                raise Stop("symbols are not USD-M perpetuals on this endpoint: %s" % {s: syms.get(s) for s in SYMBOLS})
        except Stop:
            raise
        except Exception as e:
            log.write("exchangeInfo unreadable (%r); weight limit assumed %d\n" % (e, DEFAULT_LIMIT))
        log.flush()
        off, tr = server_offset(f, {"close_ms": None, "offset_s": None})
        check(tr, state)
    if off is None:
        sys.exit("cannot read server time; nothing started")
    n_req = 0
    while time.time() < end_local:
        now_srv = time.time() * 1000 + off
        close = (int(now_srv // H) + 1) * H  # next hourly close (server time)
        targets = [(s, "1h", close - H) for s in SYMBOLS]
        if close % H4 == 0:
            targets += [(s, "4h", close - H4) for s in SYMBOLS]
        with open(os.path.join(a.out, "raw-%d.jsonl" % close), "a") as f:
            for o in offsets:
                due_local = (close + o * 1000 - off) / 1000
                wait = due_local - time.time()
                if wait > 0:
                    time.sleep(wait)
                lag = round(time.time() - due_local, 3)
                extra = {"close_ms": close, "offset_s": o, "lag_s": lag}
                new_off, trec = server_offset(f, extra)
                n_req += 1
                check(trec, state)
                if new_off is not None:
                    off = new_off
                for s, iv, ot in targets:
                    r = get("/fapi/v1/klines?symbol=%s&interval=%s&startTime=%d&limit=2" % (s, iv, ot), f, "kline",
                            {**extra, "symbol": s, "interval": iv, "open_ms": ot})
                    n_req += 1
                    check(r, state)
        log.write("%d done, total requests %d\n" % (close, n_req))
        log.flush()


def pct(v, p):
    v = sorted(v)
    return v[min(len(v) - 1, int(round(p / 100 * (len(v) - 1))))] if v else None


def analyze(a):
    files = sorted(glob.glob(os.path.join(a.out, "raw-*.jsonl")))
    recs = [json.loads(l) for fn in files for l in open(fn) if l.strip()]
    print("R0 analysis; files %d, records %d" % (len(files), len(recs)))
    for fn in files:
        print("  sha256 %s  %s" % (hashlib.sha256(open(fn, "rb").read()).hexdigest(), os.path.basename(fn)))
    status, weights, lags, rtt = {}, [], [], []
    for fn in glob.glob(os.path.join(a.out, "STOPPED")):
        print("STOPPED file present:\n" + open(fn).read())
    for r in recs:
        status[str(r["status"])] = status.get(str(r["status"]), 0) + 1
        w = (r.get("hdr") or {}).get("X-MBX-USED-WEIGHT-1M")
        if w:
            weights.append(int(w))
        if r.get("lag_s") is not None and r["kind"] == "time":
            lags.append(r["lag_s"])
        rtt.append(r["recv_ms"] - r["send_ms"])
    print("requests %d; by HTTP status %s" % (len(recs), status))
    print("X-MBX-USED-WEIGHT-1M (whole IP, engines included): max %s, p99 %s, median %s" % (max(weights or [0]), pct(weights, 99), pct(weights, 50)))
    print("round trip ms: median %.0f, p99 %.0f; schedule lag s: p99 %s, max %s" % (pct(rtt, 50), pct(rtt, 99), pct(lags, 99), max(lags or [0])))

    # Server-time estimate per record: offset from the nearest /time call of the same close and second.
    offs = {}
    for r in recs:
        if r["kind"] == "time" and r["status"] == 200:
            try:
                offs[(r["close_ms"], r["offset_s"])] = json.loads(r["body"])["serverTime"] - (r["send_ms"] + r["recv_ms"]) / 2
            except Exception:
                pass
    candles = {}
    for r in recs:
        if r["kind"] != "kline" or r["status"] != 200:
            continue
        rows = [x for x in json.loads(r["body"]) if x[0] == r["open_ms"]]
        if not rows:
            continue
        o = offs.get((r["close_ms"], r["offset_s"]))
        mid = (r["send_ms"] + r["recv_ms"]) / 2 + (o or 0)
        sec = round((mid - r["close_ms"]) / 1000, 2)
        fp = tuple(rows[0][1:11])  # open high low close volume closeTime quoteVol trades takerBase takerQuote
        candles.setdefault((r["symbol"], r["interval"], r["open_ms"]), []).append((sec, fp))

    names = ["open", "high", "low", "close", "volume", "closeTime", "quoteVol", "trades", "takerBase", "takerQuote"]
    n_change = n_close_change = 0
    last_change, fails = [], {}
    rule_pairs = rule_false = 0
    details = []
    for key, reads in sorted(candles.items()):
        reads.sort()
        final = reads[-1][1]
        if reads[-1][0] < a.ref:
            details.append("%s %s %d: no +600 s read (last at %.1f s), excluded" % (key[0], key[1], key[2], reads[-1][0]))
            continue
        changed_at = [s for s, fp in reads if fp != final]
        if changed_at:
            n_change += 1
            lc = max(changed_at)
            last_change.append(lc)
            fields = sorted({names[i] for s, fp in reads if fp != final for i in range(10) if fp[i] != final[i]})
            if "close" in fields:
                n_close_change += 1
            vers = []
            for s, fp in reads:
                if not vers or vers[-1][2] != fp:
                    vers.append([s, s, fp])
                else:
                    vers[-1][1] = s
            details.append("%s %s %s: last non-final read at +%.1f s; fields %s; versions %s" % (
                key[0], key[1], time.strftime("%m-%d %H:%M", time.gmtime(key[2] / 1000)), lc, ",".join(fields),
                " | ".join("[+%.1f..+%.1f] c=%s n=%s" % (v[0], v[1], v[2][3], v[2][7]) for v in vers)))
        # Rule check: two reads a < b, b >= 30 s, b - a >= 15 s, identical -> accepted. False if != final.
        early = [(s, fp) for s, fp in reads if s <= 61]
        for i, (sa, fa) in enumerate(early):
            for sb, fb in early[i + 1:]:
                if sb >= 30 and sb - sa >= 15 and fa == fb:
                    rule_pairs += 1
                    if fb != final:
                        rule_false += 1
                        fails[key] = fails.get(key, 0) + 1
    usable = len(candles) - sum(1 for d in details if d.endswith("excluded"))
    print("\ncandles with a +600 s reference: %d (1h and 4h, BTC and ETH)" % usable)
    print("candles whose reads after the close differ from the +600 s read: %d (close itself changed: %d)" % (n_change, n_close_change))
    if last_change:
        print("time of the last non-final read, s after close: median %.1f, p90 %.1f, max %.1f" % (pct(last_change, 50), pct(last_change, 90), max(last_change)))
        for t in (10, 30, 60, 120, 300):
            print("  candles still non-final at >= %d s: %d" % (t, sum(1 for x in last_change if x >= t)))
    print("\nrule '2 identical reads, later >= 30 s, gap >= 15 s' (reads within the first minute):")
    print("  accepted pairs %d, accepted but not final %d, candles affected %d" % (rule_pairs, rule_false, len(fails)))
    print("\ndetail per candle with a change:")
    for d in details:
        print("  " + d)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("mode", choices=["run", "analyze"])
    p.add_argument("--hours", type=float, default=48)
    p.add_argument("--out", default="/root/r0")
    p.add_argument("--offsets", default="")  # testing only
    p.add_argument("--ref", type=float, default=590)  # min s of the reference read; testing only
    p.add_argument("--base", default="")     # testing only
    a = p.parse_args()
    if a.base:
        BASE = a.base
    run(a) if a.mode == "run" else analyze(a)
