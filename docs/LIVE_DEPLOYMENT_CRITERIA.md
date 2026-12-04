# Live deployment criteria (v1 draft, revision 3, 2026-12-04, awaiting owner approval)

This is a decision framework only. It changes no strategy parameter, weight, stop, risk limit or live setting.
Nothing goes to real money because of this file; real-money mode stays off until the owner decides.
Revision 2 applied the owner's review of revision 1; revision 3 applies the owner's rejection of the 25% gap loss and adds the proposed portfolio notional cap (section 9). See section 8, Decision history.

## 0. Principles

1. **Backtest alone never approves live.** Evidence ranks: forward (untouched, recorded live on testnet/paper) > out-of-sample (OOS) > in-sample (IS). Each stage is necessary, none is sufficient alone.
2. **The decision unit is engine × coin** (A-BTC, A-ETH, GC-BTC, GC-ETH, TS-BTC, TS-ETH). One coin passing never carries the other coin; one engine passing never carries another engine.
3. **No metric decides alone.** Every performance stage checks trades, PF, expectancy (mean R), Sharpe and drawdown together; all must pass. Confidence intervals are reported next to every PF and expectancy (section 6).
4. **Small samples decide nothing.** A forward sample under its minimum is `INSUFFICIENT_DATA`, never PASS. 30-50 trades are not enough to approve anything, and 100 trades is a minimum, not proof (section 6 shows how wide the intervals still are at 100).
5. **No threshold optimisation on results.** Thresholds are fixed in this file before the first official evaluation. They change only by an owner decision with a written reason, recorded in section 8 with a new version, and never in the same review in which the change would flip a verdict.
6. **Portfolio optimisation never overrides strategy quality.** An engine that fails its own gate is not admitted because it improves the portfolio.
7. **The three engines are one trend bet.** Portfolio analysis 2026-12-04:
   - on days both hold positions, daily correlation is 0.64-0.86;
   - while A holds a position, GC holds the same coin and side 72% of the time.

   Portfolio risk is measured as one bet. The 2% total open-risk cap stays the upper bound.
8. **No automatic reallocation.** A failed, paused or terminated engine's capital stays unused until the owner decides; other engines' risk limits never rise because one engine stopped.
9. **Honesty note on bias.** These thresholds were written after the 2025-26 results were known (BTC weak for A, ETH strong). To limit that bias:
   - backtest stages reuse the project's pre-existing acceptance gate (`ACCEPTANCE` in `src/backtest/metrics.ts`, set 2026-11-17, before any of this work);
   - drawdown limits reuse the live gates in `src/config.ts`;
   - the other thresholds are generic round values applied identically to every engine and coin.

   The 2025-26 OOS window was also used in earlier filter rounds, so it is not a clean holdout: OOS is necessary, not sufficient.

## 1. Definitions

- **Trade R**: net PnL (after fees, slippage, funding) ÷ initial risk (entry-to-initial-stop distance × quantity).
- **Expectancy E**: mean R. **SE**: standard deviation of R ÷ √n. **PF**: sum of winning R ÷ |sum of losing R|. In section 6, PF is computed on R; the backtest CLI prints PF on USDT, so the numbers differ slightly.
- **95% CI**: bootstrap percentile interval, 10,000 resamples of the trade list, fixed seed, reported for E and PF.
- **Sharpe**: annualised, from daily equity returns of the engine's own account (√365).
- **Max DD**: peak-to-trough of the engine's equity, in % and in R (cumulative R curve).
- **IS**: backtest before 2025-01-01. **OOS**: 2025-01-01 to 2026-10-31 (fixed window; it does not grow).
- **Forward sample**: trades entered on testnet (A) or paper (GC, TS) after the current preset went live, with the preset unchanged:
  - A since 2026-11-22 (trendlvfcd+timestop+befee); GC and TS since 2026-11-19.
  - Any preset or parameter change restarts that engine's forward count from zero.
- **Criterion status**:
  - `PASS`: every threshold holds on the stated data.
  - `FAIL`: any threshold fails. For backtest stages a sample under the minimum is FAIL, because the window is fixed and cannot grow.
  - `INSUFFICIENT_DATA`: the forward sample is under its minimum, or an operational check has not happened yet. Metrics may be shown, but they decide nothing.
- **Unit state** (section 4): `ACTIVE`, `WARNING`, `PAUSE`, `TERMINATE`.

## 2. Stages

