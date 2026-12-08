#!/usr/bin/env python3
"""R0: read-only probe of Binance USD-M (futures) kline finality. Python 3.8+ stdlib only. Version 9.1.

Feed: the one the engines use, fapi.binance.com /fapi/v1/klines; server time from the same API (/fapi/v1/time);
/fapi/v1/exchangeInfo once at start. Public endpoints only: no API key, no orders, no DB, no engine, no Docker.

  run:     python3 -I r0_probe.py run --out DIR [--hours 48]     (DIR must not exist or be empty)
  analyze: python3 -I r0_probe.py analyze --out DIR

Run integrity
- Parameters are validated before any request and before DIR is created: hours finite, > 0 and <= MAX_HOURS
  (168 = one week; the plan is 48 h); 2..MAX_OFFSETS offsets, integers 0..MAX_OFFSET_S (3000 s, so a close's slots
  end before the next close), unique and strictly increasing; at most MAX_EXPECTED_OBS planned kline observations
  (computed from hours and offsets before any list is built); the two-read rule's settle and gap in (0, 600] s;
  at least one planned close. The whole
  evaluation method (offsets, windows, rule) is fixed in the manifest; `analyze` takes no method parameters and
  re-validates the manifest's values: the same bounds as above, and the values a run cannot change (early_tol,
  window, min valid share, clock tolerance and slew) must equal this script's constants. The analysis prints
  METHOD: PRODUCTION only if the manifest shows the production source AND method: base exactly
  https://fapi.binance.com, symbols exactly BTCUSDT and ETHUSDT, both listed as PERPETUAL by exchangeInfo, the
  default offsets and the default two-read rule. Otherwise METHOD: TEST with every differing item listed
  (method_label, a pure function).
- A run refuses to start in a non-empty DIR. Every record carries the run's unique run_id and a sequence number
  (1, 2, 3, ...). DIR/manifest.json holds the run_id, the script's sha256, the base URL, the parameters and the
  planned closes.
- It does not start unless exchangeInfo is readable, gives the REQUEST_WEIGHT/minute limit and lists every symbol as
  a PERPETUAL contract. The raw exchangeInfo response is kept in DIR/exchangeinfo-raw.json.
- It stops for good (exit 3, DIR/STOPPED) on: HTTP 403/418/429; a Retry-After header; a response without a valid
  X-MBX-USED-WEIGHT-1M header (weight safety cannot be verified); used weight (whole IP, engines included) above
  WEIGHT_STOP_FRACTION of the limit; 10 consecutive failures (network error or HTTP 5xx).
- A finished run writes DIR/COMPLETED with its record count. A run without it is INCOMPLETE in the analysis.
- Clocks: every request records the wall clock (send_ms/recv_ms, used for the server-time interval) AND the
  monotonic clock (mono_send_ms/mono_recv_ms, immune to NTP steps and clock changes). Each monotonic value is the
  midpoint of two monotonic reads taken immediately before and after the wall read, and half their distance is
  stored as its sampling uncertainty (mono_send_unc_ms/mono_recv_unc_ms): a pause of the process between the reads
  widens the uncertainty instead of looking like a clock step. A wall-clock step is a difference between the wall
  and monotonic elapsed times larger than CLOCK_STEP_TOL_MS plus both sampling uncertainties plus CLOCK_SLEW_PPM of
  the elapsed time (500 ppm is the kernel's maximum NTP slew, so a normal slew is never a step). Both values are in the
  manifest. The method itself (offsets, windows, interval rule, two-read rule) is unchanged.
- File seals: after manifest.json is written its sha256 is printed to stderr. COMPLETED and STOPPED carry
  "manifest_sha256 <hex> raw_sha256 <hex>" (raw.jsonl closed first; "none" if the file was never written); the
  same line goes to stderr. The manifest never contains its own hash. `analyze` recomputes both and is FAILED on a
  missing or different seal, and prints both hashes for comparison with values recorded independently after the
  run. A local seal is NOT a signature: whoever can edit the files can edit the seal too; only the independently
  recorded hashes protect against that.

Measurement timing (methodology)
- Per close and per planned offset o (default +0..+60 s every second, +120, +300, +600 s), one "slot":
  1. at server time close + o: one /time read (gives the slot's server-time offset);
  2. immediately after it, all kline reads of the slot (BTC and ETH 1h; also 4h at 4h closes) are sent IN PARALLEL,
     so the number of targets does not delay the last one. startTime = candle open, limit = 2.
- Every request records its planned time, its own send and receive time and its own send lag.
- When was the candle OBSERVED, in server time, and how certain is that? From the slot's /time read: the server
  stamped serverTime somewhere between its local send and receive, so the clock offset lies in
  [serverTime - recv, serverTime - send] (+-1 ms for the millisecond stamp). The server answered the kline somewhere
  between that request's send and receive. So the observation time after the close lies in an INTERVAL
  [lo, hi] = [k_send + off_lo - close, k_recv + off_hi - close]; its width is both round trips.
- An observation belongs to its slot only if the WHOLE interval lies in the slot window [o - EARLY_TOL_S,
  o + WINDOW_S] and after the close (lo > 0). Entirely before the close: BEFORE_CLOSE; entirely before the window:
  EARLY; entirely after it: LATE; partly in, partly out: TIME_UNCERTAIN. Uncertain observations are never VALID.
  The order of these tests is fixed in classify_time() (a pure function, unit-tested at its boundaries). A
  non-finite or non-numeric time value is INVALID_TIME and makes the run FAILED.
- Kline response body: HTTP 200 must carry a JSON array of arrays, each starting with an integer open time; the
  target candle must appear at most once and match the Binance kline layout (kline_row_error): 12 fields; open
  and close time integers with closeTime = openTime + interval - 1; open/high/low/close/volume/quote volume/taker
  volumes and the last ("ignore") field plain ASCII decimal strings (digits, optionally one "." followed by digits;
  no sign, exponent, spaces, underscores or non-ASCII digits) with finite values >= 0 (prices > 0); trades an
  integer >= 0; and the OHLC relation high >= max(open, close, low), low <= min(open, close, high), compared as
  exact decimals. Anything else is
  BAD_RESPONSE and makes the run FAILED (never VALID, never "no change").
- Unreadable files (permission, a directory instead of a file, a file vanishing during the analysis) -> FAILED
  with the reason, never a traceback.
- CLOCK_STEP: if the wall clock stepped inside the kline request, inside the slot's /time request, or between the
  two, the observation is CLOCK_STEP and never VALID. Any wall-clock step anywhere in the run (between consecutive
  records too) makes the run at best INCOMPLETE.
  Comparisons use the interval midpoint; the interval widths are reported.

Analysis (no silent fallback)
- Required files: manifest.json, raw.jsonl, exchangeinfo-raw.json. Missing or unreadable -> FAILED.
- Order: files present -> seals of COMPLETED/STOPPED checked BEFORE any parsing (missing or different seal ->
  FAILED at once) -> manifest structure and method values -> every raw.jsonl line checked against the record
  schema (object, field types, kind-specific fields, monotonic clock not running backwards). A line that is not
  valid JSON or does not match the schema -> FAILED with its line number; such lines are not analysed.
- An observation is VALID only if: HTTP 200 with the target candle in the body; exactly one successful /time read
  in the same slot (never the local clock); its whole time interval after the close and inside its slot window.
  Otherwise MISSING / HTTP_ERROR / NO_CANDLE / NO_SERVER_TIME / BEFORE_CLOSE / EARLY / LATE / TIME_UNCERTAIN.
- Two records for the same logical observation (same close, offset, symbol, interval; or two /time reads of one
  slot) make the run FAILED; no record silently replaces another.
- The read at the last offset is the REFERENCE_SNAPSHOT, not proof of finality. A candle whose reference differs
  from the read at the second-to-last offset is STILL_CHANGING_AT_REFERENCE. A candle with a valid reference but
  no other valid read is INSUFFICIENT_COMPARISON and is never counted as "no change observed".
- Integrity status: FAILED (missing/unreadable files, foreign run_id, sequence gaps or duplicates, logical
  duplicates, COMPLETED count different from the records, STOPPED, invalid manifest values, missing or different
  file seal, INVALID_TIME observations, zero expected observations); INCOMPLETE (no COMPLETED,
  a planned close or a reference snapshot missing, VALID < MIN_VALID_SHARE of expected); else PASS. PASS means the
  data are complete and usable; it is never a statement that candles are final.
"""
import argparse, concurrent.futures, decimal, hashlib, json, math, os, re, secrets, sys, time, urllib.error, urllib.request

