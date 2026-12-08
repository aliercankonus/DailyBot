# R0 full replay: design, tooling and result (status: DONE, REPLAY PASS, 2026-12-08)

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

Commands once the files are here. **Step 1 runs alone first. After step 1, stop and report; step 2 runs only after the owner evaluates the INTEGRITY: PASS result and approves the replay separately (owner 2026-12-08).**
```
# step 1: integrity only (nothing extracted or written)
python3 -I research/final_candle/r0_extract.py --dir RUN_DIR --out r0obs.json --verify-only \
  --expect-raw-sha a546487023682cccc6e654010ce26ba7ffcd41bdbcd8f47b7667ca95095cd62b \
  --expect-manifest-sha dad198de07b2056b6e52f777ded066689881c7fd2df95aeeb9342a242ff8d7ec
# step 2: extraction (re-verifies) + replay
python3 -I research/final_candle/r0_extract.py --dir RUN_DIR --out r0obs.json \
  --expect-raw-sha a546487023682cccc6e654010ce26ba7ffcd41bdbcd8f47b7667ca95095cd62b \
  --expect-manifest-sha dad198de07b2056b6e52f777ded066689881c7fd2df95aeeb9342a242ff8d7ec \
  --expect "comparable=118,changed=116,close_changed=110,pairs=99565,pairs_false=0"
npx tsx research/final_candle/r0replay.mts --in r0obs.json --out R0_FULL_REPLAY_RESULT.json
```

Until this has run and passed, the R0 replay scope is **OPEN**.

## Owner decision and conditions (2026-12-08)

- The owner copies the four files from the VPS and uploads them here; no VPS action by agents. Merge waits for the R0 full replay.
- Conditions:
  1. No replay before the SHA256 values are verified: raw.jsonl and manifest.json against the independently recorded values, and the seal inside COMPLETED.
  2. Manifest and completion marker verified: run_id, request count = raw.jsonl lines, exchangeinfo sha in the manifest, no STOPPED.
  3. All 116 changed candles examined.
  4. All nine fields compared.
  5. The real `confirmStep` is used.
  6. A single wrong confirmation makes the result FAIL.
  7. The original R0 files are not changed.
  8. Raw data is not added to git.
- How the tooling enforces these:
  - (1)(2): `verify_run()` in r0_extract.py, with both hashes required arguments; a failure stops with exit 2 before parsing.
  - (3)(4)(5)(6): r0replay.mts. The verdict is FAIL on any wrong confirmation, with exit 1.
  - (7): the files are only read, the output may not be inside the run directory, and the sha256 of every file is re-checked after the extraction.
  - (8): the files stay in the session scratchpad, and `.gitignore` excludes `raw.jsonl`.
- Rejection tests on mock runs (exit 2, nothing written): wrong raw sha; an output path inside the run directory; a raw.jsonl with an extra line (seal and count mismatch); a STOPPED marker present.
- Decision order after the replay:
  1. R0 full replay PASS.
  2. Final security review and test check.
  3. Separate merge approval.
  4. GC paper deploy.
  5. TS paper deploy.
  6. A paper deploy.
  7. Live delay cost evaluated on real data.
- **A PASS does not mean FINALITY is proven and is not a real-money approval.**
- Reporting (owner 2026-12-08): three separate results, never mixed. The replay output prints them separately.
  - **INTEGRITY:** PASS / FAIL. The uploaded files are checked against the sealed hashes, the COMPLETED seal and the counts.
  - **REPLAY:** PASS / FAIL. Any wrong confirmation in any of the nine fields means FAIL.
  - **FINALITY:** NOT PROVEN, always.
  - R0's own analysis status stays INCOMPLETE (2 candles without a reference) and is reported next to these three, not merged into them. **It is never changed to PASS under any condition.** The INTEGRITY line above concerns only the uploaded copy matching the seals.


## Result (2026-12-08 22:2x UTC; owner-approved run)

| Check | Result |
|---|---|
| **INTEGRITY** (copy vs sealed hashes) | **PASS**: raw a5464870…cd62b, manifest dad198de…8d7ec, COMPLETED seal and 10,754 requests match, exchangeinfo sha matches, no STOPPED. Hashes re-verified after the replay: unchanged. |
| **REPLAY** | **PASS**: 0 wrong confirmations in any of the nine fields. |
| **FINALITY** | **NOT PROVEN** |
| R0 original integrity | **INCOMPLETE** (unchanged; BTC/ETH 1h 2026-12-08 06:00 have no valid +600 s reference and are not comparable) |

- The extraction reproduced the sealed R0 numbers exactly: 118 comparable candles, 116 changed, 110 with a changed close, 99,565 pairs, 0 false.
- Fields that changed before the reference, in how many candles:
  - volume, quoteVolume, trades, takerBuyVolume and takerBuyQuoteVolume: 116 each;
  - close: 110;
  - low: 2.
- No decimal string differed while the numbers were equal.
- **Mode A** (R0 reads at their real server-time intervals): 118/118 confirmed; 0 confirmed wrong; 0 revisions after a confirmation. Confirmation delay: median 30.13 s, p90 30.13 s, max 31.70 s.
- **Mode B** (engine cadence, every 60 s, phases 0..59 s): 7,080 runs, 7,080 confirmed, 0 confirmed wrong, 0 revisions after a confirmation. Confirmation delay: median 94 s, p90 118 s, max 128 s.
- **Discrimination check** (not part of the criterion): on the same data, deciding on the first read would have accepted a value differing from the reference in **114 of 118** candles.
- Result file: `research/final_candle/results/R0_FULL_REPLAY_RESULT.json` (per-candle outcomes, no raw data). Raw files stay outside git.

**Meaning:** the final-candle mechanism's behaviour is verified on the R0 sample. This is **not** proof of finality, because nothing after +600 s is visible. It is **not** a merge or deploy approval; those are separate owner decisions.
