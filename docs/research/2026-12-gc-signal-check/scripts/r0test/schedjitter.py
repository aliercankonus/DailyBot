# Test helper: runs r0_probe.main() with process pauses injected INSIDE the wall-clock read: every 3rd time.time()
# call sleeps PAUSE_MS first (as if the scheduler paused the process between the monotonic and the wall read).
# The wall clock itself never steps, so a correct probe must report 0 clock steps.
# Usage: schedjitter.py PATH/TO/r0_probe.py PAUSE_MS run --out ... (same arguments as r0_probe.py)
import importlib.util, sys, time
path, pause = sys.argv[1], float(sys.argv[2]) / 1000
real, n = time.time, [0]
def jittery():
    n[0] += 1
    if n[0] % 3 == 0:
        time.sleep(pause)
    return real()
time.time = jittery
spec = importlib.util.spec_from_file_location("r0_probe", path); r0 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r0)
r0.main(sys.argv[3:])
