# R0 full replay: design, tooling and access request (status: OPEN)

Date: 2026-12-08. Owner: "116 değişen mumun tamamı ve dokuz alanın tamamı test edilmeden R0 replay tamamlanmış sayılmamalı." The current 14-candle replay (`test/candleConfirm.test.ts`, close + trades from the sealed analysis log) is **not** called a full replay anywhere.

## Goal and pass criterion (fixed before the data is seen)

- Input: the sealed R0 run 20261206T195454Z-a0b5205a, raw.jsonl sha256 `a546487023682cccc6e654010ce26ba7ffcd41bdbcd8f47b7667ca95095cd62b`.
- Scope: all 118 comparable candles, of which 116 changed. All nine fingerprint fields: open, high, low, close, volume, quoteVolume, trades, takerBuyVolume, takerBuyQuoteVolume.
- The 2 candles without a valid +600 s reference (BTC/ETH 1h 12-08 06:00) are listed as NOT COMPARABLE, never PASS.
- **PASS** = 0 candles where the engine's real `confirmStep` (30 s / 15 s) confirms a fingerprint differing from R0's +600 s reference in any of the nine fields, in both modes below.
  - The criterion is not changed after the run.
  - A FAIL is reported as is and the rule is not relaxed.
- The reference is R0's +600 s read. It is not proof of finality, and R0 stays INCOMPLETE / FINALITY NOT PROVEN whatever the replay shows.

## Tooling (ready, on the branch)

1. `research/final_candle/r0_extract.py` reads the run directory read-only.
   - It verifies the raw sha256 first (`--expect-raw-sha`).
   - It extracts every VALID kline observation using R0's own code: it imports `r0_probe.py`'s record schema, kline body check, server-time interval, time class and clock-step test, and mirrors `analyze()`'s selection loop.
   - Each observation is kept with its server-time interval [lo, hi] and all ten kline fields.
   - **Self-check:** the extraction must reproduce the sealed R0 numbers exactly (`--expect "comparable=118,changed=116,close_changed=110,pairs=99565,pairs_false=0"`). Otherwise it writes nothing and exits 2.
2. `research/final_candle/r0replay.mts` drives the engine's real `confirmStep` in two modes.
   - **Mode A, R0 reads:** every candle's VALID reads in offset order, each at its real server-time interval. The reference (+600 s) and near-reference (+300 s) reads are excluded, as in R0's own two-read test.
   - **Mode B, engine cadence:** a read every 60 s at each phase 0..59 s after the close. The content of a read at t is the newest R0 observation with mid ≤ t.
   - Outputs per candle and per field:
     - which fields ever changed;
     - confirmed or never confirmed;
     - confirmed-but-wrong, by field;
     - revisions after a confirmation;
     - confirmation delay distribution;
     - decimal strings that differ but are numerically equal (the engine compares numbers).
   - Exit code 0 means PASS, 1 means FAIL.

**Self-tests on mock runs** (`r0_probe.py run` against `scripts/r0test/mock.py`; real R0 file format; scaled schedule; `--time-scale 7.5` maps the scaled 4 s / 2 s rule onto 30 s / 15 s, and the output is marked TEST):

| Mock | R0 analyze | Extraction self-check | Replay |
|---|---|---|---|
| `ok` (change ends at +2 s) | 2 changed, 10 pairs, 0 false | reproduced exactly | PASS (mode A 2/2 confirmed, 0 wrong; mode B 60 confirmed, 0 wrong), exit 0 |
| `plateau` (stable 0–5 s, then changes) | 2 changed, 4 pairs, 4 false | reproduced exactly; a wrong expectation (`pairs_false=0`) is refused with exit 2 | **FAIL detected**: mode A 2 confirmed-wrong (close, trades), 2 revised after confirm, exit 1 |

**Known limitations.**
- Mode B cannot see versions between R0's read slots: 1 s steps to +60 s, then +120 s.
- Mode A tests the rule at R0's read times, not at every possible time.

## Access to raw.jsonl: OWNER APPROVAL NEEDED

The file is only on the VPS, in the exited r0-probe project's volume. The session has no VPS file-read operation. Opening a container is forbidden ("VPS üzerinde konteyner açmayın"), and no VPS action is taken.

Options:

1. **Recommended: the owner copies the run directory themselves** (manifest.json, raw.jsonl, exchangeinfo-raw.json, COMPLETED; read-only copy, e.g. scp or the hPanel file manager) and uploads it to this session.
   - I verify the sha256 against the sealed value before use.
   - The file is not committed to git; it stays in the session scratchpad, and only the report is committed.
   - No VPS change.
2. A Hostinger read-only file operation: none exists in the available tools.
3. Starting a container or a one-off command to print the file: **not proposed** (owner forbade it).

Command once the file is here:
```
python3 -I research/final_candle/r0_extract.py --dir RUN_DIR --out r0obs.json \
  --expect-raw-sha a546487023682cccc6e654010ce26ba7ffcd41bdbcd8f47b7667ca95095cd62b \
  --expect "comparable=118,changed=116,close_changed=110,pairs=99565,pairs_false=0"
npx tsx research/final_candle/r0replay.mts --in r0obs.json --out R0_FULL_REPLAY_RESULT.json
```

Until this has run and passed, the R0 replay scope is **OPEN**.