| Stage | What | Where | Gate |
|---|---|---|---|
| S1 | Backtest, in-sample | repo backtester | C1 |
| S2 | Out-of-sample, fixed window | repo backtester | C2, C3, C4 |
| S3 | Execution validation on the real exchange API | Binance testnet (demo) | C15, C16, C18 |
| S4 | Forward performance | testnet (A) or paper (GC, TS) | C5 to C11 |
| S5 | Limited live | real account, 25% of planned capital, same % risk per trade | everything above + C12 to C14, C17, C19, C20, C21 |
| S6 | Full live | planned capital | S5 completed with every unit ACTIVE or WARNING, never PAUSE |

S5 lasts at least 3 months **and** at least 30 live trades across all units, whichever is later. S5→S6 is a separate owner decision.

## 3. Criteria

Every criterion is evaluated per engine; criteria marked *per coin* are also evaluated per coin.

### Performance

**C1. In-sample backtest (pre-existing gate)**
- Threshold: trades ≥ 100, PF ≥ 1.3, E ≥ 0.30R, max DD ≤ 20%, at the engine's tested risk (1% per trade, max 3 open).
- Why: the project's acceptance gate since 2026-11-17, fixed before these results.
- Measure: `npm run backtest -- --strategy <preset> --symbols BTCUSDT,ETHUSDT --split 2025-01-01`, IS block.
- On FAIL: the engine is not eligible. It may only return as a new, pre-registered variant that restarts at S1. A portfolio contribution is not an exemption (principle 6).

**C2. Out-of-sample backtest (pre-existing gate + yearly consistency)**
- Threshold: the same as C1 on the OOS window, plus PF > 1.0 in every OOS calendar year.
- Why: the edge must survive data not used for the original design. The yearly check guards against one lucky period.
- Measure: same command, OOS block and "out-of-sample by year".
- On FAIL: not eligible for S5. Forward observation (S4) may continue for information.

**C3. Out-of-sample risk-adjusted return**
- Threshold: OOS Sharpe ≥ 0.5.
- Why: guards against a PF reached through a few huge trades on a volatile curve. 0.5 is a generic floor, not tuned.
- Measure: daily equity of the engine's own OOS run.
- On FAIL: as C2.

**C4. Out-of-sample per coin (*per coin*)**
- Threshold: n ≥ 30, PF ≥ 1.2, E ≥ 0.10R.
- Why: a coin must stand on its own. The bar is lower than C2 because per-coin samples are about half as large. It works as a disqualifier: passing it approves nothing by itself.
- Measure: the backtest with `--symbols <COIN>` only.
- On FAIL: the unit is **barred** from S5. More forward trades alone never lift the bar. It is lifted only when **both** hold:
  1. the coin has ≥ 100 forward trades and passes C8; **and**
  2. there is **independent evidence** explaining the OOS failure:
     - a written diagnosis, recorded in section 8 **before** the forward sample is evaluated, that names a cause of the OOS failure and a measurable prediction (for example "the share of trades stopped at the full initial stop returns to ≤ its IS level");
     - that prediction is then confirmed on forward data only, never on IS/OOS data;
     - the owner accepts the diagnosis.

  Without this, the unit stays on testnet/paper whatever its forward result.

**C5. Forward sample size**
- Threshold: ≥ 100 forward trades per engine.
- Why: with a typical R spread (σ ≈ 1.5R) an edge of 0.3R needs about 100 trades to reach t ≈ 2. Below that, luck and edge cannot be told apart.
- Measure: closed trades in the forward sample (daily report, booked net with PnL corrections).
- On below minimum: `INSUFFICIENT_DATA`; keep observing.

**C6. Forward sample size (*per coin*)**
- Threshold: ≥ 50 forward trades per coin (≥ 100 for a coin barred by C4), in addition to C5 for the engine.
- Why: a coin goes live only on its own evidence. 50 alone is too few to approve a coin, which is why C5 must also hold.
- Measure: as C5, split by symbol.
- On below minimum: `INSUFFICIENT_DATA`; that coin stays on testnet/paper even if the other coin is approved.

**C7. Forward performance (engine)**
- Threshold, all four must hold:
  - PF ≥ 1.2;
  - E ≥ 0.10R;
  - E − 1·SE > 0;
  - Sharpe ≥ 0.5.

  The 95% CI of E and PF is reported next to the values.
- Why: positive, not obviously luck, and risk-adjusted. The bar is lower than the backtest because live costs and regime shifts are expected to cut the edge.
- Measure: forward trades, plus daily equity of the engine's testnet/paper account.
- On FAIL: not eligible for S5. Section 4 decides the unit state.

