"""R0 full replay, step 1 (designed 2026-12-08, owner: replay all 116 changed candles x all 9 fields).

Reads an R0 run directory (manifest.json, raw.jsonl) READ-ONLY and writes every VALID kline observation with its
server-time interval [lo, hi] (seconds after the close) and all ten kline fields, grouped per candle, as JSON.
The observation rules are R0's own: the pure functions of r0_probe.py are imported (record schema, kline body,
server-time interval, time class, clock-step test), and the selection loop mirrors r0_probe.analyze().

Self-check before anything is written: the extraction must reproduce R0's sealed result exactly (comparable
candles, candles with a change, candles whose close changed, two-read-rule pairs and false pairs). If a value
differs, nothing is written and the exit code is 2. With --expect-raw-sha the raw.jsonl sha256 must match first.

Run verification before any parsing (owner 2026-12-08: no replay before the hashes are verified):
  - manifest.json, raw.jsonl, exchangeinfo-raw.json and COMPLETED present; no STOPPED marker;
  - sha256 of raw.jsonl and manifest.json equal the independently recorded values (--expect-raw-sha,
    --expect-manifest-sha, both required) and the seal line inside COMPLETED;
  - COMPLETED belongs to the manifest's run_id and its request count equals the raw.jsonl line count;
  - exchangeinfo-raw.json sha256 equals the value in the manifest.
The run directory is only read: the output may not be written inside it, and the sha256 of every file is
re-checked after the extraction (unchanged originals).

Usage: python3 -I research/final_candle/r0_extract.py --dir RUN_DIR --out FILE --expect-raw-sha HEX \
         --expect-manifest-sha HEX [--verify-only] [--expect "comparable=118,changed=116,close_changed=110,pairs=99565,pairs_false=0"]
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


def verify_run(run_dir, raw_sha, manifest_sha):
    """List of reasons the run directory must not be replayed (empty = verified)."""
    bad = []
    for f in ("manifest.json", "raw.jsonl", "exchangeinfo-raw.json", "COMPLETED"):
        if not os.path.isfile(os.path.join(run_dir, f)):
            bad.append("missing %s" % f)
    if os.path.lexists(os.path.join(run_dir, "STOPPED")):
        bad.append("STOPPED marker present (run did not complete)")
    if bad:
        return bad
    got_raw, got_man = sha256(os.path.join(run_dir, "raw.jsonl")), sha256(os.path.join(run_dir, "manifest.json"))
    print("raw.jsonl sha256 %s\nmanifest.json sha256 %s" % (got_raw, got_man))
    if got_raw != raw_sha:
        bad.append("raw.jsonl sha256 differs from the recorded value")
    if got_man != manifest_sha:
        bad.append("manifest.json sha256 differs from the recorded value")
    m = json.load(open(os.path.join(run_dir, "manifest.json")))
    t = open(os.path.join(run_dir, "COMPLETED"), encoding="utf-8").read().split()
    try:
        seal_m, seal_r, n_req = t[t.index("manifest_sha256") + 1], t[t.index("raw_sha256") + 1], int(t[t.index("requests") + 1])
    except (ValueError, IndexError):
        return bad + ["COMPLETED has no seal line / request count"]
    if not t or t[0] != m.get("run_id"):
        bad.append("COMPLETED belongs to another run (%s vs %s)" % (t[0] if t else None, m.get("run_id")))
    if seal_m != got_man or seal_r != got_raw:
        bad.append("COMPLETED seal does not match the files")
    n_lines = sum(1 for line in open(os.path.join(run_dir, "raw.jsonl"), encoding="utf-8") if line.strip())
    if n_req != n_lines:
        bad.append("COMPLETED says %d requests, raw.jsonl has %d lines" % (n_req, n_lines))
    if sha256(os.path.join(run_dir, "exchangeinfo-raw.json")) != (m.get("exchange_info") or {}).get("raw_sha256"):
        bad.append("exchangeinfo-raw.json sha256 differs from the manifest")
    print("COMPLETED: run %s, %d requests, seal %s" % (t[0], n_req, "matches" if not bad else "CHECK FAILED"))
    return bad


def dir_hashes(run_dir):
    return {f: sha256(os.path.join(run_dir, f)) for f in sorted(os.listdir(run_dir)) if os.path.isfile(os.path.join(run_dir, f))}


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
    a.add_argument("--expect-raw-sha", required=True)
    a.add_argument("--expect-manifest-sha", required=True)
    a.add_argument("--expect", help="comma list key=value that the extraction must reproduce")
    a.add_argument("--verify-only", action="store_true", help="integrity check of the uploaded files only; no extraction")
    a = a.parse_args(argv)
    if os.path.commonpath([os.path.abspath(a.out), os.path.abspath(a.dir)]) == os.path.abspath(a.dir):
        print("FAILED: --out may not be inside the run directory (originals are read-only)")
        return 2
    before = dir_hashes(a.dir)
    bad = verify_run(a.dir, a.expect_raw_sha, a.expect_manifest_sha)
    if bad:
        print("FAILED: run not verified, no replay: " + "; ".join(bad))
        print("INTEGRITY (uploaded files vs sealed R0 hashes): FAIL")
        return 2
    print("INTEGRITY (uploaded files vs sealed R0 hashes): PASS")
    if a.verify_only:  # owner 2026-12-08: first only the integrity check
        if dir_hashes(a.dir) != before:
            print("FAILED: a file in the run directory changed during the check")
            return 2
        print("verify-only: nothing extracted, nothing written")
        return 0
    got_sha = before["raw.jsonl"]
    meta, stats, cands = extract(load_probe(), a.dir)
    print("extraction: %s" % json.dumps(stats, sort_keys=True))
    if a.expect:
        want = dict(kv.split("=") for kv in a.expect.split(","))
        bad = ["%s %s != %s" % (k, stats.get(k), v) for k, v in want.items() if str(stats.get(k)) != v]
        if bad:
            print("FAILED: extraction does not reproduce the R0 result: " + "; ".join(bad))
            return 2
        print("self-check: reproduces %s" % a.expect)
    if dir_hashes(a.dir) != before:
        print("FAILED: a file in the run directory changed during the extraction")
        return 2
    json.dump({"meta": meta, "stats": stats, "rawSha256": got_sha, "manifestSha256": before["manifest.json"], "runFiles": before, "candles": cands}, open(a.out, "w"))
    print("written %s (%d candles)" % (a.out, len(cands)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
