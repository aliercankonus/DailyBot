# Test helper: edits a COPY of a result directory (never an original). Unless a mode says RESEAL, the seal in
# COMPLETED is left as it was, so the early seal check rejects the copy. "reseal" afterwards simulates a forger who
# also rewrites the seal; that is how tests reach the checks behind the seal (schema, sequence, duplicates...).
#   DIR manifest KEY VALUE|DEL     set a manifest number (nan/inf allowed) or delete the key
#   DIR manifest_json KEY JSON     set a manifest key to any JSON value (e.g. '"x"')
#   DIR manifest_replace JSON      replace the whole manifest (e.g. '[]')
#   DIR manifest_reformat          same JSON content, different bytes (indent 2)
#   DIR dup kline|time             append a copy of one record with a NEW seq, raise the COMPLETED count; RESEAL
#   DIR raw_close PRICE            change the close price inside one kline response body
#   DIR raw_set FIELD JSON|DEL     set (or delete) a field of one kline record (JSON may be NaN)
#   DIR raw_append TEXT            append a raw text line
#   DIR raw_shift_wall MS          shift one kline record's wall send/recv by MS, monotonic untouched
#   DIR raw_body OP                break one kline response body: not_array, element_not_array, row11, row13,
#                                  close_nan, price_text, price_number, trades_float, trades_text, closetime_wrong,
#                                  target_twice, close_underscore, close_space, close_unicode_digit, ignore_object, ohlc_bad
#   DIR strip_seal                 remove the seal tokens from COMPLETED
#   DIR reseal                     recompute the seal in COMPLETED
import hashlib, json, os, sys
d, what, args = sys.argv[1], sys.argv[2], sys.argv[3:]
P = lambda f: os.path.join(d, f)
sha = lambda f: hashlib.sha256(open(P(f), "rb").read()).hexdigest()
completed = lambda: open(P("COMPLETED")).read().split()
write_completed = lambda t: open(P("COMPLETED"), "w").write(" ".join(t) + "\n")
raw = lambda: [json.loads(x) for x in open(P("raw.jsonl"))]
write_raw = lambda L: open(P("raw.jsonl"), "w").write("".join(json.dumps(x) + "\n" for x in L))
kline_index = lambda L: [i for i, x in enumerate(L) if isinstance(x, dict) and x.get("kind") == "kline"][3]

def reseal():
    t = completed()
    t[t.index("manifest_sha256") + 1] = sha("manifest.json"); t[t.index("raw_sha256") + 1] = sha("raw.jsonl")
    write_completed(t)

def set_manifest(f):
    m = json.load(open(P("manifest.json"))); m = f(m); json.dump(m, open(P("manifest.json"), "w"), indent=1)

if what == "manifest":
    k, v = args
    def f(m):
        if v == "DEL": del m[k]
        else: m[k] = float(v)
        return m
    set_manifest(f)
elif what == "manifest_json":
    set_manifest(lambda m: {**m, args[0]: json.loads(args[1])})
elif what == "manifest_replace":
    set_manifest(lambda m: json.loads(args[0]))
elif what == "manifest_reformat":
    m = json.load(open(P("manifest.json"))); json.dump(m, open(P("manifest.json"), "w"), indent=2)
elif what == "dup":
    L = raw(); r = [x for x in L if x.get("kind") == args[0] and x.get("close_ms")][3]
    r = dict(r, seq=L[-1]["seq"] + 1)
    open(P("raw.jsonl"), "a").write(json.dumps(r) + "\n")
    t = completed(); t[t.index("requests") + 1] = str(r["seq"]); write_completed(t); reseal()
elif what == "raw_close":
    L = raw(); i = kline_index(L); b = json.loads(L[i]["body"]); b[0][4] = args[0]; L[i]["body"] = json.dumps(b); write_raw(L)
elif what == "raw_set":
    L = raw(); i = kline_index(L)
    if args[1] == "DEL": del L[i][args[0]]
    else: L[i][args[0]] = json.loads(args[1])
    write_raw(L)
elif what == "raw_append":
    open(P("raw.jsonl"), "a").write(args[0] + "\n")
elif what == "raw_shift_wall":
    L = raw(); i = kline_index(L); L[i]["send_ms"] += float(args[0]); L[i]["recv_ms"] += float(args[0]); write_raw(L)
elif what == "raw_body":
    L = raw(); i = kline_index(L); body = json.loads(L[i]["body"]); op = args[0]; tgt = body[0]
    if op == "not_array": body = {"code": 0}
    elif op == "element_not_array": body = body + [5]
    elif op == "row11": body[0] = tgt[:11]
    elif op == "row13": body[0] = tgt + ["x"]
    elif op == "close_nan": tgt[4] = "NaN"
    elif op == "price_text": tgt[1] = "abc"
    elif op == "price_number": tgt[4] = 100.7
    elif op == "trades_float": tgt[8] = 10.5
    elif op == "trades_text": tgt[8] = "10"
    elif op == "closetime_wrong": tgt[6] = tgt[6] + 1
    elif op == "target_twice": body = [tgt, list(tgt)] + body[1:]
    elif op == "close_underscore": tgt[4] = "1_0"
    elif op == "close_space": tgt[4] = " " + tgt[4]
    elif op == "close_unicode_digit": tgt[4] = "\u0661\u0660\u0660"
    elif op == "ignore_object": tgt[11] = {"x": 1}
    elif op == "ohlc_bad": tgt[2] = "90"; tgt[3] = "95"; tgt[1] = "100"; tgt[4] = "110"
    else: sys.exit("unknown raw_body op " + op)
    L[i]["body"] = json.dumps(body); write_raw(L)
elif what == "strip_seal":
    t = completed(); write_completed(t[:t.index("manifest_sha256")])
elif what == "reseal":
    reseal()
else:
    sys.exit("unknown mode " + what)