**C8. Forward performance (*per coin*)**
- Threshold: PF ≥ 1.1 and E > 0, once the coin has its C6 minimum; CI reported.
- Why: catches one coin riding on the other.
- Measure: as C7, per symbol.
- On FAIL: that coin is not eligible; the other coin is judged on its own.

**C9. Forward consistent with the backtest**
- Threshold: forward E ≥ (backtest OOS E) − 2·SE_forward.
- Why: detects edge decay. The forward result must not be significantly worse than what the backtest promised.
- Measure: forward E and SE against the C2 OOS expectancy.
- On FAIL: not eligible; the owner reviews whether the market or the execution changed.

### Drawdown

**C10. Forward drawdown**
- Threshold: forward max DD ≤ 1.5 × the full-backtest max DD in R, and below the live MAX_DRAWDOWN gate (15%, `src/config.ts`).
- Backtest max DD at the tested risk: A 10.7R, GC 20.8R, TS 12.4R. Limits: A 16R, GC 31R, TS 19R.
- Why: a deeper drawdown than history allows means the model of the strategy is wrong.
- Measure: cumulative forward R curve; engine equity.
- On FAIL: PAUSE (section 4); not eligible.

**C11. Losing streak**
- Threshold: longest forward losing streak ≤ backtest max streak + 3.
- Backtest max streak: A 7, GC 13, TS 11. Limits: A 10, GC 16, TS 14.
- Why: streaks are expected in trend following (win rate 30-45%), but a run far beyond history is a warning.
- Measure: forward trades in exit order.
- On FAIL: WARNING (section 4) and owner review before any further stage.

### Portfolio

**C12. Total open risk (one trend bet)**
- Threshold: the sum of initial-stop risk of all open positions across A, GC and TS is ≤ 2% of total capital at all times. Counting rules:
  - the initial stop distance is used, never a stop already moved to break-even;
  - positions with a missing or unknown stop count at the distance to the engine's initial-stop rule, or are a C16 failure.
- Why: the engines are one bet, so their risks add up. The 2% cap is the current upper bound and is kept.
- Backtest check (2026-12-04): median 0.50%, p90 1.50%, max 2.00%.
- Measure: daily report (to be shown as one portfolio number; needs owner approval as a report change).
- On FAIL: any breach puts every engine in PAUSE until explained. The cap is not raised.

**C13. No automatic reallocation**
- Threshold: per-engine risk percentages and weights stay at their configured values regardless of other engines' status.
- Why: principle 8.
- Measure: config and deployment review.
- On FAIL: revert to the configured values; owner review.

**C20. Stress scenarios beyond the stop (slippage, gap, execution failure)**
- Why: the 2% cap assumes every stop fills at its price. It does not cover gaps, slippage or a failed stop. Measured at the largest total position size seen in the backtest: 112-121% of total capital in notional, depending on whether each position's notional is taken at its entry equity or at the current equity (leverage across six positions); median initial stop distance 3.35% (p10 1.74%, p90 7.13%). A gap through every stop is the same loss as every stop failing during a move of that size, so S-c/S-d also cover "stops do not work".

| Scenario | Assumption | Loss, % of total capital (backtest worst moment) | Threshold | Status |
|---|---|---|---|---|
| S-a slippage | all open stops fill 0.5% beyond the stop | 2% + 112% × 0.5% ≈ **2.6%** | ≤ 3% (daily loss gate, `DAILY_LOSS_LIMIT`) | PASS |
| S-b failed stop | all stops fail; `protectOrClose` closes at market after a further 3% move | 2% + 112% × 3% ≈ **5.4%** | < 15% (MAX_DRAWDOWN gate) | PASS |
| S-c 10% gap | price gaps 10% through every stop at once | **11.3%** | < 15% (MAX_DRAWDOWN gate) | PASS, margin 3.7 points |
| S-d 25% gap / stops fail in a 25% move | every open position loses 25% (or its stop distance if wider) | **28.2-30.3%** | **≤ 15%** (owner, 2026-12-04) | **FAIL**: owner rejected the 28.2% loss; fixed only by C21 |
| S-e 40% move, stops fail (information) | every open position loses 40% | 48.4% today; 23.7% under the C21 proposal | no threshold | reported only |

- Measure: positions at each moment of the A/GC/TS backtest at the deployed weights. Loss per position = notional × max(gap, stop distance) + 0.1% costs. The live daily report should compute the same scenarios from open positions (report change, owner approval).
- On FAIL: no S5 until the exposure is reduced through a portfolio risk control (C21), not through strategy parameters. A new limit is an owner decision, a new version and a new backtest, never automatic.

