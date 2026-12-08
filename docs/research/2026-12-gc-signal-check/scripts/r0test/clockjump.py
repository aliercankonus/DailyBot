# Test helper: runs r0_probe.main() with a wall clock that steps by JUMP_MS once, AT_S seconds (monotonic) after
# start; the monotonic clock is untouched, as with a real NTP step or a manual clock change.
# Usage: clockjump.py PATH/TO/r0_probe.py JUMP_MS AT_S run --out ... (same arguments as r0_probe.py)
import importlib.util, sys, time
path, jump, at = sys.argv[1], float(sys.argv[2]) / 1000, float(sys.argv[3])
real, t0 = time.time, time.monotonic()
time.time = lambda: real() + (jump if time.monotonic() - t0 >= at else 0.0)
spec = importlib.util.spec_from_file_location("r0_probe", path); r0 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r0)
r0.main(sys.argv[4:])
