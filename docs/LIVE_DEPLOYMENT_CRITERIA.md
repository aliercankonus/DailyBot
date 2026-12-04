# Live deployment criteria (v1, DRAFT for owner approval, 2026-12-04)

This is a decision framework only. It changes no strategy parameter, weight, stop, risk limit or live setting.
Nothing goes to real money because of this file; real-money mode stays off until the owner decides.

## 0. Principles

1. **Backtest alone never approves live.** Evidence ranks: forward (untouched, recorded live on testnet/paper) > out-of-sample (OOS) > in-sample (IS). Each stage is necessary, none is sufficient alone.
2. **The decision unit is engine × coin** (A-BTC, A-ETH, GC-BTC, GC-ETH, TS-BTC, TS-ETH). One coin passing never carries the other coin; one engine passing never carries another engine.
3. **No metric decides alone.** Every performance stage checks trades, PF, expectancy (mean R), Sharpe and drawdown together; all must pass.
4. **Small samples decide nothing.** A forward sample under its minimum is `INSUFFICIENT_DATA`, never PASS. 30-50 trades are not enough to approve anything.
5. **No threshold optimisation on results.** Thresholds are fixed in this file before the first official evaluation. They may change only by an owner decision with a written reason and a new version of this file, and never in the same review in which the change would flip a verdict.
6. **The three engines are one trend bet** (portfolio analysis 2026-12-04: on days both hold positions, daily correlation 0.64-0.86; while A holds a position, GC holds the same coin and side 72% of the time). Portfolio risk is measured as one bet; the existing 2% total open-risk cap stays the upper bound.
7. **No automatic reallocation.** A failed or paused engine's capital stays unused until the owner decides; other engines' risk limits never rise because one engine stopped.
8. **Honesty note on bias.** These thresholds were written after the 2025-26 results were known (BTC weak for A, ETH strong). To limit that bias: backtest stages reuse the project's pre-existing acceptance gate (`ACCEPTANCE` in `src/backtest/metrics.ts`, set 2026-11-17, before any of this work); the other thresholds are generic round values applied identically to every engine and coin. The 2025-26 OOS window was also used in earlier filter rounds, so it is not a clean holdout: OOS is necessary, not sufficient.

## 1. Definitions

- **Trade R**: net PnL (after fees, slippage, funding) ÷ initial risk (entry-to-initial-stop distance × quantity).
- **Expectancy E**: mean R. **SE**: standard deviation of R ÷ √n. **PF**: sum of winning R ÷ |sum of losing R|.
- **Sharpe**: annualised, from daily equity returns of the engine's own account (√365).
- **Max DD**: peak-to-trough of the engine's equity, in % and in R (cumulative R curve).
- **IS**: backtest before 2025-01-01. **OOS**: 2025-01-01 to 2026-10-31 (fixed window; it does not grow).
- **Forward sample**: trades entered on testnet (A) or paper (GC, TS) after the current preset went live, with the preset unchanged:
  - A since 2026-11-22 (trendlvfcd+timestop+befee); GC and TS since 2026-11-19.
  - Any preset or parameter change restarts that engine's forward count from zero.
- **Status rules**:
  - `PASS`: every threshold of the criterion holds on the stated data.
  - `FAIL`: any threshold fails. For backtest stages a sample under the minimum is FAIL, because the window is fixed and cannot grow.
  - `INSUFFICIENT_DATA`: the forward sample is under its minimum, or an operational check has not happened yet. Metrics may be shown, but they decide nothing.

## 2. Stages

| Stage | What | Where | Gate |
|---|---|---|---|
| S1 | Backtest, in-sample | repo backtester | C1 |
| S2 | Out-of-sample, fixed window | repo backtester | C2, C3, C4 |
| S3 | Execution validation on the real exchange API | Binance testnet (demo) | C15, C16, C18 |
| S4 | Forward performance | testnet (A) or paper (GC, TS) | C5 to C11 |
| S5 | Limited live | real account, 25% of planned capital, same % risk per trade | everything above + C12 to C14, C17, C19 |
| S6 | Full live | planned capital | S5 completed with no stop condition (section 4) |

S5 lasts at least 3 months **and** at least 30 live trades across all units, whichever is later. S5→S6 is a separate owner decision.

## 3. Criteria

Every criterion is evaluated per engine; criteria marked *per coin* are also evaluated per coin.

### Performance

