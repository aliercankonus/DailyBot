# Robustness fuzz of r0_probe.analyze(): random mutations of a COPY of a good result directory (raw records, kline
# bodies, manifest, end markers; each resealed so the parser behind the seal is reached). Pass = analyze never
# raises and always returns 0/1/2 with an INTEGRITY line; a mutated kline body is never VALID-and-silent.
# Usage: python3 -I fuzz_analyze.py PATH/TO/r0_probe.py GOOD_DIR N SEED
import contextlib, hashlib, importlib.util, io, json, os, random, shutil, sys, tempfile, types
spec = importlib.util.spec_from_file_location("r0_probe", sys.argv[1]); r0 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r0)
good, N, rnd = sys.argv[2], int(sys.argv[3]), random.Random(int(sys.argv[4]))
WEIRD = [None, True, False, 0, -1, 1.5, float("nan"), float("inf"), "", "x", "NaN", " 1", "1_0", "١", [], {}, [[]],
         {"a": 1}, 2**63, -2**63, "0", "100.5", 1e308, "\x00"]

def reseal(d):
    sha = lambda f: hashlib.sha256(open(os.path.join(d, f), "rb").read()).hexdigest()
    t = open(os.path.join(d, "COMPLETED")).read().split()
    if "manifest_sha256" in t:
        t = t[:t.index("manifest_sha256")]
    t += ["manifest_sha256", sha("manifest.json"), "raw_sha256", sha("raw.jsonl")]
    open(os.path.join(d, "COMPLETED"), "w").write(" ".join(t) + "\n")

def mutate(d):
    L = [json.loads(x) for x in open(os.path.join(d, "raw.jsonl"))]
    what = rnd.choice(["field", "field", "body", "body", "body", "del", "manifest", "line", "completed"])
    D = [x for x in L if isinstance(x, dict) and x]
    r = rnd.choice(D)
    if what == "field":
        k, v = rnd.choice(list(r.keys())), rnd.choice(WEIRD); r[k] = v; what = "field %s.%s=%r" % (r.get("kind"), k, v)
    elif what == "del":
        k = rnd.choice(list(r.keys())); del r[k]; what = "del %s.%s" % (r.get("kind"), k)
    elif what == "body":
        ks = [x for x in D if x.get("kind") == "kline" and isinstance(x.get("body"), str)] or D; r = rnd.choice(ks)
        try:
            b = json.loads(r.get("body"))
            if isinstance(b, list) and b and isinstance(b[0], list) and rnd.random() < 0.8:
                j, v = rnd.randrange(len(b[0])), rnd.choice(WEIRD); b[0][j] = v; what = "body row[%d]=%r" % (j, v)
            else:
                b = rnd.choice(WEIRD); what = "body=%r" % (b,)
            r["body"] = json.dumps(b)
        except Exception:
            r["body"] = rnd.choice(["", "{", "[1,2", "null"])
    elif what == "manifest":
        p = os.path.join(d, "manifest.json"); m = json.load(open(p))
        if not isinstance(m, dict) or not m:
            return what
        k, v = rnd.choice(list(m.keys())), rnd.choice(WEIRD); m[k] = v; json.dump(m, open(p, "w")); what = "manifest %s=%r" % (k, v)
    elif what == "line":
        L.insert(rnd.randrange(len(L) + 1), rnd.choice(WEIRD))
    elif what == "completed":
        t = open(os.path.join(d, "COMPLETED")).read().split()
        if "requests" in t: t[t.index("requests") + 1] = str(rnd.choice(WEIRD)); open(os.path.join(d, "COMPLETED"), "w").write(" ".join(t) + "\n")
    open(os.path.join(d, "raw.jsonl"), "w").write("".join(json.dumps(x) + "\n" for x in L))
    reseal(d)
    return what

crashes, rcs, passed = [], {}, []
with tempfile.TemporaryDirectory() as td:
    for i in range(N):
        d = os.path.join(td, "c%d" % i); shutil.copytree(good, d)
        what = "+".join(mutate(d) for _ in range(rnd.randint(1, 3)))
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                rc = r0.analyze(types.SimpleNamespace(out=d))
            if rc not in (0, 1, 2) or "INTEGRITY:" not in out.getvalue():
                crashes.append((i, what, "bad return %r" % rc))
            rcs[rc] = rcs.get(rc, 0) + 1
            if rc == 0:
                passed.append(what)
        except BaseException as e:
            crashes.append((i, what, repr(e)[:200]))
        shutil.rmtree(d)
print("fuzz: %d cases, analyze return codes %s, crashes %d" % (N, dict(sorted(rcs.items())), len(crashes)))
for c in crashes[:10]:
    print("  CRASH case %d (%s): %s" % c)
kinds = {}
for w in passed:
    for part in w.split("+"):
        key = part if part.startswith(("body", "field kline.open", "del", "manifest window", "manifest early", "manifest rule")) else part.split("=")[0]
        kinds[key] = kinds.get(key, 0) + 1
print("mutations that still gave PASS (all must be fields the analysis does not use, or values that stay valid):")
for k, n in sorted(kinds.items(), key=lambda x: -x[1]):
    print("  %4d  %s" % (n, k))
sys.exit(1 if crashes else 0)
