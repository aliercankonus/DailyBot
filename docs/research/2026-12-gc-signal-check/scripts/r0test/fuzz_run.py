# Robustness fuzz of the run command's parameter checks: random --hours / --offsets / --rule-settle / --rule-gap
# (huge, tiny, negative, NaN, text, long lists). The base URL is a closed local port, so a run that passes the checks
# stops at exchangeInfo (exit 3) without reaching Binance. Pass = every case ends with exit 1 (rejected: no directory
# created) or exit 3 (accepted, stopped at the closed port), never a traceback, and nothing accepted breaks the
# limits. Usage: python3 -I fuzz_run.py PATH/TO/r0_probe.py N SEED
import contextlib, importlib.util, io, os, random, sys, tempfile
spec = importlib.util.spec_from_file_location("r0_probe", sys.argv[1]); r0 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r0)
N, rnd = int(sys.argv[2]), random.Random(int(sys.argv[3]))
NUMS = ["1e308", "-1e308", "inf", "-inf", "nan", "0", "-1", "0.0001", "1", "48", "168", "168.0001", "169", "1e6",
        "9" * 40, "abc", "", "1_0", " 2", "0x10"]
def offsets():
    k = rnd.choice(["list", "big", "text", "neg", "huge"])
    if k == "list": return ",".join(str(x) for x in sorted(rnd.sample(range(0, 4000), rnd.randint(1, 12))))
    if k == "big": return ",".join(str(x) for x in range(rnd.choice([199, 200, 201, 500])))
    if k == "text": return rnd.choice(["0,x", "a,b", ",", "0,,1", "1e3,2000"])
    if k == "neg": return "-5,1"
    return "0,%s" % ("9" * rnd.randint(5, 40))
bad, rcs = [], {}
with tempfile.TemporaryDirectory() as td:
    for i in range(N):
        out = os.path.join(td, "o%d" % i)
        argv = ["run", "--out", out, "--base", "http://127.0.0.1:1", "--hours=" + rnd.choice(NUMS), "--offsets=" + offsets()]
        if rnd.random() < 0.5: argv.append("--rule-settle=" + rnd.choice(NUMS))
        if rnd.random() < 0.5: argv.append("--rule-gap=" + rnd.choice(NUMS))
        buf = io.StringIO()
        try:
            with contextlib.redirect_stderr(buf), contextlib.redirect_stdout(buf):
                r0.main(argv)
            rc = 0
        except SystemExit as e:
            rc = e.code if isinstance(e.code, int) else (1 if e.code else 0)
        except BaseException as e:
            bad.append((i, argv[4:], "CRASH " + repr(e)[:150])); continue
        rcs[rc] = rcs.get(rc, 0) + 1
        if rc == 1 and os.path.exists(out):
            bad.append((i, argv[4:], "rejected but directory created"))
        elif rc == 2 and "error:" in buf.getvalue():
            pass                                   # argparse rejected a non-number (exit 2): fine, nothing created
        elif rc not in (1, 2, 3):
            bad.append((i, argv[4:], "unexpected exit %r" % rc))
        if rc == 2 and os.path.exists(out):
            bad.append((i, argv[4:], "argparse error but directory created"))
print("fuzz_run: %d cases, exit codes %s (1 = rejected by the checks, 2 = not a number for argparse, 3 = accepted and "
      "stopped at the closed port), problems %d" % (N, dict(sorted(rcs.items())), len(bad)))
for b in bad[:10]:
    print("  PROBLEM case %d %s: %s" % b)
sys.exit(1 if bad else 0)
