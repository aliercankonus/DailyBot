# R2b / R3 / R4 closing report: final-candle rule (branch `claude/final-candle-confirm`)

Date: 2026-12-08. Scope: research and tests on the branch only (owner approval, 2026-12-08). Not merged, not deployed, no VPS change, real money closed.
Data: Binance public archive (data.binance.vision), BTCUSDT and ETHUSDT 2020-01 to 2026-11. The 4h and 1h candles are complete; the 1m data is the first 3 minutes of every hour. OOS starts 2025-01-01.
Scripts: `research/final_candle/` (fetch.py, common.mts, r2b.mts, r3.mts, r3full.mts, r4.mts). Raw results: `research/final_candle/results/*.json`.
Engines: A = trendlvfcd+timestop+befee (4h), GC = gcross1h+be2 (1h), TS = tsmom4h (4h).

## 1. R2b: real decisions under provisional data

Method:
- Each baseline trade (A 408, GC 570, TS 267: all of them, no sampling) runs through the real live `Engine` with the final-candle rule, from the signal candle to exit+1.
- Each trade runs three times on the same clock:
  - Reference: all reads are final.
  - N−: the first read after each close (+1 s) is provisional, with the close 0.1% lower and the trade count changed.
  - N+: the same with the close 0.1% higher.
- Reads happen at +1 s, +61 s and +121 s. 0.1% is about the largest close revision R0 observed.
- A trade passes when N− and N+ produce exactly the reference's orders, stop prices, exits, signal rows and positions.

| | A | GC | TS |
|---|---|---|---|
| Closes processed | 5,905 | 71,498 | 10,769 |
| Reference actions: entry / strategy exit / stop order / exchange stop | 367 / 62 / 2,775 / 297 | 591 / 152 / 810 / 408 | 270 / 249 / 270 / 18 |
| Injected runs compared | 816 | 1,140 | 534 |
| **Injected run ≠ reference** | **0** | **0** | **0** |
| Same actions, only the close-order time id differs | 124 | 304 | 498 |
| Old rule (decide on first read) would decide differently | 73 / 11,810 (0.62%) | 74 / 142,996 (0.05%) | 91 / 21,538 (0.42%) |

What this covers:
- A: breakouts, time stops, BE and trailing moves.
- GC: EMA-cross entries and exits.
- TS: trend flips.
- Result: no case where the rule decided wrongly or early on a provisional value.

The only difference is the time-based client id of the strategy-exit close order (`X<now>`):
- It is the same order, with the same side and quantity, and reduce-only.
- The decision simply came one read (60 s) later; this is the rule's intended delay.
- The comparison normalises this id and counts these cases separately (second-to-last row).

The old rule would have decided differently on 238 closes. Those decisions are what the new rule prevents.

## 2. R3: ±0.04% close fragility (threshold fixed in advance)

**a) Single-candle perturbation.**
- Method: only the decision candle's close is moved by ±0.04%, using the baseline position state.

| Full period (OOS) | A | GC | TS |
|---|---|---|---|
| Signal change / flat candle | 0.18% (0.16%) | 0.08% (0.09%) | 0.08% (0.11%) |
| Signal change / signal | 4.2% (4.1%) | 3.2% (1.9%) | 2.6% (5.5%) |
| New / lost signal | 25 / 17 | 20 / 18 | 8 / 7 |
| Long↔short direction flip | 0 | 0 | 0 |
| Exit added / lost | 4 / 6 (of 5,492 in-position candles) | 5 / 9 (of 70,964) | 22 / 13 (of 10,455) |
| Stop or trailing level change | 0 / 2,640 updates | 0 / 217 | — (no stop updates) |

The stop count of 0 is real, not an error: A's trailing stop and GC's BE use the candle high/low and an ATR built from earlier closes, so the last close does not move them.

**b) Every close shifted (harsher than live).**
- Method: in `r3full.mts`, every historical close stays shifted for all later decisions. Live, only the latest close of a single read can be wrong.

| | Trades: base → +/−/mixed | PF full: base → +/−/mixed | PF OOS: base → +/−/mixed |
|---|---|---|---|
| A | 408 → 414 / 405 / 415 | 1.75 → 1.68 / 1.77 / 1.66 | 1.54 → 1.49 / 1.59 / 1.48 |
| GC | 570 → 568 / 568 / 569 | **1.48 → 1.33** / 1.50 / **1.34** | 1.54 → 1.49 / 1.61 / 1.50 |
| TS | 267 → 267 / 268 / 265 | 1.90 → 1.90 / 1.89 / 1.92 | 1.58 → 1.58 / 1.55 / 1.60 |

