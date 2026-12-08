"""R0 full replay, step 1 (designed 2026-12-08, owner: replay all 116 changed candles x all 9 fields).

Reads an R0 run directory (manifest.json, raw.jsonl) READ-ONLY and writes every VALID kline observation with its
server-time interval [lo, hi] (seconds after the close) and all ten kline fields, grouped per candle, as JSON.
The observation rules are R0's own: the pure functions of r0_probe.py are imported (record schema, kline body,
server-time interval, time class, clock-step test), and the selection loop mirrors r0_probe.analyze().

Self-check before anything is written: the extraction must reproduce R0's sealed result exactly (comparable
candles, candles with a change, candles whose close changed, two-read-rule pairs and false pairs). If a value
differs, nothing is written and the exit code is 2. With --expect-raw-sha the raw.jsonl sha256 must match first.

Usage: python3 -I research/final_candle/r0_extract.py --dir RUN_DIR --out FILE \
         [--expect-raw-sha HEX] [--expect "comparable=118,changed=116,close_changed=110,pairs=99565,pairs_false=0"]
"""
import argparse
import hashlib
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROBE = os.path.join(HERE, "..", "..", "docs", "research", "2026-12-gc-signal-check", "scripts", "r0", "r0_probe.py")


def load_probe():
    spec = importlib.util.spec_from_file_location("r0_probe", PROBE)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def extract(p, run_dir):
    m = json.load(open(os.path.join(run_dir, "manifest.json")))
    err = p.manifest_error(m)
    if err:
        raise SystemExit("manifest invalid: " + err)
    rid, offsets, closes, symbols = m["run_id"], m["offsets"], m["planned_closes"], m["symbols"]
    early_tol, window = m["early_tol_s"], m["window_s"]
    settle, gap = m["rule_settle_s"], m["rule_gap_s"]
    ctol, cppm = m["clock_step_tol_ms"], m["clock_slew_ppm"]
    ref_o, near_o = offsets[-1], offsets[-2]
    recs = []
    for line in open(os.path.join(run_dir, "raw.jsonl"), encoding="utf-8", errors="strict").read().split("\n"):
        if not line:
            continue
        r = json.loads(line)
        if p.record_error(r) is None and r.get("run_id") == rid:
            recs.append(r)
    time_b, time_rec, klines = {}, {}, {}
    for r in recs:
        if r["kind"] == "time" and r.get("close_ms") is not None:
            k = (r["close_ms"], r["offset_s"])
            if k in time_b:
                continue
            b = None
            if r.get("status") == 200:
                try:
                    st = float(json.loads(r["body"])["serverTime"])
                    b = (st - r["recv_ms"] - 1, st - r["send_ms"] + 1)
                except Exception:
                    pass
            time_b[k], time_rec[k] = b, r
        elif r["kind"] == "kline":
            k = (r["close_ms"], r["offset_s"], r["symbol"], r["interval"])
            if k not in klines:
                klines[k] = r
    obs, classes = {}, {}
    for c in closes:
        for s, iv, ot in p.targets_of(c, symbols):
            for o in offsets:
                r = klines.get((c, o, s, iv))
                cls = None
                if r is None:
                    cls = "MISSING"
                elif r.get("status") != 200:
                    cls = "HTTP_ERROR"
                else:
                    kind_, row = p.kline_body_rows(r["body"], ot, p.H if iv == "1h" else p.H4)
                    if kind_ == "bad":
                        cls = "BAD_RESPONSE"
                    elif kind_ == "none":
                        cls = "NO_CANDLE"
                    elif not time_b.get((c, o)):
                        cls = "NO_SERVER_TIME"
                    else:
                        off_lo, off_hi = time_b[(c, o)]
                        tr = time_rec[(c, o)]
                        if (p.rec_clock_step(r, "send", r, "recv", ctol, cppm) or p.rec_clock_step(tr, "send", tr, "recv", ctol, cppm)
                                or p.rec_clock_step(tr, "send", r, "send", ctol, cppm)):
                            cls = "CLOCK_STEP"
                        else:
                            lo, hi = p.obs_interval(r.get("send_ms"), r.get("recv_ms"), off_lo, off_hi, c)
                            cls = p.classify_time(lo, hi, o, early_tol, window)
                            if cls == "VALID":
                                obs.setdefault((s, iv, ot, c), {})[o] = {"o": o, "lo": lo, "hi": hi, "mid": round((lo + hi) / 2, 3),
                                                                        "fp": list(row[1:11])}
                classes[cls] = classes.get(cls, 0) + 1
    # Same per-candle statistics as r0_probe.analyze(), for the self-check.
    stats = {"candles": 0, "no_reference": 0, "insufficient": 0, "changed": 0, "close_changed": 0, "pairs": 0, "pairs_false": 0}
    out = []
    for c in closes:
        for s, iv, ot in p.targets_of(c, symbols):
            stats["candles"] += 1
            reads = obs.get((s, iv, ot, c), {})
            if ref_o not in reads:
                stats["no_reference"] += 1
                out.append({"symbol": s, "interval": iv, "openTime": ot, "closeMs": c, "status": "NO_REFERENCE", "reads": list(reads.values())})
                continue
            if len(reads) < 2:
                stats["insufficient"] += 1
                out.append({"symbol": s, "interval": iv, "openTime": ot, "closeMs": c, "status": "INSUFFICIENT", "reads": list(reads.values())})
                continue
            ref = reads[ref_o]["fp"]
            seq = sorted((v["mid"], tuple(v["fp"])) for v in reads.values())
            if any(fp != tuple(ref) for _, fp in seq):
                stats["changed"] += 1
                if any(fp[3] != ref[3] for _, fp in seq):
                    stats["close_changed"] += 1
            early = [(v["mid"], tuple(v["fp"])) for o, v in sorted(reads.items()) if o not in (ref_o, near_o) and v["mid"] > 0]
            for i, (sa, fa) in enumerate(early):
                for sb, fb in early[i + 1:]:
                    if sb >= settle and sb - sa >= gap and fa == fb:
                        stats["pairs"] += 1
                        if list(fb) != ref:
                            stats["pairs_false"] += 1
            out.append({"symbol": s, "interval": iv, "openTime": ot, "closeMs": c, "status": "COMPARABLE",
                        "reads": [reads[o] for o in sorted(reads)], "reference": ref})
    stats["comparable"] = stats["candles"] - stats["no_reference"] - stats["insufficient"]
    meta = {"run_id": rid, "offsets": offsets, "ref_o": ref_o, "near_o": near_o, "settle_s": settle, "gap_s": gap, "classes": classes}
    return meta, stats, out