**C21. Total notional exposure (portfolio, all engines together)**
- Threshold: the sum of the notional of all open positions of A, GC and TS is ≤ 59% of total capital, enforced as a fixed share per engine (section 9); S-d ≤ 15% of capital.
- Why: the owner limit for a 25% gap is 15% of capital. Each position loses about 25.1% of its notional in that scenario (gap plus costs), so the notional cap is 15 / 25.1 ≈ 59.8%, rounded down to 59%. Simulated: 25% gap loss 14.8%.
- Measure: the daily report sums the open notional of all engines and recomputes S-a to S-e (report change, owner approval); backtest with the cap (section 9).
- On FAIL: no unit goes to S5. A breach in live means PAUSE for every engine until explained.
- Status today: **FAIL**. The control is a design approved by the owner for planning only; it is not implemented, backtested in the repo or deployed.

### Operations (block S5 for every engine)

**C14. Database backup (P0)**
- Threshold: the real VPS data has been backed up off-VPS, decrypted and integrity-checked, restored with all databases into an isolated environment, passed the critical-data checks, verified with an app connection, and the RTO has been measured.
- Why: owner P0 criterion.
- Measure: docs/BACKUP.md procedure; restore test log.
- On not done: `INSUFFICIENT_DATA`; no unit goes to S5.

**C15. Stop and accounting evidence chain**
- Threshold:
  - at least one real exchange stop trigger with the algo stop → actualOrderId → exit fill chain verified;
  - ≥ 20 closed trades labelled CHAIN VERIFIED;
  - daily wallet reconciliation residual 0.00 on every day of the last 30.
- Why: the exchange is the source of truth. Booked PnL must equal exchange money.
- Measure: daily report (trade evidence, WALLET_RECON).
- On FAIL: no S5 until explained and fixed.

**C16. Execution errors**
- Threshold over the last 30 forward days:
  - no unprotected position, STOP_FAILED, or kill-switch trip left unexplained;
  - failed entry/close orders < 2% of orders.
- Why: a strategy edge is worthless if orders fail.
- Measure: events table (daily report).
- On FAIL: no S5. A kill switch or an unprotected position is also a PAUSE trigger (section 4).

**C17. Data quality**
- Threshold over the last 30 days:
  - every closed candle has a decision row ("none missing");
  - no stale-candle or missing-funding decision;
  - P3/market data with no missing candles.
- Why: decisions on gaps are not the tested strategy.
- Measure: daily report decision-log coverage.
- On FAIL: no S5 until 30 clean days.

**C18. Testnet execution for paper engines**
- Threshold: GC and TS have each completed ≥ 10 round trips on the Binance testnet with the evidence chain verified.
- Why: paper fills never touch the real order API (precision, minimum notional, algo stops, fills without a price).
- Measure: as C15.
- On not done: `INSUFFICIENT_DATA`. Moving GC/TS to testnet is a separate owner decision.

**C19. Exchange minimums at limited capital**
- Threshold: at S5 capital, each engine's typical position (risk ÷ stop distance) is above the exchange minimum notional and minimum quantity for both coins.
- Why: at 25% of 2,000 EUR, a 1% slice of a 0.25-weight engine is about 1.4 USDT of risk. Orders may be rejected (SIZING_REJECTED).
- Measure: sizing check (`src/risk/sizing.ts`) with live filters at the S5 capital.
- On FAIL: that unit waits for S6 capital or an owner decision. Risk percentages are never raised to fit.

## 4. Unit states: WARNING, PAUSE, TERMINATE

The daily report evaluates every unit (engine × coin) and every engine. A state changes only at a daily evaluation, and every change is written to handoff.md and PROGRESS.md. Temporary deterioration (WARNING, PAUSE) is kept apart from structural failure (TERMINATE).

### WARNING: performance deterioration, no trading change
Any of:
- rolling 50-trade PF < 1.0 (from the 50th forward trade);
- losing streak beyond C11;
- forward DD beyond 1.0 × the backtest max DD in R (before the C10 limit);
- forward E below the backtest OOS E − 1·SE_forward (early decay signal, before C9).

Action: flagged in the daily report with the numbers; no change to trading; checked again at the next monthly review. The unit cannot move to the next stage while in WARNING.

### PAUSE: no new positions, open positions keep their stops, review
Any of:
- rolling 50-trade PF < 1.0 **and** rolling 50-trade E < 0 at two consecutive monthly reviews;
- forward DD beyond C10, or the 15% MAX_DRAWDOWN gate (that gate already blocks entries automatically);
- kill switch, unprotected position or STOP_FAILED (already automatic: protectOrClose / kill switch);
- unexplained wallet reconciliation residual;
- decision-log gaps or stale data for more than 1 candle in 24 h;
- total open risk > 2% (C12; applies to every engine).

