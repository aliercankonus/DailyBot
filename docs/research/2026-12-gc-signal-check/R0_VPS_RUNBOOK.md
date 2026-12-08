# R0 48 h VPS run — runbook (NOT APPROVED TO RUN)

Status: v9.1 code review accepted by the owner (2026-12-06). This file is a procedure only.
Running it needs a separate explicit approval from the owner. R0 does not prove finality: the result is
always "FINALITY: NOT PROVEN by R0".

Scope: public Binance USD-M read endpoints only (/fapi/v1/time, /klines, /exchangeInfo). Writes only into its
own output directory. Engines, database, containers and the order system are not touched.

## Steps (on the VPS host; this cloud session gets HTTP 451 from fapi.binance.com)

1. Verify the script before running:
   `sha256sum r0_probe.py` must print
   `8900b26b14efa3cbea279279ca4b946d80813774eea372a9605a18915015885a` (v9.1, commit 9e91f7d). Stop if not.
2. Start, WITHOUT `--base`:
   `python3 -I r0_probe.py run --out r0-run-<date> --hours 48`
3. At start: copy the manifest SHA256 printed on stderr to an independent place (outside the VPS).
4. When the run ends: copy the `manifest_sha256` and `raw_sha256` from the COMPLETED line to the same place.
   The manifest value must equal the start value.
5. Analyse separately:
   `python3 -I r0_probe.py analyze --out r0-run-<date>`
   Expected: `METHOD: PRODUCTION` and `INTEGRITY: PASS`. Anything else: report, do not reinterpret.
6. Evaluate together: VALID share, candles that changed after the close, reference snapshot, behaviour of the
   30/15 s two-read rule.

## Timing

`--hours 48` is the planning horizon (hourly closes inside 48 h). The last close is still read up to +600 s,
so the process can run about 48 h 10 min; it is not exactly 48 h.

## Limits

- METHOD: PRODUCTION is read from the manifest. Someone who rewrites the manifest and its seal together can
  fake it, so the independently recorded hashes (steps 3–4) are the real check.
- Exit codes: analyze 0 PASS / 1 INCOMPLETE / 2 FAILED; run exits 3 on Stop.