PROD_BASE = "https://fapi.binance.com"  # production source; BASE may be replaced by --base for the mock tests
BASE = PROD_BASE
SYMBOLS = ["BTCUSDT", "ETHUSDT"]
H, H4 = 3_600_000, 4 * 3_600_000
OFFSETS = list(range(0, 61)) + [120, 300, 600]  # seconds after the close
HDRS = ("X-MBX-USED-WEIGHT-1M", "Date", "Retry-After")
WEIGHT_STOP_FRACTION = 0.5
MAX_CONSECUTIVE_FAILURES = 10
EARLY_TOL_S, WINDOW_S = 0.25, 1.5  # an observation must fall in [o - 0.25 s, o + 1.5 s]
MIN_VALID_SHARE = 0.95
RULE_MIN_SETTLE_S, RULE_GAP_S = 30, 15  # the two-read rule under test
CLOCK_STEP_TOL_MS, CLOCK_SLEW_PPM = 5.0, 500.0  # wall vs monotonic: allowed difference = tol + ppm * elapsed
MAX_HOURS, MAX_OFFSETS, MAX_OFFSET_S, MAX_EXPECTED_OBS = 168, 200, 3000, 100_000  # run size limits
RULE_MAX_S = 600  # settle and gap upper bound (seconds)
FIELDS = ["open", "high", "low", "close", "volume", "closeTime", "quoteVol", "trades", "takerBase", "takerQuote"]
REQUIRED = ("manifest.json", "raw.jsonl", "exchangeinfo-raw.json")


class Stop(Exception):
    pass


def now_ms():
    return time.time() * 1000


def mono_ms():
    return time.monotonic_ns() / 1e6


def sha256_file(path):
    """sha256 hex of a file, or None if it cannot be read (missing, permission, a directory, vanished)."""
    try:
        with open(path, "rb") as f:
            return hashlib.sha256(f.read()).hexdigest()
    except OSError:
        return None


def read_text(path):
    """(text, None) or (None, reason); never raises."""
    try:
        with open(path, encoding="utf-8") as f:
            return f.read(), None
    except (OSError, UnicodeDecodeError) as e:
        return None, (getattr(e, "strerror", None) or type(e).__name__)


def file_error(path):
    """None if path is a readable regular file, else a short reason."""
    if not os.path.lexists(path):
        return "missing"
    if not os.path.isfile(path):
        return "not a regular file"
    try:
        with open(path, "rb") as f:
            f.read(1)
    except OSError as e:
        return "unreadable (%s)" % (e.strerror or type(e).__name__)
    return None


def num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def obs_interval(k_send, k_recv, off_lo, off_hi, close_ms):
    """Pure. Server-time interval (seconds after the close) in which the server answered the kline request."""
    if not all(num(x) for x in (k_send, k_recv, off_lo, off_hi, close_ms)):
        return float("nan"), float("nan")
    return (k_send + off_lo - close_ms) / 1000, (k_recv + off_hi - close_ms) / 1000


def classify_time(lo, hi, o, early_tol, window):
    """Pure. Time class of one observation interval [lo, hi] for slot offset o. The order of the tests is the method."""
    if not all(num(x) for x in (lo, hi, o, early_tol, window)) or lo > hi:
        return "INVALID_TIME"
    w_lo, w_hi = o - early_tol, o + window
    if hi <= 0:
        return "BEFORE_CLOSE"
    if hi < w_lo:
        return "EARLY"
    if lo > w_hi:
        return "LATE"
    if lo <= 0 or lo < w_lo or hi > w_hi:
        return "TIME_UNCERTAIN"
    return "VALID"


def clock_step(w0, w1, m0, m1, tol_ms, ppm, unc_ms=0.0):
    """Pure. True if the wall clock (w) and the monotonic clock (m) disagree about the elapsed time w0->w1 / m0->m1
    by more than tol_ms + unc_ms (the summed sampling uncertainty of m0 and m1) + ppm of the elapsed time.
    Non-finite or negative input counts as a step (cannot be trusted)."""
    if not all(num(x) for x in (w0, w1, m0, m1, tol_ms, ppm, unc_ms)) or unc_ms < 0:
        return True
    return abs((w1 - w0) - (m1 - m0)) > tol_ms + unc_ms + ppm * 1e-6 * abs(m1 - m0)


def rec_clock_step(a, ea, b, eb, tol_ms, ppm):
    """clock_step between record a's 'send'/'recv' edge (ea) and record b's edge (eb), with their sampling
    uncertainties."""
    return clock_step(a[ea + "_ms"], b[eb + "_ms"], a["mono_%s_ms" % ea], b["mono_%s_ms" % eb], tol_ms, ppm,
                      a["mono_%s_unc_ms" % ea] + b["mono_%s_unc_ms" % eb])


DEC = (1, 2, 3, 4, 5, 7, 9, 10, 11)  # decimal-string fields of a Binance kline row; 1-4 are prices, 11 = "ignore"
DEC_RE = re.compile(r"[0-9]+(?:\.[0-9]+)?")  # Binance decimal string, e.g. "56094.10", "0.000"; ASCII only
DEC_NAMES = {1: "open", 2: "high", 3: "low", 4: "close", 5: "volume", 7: "quoteVol", 9: "takerBase",
             10: "takerQuote", 11: "ignore"}