Action:
- No new entries for that unit (for the C12 trigger, for all engines). Open positions are never closed early and their stops are never touched.
- A written review within 14 days: cause, whether it is execution/data (fixable) or strategy (market).
- Resuming needs the cause written down and the owner's approval.

Today the manual PAUSE triggers mean "the owner turns entries off" (for example by not starting the engine or by the kill switch). Automating a PAUSE is a code change and needs separate approval.

### TERMINATE: the strategy variant (or unit) is retired
Any of:
- after ≥ 100 forward trades, the upper bound of the 95% CI of E is below 0 (the edge is negative beyond reasonable doubt);
- forward max DD beyond 2 × the backtest max DD in R;
- two PAUSE episodes with a strategy (not execution/data) cause within 12 months.

Action:
- The unit is retired; its capital stays unused (principle 8).
- It can only return as a **new, pre-registered variant** that restarts at S1 with a new forward count. No re-tuning on the data that terminated it.
- The owner confirms every TERMINATE.

## 5. Decision matrix (evaluated 2026-12-04, fixed criteria above)

Sources:
- backtest BTC+ETH 4h/1h (data.binance.vision to 2026-11-01), presets as deployed, 1% risk, max 3 open;
- forward from the daily report of 2026-12-04;
- details in PROGRESS.md (2026-12-04 entries) and docs/analysis/.

### Engine level

| Criterion | A (trendlvfcd+timestop+befee) | GC (gcross1h+be2) | TS (tsmom4h) |
|---|---|---|---|
| C1 IS | **PASS**: 262 tr, PF 2.13, E 0.48R, DD 11.2% | **FAIL**: 408 tr, PF 1.44, E 0.40R, DD **31.2%** > 20% | **PASS**: 194 tr, PF 2.08, E 0.41R, DD 15.7% |
| C2 OOS | **PASS**: 111 tr, PF 1.59, E 0.345R, DD 12.4%; years 1.78 / 1.47 | **FAIL**: 164 tr, PF 1.54, E 0.43R, DD **21.9%** > 20%; years 1.07 / 1.96 | **FAIL**: **73 tr** < 100, PF 1.58, E **0.22R** < 0.30, DD 10.2%; years 1.70 / 1.48 |
| C3 OOS Sharpe | **PASS** 1.13 | **PASS** 0.95 | **PASS** 0.74 |
| C5 forward n ≥ 100 | **INSUFFICIENT_DATA** (4 closed, some entered before the 11-22 preset; to be recounted) | **INSUFFICIENT_DATA** (0) | **INSUFFICIENT_DATA** (0) |
| C7 / C9 forward performance | INSUFFICIENT_DATA | INSUFFICIENT_DATA | INSUFFICIENT_DATA |
| C10 / C11 drawdown, streak | INSUFFICIENT_DATA (no breach so far) | INSUFFICIENT_DATA | INSUFFICIENT_DATA |
| C12 open risk ≤ 2% | **PASS** (backtest max 2.00%; live now A only) | shared | shared |
| C20 stress | shared: S-a, S-b, S-c PASS; **S-d FAIL** (28.2-30.3% > 15%) | shared | shared |
| C21 notional ≤ 59% | shared: **FAIL** (today 112-121%; cap not implemented) | shared | shared |
| C14 backup restore | **INSUFFICIENT_DATA** (bucket ready, not deployed) | same | same |
| C15 evidence chain | **INSUFFICIENT_DATA** (1 chain verified, 0 exchange stop triggers) | INSUFFICIENT_DATA (paper) | INSUFFICIENT_DATA (paper) |
| C16 / C17 execution, data | PASS so far (30-day window not complete since the preset change) | PASS so far (paper) | PASS so far (paper) |
| C18 testnet execution | n/a (already on testnet) | **INSUFFICIENT_DATA** | **INSUFFICIENT_DATA** |
| C19 minimums at S5 capital | INSUFFICIENT_DATA (not checked yet) | INSUFFICIENT_DATA | INSUFFICIENT_DATA |
| Unit state (section 4) | ACTIVE (forward too small for WARNING tests) | ACTIVE (paper) | ACTIVE (paper) |

GC note: its drawdown is measured at 1% risk of its own slice. Lower risk would lower the drawdown roughly in proportion, but that is a parameter change. It would be a new pre-registered variant restarting at S1 and is not part of this framework. GC is not exempted for its portfolio contribution (principle 6).