Fragility notes:
- GC's full-period result is the most sensitive (PF falls by 0.15). A few large trades depend on a 0.04% difference.
- A is moderately sensitive; TS is robust.
- This finding is about strategy robustness and is reported as is. Thresholds were not changed.

## 3. R4: delay cost (Baseline = next open, D1 = +60 s, D2 = +120 s)

Method:
- The unchanged backtester runs on candles whose open is replaced by the 1m open at +60 s or +120 s, so entries and signal exits fill at the delayed price.
- Commission, slippage, funding, sizing and leverage are identical in all scenarios.
- 1m data: 0 missing; 7 out-of-range values clamped, out of 359,424.

**OOS (2025-01-01 →)**

| | Trades | Win | PF | Expectancy R | Sharpe | Max DD |
|---|---|---|---|---|---|---|
| A base | 122 | 41.0% | 1.54 | 0.313 | 0.57 | 14.3% |
| A D1 | 124 | 37.9% | 1.39 | 0.240 (−23%) | 0.46 | 14.0% |
| A D2 | 123 | 39.8% | 1.42 | 0.253 (−19%) | 0.48 | 14.0% |
| GC base | 164 | 30.5% | 1.54 | 0.434 | 0.50 | 21.9% |
| GC D1 | 164 | 29.3% | 1.46 | 0.395 (−9%) | 0.45 | 21.7% |
| GC D2 | 163 | 30.1% | 1.51 | 0.421 (−3%) | 0.48 | 21.7% |
| TS base | 73 | 30.1% | 1.58 | 0.221 | 0.38 | 10.2% |
| TS D1 | 73 | 30.1% | 1.53 | 0.206 (−7%) | 0.36 | 10.6% |
| TS D2 | 73 | 28.8% | 1.54 | 0.208 (−6%) | 0.36 | 10.5% |

**Full period (2020 →)**

| | Trades | PF | Expectancy R | Sharpe | Max DD |
|---|---|---|---|---|---|
| A base / D1 / D2 | 408 / 412 / 409 | 1.75 / 1.63 / 1.66 | 0.392 / 0.341 / 0.352 | 1.41 / 1.28 / 1.31 | 14.3 / 14.0 / 14.0% |
| GC base / D1 / D2 | 570 / 567 / 566 | 1.48 / 1.43 / 1.45 | 0.406 / 0.385 / 0.393 | 0.93 / 0.88 / 0.90 | 31.2 / 31.7 / 26.8% |
| TS base / D1 / D2 | 267 / 267 / 267 | 1.90 / 1.85 / 1.85 | 0.358 / 0.342 / 0.341 | 1.00 / 0.96 / 0.97 | 15.7 / 16.0 / 15.7% |

**Slippage.** Adverse price versus the baseline fill, on matched trades (same entry candle).

| | Entry bps avg (median) D1 / D2 | Signal-exit bps D1 / D2 | Direct R per trade D1 / D2 | Unmatched entries D1 / D2 |
|---|---|---|---|---|
| A | 3.95 (3.07) / 2.35 (2.59) | 0.41 / 2.77 | −0.034 / −0.038 | 6 / 4 |
| GC | 2.03 (1.09) / 3.25 (1.47) | 0.31 / −2.20 | −0.020 / −0.026 | 1 / 5 |
| TS | 3.57 (2.74) / 2.90 (1.39) | 2.67 / 1.24 | −0.017 / −0.017 | 0 / 0 |

**Stop moves.** A new stop is placed only after confirmation. Meanwhile the old stop is still active, and in some cases the new level is crossed inside that window:
- A: 15 of 2,640 updates (0.6%), in both D1 and D2.
- GC: 0 of 217.
- TS: no stop updates.

**Interpretation, per engine:**
- **A has the largest cost.** OOS expectancy is 19–23% lower and PF falls from 1.54 to 1.39–1.42, while the edge stays positive.
  - Direct slippage explains only about 0.03–0.04 R per trade. The rest comes from path effects: the BE level follows the fill price, a delayed fill can skip an entry beyond the stop, and stop gaps change.
  - The cost does not grow with delay (D1 is worse than D2), so part of it is noise.
  - This is a serious enough loss that it must be watched live, but not one that requires shutting A down.