def kline_row_error(row, open_ms, interval_ms):
    """Pure. None if row is a valid Binance USD-M kline for this open time and interval, else a short reason.
    Layout: [openTime, open, high, low, close, volume, closeTime, quoteVol, trades, takerBase, takerQuote, ignore]."""
    if not isinstance(row, list) or len(row) != 12:
        return "kline row is not a list of 12 fields (%s)" % (len(row) if isinstance(row, list) else type(row).__name__)
    if not _int(row[0]) or row[0] != open_ms:
        return "open time %r is not the integer %d" % (row[0], open_ms)
    if not _int(row[6]) or row[6] != open_ms + interval_ms - 1:
        return "close time %r is not the integer %d" % (row[6], open_ms + interval_ms - 1)
    for i in DEC:
        if not isinstance(row[i], str) or not DEC_RE.fullmatch(row[i]):
            return "field %d (%s) is not a plain decimal string: %r" % (i, DEC_NAMES[i], row[i])
        v = float(row[i])  # cannot fail after the format check
        if not math.isfinite(v) or (i <= 4 and v <= 0):
            return "field %d (%s) out of range: %r" % (i, DEC_NAMES[i], row[i])
    if not _int(row[8]) or row[8] < 0:
        return "trades %r is not an integer >= 0" % (row[8],)
    o, h, lo, c = (decimal.Decimal(row[i]) for i in (1, 2, 3, 4))  # exact: the strings passed DEC_RE
    if h < max(o, c, lo) or lo > min(o, c, h):
        return "OHLC inconsistent (open %s high %s low %s close %s)" % tuple(row[1:5])
    return None


def kline_body_rows(body, open_ms, interval_ms):
    """Pure. ('ok', row) / ('none', None) if the target candle is absent / ('bad', reason) for a malformed body."""
    try:
        data = json.loads(body)
    except ValueError:
        return "bad", "body is not JSON"
    if not isinstance(data, list):
        return "bad", "body is not a JSON array"
    if not all(isinstance(x, list) and x and _int(x[0]) for x in data):
        return "bad", "body element is not an array starting with an integer open time"
    rows = [x for x in data if x[0] == open_ms]
    if not rows:
        return "none", None
    if len(rows) > 1:
        return "bad", "target candle appears %d times" % len(rows)
    err = kline_row_error(rows[0], open_ms, interval_ms)
    return ("bad", err) if err else ("ok", rows[0])


def _int(x):
    return isinstance(x, int) and not isinstance(x, bool)


def record_error(r):
    """Pure. None if r matches the raw.jsonl record schema, else a short reason."""
    if not isinstance(r, dict):
        return "not an object (%s)" % type(r).__name__
    need = {"run_id": str, "kind": str, "path": str, "body": str}
    for k, t in need.items():
        if not isinstance(r.get(k), t):
            return "field %s missing or not %s" % (k, t.__name__)
    if not _int(r.get("seq")) or r["seq"] < 1:
        return "field seq missing or not a positive integer"
    for k in ("send_ms", "recv_ms", "mono_send_ms", "mono_recv_ms", "mono_send_unc_ms", "mono_recv_unc_ms"):
        if not num(r.get(k)):
            return "field %s missing or not a finite number" % k
    if r["mono_send_unc_ms"] < 0 or r["mono_recv_unc_ms"] < 0:
        return "negative monotonic sampling uncertainty"
    if r["mono_recv_ms"] < r["mono_send_ms"]:
        return "monotonic clock runs backwards inside the request"
    for k in ("planned_ms", "lag_ms"):
        if r.get(k) is not None and not num(r.get(k)):
            return "field %s not a finite number" % k
    if r.get("status") is not None and not _int(r.get("status")):
        return "field status not an integer"
    if r.get("hdr") is not None and not isinstance(r.get("hdr"), dict):
        return "field hdr not an object"
    if r["kind"] == "exchangeInfo":
        return None
    if r["kind"] == "time":
        c, o = r.get("close_ms"), r.get("offset_s")
        if not ((c is None and o is None) or (_int(c) and _int(o))):
            return "time record: close_ms/offset_s must both be integers or both null"
        return None
    if r["kind"] == "kline":
        for k in ("close_ms", "offset_s", "open_ms"):
            if not _int(r.get(k)):
                return "kline record: field %s missing or not an integer" % k
        if not isinstance(r.get("symbol"), str) or r.get("interval") not in ("1h", "4h"):
            return "kline record: symbol or interval invalid"
        if r["open_ms"] != r["close_ms"] - (H if r["interval"] == "1h" else H4):
            return "kline record: open_ms %d is not close_ms - interval" % r["open_ms"]
        if r.get("slot_offset_ms") is not None and not num(r.get("slot_offset_ms")):
            return "kline record: slot_offset_ms not a finite number"
        return None
    return "unknown kind %r" % r["kind"]


def manifest_error(m):
    """Pure. None if the manifest has the expected structure (values are checked by check_params)."""
    if not isinstance(m, dict):
        return "not an object"
    if not isinstance(m.get("run_id"), str) or not isinstance(m.get("offsets"), list):
        return "run_id or offsets missing"
    if not isinstance(m.get("planned_closes"), list) or not all(_int(c) for c in m["planned_closes"]):
        return "planned_closes missing or not integers"
    if len(m["planned_closes"]) > 10000 or len(m["offsets"]) > 10000:
        return "planned_closes or offsets implausibly long"
    if not all(1_500_000_000_000 <= c <= 4_200_000_000_000 and c % H == 0 for c in m["planned_closes"]):
        return "planned_closes not hourly closes between 2017 and 2103"
    pc = m["planned_closes"]
    if any(b - a != H for a, b in zip(pc, pc[1:])):
        return "planned_closes are not consecutive hourly closes"
    if num(m.get("hours")) and len(pc) > int(m["hours"]) + 1:
        return "more planned_closes (%d) than the hours allow" % len(pc)
    if not isinstance(m.get("symbols"), list) or not m["symbols"] or not all(isinstance(x, str) for x in m["symbols"]):
        return "symbols missing or not strings"
    if not isinstance(m.get("exchange_info"), dict):
        return "exchange_info missing or not an object"
    return None


def seal_text(out):
    """'manifest_sha256 <hex|none> raw_sha256 <hex|none>' for the files as they are now."""
    h = [(sha256_file(os.path.join(out, f)) or "unreadable") if os.path.lexists(os.path.join(out, f)) else "none"
         for f in ("manifest.json", "raw.jsonl")]
    return "manifest_sha256 %s raw_sha256 %s" % tuple(h)


def finite_pos(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x) and x > 0