**C1. In-sample backtest (pre-existing gate)**
- Threshold: trades ≥ 100, PF ≥ 1.3, E ≥ 0.30R, max DD ≤ 20%, at the engine's tested risk (1% per trade, max 3 open).
- Why: the project's acceptance gate since 2026-11-17, fixed before these results.
- Measure: `npm run backtest -- --strategy <preset> --symbols BTCUSDT,ETHUSDT --split 2025-01-01`, IS block.
- On FAIL: the engine is not eligible. It may only come back as a new, pre-registered variant, which restarts at S1.

**C2. Out-of-sample backtest (pre-existing gate + yearly consistency)**
- Threshold: the same as C1 on the OOS window, plus PF > 1.0 in every OOS calendar year.
- Why: the edge must survive data not used for the original design. The yearly check guards against one lucky period.
- Measure: same command, OOS block and "out-of-sample by year".
- On FAIL: not eligible for S5. Forward observation (S4) may continue for information.

**C3. Out-of-sample risk-adjusted return**
- Threshold: OOS Sharpe ≥ 0.5.
- Why: guards against a PF reached through a few huge trades on a volatile curve. 0.5 is a generic floor ("clearly positive"), not tuned.
- Measure: daily equity of the engine's own OOS run (`src/backtest/metrics.ts` equityMetrics).
- On FAIL: as C2.

**C4. Out-of-sample per coin (*per coin*)**
- Threshold: n ≥ 30, PF ≥ 1.2, E ≥ 0.10R.
- Why: a coin must stand on its own. The bar is lower than C2 because per-coin samples are about half as large. It works as a disqualifier: passing it approves nothing by itself.
- Measure: the backtest with `--symbols <COIN>` only.
- On FAIL: that coin needs twice the forward evidence: C6 rises to ≥ 100 forward trades for that coin before it can reach S5. Nothing about its rules changes.

**C5. Forward sample size**
- Threshold: ≥ 100 forward trades per engine.
- Why: with a typical R spread (σ ≈ 1.5R) an edge of 0.3R needs about 100 trades to reach t ≈ 2. Below that, luck and edge cannot be told apart.
- Measure: closed trades in the forward sample (daily report, booked net with PnL corrections).
- On below minimum: `INSUFFICIENT_DATA`; keep observing.

**C6. Forward sample size (*per coin*)**
- Threshold: ≥ 50 forward trades per coin (≥ 100 if the coin failed C4), in addition to C5 for the engine.
- Why: a coin goes live only on its own evidence. 50 alone is too few to approve a coin, which is why C5 must also hold.
- Measure: as C5, split by symbol.
- On below minimum: `INSUFFICIENT_DATA`; that coin stays on testnet/paper even if the other coin is approved.

**C7. Forward performance (engine)**
- Threshold, all four must hold:
  - PF ≥ 1.2;
  - E ≥ 0.10R;
  - E − 1·SE > 0;
  - Sharpe ≥ 0.5.
- Why: positive, not obviously luck, and risk-adjusted. The bar is lower than the backtest because live costs and regime shifts are expected to cut the edge.
- Measure: forward trades, plus daily equity of the engine's testnet/paper account.
- On FAIL: not eligible for S5. If E < 0, also apply the stop rule in section 4.

**C8. Forward performance (*per coin*)**
- Threshold: PF ≥ 1.1 and E > 0, once the coin has its C6 minimum.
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
- On FAIL: stop rule (section 4); not eligible.

**C11. Losing streak**
- Threshold: longest forward losing streak ≤ backtest max streak + 3.
- Backtest max streak: A 7, GC 13, TS 11. Limits: A 10, GC 16, TS 14.
- Why: streaks are expected in trend following (win rate 30-45%), but a run far beyond history is a warning.
- Measure: forward trades in exit order.
- On FAIL: owner review before any further stage. Not an automatic stop.

### Portfolio

**C12. Total open risk (one trend bet)**
- Threshold: the sum of initial risk of all open positions across A, GC and TS is ≤ 2% of total capital at all times.
- Why: the engines are one bet, so their risks add up. The 2% cap is the current upper bound and is kept.
- Backtest check (2026-12-04): median 0.50%, p90 1.50%, max 2.00%.
- Measure: daily report (to be shown as one portfolio number; needs owner approval as a report change).
- On FAIL: any breach stops new entries in all engines until explained. The cap is not raised.

**C13. No automatic reallocation**
- Threshold: per-engine risk percentages and weights stay at their configured values regardless of other engines' status.
- Why: principle 7.
- Measure: config and deployment review.
- On FAIL: revert to the configured values; owner review.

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
- On FAIL: no S5. A kill switch or an unprotected position also triggers section 4.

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
- Why: at 25% of 2,000 EUR, a 0.25% risk slice is about 1.3 USDT. Orders may be rejected (SIZING_REJECTED).
- Measure: sizing check (`src/risk/sizing.ts`) with live filters at the S5 capital.
- On FAIL: that unit waits for S6 capital or an owner decision. Risk percentages are never raised to fit.