- **GC:** OOS −3 to −9%. Moderate.
- **TS:** −6 to −7%. Small and consistent.
- In all three engines the signal candles are the same. The final-candle rule is NOT relaxed.
- Live, the delay is not truly 0 even today: the engine decides at about +1–3 s. The real extra cost is therefore close to (+60 s − today's delay). The 15-minute cap on reductions is unchanged.

## 4. OOS comparison (summary)

| OOS expectancy R | Baseline | +60 s | +120 s | R3 all closes ±0.04% (+/−/mixed) |
|---|---|---|---|---|
| A | 0.313 | 0.240 | 0.253 | 0.302 / 0.336 / 0.294 |
| GC | 0.434 | 0.395 | 0.421 | 0.404 / 0.478 / 0.420 |
| TS | 0.221 | 0.206 | 0.208 | 0.224 / 0.208 / 0.228 |

## 5. Audit records: measured failures

- The audit stays fail-open: a failed write never blocks a decision.
- New: `bot_state` key `candleAuditStats:<symbol>:<interval>` holds `{attempts, failures, lastFailureAt}`, cumulative per symbol.
  - Failure rate = failures / attempts.
  - Read with SELECT only: `SELECT key, value FROM bot_state WHERE key LIKE 'candleAuditStats:%'`.
- Each failure is also:
  - written to stderr (the container log), even if the event write fails as well;
  - recorded as the CANDLE_AUDIT_FAILED event.
- If the counter write itself fails, the increments are kept in memory and added on the next successful write. Only a process exit before that point can lose them, and the stderr line remains in that case.
- Tests: counting, keeping counts across a write failure, continuing after a restart, and the stderr log. Mutation checks: removing the failure increment fails 2 tests; dropping in-memory retention fails 1 test.
- Live rate: unknown until deployed. This is research on the branch.

## 6. Security review

- Original implementation (a33b443): no critical or major finding. Minor findings fixed in 841280d and e4fd20e.
- Audit counters (this phase), security reviewer: no critical, major or minor finding.
  - New code cannot throw out of the tick and cannot delay stops, protectOrClose or emergency reduction: it runs after reconcile/serviceObligation, and all its I/O is caught.
  - A forged counter is validated and reset, never trusted, and cannot crash anything.
  - No double counting (absolute writes). No secrets in logs. Memory is bounded (one entry per symbol).
  - Nits:
    1. The counter key has no engine name, so two engines on one DB would overwrite each other. The design is already documented as one engine per DB, the same as the `candleConfirm` key.
    2. A corrupt counter restarts from 0, with a warning.
    3. A repeated empty stderr line while the DB is down: fixed.

## 7. Known gaps (open)

- **R0 replay scope remains OPEN.** The 14-candle replay (close + trades) is NOT a full R0 replay. Verifying all 116 changed candles across all 9 fields needs read-only access to raw.jsonl, which was not possible without a VPS change.
- **R0 status unchanged:** INCOMPLETE / FINALITY NOT PROVEN. The 30/15 rule is an input-readiness rule based on observation, not proof of finality.
- **R2b provisional model:** a single first read (+1 s), with the close at ±0.1% and the trade count changed. R0 also showed multiple changes within 3–6 s; the engine lifecycle tests (A→B→A, all 9 fields) cover those, but not on the full trade set.
- **Engine vs backtester divergence (D):** in R2b, the reference engine made 367 entries against A's 408 backtest trades. For GC (591 vs 570) and TS (270 vs 267) the windows overlap. A's shortfall comes from engine-side sizing and leverage (maxLeverage 3 in the R2b config) and window starts; it is not explained further. R2b compares the engine with itself, so its result is unaffected.
- **R4 limitations:**
  - A stop that gaps at the candle open is priced at the delayed open.
  - The first 60–120 s of intrabar path is not modelled beyond the stop-move count.
  - 1m data covers only the first 3 minutes of each hour (enough for this test).
- Live delay and rate of the audit counters: no live data, since nothing is deployed.
- The r0-probe project (exited) is still on the VPS. Removing it needs a separate approval.

## 8. Merge recommendation (recommendation only; owner decides)

**Recommendation: merge to `main` is technically acceptable.**

Rationale:
1. R2b showed 0 wrong or early decisions in 2,490 injected runs on real action candles; the old rule would have diverged on 238 closes.
2. Position safety is not weakened: stops, protectOrClose and emergency reduction never wait (tests include a 15-minute time-stop delay).
3. Audit failures are now counted and never silent.
4. All tests pass (632 + Postgres) and typecheck is clean.

Conditions and caveats:
- Merge is not deploy. Deploy needs separate approval.
- A pays the highest delay cost (OOS expectancy −19 to −23%). If deployed, A's live expectancy and slippage should be compared against the D1/D2 rows here, and a per-engine decision taken if it falls below them. The rule is not relaxed for A.
- GC's full-period result is fragile to small close differences (R3b). This is a strategy robustness issue that exists independently of this change.
- The R0 replay scope stays open (section 7).