def main(argv=None):
    a = argparse.ArgumentParser()
    a.add_argument("--dir", required=True)
    a.add_argument("--out", required=True)
    a.add_argument("--expect-raw-sha")
    a.add_argument("--expect", help="comma list key=value that the extraction must reproduce")
    a = a.parse_args(argv)
    raw = os.path.join(a.dir, "raw.jsonl")
    got_sha = sha256(raw)
    print("raw.jsonl sha256 %s" % got_sha)
    if a.expect_raw_sha and got_sha != a.expect_raw_sha:
        print("FAILED: raw.jsonl sha256 does not match the sealed value")
        return 2
    meta, stats, cands = extract(load_probe(), a.dir)
    print("extraction: %s" % json.dumps(stats, sort_keys=True))
    if a.expect:
        want = dict(kv.split("=") for kv in a.expect.split(","))
        bad = ["%s %s != %s" % (k, stats.get(k), v) for k, v in want.items() if str(stats.get(k)) != v]
        if bad:
            print("FAILED: extraction does not reproduce the R0 result: " + "; ".join(bad))
            return 2
        print("self-check: reproduces %s" % a.expect)
    json.dump({"meta": meta, "stats": stats, "rawSha256": got_sha, "candles": cands}, open(a.out, "w"))
    print("written %s (%d candles)" % (a.out, len(cands)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
