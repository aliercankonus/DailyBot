# GC signal check and final-candle plan (2026-12-05/06)

Research and planning only: no engine, strategy, gate, config or schema change.

| File | Content |
|---|---|
| PHASE0_REPORT.md | engine-st (GC paper) inventory: 0 trades, decisions, settings caveats |
| PLAN_SIGNALS_AND_FORWARD_LEXACT.md | plan for the decision check and forward L-exact monitoring |
| SIGNAL_CHECK_RESULT.md | 742 GC decisions: 722 MATCH, 20 PROVISIONAL_CLOSE, 0 unexplained; created_at timing (section 5) |
| SHADOW_GC_DESIGN.md, SHADOW_L_VALIDATION_PLAN.md | shadow design (L, M0, M2, M3) with the FINAL_CLOSE / PROVISIONAL_CLOSE rules |
| R0_VPS_RUNBOOK.md | 48 h R0 VPS run procedure (v9.1 accepted; running needs separate approval) |
| FINAL_CANDLE_FIX_PLAN.md | plan for the engine to decide on final candles only (revisions 1–12); R0 measurement design and the owner's code reviews |
| scripts/r0/r0_probe.py | R0 v9.1 read-only USD-M kline finality probe; **not run on the VPS yet**, needs owner approval. `v9_to_v9.1.diff` = last change; older: `v8_to_v9.diff`, `v7_to_v8.diff`, `v6_to_v7.diff`, `v5_to_v6.diff` |
| scripts/r0test/ | test runner `runtests.sh` (442 assertions, exits 1 on any failure), `test_classify.py` (144 pure unit cases), `fuzz_analyze.py` and `fuzz_run.py` (random-mutation robustness of analyze and of the run parameter checks; long runs in `FUZZ_LONG.txt`), `mock.py` (local fapi imitation), `tamper.py`, `clockjump.py`, `schedjitter.py`; `tests_v9_to_v9.1.diff`, `tests_v8_to_v9.diff`, `tests_v7_to_v8.diff`, `tests_v6_to_v7.diff`, `runtests_v5_to_v6.diff`; `RESULTS.txt` = last run. Run: `cd scripts/r0test && ./runtests.sh > RESULTS.txt; echo $?` |
| scripts/timing.py, recompute.mts, lastclose.mts | analysis scripts used for the check (paths inside refer to the original scratchpad layout) |
| evidence/ | recorded SELECT output (742 rows), recomputed values, created_at timing input and output |

Paths such as `step2/…`, `step3/…`, `sigcheck/…` inside the documents refer to the original working layout; the files are collected here.
Candle archives (data.binance.vision) are public and not stored here.