def method_label(m):
    """Pure. ('PRODUCTION', []) only for the production source and method; else ('TEST', [differing items])."""
    diff = []
    if m.get("base") != PROD_BASE:
        diff.append("base %r is not %s" % (m.get("base"), PROD_BASE))
    if m.get("symbols") != ["BTCUSDT", "ETHUSDT"]:
        diff.append("symbols %r are not ['BTCUSDT', 'ETHUSDT']" % (m.get("symbols"),))
    ct = (m.get("exchange_info") or {}).get("contract_types") if isinstance(m.get("exchange_info"), dict) else None
    if ct != {"BTCUSDT": "PERPETUAL", "ETHUSDT": "PERPETUAL"}:
        diff.append("exchangeInfo contract types %r are not both PERPETUAL" % (ct,))
    if m.get("offsets") != OFFSETS:
        diff.append("offsets are not the default schedule")
    if m.get("rule_settle_s") != RULE_MIN_SETTLE_S or m.get("rule_gap_s") != RULE_GAP_S:
        diff.append("two-read rule %r/%r is not %d/%d s" % (m.get("rule_settle_s"), m.get("rule_gap_s"), RULE_MIN_SETTLE_S, RULE_GAP_S))
    return ("TEST", diff) if diff else ("PRODUCTION", [])


def max_expected_obs(hours, n_offsets, n_symbols):
    """Upper bound of planned kline observations: at most floor(hours) + 1 closes, each with 1h and (every 4th) 4h
    targets; computed without building any list."""
    return (int(hours) + 1) * n_offsets * n_symbols * 2


def check_params(hours, offsets, settle, gap, early_tol=EARLY_TOL_S, window=WINDOW_S, n_symbols=None):
    """Returns a list of problems; empty means valid. Used before a run (before any request or directory) and again
    on the manifest."""
    p = []
    if not (finite_pos(hours) and hours <= MAX_HOURS):
        p.append("hours must be finite, > 0 and <= %d (got %r)" % (MAX_HOURS, hours))
    if not (finite_pos(settle) and settle <= RULE_MAX_S):
        p.append("rule settle must be finite and in (0, %d] s (got %r)" % (RULE_MAX_S, settle))
    if not (finite_pos(gap) and gap <= RULE_MAX_S):
        p.append("rule gap must be finite and in (0, %d] s (got %r)" % (RULE_MAX_S, gap))
    if not (finite_pos(window) and window <= 5 and num(early_tol) and 0 <= early_tol <= 1):
        p.append("slot window invalid (early_tol %r, window %r)" % (early_tol, window))
    if not isinstance(offsets, list) or len(offsets) < 2:
        p.append("at least two offsets are needed (comparison + reference), got %r" % (offsets if not isinstance(offsets, list) else offsets[:5]))
    elif len(offsets) > MAX_OFFSETS:
        p.append("at most %d offsets (got %d)" % (MAX_OFFSETS, len(offsets)))
    elif any((not _int(o)) or o < 0 or o > MAX_OFFSET_S for o in offsets):
        p.append("offsets must be integers in 0..%d: %r" % (MAX_OFFSET_S, offsets[:10]))
    elif any(b <= a for a, b in zip(offsets, offsets[1:])):
        p.append("offsets must be unique and strictly increasing: %r" % offsets[:10])
    elif not p:
        n = max_expected_obs(hours, len(offsets), n_symbols or len(SYMBOLS))
        if n > MAX_EXPECTED_OBS:
            p.append("too many planned observations: up to %d > %d" % (n, MAX_EXPECTED_OBS))
    return p


def targets_of(close, symbols):
    t = [(s, "1h", close - H) for s in symbols]
    if close % H4 == 0:
        t += [(s, "4h", close - H4) for s in symbols]
    return t


# ------------------------------------------------------------------ run