### Coin level (C4 OOS; C6/C8 forward)

| Unit | C4 OOS per coin | C6 / C8 forward |
|---|---|---|
| A-BTC | **FAIL**: 63 tr, PF 1.06, E 0.05R. **Barred**: needs ≥ 100 forward BTC trades **and** an independent diagnosis confirmed on forward data (C4) | INSUFFICIENT_DATA |
| A-ETH | **PASS**: 48 tr, PF 2.41, E 0.74R | INSUFFICIENT_DATA |
| GC-BTC | **PASS**: 83 tr, PF 1.34, E 0.28R | INSUFFICIENT_DATA |
| GC-ETH | **PASS**: 81 tr, PF 1.84, E 0.60R | INSUFFICIENT_DATA |
| TS-BTC | **PASS**: 37 tr, PF 1.49, E 0.16R | INSUFFICIENT_DATA |
| TS-ETH | **PASS**: 36 tr, PF 1.70, E 0.28R | INSUFFICIENT_DATA |

### Verdict

| Engine | Eligible for S5 (limited live)? | Blocking now | Earliest possible (at backtest trade rates) |
|---|---|---|---|
| A | **No** | C5 forward sample; C14, C15; C20 S-d and C21 FAIL; A-BTC barred by C4 | ~22 months for 100 trades (4.5/30d); A-ETH 50 trades ~24 months; A-BTC 100 trades ~40 months plus the diagnosis |
| GC | **No** | C1 and C2 FAIL (drawdown > 20%); C20 S-d and C21 FAIL; forward; C18 | Not eligible under the current preset |
| TS | **No** | C2 FAIL (73 trades, E 0.22R); C20 S-d and C21 FAIL; forward; C18 | Not eligible under the current preset |

These timelines are long because the engines trade rarely on only two coins. Shortening them requires lowering the evidence bar, a decision this file leaves to the owner, recorded in section 8 as a new version, never inferred from results. The forward samples of the three engines are correlated (one trend bet), so they cannot be added together to reach a minimum faster.

## 6. Statistical confidence (95% bootstrap CI, on R)

Same backtests as section 5, combined BTC+ETH run per engine at max 3 open, 10,000 resamples, seed 20261204.

| Engine | Sample | n | E | 95% CI of E | PF (R) | 95% CI of PF |
|---|---|---|---|---|---|---|
| A | IS both | 262 | 0.48 | [0.21, 0.80] | 2.36 | [1.56, 3.43] |
| A | IS BTC | 138 | 0.46 | [0.15, 0.81] | 2.31 | [1.39, 3.65] |
| A | IS ETH | 124 | 0.50 | [0.08, 1.05] | 2.42 | [1.21, 4.28] |
| A | OOS both | 111 | 0.35 | **[-0.09, 0.85]** | 1.70 | [0.83, 2.92] |
| A | OOS BTC | 63 | 0.05 | **[-0.34, 0.48]** | 1.09 | [0.44, 2.09] |
| A | OOS ETH | 48 | 0.74 | **[-0.06, 1.74]** | 2.61 | [0.86, 5.72] |
| GC | IS both | 408 | 0.39 | [0.04, 0.77] | 1.65 | [1.06, 2.33] |
| GC | IS BTC | 208 | 0.44 | [-0.06, 1.02] | 1.74 | [0.91, 2.81] |
| GC | IS ETH | 200 | 0.34 | [-0.10, 0.88] | 1.56 | [0.85, 2.51] |
| GC | OOS both | 162 | 0.44 | **[-0.09, 1.07]** | 1.68 | [0.87, 2.78] |
| GC | OOS BTC | 82 | 0.28 | [-0.38, 1.12] | 1.43 | [0.46, 2.90] |
| GC | OOS ETH | 80 | 0.60 | [-0.16, 1.53] | 1.95 | [0.76, 3.66] |
| TS | IS both | 194 | 0.41 | [0.10, 0.76] | 2.31 | [1.29, 3.66] |
| TS | IS BTC | 93 | 0.56 | [0.08, 1.15] | 2.77 | [1.22, 5.12] |
| TS | IS ETH | 101 | 0.27 | [-0.06, 0.68] | 1.88 | [0.83, 3.50] |
| TS | OOS both | 73 | 0.22 | **[-0.13, 0.66]** | 1.66 | [0.66, 3.25] |
| TS | OOS BTC | 37 | 0.16 | [-0.21, 0.65] | 1.53 | [0.44, 3.62] |
| TS | OOS ETH | 36 | 0.28 | [-0.30, 1.04] | 1.77 | [0.30, 4.52] |