## 4. Stop conditions (forward and live)

Evaluated in the daily report.

| Condition | Action | Who |
|---|---|---|
| Kill switch, unprotected position, STOP_FAILED | Already automatic (protectOrClose / kill switch); all trading stops | engine; owner resets |
| Forward/live E < 0 after ≥ 50 trades of an engine | Pause that engine's entries; owner review | owner |
| Rolling 50-trade PF < 1.0 **and** rolling E < 0 | Pause that engine's entries; owner review | owner |
| A coin's E < 0 after its C6 minimum | That coin returns to testnet/paper | owner |
| Drawdown beyond C10, or the 15% MAX_DRAWDOWN gate | The gate already blocks entries; owner review before any reset | engine + owner |
| Losing streak beyond C11 | Owner review (no automatic pause) | owner |
| Wallet reconciliation residual ≠ 0 unexplained | Pause entries of that account; investigate | owner |
| Decision-log gaps or stale data for > 1 candle in 24 h | Pause that engine until fixed | owner |
| Total open risk > 2% (C12) | Stop new entries in all engines | owner |

A pause never moves capital or risk to another engine. Automating any of the manual actions is a separate code change and needs owner approval.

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
| C14 backup restore | **INSUFFICIENT_DATA** (bucket ready, not deployed) | same | same |
| C15 evidence chain | **INSUFFICIENT_DATA** (1 chain verified, 0 exchange stop triggers) | INSUFFICIENT_DATA (paper) | INSUFFICIENT_DATA (paper) |
| C16 / C17 execution, data | PASS so far (30-day window not complete since the preset change) | PASS so far (paper) | PASS so far (paper) |
| C18 testnet execution | n/a (already on testnet) | **INSUFFICIENT_DATA** | **INSUFFICIENT_DATA** |
| C19 minimums at S5 capital | INSUFFICIENT_DATA (not checked yet) | INSUFFICIENT_DATA | INSUFFICIENT_DATA |

GC note: its drawdown is measured at 1% risk of its own slice. Lower risk would lower the drawdown roughly in proportion, but that is a parameter change. It would be a new pre-registered variant restarting at S1 and is not part of this draft.

### Coin level (C4 OOS; C6/C8 forward)

| Unit | C4 OOS per coin | C6 / C8 forward |
|---|---|---|
| A-BTC | **FAIL**: 63 tr, PF 1.06, E 0.05R. Needs ≥ 100 forward BTC trades | INSUFFICIENT_DATA |
| A-ETH | **PASS**: 48 tr, PF 2.41, E 0.74R | INSUFFICIENT_DATA |
| GC-BTC | **PASS**: 83 tr, PF 1.34, E 0.28R | INSUFFICIENT_DATA |
| GC-ETH | **PASS**: 81 tr, PF 1.84, E 0.60R | INSUFFICIENT_DATA |
| TS-BTC | **PASS**: 37 tr, PF 1.49, E 0.16R | INSUFFICIENT_DATA |
| TS-ETH | **PASS**: 36 tr, PF 1.70, E 0.28R | INSUFFICIENT_DATA |

### Verdict

| Engine | Eligible for S5 (limited live)? | Blocking now | Earliest possible (at backtest trade rates) |
|---|---|---|---|
| A | **No** | C5 forward sample; C14, C15; A-BTC also C4 → needs 100 forward BTC trades | ~22 months for 100 trades (4.5/30d); A-ETH 50 trades ~24 months; A-BTC 100 trades ~40 months |
| GC | **No** | C1 and C2 FAIL (drawdown > 20%); forward; C18 | Not eligible under the current preset |
| TS | **No** | C2 FAIL (73 trades, E 0.22R); forward; C18 | Not eligible under the current preset |

These timelines are long because the engines trade rarely on only two coins. Shortening them requires lowering the evidence bar, a decision this file explicitly leaves to the owner, recorded as a new version, never inferred from results. The forward samples of the three engines are correlated (one trend bet), so they cannot be added together to reach a minimum faster.

## 6. Change control

- Version v1 (this draft) becomes binding when the owner approves it.
- Changes: owner decision, written reason, version bump, date; never in the review whose verdict the change would flip.
- Evaluation: the daily report shows the forward counters; a full matrix review is done monthly and at each engine's 30th, 50th and 100th forward trade.