class Probe:
    def __init__(self, a, offsets):
        self.a, self.out, self.offsets = a, a.out, offsets
        self.run_id = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime()) + "-" + secrets.token_hex(4)
        self.seq = 0
        self.fails = 0
        self.limit = None
        self.raw = None
        self.pool = concurrent.futures.ThreadPoolExecutor(max_workers=8)

    def http(self, path):
        """One GET; returns (status, body, headers, send_ms, recv_ms, mono_send_ms, mono_recv_ms). Never raises for
        HTTP/network errors."""
        status, body, hdr = None, "", {}
        ma = mono_ms()  # monotonic reads bracket the wall read: midpoint = value, half-distance = uncertainty
        t0 = now_ms()
        mb = mono_ms()
        try:
            req = urllib.request.Request(BASE + path, headers={"User-Agent": "r0-probe"})
            with urllib.request.urlopen(req, timeout=5) as r:
                status, body = r.status, r.read().decode()
                hdr = {k: r.headers.get(k) for k in HDRS}
        except urllib.error.HTTPError as e:
            status, body = e.code, e.read().decode(errors="replace")
            hdr = {k: e.headers.get(k) for k in HDRS}
        except Exception as e:
            body = "ERR " + repr(e)
        mc = mono_ms()
        t1 = now_ms()
        md = mono_ms()
        return status, body, hdr, t0, t1, (ma + mb) / 2, (mc + md) / 2, (mb - ma) / 2, (md - mc) / 2

    def record(self, kind, path, planned_ms, res, extra):
        status, body, hdr, t0, t1, m0, m1, u0, u1 = res
        self.seq += 1
        rec = {"run_id": self.run_id, "seq": self.seq, "kind": kind, "path": path, "planned_ms": planned_ms,
               "send_ms": round(t0, 1), "recv_ms": round(t1, 1), "mono_send_ms": round(m0, 4), "mono_recv_ms": round(m1, 4),
               "mono_send_unc_ms": round(u0, 4), "mono_recv_unc_ms": round(u1, 4),
               "lag_ms": None if planned_ms is None else round(t0 - planned_ms, 1),
               "status": status, "hdr": hdr, "body": body, **extra}
        self.raw.write(json.dumps(rec) + "\n")
        self.raw.flush()
        return rec

    def check(self, rec):
        st, h = rec["status"], rec["hdr"] or {}
        if st in (403, 418, 429) or h.get("Retry-After"):
            raise Stop("HTTP %s Retry-After=%s at %s" % (st, h.get("Retry-After"), rec["path"]))
        if st is None or st >= 500:
            self.fails += 1
            if self.fails >= MAX_CONSECUTIVE_FAILURES:
                raise Stop("%d consecutive failures (network error or HTTP 5xx), last: %s %s"
                           % (self.fails, st, rec["body"][:120]))
        else:
            self.fails = 0
        if st is not None:  # a response arrived: its weight header must be verifiable
            w = h.get("X-MBX-USED-WEIGHT-1M")
            try:
                w = int(w)
            except (TypeError, ValueError):
                raise Stop("used-weight header missing or invalid (%r) at %s" % (w, rec["path"]))
            if self.limit is not None and w > WEIGHT_STOP_FRACTION * self.limit:
                raise Stop("used weight %d > %.0f%% of limit %d" % (w, WEIGHT_STOP_FRACTION * 100, self.limit))

    def start(self):
        res = self.http("/fapi/v1/exchangeInfo")
        status, body, hdr = res[0], res[1], res[2]
        with open(os.path.join(self.out, "exchangeinfo-raw.json"), "w") as f:
            f.write(body)  # the original response, verbatim
        summary = {"status": status, "raw_file": "exchangeinfo-raw.json", "raw_sha256": hashlib.sha256(body.encode()).hexdigest()}
        limit, syms, err = None, {}, None
        if status == 200:
            try:
                info = json.loads(body)
                lims = [x for x in info["rateLimits"] if x.get("rateLimitType") == "REQUEST_WEIGHT" and x.get("interval") == "MINUTE"]
                limit = int(lims[0]["limit"]) // int(lims[0].get("intervalNum", 1))
                syms = {x["symbol"]: x.get("contractType") for x in info["symbols"] if x.get("symbol") in SYMBOLS}
                summary.update({"request_weight_per_min": limit, "contract_types": syms})
            except Exception as e:
                err = e
        # the raw.jsonl record holds the parsed summary; the full body is the file above
        rec = self.record("exchangeInfo", "/fapi/v1/exchangeInfo", None, (status, json.dumps(summary), hdr) + tuple(res[3:9]), {})
        if status != 200:
            self.check(rec)  # 403/418/429/Retry-After give their own reason
            raise Stop("exchangeInfo HTTP %s: not started" % status)
        if err is not None or not limit or limit <= 0:
            raise Stop("exchangeInfo without a valid REQUEST_WEIGHT/MINUTE limit (%r): not started" % err)
        if any(syms.get(s) != "PERPETUAL" for s in SYMBOLS):
            raise Stop("symbols are not USD-M perpetuals on this endpoint: %s" % syms)
        self.limit = limit
        self.check(rec)
        return summary

    def server_offset(self, planned_ms, extra):
        rec = self.record("time", "/fapi/v1/time", planned_ms, self.http("/fapi/v1/time"), extra)
        self.check(rec)
        try:
            return json.loads(rec["body"])["serverTime"] - (rec["send_ms"] + rec["recv_ms"]) / 2
        except Exception:
            return None

    def run(self):
        a = self.a
        self.raw = open(os.path.join(self.out, "raw.jsonl"), "w")
        ex = self.start()
        off = self.server_offset(None, {"close_ms": None, "offset_s": None})
        if off is None:
            raise Stop("server time unreadable at start: not started")
        start_srv = now_ms() + off
        closes = list(range((int(start_srv // H) + 1) * H, int(start_srv + a.hours * 3600_000) + 1, H))
        if not closes:
            raise Stop("no hourly close inside the requested %s h: not started" % a.hours)
        manifest = {"run_id": self.run_id, "script_sha256": sha256_file(os.path.abspath(__file__)), "base": BASE,
                    "symbols": SYMBOLS, "offsets": self.offsets, "hours": a.hours, "start_server_ms": round(start_srv),
                    "planned_closes": closes, "early_tol_s": EARLY_TOL_S, "window_s": WINDOW_S,
                    "rule_settle_s": a.rule_settle, "rule_gap_s": a.rule_gap, "min_valid_share": MIN_VALID_SHARE,
                    "weight_stop_fraction": WEIGHT_STOP_FRACTION, "exchange_info": ex,
                    "clock_step_tol_ms": CLOCK_STEP_TOL_MS, "clock_slew_ppm": CLOCK_SLEW_PPM,
                    "started_utc": time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime())}
        with open(os.path.join(self.out, "manifest.json"), "w") as f:
            json.dump(manifest, f, indent=1)
        print("manifest.json sha256 %s" % sha256_file(os.path.join(self.out, "manifest.json")), file=sys.stderr)
        print("R0 run %s against %s: %d planned closes" % (self.run_id, BASE, len(closes)), file=sys.stderr)
        for close in closes:
            targets = targets_of(close, SYMBOLS)
            for o in self.offsets:
                planned_local = close + o * 1000 - off
                wait = (planned_local - now_ms()) / 1000
                if wait > 0:
                    time.sleep(wait)
                extra = {"close_ms": close, "offset_s": o}
                new_off = self.server_offset(planned_local, extra)
                slot = {**extra, "slot_offset_ms": None if new_off is None else round(new_off, 1)}
                if new_off is not None:
                    off = new_off
                paths = ["/fapi/v1/klines?symbol=%s&interval=%s&startTime=%d&limit=2" % t for t in targets]
                planned_k = now_ms()  # the parallel kline reads are planned right after the /time read
                results = list(self.pool.map(self.http, paths))
                for (s, iv, ot), path, res in zip(targets, paths, results):
                    rec = self.record("kline", path, planned_k, res, {**slot, "symbol": s, "interval": iv, "open_ms": ot})
                    self.check(rec)
        self.raw.close()
        seal = seal_text(self.out)
        with open(os.path.join(self.out, "COMPLETED"), "w") as f:
            f.write("%s %s requests %d %s\n" % (self.run_id, time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime()), self.seq, seal))
        print("COMPLETED: " + seal, file=sys.stderr)


def run(a):
    try:
        offsets = [int(x) for x in a.offsets.split(",")] if a.offsets else OFFSETS
    except ValueError:
        sys.exit("invalid parameters, nothing started: offsets must be integers (got %r)" % a.offsets)
    bad = check_params(a.hours, offsets, a.rule_settle, a.rule_gap)
    if bad:
        sys.exit("invalid parameters, nothing started: " + "; ".join(bad))
    if os.path.isdir(a.out) and os.listdir(a.out):
        sys.exit("refusing to start: %s is not empty (an earlier run?). Use a new --out directory." % a.out)
    os.makedirs(a.out, exist_ok=True)
    p = Probe(a, offsets)
    try:
        p.run()
    except Stop as e:
        if p.raw:
            p.raw.close()
        seal = seal_text(a.out)
        with open(os.path.join(a.out, "STOPPED"), "w") as f:
            f.write("%s %s UTC requests %d %s  %s\n" % (p.run_id, time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime()), p.seq, seal, e))
        print("STOPPED: %s; %s" % (e, seal), file=sys.stderr)
        sys.exit(3)
    finally:
        p.pool.shutdown(wait=False)


# ------------------------------------------------------------------ analyze

def pct(v, p):
    v = sorted(v)
    return v[min(len(v) - 1, int(round(p / 100 * (len(v) - 1))))] if v else None


def fail_now(msgs, out):
    print("INTEGRITY: FAILED")
    for x in msgs:
        print("  - " + x)
    st = os.path.join(out, "STOPPED")
    if os.path.lexists(st):
        txt, err = read_text(st) if os.path.isfile(st) else (None, "not a regular file")
        print("  - STOPPED: " + (txt.strip() if txt is not None else "(present but not readable: %s)" % err))
    return 2


def analyze(a):
    out = a.out
    if not os.path.isdir(out):
        return fail_now(["directory %s does not exist" % out], out)
    missing = [f for f in REQUIRED if not os.path.lexists(os.path.join(out, f))]
    if missing:
        return fail_now(["required file(s) missing: %s" % ", ".join(missing)], out)
    unread = ["%s %s" % (f, file_error(os.path.join(out, f))) for f in REQUIRED + ("COMPLETED", "STOPPED")
              if os.path.lexists(os.path.join(out, f)) and file_error(os.path.join(out, f))]
    if unread:
        return fail_now(["file(s) not readable: %s" % "; ".join(unread)], out)

    # --- file seals FIRST, before anything is parsed (local integrity only; compare the printed hashes with the
    #     independently recorded ones)
    stopped, completed = os.path.join(out, "STOPPED"), os.path.join(out, "COMPLETED")
    now_seal = seal_text(out).split()
    print("file hashes now: manifest.json %s, raw.jsonl %s" % (now_seal[1], now_seal[3]))
    markers = [(n, pth) for n, pth in (("COMPLETED", completed), ("STOPPED", stopped)) if os.path.exists(pth)]
    if not markers:
        print("file seal: not verifiable (no end marker)")
    seal_bad = []
    for n, pth in markers:
        txt, err = read_text(pth)
        if txt is None:
            seal_bad.append("%s unreadable: %s" % (n, err))
            continue
        tok = txt.split()
        for key, now in (("manifest_sha256", now_seal[1]), ("raw_sha256", now_seal[3])):
            fname = "manifest.json" if key == "manifest_sha256" else "raw.jsonl"
            if key not in tok or tok.index(key) + 1 >= len(tok):
                seal_bad.append("%s has no %s seal" % (n, fname))
            elif tok[tok.index(key) + 1] != now:
                seal_bad.append("%s changed after the run: %s seal %s..., file now %s..." % (fname, n, tok[tok.index(key) + 1][:12], now[:12]))
            else:
                print("file seal %s: %s matches" % (n, fname))
    if seal_bad:
        return fail_now(seal_bad + ["(nothing was parsed: files rejected on the seal)"], out)

    try:
        m = json.load(open(os.path.join(out, "manifest.json")))
    except Exception as e:
        return fail_now(["manifest.json unreadable: %r" % e], out)
    if manifest_error(m):
        return fail_now(["manifest.json structure invalid: " + manifest_error(m)], out)
    rid, offsets, closes, symbols = m["run_id"], m["offsets"], m["planned_closes"], m["symbols"]
    early_tol, window = m.get("early_tol_s"), m.get("window_s")
    settle, gap, min_share = m.get("rule_settle_s"), m.get("rule_gap_s"), m.get("min_valid_share")
    ctol, cppm = m.get("clock_step_tol_ms"), m.get("clock_slew_ppm")
    bad = check_params(m.get("hours"), offsets, settle, gap, early_tol, window, len(symbols))
    if not (finite_pos(min_share) and min_share <= 1):
        bad.append("min_valid_share invalid (%r)" % min_share)
    if not (finite_pos(ctol) and finite_pos(cppm)):
        bad.append("clock step tolerance invalid (tol %r ms, slew %r ppm)" % (ctol, cppm))
    fixed = [("early_tol_s", early_tol, EARLY_TOL_S), ("window_s", window, WINDOW_S), ("min_valid_share", min_share, MIN_VALID_SHARE),
             ("clock_step_tol_ms", ctol, CLOCK_STEP_TOL_MS), ("clock_slew_ppm", cppm, CLOCK_SLEW_PPM)]
    for name, got, want in fixed:
        if got != want or isinstance(got, bool):
            bad.append("%s is %r, but the method fixes it at %r (a run cannot change it)" % (name, got, want))
    if bad:
        return fail_now(["invalid method values in the manifest: " + "; ".join(bad)], out)
    ref_o, near_o = offsets[-1], offsets[-2]
    label, why = method_label(m)
    print("METHOD: %s" % ("PRODUCTION (source %s, BTCUSDT+ETHUSDT perpetuals, default offsets and two-read rule)" % PROD_BASE
                          if label == "PRODUCTION" else "TEST (not the production source and method: %s)" % "; ".join(why)))
    print("  method (from the manifest): offsets %s; window [o-%gs, o+%gs]; two-read rule later >= %gs, gap >= %gs; min valid %g; clock step > %g ms + %g ppm" % (
        offsets, early_tol, window, settle, gap, min_share, ctol, cppm))
    problems, failed = [], []
    print("R0 analysis  run_id %s  script sha256 %s  started %s UTC" % (rid, m.get("script_sha256"), m.get("started_utc")))
    print("  base URL measured: %s" % m.get("base"))
    print("  exchangeInfo: limit %s/min, %s, raw sha256 %s" % (
        m["exchange_info"].get("request_weight_per_min"), m["exchange_info"].get("contract_types"), m["exchange_info"].get("raw_sha256")))
    ex_sha = sha256_file(os.path.join(out, "exchangeinfo-raw.json"))
    if ex_sha is None or ex_sha != m["exchange_info"].get("raw_sha256"):
        failed.append("exchangeinfo-raw.json does not match the sha256 in the manifest")
    for fn in sorted(os.listdir(out)):
        print("  file sha256 %s  %s" % (sha256_file(os.path.join(out, fn)) or "(not a readable file)", fn))

    # --- records, run_id, sequence
    recs, bad_lines = [], []
    try:
        raw_lines = open(os.path.join(out, "raw.jsonl"), encoding="utf-8", errors="strict").read().split("\n")
    except (OSError, UnicodeDecodeError) as e:
        return fail_now(["raw.jsonl not readable during the analysis: %r" % e], out)
    if raw_lines and raw_lines[-1] == "":
        raw_lines.pop()
    for i, l in enumerate(raw_lines):
        try:
            r = json.loads(l)
        except Exception:
            bad_lines.append("line %d: not valid JSON" % (i + 1))
            continue
        err = record_error(r)
        if err:
            bad_lines.append("line %d: %s" % (i + 1, err))
        else:
            recs.append(r)
    if bad_lines:
        failed.append("%d raw.jsonl line(s) fail the record schema (first %s)" % (len(bad_lines), bad_lines[:3]))
    foreign = [r for r in recs if r.get("run_id") != rid]
    if foreign:
        failed.append("%d records with another run_id (mixed runs)" % len(foreign))
    recs = [r for r in recs if r.get("run_id") == rid]
    seqs = [r.get("seq") for r in recs]
    dup = len(seqs) - len(set(seqs))
    # missing sequence numbers without building range(1, max): a forged huge seq must not exhaust memory
    uniq = sorted(set(seqs))
    n_missing = (uniq[-1] - len(uniq)) if uniq else 0
    first_gaps, expect_ = [], 1
    for v in uniq:
        while expect_ < v and len(first_gaps) < 5:
            first_gaps.append(expect_)
            expect_ += 1
        if len(first_gaps) >= 5:
            break
        expect_ = v + 1
    if dup:
        failed.append("%d duplicated sequence numbers" % dup)
    if n_missing:
        failed.append("%d missing sequence numbers (first %s)" % (n_missing, first_gaps))

    # --- end markers
    if os.path.lexists(stopped):
        txt, err = read_text(stopped)
        if txt is None:
            return fail_now(["STOPPED not readable during the analysis: %s" % err], out)
        txt = txt.strip()
        failed.append("STOPPED: " + txt)
        if not txt.startswith(rid):
            failed.append("STOPPED file belongs to another run")
    if not os.path.lexists(completed):
        problems.append("no COMPLETED marker (run killed, crashed or still running)")
    else:
        txt, err = read_text(completed)
        if txt is None:
            return fail_now(["COMPLETED not readable during the analysis: %s" % err], out)
        txt = txt.split()
        if not txt or txt[0] != rid:
            failed.append("COMPLETED file belongs to another run")
        else:
            try:
                n_done = int(txt[txt.index("requests") + 1])
            except Exception:
                n_done = None
            if n_done != len(recs) or (seqs and n_done != max(seqs)):
                failed.append("COMPLETED says %s records, raw.jsonl has %d (max seq %s)" % (n_done, len(recs), max(seqs) if seqs else None))

    # --- request-level statistics
    status, weights, lags = {}, [], []
    for r in recs:
        status[str(r.get("status"))] = status.get(str(r.get("status")), 0) + 1
        try:
            weights.append(int((r.get("hdr") or {}).get("X-MBX-USED-WEIGHT-1M")))
        except (TypeError, ValueError):
            pass
        if r.get("lag_ms") is not None:
            lags.append(r["lag_ms"])
    print("\nrequests %d; by HTTP status %s" % (len(recs), status))
    print("used weight (whole IP, engines included): max %s, p99 %s, median %s; limit %s" % (
        max(weights) if weights else None, pct(weights, 99), pct(weights, 50), m["exchange_info"].get("request_weight_per_min")))
    print("send lag vs plan, ms (information): median %s, p99 %s, min %s, max %s" % (
        pct(lags, 50), pct(lags, 99), min(lags) if lags else None, max(lags) if lags else None))

    # --- observation classification
    # --- clocks: wall vs monotonic, run level (consecutive records by seq) and per request
    by_seq = sorted(recs, key=lambda r: r["seq"])
    steps = [(a_["seq"], b_["seq"], round((b_["send_ms"] - a_["send_ms"]) - (b_["mono_send_ms"] - a_["mono_send_ms"]), 1))
             for a_, b_ in zip(by_seq, by_seq[1:])
             if rec_clock_step(a_, "send", b_, "send", ctol, cppm)]
    steps += [(r["seq"], r["seq"], round((r["recv_ms"] - r["send_ms"]) - (r["mono_recv_ms"] - r["mono_send_ms"]), 1))
              for r in by_seq if rec_clock_step(r, "send", r, "recv", ctol, cppm)]
    offs = [r["send_ms"] - r["mono_send_ms"] for r in by_seq]
    print("clock: wall - monotonic offset range over the run %s ms; wall-clock steps detected %d %s" % (
        round(max(offs) - min(offs), 1) if offs else None, len(steps), steps[:5]))
    if steps:
        problems.append("wall clock stepped %d time(s) during the run (first: records %s, %s ms); time base not trustworthy there" % (
            len(steps), steps[0][:2], steps[0][2]))

    # Slot clock offset as an interval: the server stamped serverTime between our send and receive.
    time_b, time_rec, klines, dups = {}, {}, {}, []
    for r in recs:
        if r.get("kind") == "time" and r.get("close_ms") is not None:
            k = (r["close_ms"], r["offset_s"])
            if k in time_b:
                dups.append("time %s" % (k,))
                continue
            b = None
            if r.get("status") == 200:
                try:
                    st = float(json.loads(r["body"])["serverTime"])
                    b = (st - r["recv_ms"] - 1, st - r["send_ms"] + 1)  # +-1 ms: millisecond stamp; NaN stays NaN
                except Exception:
                    pass
            time_b[k] = b
            time_rec[k] = r
        elif r.get("kind") == "kline":
            k = (r["close_ms"], r["offset_s"], r["symbol"], r["interval"])
            if k in klines:
                dups.append("kline %s" % (k,))
                continue
            klines[k] = r
    if dups:
        failed.append("%d logical duplicate records (first %s)" % (len(dups), dups[:3]))
    seen_closes = {r["close_ms"] for r in recs if r.get("close_ms")}
    missing_closes = [c for c in closes if c not in seen_closes]

    classes, obs, expected, widths, bad_resp = {}, {}, 0, [], []
    for c in closes:
        for s, iv, ot in targets_of(c, symbols):
            for o in offsets:
                expected += 1
                r = klines.get((c, o, s, iv))
                if r is None:
                    cls = "MISSING"
                elif r.get("status") != 200:
                    cls = "HTTP_ERROR"
                else:
                    kind_, row = kline_body_rows(r["body"], ot, H if iv == "1h" else H4)
                    if kind_ == "bad":
                        cls = "BAD_RESPONSE"
                        bad_resp.append("seq %d %s %s +%ds: %s" % (r["seq"], s, iv, o, row))
                    elif kind_ == "none":
                        cls = "NO_CANDLE"
                    elif not time_b.get((c, o)):
                        cls = "NO_SERVER_TIME"
                    else:
                        off_lo, off_hi = time_b[(c, o)]
                        tr = time_rec[(c, o)]
                        if (rec_clock_step(r, "send", r, "recv", ctol, cppm) or rec_clock_step(tr, "send", tr, "recv", ctol, cppm)
                                or rec_clock_step(tr, "send", r, "send", ctol, cppm)):
                            classes["CLOCK_STEP"] = classes.get("CLOCK_STEP", 0) + 1
                            continue
                        lo, hi = obs_interval(r.get("send_ms"), r.get("recv_ms"), off_lo, off_hi, c)
                        cls = classify_time(lo, hi, o, early_tol, window)
                        if cls != "INVALID_TIME":
                            widths.append(round(hi - lo, 3))
                        if cls == "VALID":
                            obs.setdefault((s, iv, ot), {})[o] = (round((lo + hi) / 2, 3), tuple(row[1:11]))
                classes[cls] = classes.get(cls, 0) + 1
    valid = classes.get("VALID", 0)
    if bad_resp:
        failed.append("%d kline responses fail the Binance kline schema (BAD_RESPONSE; first %s)" % (len(bad_resp), bad_resp[:2]))
    if classes.get("CLOCK_STEP"):
        problems.append("%d observations with a wall-clock step around them (CLOCK_STEP, not VALID)" % classes["CLOCK_STEP"])
    if classes.get("INVALID_TIME"):
        failed.append("%d observations with non-finite or non-numeric time values (INVALID_TIME)" % classes["INVALID_TIME"])
    print("\nexpected kline observations %d: %s" % (expected, dict(sorted(classes.items()))))
    print("observation window per slot: [o - %.2f s, o + %.2f s] in server time; the whole time interval must fit" % (early_tol, window))
    print("observation time interval width, s (both round trips): median %s, p99 %s, max %s" % (
        pct(widths, 50), pct(widths, 99), max(widths) if widths else None))
    print("planned closes %d, missing entirely %d" % (len(closes), len(missing_closes)))
    if expected == 0:
        failed.append("zero expected observations")
    if missing_closes:
        problems.append("%d planned closes without any record" % len(missing_closes))
    if expected and valid / expected < min_share:
        problems.append("VALID %d / %d = %.1f%% < %.0f%%" % (valid, expected, 100 * valid / expected, 100 * min_share))

    # --- per candle, against the REFERENCE_SNAPSHOT (last offset)
    n_cand = no_ref = 0
    changed, close_changed, still_changing, insufficient = [], 0, [], []
    pairs = pairs_false = 0
    cand_false, cand_accept = set(), set()
    details = []
    for c in closes:
        for key in targets_of(c, symbols):
            n_cand += 1
            reads = obs.get(key, {})
            label = "%s %s %s" % (key[0], key[1], time.strftime("%m-%d %H:%M", time.gmtime(key[2] / 1000)))
            if ref_o not in reads:
                no_ref += 1
                details.append(label + ": NO_REFERENCE_SNAPSHOT (read at +%ds not valid), excluded" % ref_o)
                continue
            if len(reads) < 2:
                insufficient.append(label)
                details.append(label + ": INSUFFICIENT_COMPARISON (only the reference is valid)")
                continue
            ref = reads[ref_o][1]
            seq = sorted(reads.values())
            diff = [s for s, fp in seq if fp != ref]
            if near_o in reads and reads[near_o][1] != ref:
                still_changing.append(label)
            if diff:
                changed.append(max(diff))
                fields = sorted({FIELDS[i] for s, fp in seq if fp != ref for i in range(10) if fp[i] != ref[i]})
                if "close" in fields:
                    close_changed += 1
                vers = []
                for s, fp in seq:
                    if vers and vers[-1][2] == fp:
                        vers[-1][1] = s
                    else:
                        vers.append([s, s, fp])
                details.append("%s: last read differing from the reference at +%.1f s; fields %s; versions %s" % (
                    label, max(diff), ",".join(fields),
                    " | ".join("[+%.1f..+%.1f] c=%s n=%s" % (v[0], v[1], v[2][3], v[2][7]) for v in vers)))
            # two-read rule: both reads valid and after the close; later >= settle; gap >= gap
            early = [(s, fp) for o, (s, fp) in sorted(reads.items()) if o != ref_o and o != near_o and s > 0]
            for i, (sa, fa) in enumerate(early):
                for sb, fb in early[i + 1:]:
                    if sb >= settle and sb - sa >= gap and fa == fb:
                        pairs += 1
                        cand_accept.add(key)
                        if fb != ref:
                            pairs_false += 1
                            cand_false.add(key)
    if no_ref:
        problems.append("%d candles without a valid reference snapshot" % no_ref)
    if insufficient:
        problems.append("%d candles with INSUFFICIENT_COMPARISON" % len(insufficient))

    comparable = n_cand - no_ref - len(insufficient)
    print("\ncandles planned %d: valid reference %d, INSUFFICIENT_COMPARISON %d, comparable %d" % (
        n_cand, n_cand - no_ref, len(insufficient), comparable))
    print("NOTE: the reference snapshot is the read at +%d s. It is not proof that a candle is final." % ref_o)
    print("comparable candles with a read differing from the reference: %d (close itself differed: %d)" % (len(changed), close_changed))
    print("comparable candles with no change observed up to +%d s: %d" % (ref_o, comparable - len(changed)))
    print("STILL_CHANGING_AT_REFERENCE (read at +%d s differs from +%d s): %d %s" % (near_o, ref_o, len(still_changing), still_changing))
    if changed:
        print("last differing read, s after close: median %.1f, p90 %.1f, max %.1f" % (pct(changed, 50), pct(changed, 90), max(changed)))
        for t in (10, 30, 60, 120, 300):
            print("  candles with a differing read at >= %d s: %d" % (t, sum(1 for x in changed if x >= t)))
    print("\ntwo-read rule (both valid, after the close, later >= %g s, gap >= %g s; reference and +%d s reads not used):" % (settle, gap, near_o))
    print("  accepted pairs %d (in %d candles); accepted but differing from the reference %d pairs, in %d unique candles" % (
        pairs, len(cand_accept), pairs_false, len(cand_false)))
    print("\ndetail:")
    for d in details:
        print("  " + d)

    print("\nFINALITY: NOT PROVEN by R0. No change after +%d s is visible to it; %d candle(s) still changing at the reference." % (ref_o, len(still_changing)))
    state = "FAILED" if failed else ("INCOMPLETE" if problems else "PASS")
    print("\nINTEGRITY: %s" % state)
    for x in failed + problems:
        print("  - " + x)
    if state == "PASS":
        print("  (PASS = complete, usable data for this run; not a statement that candles are final)")
    return {"PASS": 0, "INCOMPLETE": 1, "FAILED": 2}[state]


def main(argv=None):
    global BASE
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="mode", required=True)
    pr = sub.add_parser("run")
    pr.add_argument("--out", required=True)
    pr.add_argument("--hours", type=float, default=48)
    pr.add_argument("--offsets", default="")                                 # testing only (scaled schedule)
    pr.add_argument("--rule-settle", type=float, default=RULE_MIN_SETTLE_S)  # testing only; fixed in the manifest
    pr.add_argument("--rule-gap", type=float, default=RULE_GAP_S)            # testing only; fixed in the manifest
    pr.add_argument("--base", default="")                                    # testing only (mock server)
    pa = sub.add_parser("analyze")  # no method parameters: everything comes from the manifest
    pa.add_argument("--out", required=True)
    a = p.parse_args(argv)
    if getattr(a, "base", ""):
        BASE = a.base  # module-level name used by Probe.http and written to the manifest
    if a.mode == "run":
        run(a)
    else:
        sys.exit(analyze(a))


if __name__ == "__main__":
    main()