Reading:
- **No OOS sample, of any engine or coin, has an expectancy CI that excludes zero.** Trend-following R is fat-tailed (a few 5-24R winners carry the result), so 100-160 trades still leave a wide interval.
- This supports the owner's point that 100 trades is a minimum, not proof. The CIs are reported and inform the owner's judgment; they are not an extra gate in v1, except in TERMINATE (section 4).
- The CI comes from the same sample, so it says nothing about data snooping; principle 9 still applies.

## 7. Change control

- This framework becomes binding as v1 when the owner approves it; the approval is recorded in section 8.
- Changes: owner decision, written reason, version bump, date, recorded in section 8; never in the review whose verdict the change would flip.
- Evaluation: the daily report shows the forward counters and unit states; a full matrix review is done monthly and at each engine's 30th, 50th and 100th forward trade.

## 8. Decision history

| Date | Item | Value | Reason / source | Changed since? |
|---|---|---|---|---|
| before 2026-11-17 | Risk per trade cap, leverage cap | max 2% risk/trade, max 5x | deliberate project risk limits (CLAUDE.md, `src/config.ts`) | No |
| before 2026-11-17 | Live gates | MAX_DRAWDOWN 15%, DAILY_LOSS_LIMIT 3% | `src/config.ts` defaults | No |
| 2026-11-17 | Backtest acceptance | ≥ 100 trades, PF ≥ 1.3, E ≥ 0.30R, DD ≤ 20% | `ACCEPTANCE` in `src/backtest/metrics.ts` (commit f70bba8), set before the A/GC/TS research | No |
| 2026-11-19 | Portfolio weights and per-engine risk | A 0.5 / GC 0.25 / TS 0.25, each 1% of its own slice | owner decision (PROGRESS.md 2026-11-19) | No |
| 2026-11-22 | A preset | trendlvfcd+timestop+befee (forward count for A starts here) | owner decision, round 24 | No |
| 2026-12-04 | Framework v1 draft, revision 1 | stages S1-S6, C1-C19, thresholds as listed in section 3 | written after the 2025-26 results were known; see principle 9 | Revised the same day (revision 2) |
| 2026-12-04 | Owner review of revision 1 | thresholds kept: backtest 100 / 1.3 / 0.30R / 20%; forward 100 trades, PF 1.2, E 0.10R, Sharpe 0.5; total open risk 2% | owner: lowering thresholds now would adapt the system to the criteria the current strategies fail | No |
| 2026-12-04 | Revision 2 | (A) a C4-failed unit needs ≥ 100 forward trades **and** an independent, pre-recorded diagnosis confirmed on forward data; (B) WARNING / PAUSE / TERMINATE states; (C) C12 counts initial-stop risk of all open positions, plus C20 stress scenarios; (D) 95% bootstrap CIs for E and PF, per coin | owner review 2026-12-04 | — |
| 2026-12-04 | C20 thresholds | S-a ≤ 3%, S-b and S-c < 15%, S-d owner acceptance | anchored to the existing DAILY_LOSS_LIMIT and MAX_DRAWDOWN gates; the scenario results were computed in the same session, so the anchors (not new numbers) are the guard against fitting | — |
| 2026-12-04 | Owner decisions on revision 2 | approved: barring OOS-failed units, WARNING/PAUSE/TERMINATE, 2% total stop risk, bootstrap CIs, decision history. **Rejected: the 28.2% loss in a 25% gap.** New limit: ≤ 15% of capital in a 25% gap, all six positions and three engines together, with a limit on total notional and a separate stops-fail test; approved as a design, not for implementation | owner: missing a return opportunity is more acceptable than an uncontrolled 28% loss; the three engines give no diversification under stress | — |
| 2026-12-04 | Revision 3 | C20 S-d threshold ≤ 15% (FAIL today); new C21 total notional ≤ 59% of capital, fixed per engine; section 9 proposal with simulation | owner limit 15%; 59% derived arithmetically (15 / 25.1), not fitted to returns | — |
| pending | Owner approval of v1 | — | — | — |

Diagnoses for C4-barred units (recorded before their forward evaluation):

| Unit | Recorded | Diagnosis and prediction | Confirmed on forward data? |
|---|---|---|---|
| A-BTC | — | none yet. The 2026-12-04 OOS analysis (PROGRESS.md) describes the failure: full initial stops in 35% of trades vs 15% IS, trades reaching +1R 37% vs 54%. A diagnosis with a cause and a forward-testable prediction still has to be written and accepted by the owner. | — |

## 9. Proposed portfolio risk control: notional cap per engine (design only, not implemented)

**Rule**: each engine's total open notional is ≤ 59% of its own account equity.
- With the weights 0.5 / 0.25 / 0.25 this is 29.5% / 14.75% / 14.75% of total capital, 59% together.
- A new position is sized as today (risk ÷ stop distance), then reduced so the engine stays within its share.
- If the reduced position falls under the exchange minimum, the trade is not taken and is recorded as "not taken: notional cap".

**Why per engine and not one shared pool**:
- A shared 60% pool returns more (OOS 16.8%/y), because whichever engine enters first takes the room (GC alone reached 53% of capital). That is reallocation between engines, which principle 8 forbids.
- A fixed share per engine needs no coordination between accounts. An engine that stops leaves its share unused automatically; the others can never exceed theirs.

**Where it would live**: in position sizing (`src/risk/sizing.ts`, next to the existing 95% margin headroom), not as an entry gate. `src/risk/gates.ts` already holds the maximum of 8 strategy/risk gates; a sizing limit reduces size and does not add a strategy filter. It is a change under `src/risk/`, so it needs the security reviewer, tests, a backtest with the cap, a new version of this file and owner approval before any deploy.

**Simulation** (replay of the A/GC/TS backtest trades of section 5 at the deployed weights; returns are simple sums in % of total capital, not compounded; an estimate, not a repo backtest):

| Variant | Max notional | 25% gap loss | 40% move, stops fail | Trades reduced / not taken | Full 2020-26 return/yr, max DD | OOS 2025-26 return/yr, max DD |
|---|---|---|---|---|---|---|
| No cap (today) | 121% (A 68%, GC 53%, TS 17%) | 30.3% | 48.4% | 0 / 0 | 21.7%, 9.3% | 19.8%, 9.3% |
| Per-engine cap, 80% total | 77% | 19.2% | 30.7% | 125 / ~4 | 19.5%, 8.8% | 16.0%, 8.8% |
| Per-engine cap, 70% total | 69% | 17.4% | 27.7% | 193 / ~14 | 18.3%, 8.4% | 13.4%, 8.4% |
| **Per-engine cap, 59% total (proposal)** | **59%** (A 30%, GC 15%, TS 15%) | **14.8%** | **23.7%** | 289 / ~29 of 1,210 | **16.5%, 7.8%** | **9.6%, 7.8%** |
| Per-engine cap, 55% total | 55% | 13.8% | 22.1% | 329 / ~35 | 15.7%, 7.7% | 8.0%, 7.6% |
| Shared pool 60% (rejected, reallocation) | 60% (GC up to 53%) | 15.1% | 24.1% | 33 / ~11 | 19.2%, 8.9% | 16.8%, 8.8% |
| 59% cap, GC stopped | 44% (A 30%, TS 15%) | 11.1% | 17.7% | 59 / ~4 of 640 | 12.0%, 5.7% | 8.1%, 5.0% |
| 59% cap, TS stopped | 44% (A 30%, GC 15%) | 11.1% | 17.7% | 287 / ~29 of 943 | 13.3%, 7.3% | 7.7%, 7.3% |

Reading:
- The 59% cap meets the owner's 15% gap limit. Max notional falls from 121% to 59%; drawdown falls from 9.3% to 7.8%.
- **Cost**: the OOS return roughly halves (19.8% → 9.6% per year), because A's largest positions are the ones cut (A reached 68% of capital alone).
- **Engine stop check**: with GC or TS stopped, no remaining engine goes above its own share (A stays at 30%, the total drops to 44%). Nothing is reallocated.
- **Alternative for comparison** (not proposed, it changes strategy parameters): halving every engine's risk per trade would meet the same 15% gap limit with about 10.7%/yr full period and 9.8%/yr OOS. That is similar to the cap OOS and worse over the full period.
- The 40% move with failed stops still loses 23.7% under the cap; no notional cap short of about 37% would keep that under 15%. That tail is reported, not limited.

**Open decisions for the owner before implementation**:
1. Confirm 59% (arithmetic from the 15% limit) or choose a lower value with a buffer (55% gives 13.8%).
2. Whether the cap keeps the forward count running. It reduces size and skips about 2.4% of trades but does not change signals or R per trade; the proposal is that the forward count continues and capped or skipped trades are listed separately.
3. Approval to implement (code, tests, security review, repo backtest), as a separate step from this file.

