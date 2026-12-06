# Live deployment criteria (v1 draft, revision 4b, 2026-12-04, awaiting owner approval)

> **Estimates.** Every cap, stress and coverage figure in revision 4/4b is a scratchpad replay estimate of the backtest trades, not a repo backtest. The figures hold for the historical price path examined only. They do not guarantee that 15% cannot be exceeded under other market conditions.

This is a decision framework only. It changes no strategy parameter, weight, stop, risk limit or live setting.
Nothing goes to real money because of this file; real-money mode stays off until the owner decides.
Revision 2 applied the owner's review of revision 1. Revision 3 applied the owner's rejection of the 25% gap loss. Revision 4 applies the owner's decisions of 2026-12-04:
- total notional 55%, fixed per engine (A 27.5%, GC 13.75%, TS 13.75%);
- two separate forward series;
- a per-position gap check;
- block bootstrap;
- the 40% stress reported against the 15% limit.

Revision 4 is a local document with calculations only: no code, no commit, no deploy. See section 8, Decision history.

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
- **95% CI**: percentile interval, 10,000 resamples, fixed seed, reported for E and PF in three forms. None is deleted.
  - classic (i.i.d. trades);
  - moving-block (blocks of 5 and 10 consecutive trades);
  - calendar-month block (whole months of trades resampled together).

  The month-block CI is the reference for decisions that use a CI (TERMINATE), because it keeps the time dependence between trades of the same trend (section 6).
- **Sharpe**: annualised, from daily equity returns of the engine's own account (√365).
- **Max DD**: peak-to-trough of the engine's equity, in % and in R (cumulative R curve).
- **IS**: backtest before 2025-01-01. **OOS**: 2025-01-01 to 2026-10-31 (fixed window; it does not grow).
- **Forward sample**: trades entered on testnet (A) or paper (GC, TS) after the current preset went live, with the preset unchanged:
  - A since 2026-11-22 (trendlvfcd+timestop+befee); GC and TS since 2026-11-19.
  - Any preset or parameter change restarts that engine's forward count from zero.
- **Two forward series** (owner, 2026-12-04):
  - **Series S, strategy:** every signal and its trade in R, whatever size was actually taken. It includes trades the risk control reduced or skipped; skipped ones are tracked as shadow trades with the backtester's fill rules. The notional cap changes sizes, not signals or R, so Series S continues from the preset start dates above. C5-C11 use Series S.
  - **Series P, realisable portfolio:** what the capped portfolio actually earns, in USDT and % of capital, starting on the date the notional cap goes live on an account (to be recorded in section 8). Before that date Series P is empty. Series P is never merged with earlier uncapped results. C21 and section 4's portfolio triggers use Series P.
  - Reported separately every day:
    - trades taken in full;
    - trades reduced by the cap;
    - trades skipped by the engine allocation (`SKIPPED_ENGINE_ALLOCATION`);
    - trades skipped for the exchange minimum (`SKIPPED_MIN_NOTIONAL`);
    - Series S performance;
    - Series P performance (with its start date).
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
| S5 | Limited live | one real futures sub-account per engine; **a fixed, verified capital amount** (not a % of planned capital; see below); same % risk per trade | everything above + C12 to C14, C17, C19, C20, C21 |
| S6 | Full live | capital set by a separate owner decision | S5 completed with every unit ACTIVE or WARNING, never PAUSE; separate written approval |

S5 lasts at least 3 months **and** at least 30 executed live trades **in total across the three engines**, whichever is later.
- Each engine's executed trades are reported separately.
- 30 trades concentrated in one engine do not validate the other engines. An engine with few or no executed S5 trades is reported as not validated by S5 at the S5→S6 decision.
- Skipped signals (`SKIPPED_MIN_NOTIONAL`, `SKIPPED_ENGINE_ALLOCATION`) never count as executed trades. Every other deployment criterion must also hold. S5→S6 is a separate written owner decision.

**S5 capital (owner, 2026-12-04, revision 4b):**
- S5 capital is a **fixed amount**, verified by the minimum-order coverage (C19) and the operational requirements. It is no longer 25% of the planned full capital.
- Reason: the purpose of S5 is to validate real execution, risk control and operational reliability with limited capital, not to use a share of the full capital. The 25% rule would have implied a full capital of about 36,800 USDT.
- Capital scenarios with the **real production filters** (2026-12-05 replay; C19). Neither is a capital requirement, a funding decision or an S5 approval:
  - **8,050 USDT: mathematical minimum.** The lowest tested capital where both coverage gates (count and A, C19) pass.
  - **9,200 USDT: operational evaluation scenario.** Both gates pass with a little more margin: GC-ETH count 1.8 points and TS-BTC A 2.9 points above their 90% thresholds.
- Done: the official production filters, and a replay with step-size rounding, minimum quantity and minimum notional.
- Still open before any capital decision:
  - T18 (pending orders and partial fills) is not tested;
  - the full signal universe is missing;
  - the GC-ETH count bottleneck (C19).
- Split by the portfolio weights, from the same total:

  | Engine | Weight | S5 equity at 9,200 USDT (operational scenario) | Notional limit at entry (50% of equity) |
  |---|---|---|---|
  | A | 50% | 4,600 USDT | 2,300 USDT |
  | GC | 25% | 2,300 USDT | 1,150 USDT |
  | TS | 25% | 2,300 USDT | 1,150 USDT |

- The allocations are kept in S5. Unused capital is never moved to another engine.
- S6 capital is set by a separate owner decision with its own approval.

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
- **E − 1·SE > 0 is its own gate.** It is not the 95% CI:
  - it asks that the mean sits at least one standard error above zero (about 84% one-sided under normality, with i.i.d. trades);
  - the 95% CIs of section 6 are wider and are reported for information only;
  - the only CI-based rule is TERMINATE (section 4).
- Measured on Series S.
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
| S-d 25% gap / stops fail in a 25% move | every open position loses 25% of its current notional plus 0.1% exit costs | **27.8%** (per-position, current prices; 28.2-30.3% with the earlier entry-price estimates) | **≤ 15%** (owner, 2026-12-04) | **FAIL** without the cap; 55% entry cap 15.2% (FAIL); 53% 14.8%; **50% 14.4%** (candidate, section 9) |
| S-e 40% move, stops fail | every open position loses 40% | 44.4% today; 24.2% at 55%; 23.7% at 53%; **23.0% at 50%** | ≤ 15% would be the same limit | **above the 15% limit under every cap considered**; reported in every review, not solved |

- Measure (revision 4, per position): every hour of the A/GC/TS backtest at the deployed weights.
  - For every open position: current notional = quantity × that hour's close ÷ the engine's equity × engine weight.
  - Loss = current notional × gap + exit costs (0.05% taker + 0.05% slippage on the post-gap notional).
  - Checked three ways:
    - all positions against;
    - one market direction, where opposite positions gain;
    - a conservative max(gap, stop distance) per position.

    In the backtest's worst hours all open positions were on one side, so the three agree. No stop in the data was wider than 25%, so max(gap, stop) equals the gap.
  - Isolated-margin liquidation, which would cap a position's loss at its margin, is ignored (conservative).
  - The live daily report should compute the same from open positions at mark price (report change, owner approval).
- On FAIL: no S5 until the exposure is reduced through a portfolio risk control (C21), not through strategy parameters. A new limit is an owner decision, a new version and a new backtest, never automatic.

**C21. Notional limit at entry (portfolio, all engines together)**

**Terminology:** the limit applies **when a position is opened**.
- It is not a hard cap on total exposure: positions that move in their favour grow afterwards.
- At 50% at entry, the historical peak of open notional was **57.3%**.
- Reports show both numbers: the limit at entry, and the current/peak open notional.
- Threshold: the sum of the notional of all open positions of A, GC and TS, as fixed shares per engine, plus S-d ≤ 15% of capital.
  - Decided first (owner, 2026-12-04): 55% (A 27.5%, GC 13.75%, TS 13.75%).
  - **Design candidate (owner, 2026-12-04, final message of the day): 50% at entry** (A 25%, GC 12.5%, TS 12.5%). This is not approval to write code or go live.
  - Replay estimate at 50%:
    - historical peak open notional 57.3%;
    - 25% gap loss 14.4%;
    - 40% move with failed stops 23.0%, **above the 15% limit**;
    - OOS 6.2%/yr;
    - max DD 7.7%.
  - 53% was rejected as too thin a buffer, and 55% at entry (15.2%) was rejected outright.
  - The final value is recorded in section 8 before implementation.
- Why:
  - the owner limit for a 25% gap is 15% of capital;
  - 59% (= 15 / 25.1) left only 0.2 points of margin; 55% was chosen for a 1.2-point margin at entry;
  - the owner accepts the lower return.
- Verification (section 9):
  - with the cap applied at entry, positions that move in their favour grow afterwards;
  - the largest total notional then reached **60.5%**, and the 25% gap loss **15.2%**;
  - so the 55% entry cap alone does not keep the 15% limit;
  - at 50% at entry: peak 57.3%, 25% gap loss **14.4%** (0.6-point buffer), an estimate to be confirmed by the repo backtest. Section 9 has the comparison.
- Measure: the daily report sums the open notional of all engines and recomputes S-a to S-e (report change, owner approval); backtest with the cap (section 9).
- On FAIL: no unit goes to S5. A breach in live means PAUSE for every engine until explained.
- Status today: **FAIL**. No value is implemented, backtested in the repo or deployed. The 50% design candidate must be confirmed by a repo backtest; code needs separate owner approval.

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
- **Demo vs production (2026-12-05):** A's chain is verified on the demo/testnet exchange, whose filters differ from production. See the table under C18. A chain verified on demo shows that the order and stop path works. It does not show production rounding or minimum-notional behaviour, and C15 evidence from demo must be read with that limit.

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
- **Demo/testnet and production filters differ** (exchangeInfo snapshots taken by the owner on the VPS, 2026-12-05):

  | Filter | Production BTCUSDT | Demo BTCUSDT | Production ETHUSDT | Demo ETHUSDT |
  |---|---|---|---|---|
  | MARKET_LOT_SIZE stepSize / minQty | **0.001** / 0.001 | **0.0001** / 0.0001 | 0.001 / 0.001 | 0.001 / 0.001 |
  | MARKET_LOT_SIZE maxQty | 120 | 120 | **2,000** | **10,000** |
  | MIN_NOTIONAL | 50 | 50 | 20 | 20 |
  | PRICE_FILTER tickSize | 0.10 | 0.10 | 0.01 | 0.01 |
  | PERCENT_PRICE | **±3%** | **±5%** | **±3%** | **±5%** |
  | MAX_NUM_ORDERS | **200** | **10,000** | **200** | **10,000** |

  - Consequences for C15/C18:
    - BTC quantities are rounded 10× coarser in production, so a testnet round trip does not test production rounding;
    - stop and limit prices more than 3% from mark are accepted on demo but would be rejected in production;
    - open-order limits are far stricter in production.
  - Testnet evidence counts for the order path. Production rounding, price band and order-count limits must be checked separately: the order simulation in C19 uses production filters, and the code tests T11/T19 use production values as fixtures.
  - Demo values are never used in place of production values for capital or coverage.

**C19. Exchange minimums at limited capital**
- Threshold: at S5 capital, each engine's typical position (risk ÷ stop distance) is above the exchange minimum notional and minimum quantity for both coins.
- Why: at small capital (e.g. 575 USDT, the old 25%-of-2,000-EUR S5 definition), a 1% slice of a 0.25-weight engine is about 1.4 USDT of risk. Orders may be rejected (SIZING_REJECTED). The 55% cap makes some positions smaller still.
- Measure: sizing check (`src/risk/sizing.ts`) with live filters at the S5 capital. Calculation of 2026-12-04, trade replay with the 55% cap, assuming minimum notional 100 USDT for BTCUSDT and 20 USDT for ETHUSDT (to be confirmed from the exchange's exchangeInfo before use):

  | Total capital | Trades taken | Skipped: exchange minimum | Skipped: engine allocation | Reduced |
  |---|---|---|---|---|
  | 575 USDT (old S5 definition: 25% of 2,000 EUR) | 565 of 1,210 | **637 (53%)** | 8 | 53 |
  | 2,300 USDT (S6 = 2,000 EUR) | 1,064 of 1,210 | **129 (11%)** | 17 | 255 |

- Same check with the 50% candidate cap, same dataset (1,210 trades 2020-26, simple sums in % of total capital). Its coverage column leaves allocation skips out of the denominator; the binding definition is the capital-coverage curve below:

  | Total capital (USDT) | Skipped: exchange minimum | Coverage (taken ÷ not cap-skipped) | Return/yr of trades taken | Return/yr the skipped trades would have added | Most skipped |
  |---|---|---|---|---|---|
  | 575 | 638 (53%) | 47% | 10.1% | +6.1% | GC-BTC 282, A-BTC 137, TS-BTC 130 |
  | 1,150 | 367 (30%) | 69% | 13.8% | +1.3% | GC-BTC 181, TS-BTC 128 |
  | 2,300 | 152 (13%) | 87% | 14.3% | +0.4% | TS-BTC 67, GC-BTC 50 |
  | 4,600 | 43 (4%) | 96% | 14.6% | +0.1% | GC-BTC 17, GC-ETH 15 |
  | 6,900 | 30 (2%) | 97% | 14.6% | +0.1% | GC-BTC 14 |
  | 9,200 | 25 (2%) | 98% | 14.6% | +0.0% | GC-BTC 13 |

  - Skipped trades are mostly BTC trades with wide stops, whose risk-sized notional is small.
  - They are not a random sample: at low capital the measured result is biased against those trades. So S5 results at low coverage are not comparable with the backtest.
- Rules (owner direction, 2026-12-04):
  - The exchange minimum is never worked around: no rounding up, no larger risk.
  - A trade under the minimum is recorded as `SKIPPED_MIN_NOTIONAL` with engine, coin and hypothetical result. It is not counted as an executed trade (it stays in Series S as a shadow trade).
  - Skipped trades are reported separately: count, engine, coin, hypothetical performance.
  - **S5 is postponed** until its capital reaches a pre-set minimum coverage. Raising S5 capital or postponing S5 is preferred to changing the strategy to fit the minimum.
- **Coverage threshold for S5 (owner, 2026-12-04):**
  - **overall ≥ 95%** of all valid strategy signals executable;
  - **and ≥ 90% in every engine × coin unit**.
  - The denominator is **every valid strategy signal**, including those skipped by the cap, not only those skipped for the minimum.
  - Skipped trades are never counted as executed.
  - Coverage is reported both by trade count and by the hypothetical risk of the skipped trades.
- **Independence note:** the 95% / 90% values were chosen **after** the coverage results above were seen, so they are not independent of the results (principle 9). They must not be changed later to improve a past or current result. Any change is a new version, recorded in section 8 with this note.
- **Two skip reasons, always reported separately** (owner, 2026-12-04). They have different remedies:
  - `SKIPPED_MIN_NOTIONAL`: the position would be under the exchange minimum. More capital reduces it.
  - `SKIPPED_ENGINE_ALLOCATION`: the engine's fixed allocation (50% of its equity at entry) has no room left. More capital does **not** change it; only the allocation rule does.
- **Capital definition:** "capital" below is the **total capital of the three engines during the stage**.
  - The engines' equity is 50% / 25% / 25% of it: at 9,200 USDT, A 4,600, GC 2,300, TS 2,300.
  - Their notional limits at entry, 25% / 12.5% / 12.5%, come from the same total: at 9,200 USDT, A 2,300, GC 1,150, TS 1,150.
  - **Resolved (owner, 2026-12-04):** S5 is defined by a fixed, verified amount, not 25% of planned capital (section 2). No funding decision is taken here.
- **Capital-coverage curve**, 50% limit at entry (scratchpad replay estimate):
  - 1,210 valid signals, 2020-26;
  - minimum notional assumed 100 USDT BTCUSDT / 20 USDT ETHUSDT, not yet confirmed;
  - no step-size rounding.
  - Cells: coverage (allocation skips / minimum skips). Risk columns: share of the hypothetical risk skipped.

  | Total capital (USDT) | Signals | Skipped: allocation | Skipped: minimum | Overall coverage | Risk skipped: allocation / minimum | A-BTC (201) | A-ETH (172) | GC-BTC (290) | GC-ETH (280) | TS-BTC (130) | TS-ETH (137) |
  |---|---|---|---|---|---|---|---|---|---|---|---|
  | 575 | 1,210 | 11 | 638 | 46.4% | 1.0% / 46.4% | 31.3% (1/137) | 95.9% (2/5) | 0.0% (8/282) | 96.8% (0/9) | 0.0% (0/130) | 45.3% (0/75) |
  | 1,150 | 1,210 | 29 | 367 | 67.3% | 2.3% / 19.4% | 92.0% (1/15) | 97.7% (2/2) | 34.8% (8/181) | 81.8% (18/33) | 1.5% (0/128) | 94.2% (0/8) |
  | 2,300 | 1,210 | 29 | 152 | 85.0% | 2.3% / 6.1% | 96.0% (1/7) | 98.3% (2/1) | 80.0% (8/50) | 83.9% (18/27) | 48.5% (0/67) | 100.0% (0/0) |
  | 3,450 | 1,210 | 29 | 72 | 91.7% | 2.3% / 1.8% | 96.5% (1/6) | 98.3% (2/1) | 87.6% (8/28) | 87.1% (18/18) | 85.4% (0/19) | 100.0% (0/0) |
  | 4,600 | 1,210 | 29 | 43 | 94.0% | 2.3% / 0.6% | 97.5% (1/4) | 98.3% (2/1) | 91.4% (8/17) | 88.2% (18/15) | 95.4% (0/6) | 100.0% (0/0) |
  | 5,750 | 1,210 | 29 | 35 | 94.7% | 2.3% / 0.2% | 98.0% (1/3) | 98.3% (2/1) | 91.7% (8/16) | 88.6% (18/14) | 99.2% (0/1) | 100.0% (0/0) |
  | 6,900 | 1,210 | 29 | 30 | 95.1% | 2.3% / 0.1% | 98.0% (1/3) | 98.3% (2/1) | 92.4% (8/14) | 89.3% (18/12) | 100.0% (0/0) | 100.0% (0/0) |
  | 8,050 | 1,210 | 29 | 28 | 95.3% | 2.3% / 0.1% | 98.0% (1/3) | 98.3% (2/1) | 92.8% (8/13) | 89.6% (18/11) | 100.0% (0/0) | 100.0% (0/0) |
  | **9,200** | 1,210 | 29 | 25 | **95.5%** | 2.3% / 0.0% | 99.0% (1/1) | 98.3% (2/1) | 92.8% (8/13) | **90.0% (18/10)** | 100.0% (0/0) | 100.0% (0/0) |
  | 11,500 | 1,210 | 29 | 19 | 96.0% | 2.3% / 0.0% | 99.0% (1/1) | 98.3% (2/1) | 94.5% (8/8) | 90.4% (18/9) | 100.0% (0/0) | 100.0% (0/0) |
  | 13,800 | 1,210 | 29 | 14 | 96.4% | 2.3% / 0.0% | 99.0% (1/1) | 98.3% (2/1) | 95.5% (8/5) | 91.1% (18/7) | 100.0% (0/0) | 100.0% (0/0) |
  | 23,000 | 1,210 | 29 | 12 | 96.6% | 2.3% / 0.0% | 99.0% (1/1) | 98.3% (2/1) | 95.9% (8/4) | 91.4% (18/6) | 100.0% (0/0) | 100.0% (0/0) |
  | unlimited | 1,210 | 29 | 0 | **97.6%** (ceiling) | 2.3% / 0.0% | 99.5% (1/0) | 98.8% (2/0) | 97.2% (8/0) | **93.6% (18/0)** (ceiling) | 100.0% | 100.0% |

  Reading:
  - **Allocation skips do not fall with capital.** GC-ETH is capped at (280 − 18) / 280 = **93.57%** whatever the capital, and the overall coverage at 97.6%. This is an open constraint of the fixed allocation, not of the exchange minimum.
  - At low capital, allocation skips are fewer (11 at 575 USDT) only because minimum skips leave more room. They are not an improvement.
  - The binding unit from about 4,600 USDT up is **GC-ETH**. It reaches exactly 90.0% at 9,200 USDT: one trade fewer and it fails.
  - **9,200 USDT is an estimated lower bound under the current assumptions, not an S5 capital requirement and not a funding decision.**
- **Borderline rule:** a unit within 1 point of its threshold (below 91% for the unit threshold, below 96% overall) is flagged **WARNING: coverage at the edge** in every report. The thresholds themselves stay at 95% / 90%. Raising them now would be changing criteria after seeing results.
- **Before S5, three checks are required** (none done yet):
  1. the official Binance USDⓈ-M Futures symbol filters (minimum notional, minimum quantity, step size, tick size) from exchangeInfo;
  2. a real order simulation with price, stop distance and quantity rounding through `src/risk/precision.ts`;
  3. the full coverage calculation re-run for every engine × coin at the proposed S5 capital with those inputs.
- **Forward:** coverage is also measured on the forward period at the stage capital, with the same definitions. S5 also requires the 95% / 90% thresholds there, not only in the replay.

**Production-filter results (2026-12-05).** Filters from the production exchangeInfo snapshot (serverTime 1796439250767):
- BTCUSDT MARKET_LOT_SIZE step 0.001, minQty 0.001, MIN_NOTIONAL 50;
- ETHUSDT step 0.001, minQty 0.001, MIN_NOTIONAL 20.

Method and status:
- Replay of the 1,210 trades at the 50% limit at entry, constant capital, quantities floored in Decimal step units.
- Research package v4 (`r8_cov.py`), reproduced independently by the owner's reviewer for v3/v3.1. Scratchpad research, not a repo backtest.
- Two coverage measures, both reported:
  - **count coverage:** executed ÷ all signals;
  - **A, capital feasibility coverage:** executed stop risk ÷ stop risk left after the 50% limit, before rounding and filters.
- A third measure, **B, policy-adjusted risk coverage** (executed ÷ planned stop risk), is reported for information only and has no threshold. It stays at about 84-85% at any capital, because the 50% limit removes the rest by design. For GC it is 72-75%.

| Total capital (USDT) | Count overall | A overall | Weakest unit, count | Weakest unit, A | B overall | Count gate 95/90 | A gate 95/90 |
|---|---|---|---|---|---|---|---|
| 4,600 | 95.5% | 95.8% | GC-ETH 91.1% | TS-BTC 83.0% | 82.6% | pass | fail |
| 5,750 | 95.8% | 96.9% | GC-ETH **89.6%** | TS-BTC 88.8% | 83.4% | fail | fail |
| 6,900 | 96.3% | 97.3% | GC-ETH 91.8% | TS-BTC 89.4% | 83.7% | pass | fail |
| **8,050** | 96.3% | 97.7% | GC-ETH 91.8% | TS-BTC 91.5% | 84.0% | pass | pass |
| **9,200** | 96.5% | 98.1% | GC-ETH 91.8% | TS-BTC 92.9% | 84.2% | pass | pass |
| 11,500 | 96.2% | 98.4% | GC-ETH 90.4% | TS-BTC 93.6% | 84.4% | pass | pass |
| 13,800 | 96.1% | 98.7% | GC-ETH **90.0%** | TS-BTC 94.7% | 84.6% | pass (edge) | pass |
| 23,000 | 96.6% | 99.2% | GC-ETH 91.4% | TS-BTC 97.0% | 85.0% | pass | pass |

Reading:
- **8,050 USDT is the first tested capital where both gates pass; 9,200 USDT is the operational evaluation scenario.** Neither is an S5 approval.
- **TS-BTC limits A.** The cause is rounding to the 0.001 BTC step on TS's small allocation. It improves with capital.
- **GC-ETH limits count, and capital does not fix it.**
  - Its count coverage moves between 89.6% and 91.8% from 5,750 to 23,000 USDT, not upward.
  - Diagnosis (production filters, 9,200 USDT): all 23 skipped GC-ETH signals came while GC's own allocation (1,150 USDT at entry) was already almost or fully used, by GC's open BTC position and its drift. Open notional before each skip was 1,131-1,481 USDT.
    - 12 were skipped because no room was left (`SKIPPED_ENGINE_ALLOCATION`).
    - 11 had 0.7-19 USDT of room left, under ETH's 20 USDT minimum (`SKIPPED_MIN_NOTIONAL`).
  - GC's target positions are large relative to its allocation: median 40% of GC equity for BTC and 32% for ETH. Two open positions together exceed the 50% limit.
  - The bottleneck is therefore the fixed allocation combined with GC's position size. It is not capital, and not the exchange minimum.
  - **It is an open finding, not solved.** The threshold is not lowered to hide it, and capital increases are not treated as a solution.
- **GC-ETH ceiling: hypothesis, not verified.** Earlier replays put GC-ETH's count ceiling with unlimited capital at about 92-94%. That rests on one historical path and modelling choices, and has not been independently established.
- **Demo filters** give different results: BTC step 0.0001 and ETH maxQty 10,000. They are reported in the package for information and not used for S5 (see C18).
- Status today: **FAIL at S5 capital** (more than half the trades could not be placed). At 2,300 USDT about 11-13% of trades would be skipped; that is reported under Series P, and Series S keeps them as shadow trades.
- On FAIL: that unit waits for S6 capital or an owner decision. Risk percentages are never raised to fit. S5 capital is a fixed, verified amount (section 2); the current estimate is 9,200 USDT, still to be verified.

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
- after ≥ 100 forward trades, the upper bound of the 95% calendar-month block CI of E is below 0 (the edge is negative beyond reasonable doubt; the month-block CI is used because trades of one trend are not independent, section 6);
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
| C20 stress | shared: S-a, S-b, S-c PASS; **S-d FAIL** (27.8% today; 15.2% even with the 55% entry cap); S-e 44.4% (24.2% with the cap), above 15% | shared | shared |
| C21 notional cap (55% decided, 50% candidate) | shared: **FAIL** (today up to 111% at current prices; cap not implemented; drift peaks 60.5% at 55%, 57.3% at 50%) | shared | shared |
| C19 minimums | **FAIL at S5 capital** (53% of trades below the exchange minimum); 11% at S6 | shared | shared |
| C14 backup restore | **INSUFFICIENT_DATA** (bucket ready, not deployed) | same | same |
| C15 evidence chain | **INSUFFICIENT_DATA** (1 chain verified, 0 exchange stop triggers) | INSUFFICIENT_DATA (paper) | INSUFFICIENT_DATA (paper) |
| C16 / C17 execution, data | PASS so far (30-day window not complete since the preset change) | PASS so far (paper) | PASS so far (paper) |
| C18 testnet execution | n/a (already on testnet) | **INSUFFICIENT_DATA** | **INSUFFICIENT_DATA** |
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
| A | **No** | C5 forward sample; C14, C15; C19 at S5 capital; C20 S-d and C21 FAIL; A-BTC barred by C4 | ~22 months for 100 trades (4.5/30d); A-ETH 50 trades ~24 months; A-BTC 100 trades ~40 months plus the diagnosis |
| GC | **No** | C1 and C2 FAIL (drawdown > 20%); C20 S-d and C21 FAIL; forward; C18 | Not eligible under the current preset |
| TS | **No** | C2 FAIL (73 trades, E 0.22R); C20 S-d and C21 FAIL; forward; C18 | Not eligible under the current preset |

These timelines are long because the engines trade rarely on only two coins. Shortening them requires lowering the evidence bar, a decision this file leaves to the owner, recorded in section 8 as a new version, never inferred from results. The forward samples of the three engines are correlated (one trend bet), so they cannot be added together to reach a minimum faster.

## 6. Statistical confidence (95% bootstrap CI, on R)

Same backtests as section 5, combined BTC+ETH run per engine at max 3 open, 10,000 resamples, seed 20261204.

### 6.1 Classic bootstrap (i.i.d. trades, kept unchanged from revision 3)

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

### 6.2 Block bootstrap (revision 4: trade order and time dependence)

The classic bootstrap treats trades as independent. Trend trades are not: trades in one trend win together, and trades in a range lose together. Three resampling methods are compared below.
- **MBB5 / MBB10:** moving blocks of 5 or 10 consecutive trades.
- **Month:** whole calendar months of trades resampled together.
- **ac1:** lag-1 autocorrelation of R.

Same samples and seed as 6.1, 10,000 resamples. Small differences from 6.1 in the i.i.d. column come from a fresh run.

| Engine | Sample | n | E | ac1 | i.i.d. E CI | MBB5 E CI | MBB10 E CI | **Month E CI** | i.i.d. PF CI | MBB10 PF CI | Month PF CI |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A | IS both | 262 | 0.48 | +0.03 | [0.22, 0.79] | [0.19, 0.78] | [0.19, 0.77] | [0.17, 0.83] | [1.56, 3.43] | [1.50, 3.43] | [1.43, 3.62] |
| A | IS BTC | 138 | 0.46 | −0.08 | [0.15, 0.80] | [0.19, 0.77] | [0.16, 0.71] | [0.15, 0.79] | [1.37, 3.63] | [1.41, 3.35] | [1.39, 3.59] |
| A | IS ETH | 124 | 0.50 | −0.03 | [0.08, 1.06] | [0.07, 1.02] | [0.10, 0.99] | [0.09, 1.02] | [1.22, 4.32] | [1.25, 3.94] | [1.24, 4.12] |
| A | OOS both | 111 | 0.34 | +0.13 | [−0.08, 0.84] | [−0.09, 0.88] | [0.03, 0.81] | **[−0.11, 0.85]** | [0.86, 2.93] | [1.05, 2.84] | [0.80, 2.93] |
| A | OOS BTC | 63 | 0.05 | −0.08 | [−0.33, 0.49] | [−0.23, 0.43] | [−0.13, 0.34] | **[−0.28, 0.40]** | [0.44, 2.10] | [0.77, 1.77] | [0.51, 1.86] |
| A | OOS ETH | 48 | 0.74 | −0.04 | [−0.06, 1.77] | [0.04, 1.75] | [0.19, 1.59] | **[−0.09, 1.74]** | [0.88, 5.70] | [1.36, 5.98] | [0.85, 5.60] |
| GC | IS both | 408 | 0.39 | −0.03 | [0.05, 0.78] | [0.06, 0.75] | [0.06, 0.73] | [0.05, 0.79] | [1.08, 2.33] | [1.09, 2.23] | [1.08, 2.33] |
| GC | IS BTC | 208 | 0.44 | −0.07 | [−0.05, 1.02] | [−0.03, 1.05] | [−0.07, 1.07] | [−0.02, 1.01] | [0.91, 2.78] | [0.89, 2.88] | [0.96, 2.76] |
| GC | IS ETH | 200 | 0.34 | −0.10 | [−0.10, 0.88] | [−0.08, 0.73] | [−0.07, 0.65] | [−0.09, 0.83] | [0.85, 2.55] | [0.88, 2.06] | [0.87, 2.40] |
| GC | OOS both | 162 | 0.44 | **+0.33** | [−0.09, 1.06] | [−0.18, 1.15] | [−0.15, 1.09] | **[−0.28, 1.32]** | [0.87, 2.75] | [0.78, 2.72] | [0.61, 3.29] |
| GC | OOS BTC | 82 | 0.28 | −0.06 | [−0.37, 1.12] | [−0.35, 1.01] | [−0.29, 0.84] | **[−0.43, 1.24]** | [0.49, 2.88] | [0.58, 2.26] | [0.41, 3.20] |
| GC | OOS ETH | 80 | 0.60 | −0.06 | [−0.17, 1.54] | [−0.10, 1.32] | [0.12, 1.12] | **[−0.19, 1.50]** | [0.76, 3.73] | [1.18, 2.91] | [0.73, 3.66] |
| TS | IS both | 194 | 0.41 | +0.20 | [0.11, 0.76] | [0.07, 0.83] | [0.08, 0.83] | [0.04, 0.85] | [1.33, 3.64] | [1.23, 4.00] | [1.11, 4.02] |
| TS | IS BTC | 93 | 0.56 | −0.02 | [0.07, 1.15] | [0.08, 1.17] | [0.09, 1.09] | [0.06, 1.14] | [1.22, 5.07] | [1.25, 4.70] | [1.18, 5.10] |
| TS | IS ETH | 101 | 0.27 | −0.07 | [−0.06, 0.67] | [−0.03, 0.65] | [−0.03, 0.63] | [−0.06, 0.68] | [0.82, 3.42] | [0.91, 3.21] | [0.81, 3.53] |
| TS | OOS both | 73 | 0.22 | **+0.34** | [−0.14, 0.64] | [−0.15, 0.75] | [−0.12, 0.70] | **[−0.18, 0.68]** | [0.64, 3.18] | [0.64, 3.27] | [0.52, 3.30] |
| TS | OOS BTC | 37 | 0.16 | −0.03 | [−0.20, 0.66] | [−0.12, 0.58] | [−0.15, 0.40] | **[−0.16, 0.58]** | [0.44, 3.63] | [0.58, 2.63] | [0.55, 3.16] |
| TS | OOS ETH | 36 | 0.28 | −0.03 | [−0.30, 1.02] | [−0.23, 0.95] | [−0.22, 0.68] | **[−0.25, 0.83]** | [0.30, 4.45] | [0.30, 3.10] | [0.40, 3.74] |

Reading:
- **Time dependence is real where it matters.** GC OOS (+0.33) and TS OOS (+0.34) have clear lag-1 autocorrelation; their month-block CIs are wider than the classic ones (GC OOS E [−0.28, 1.32] vs [−0.09, 1.06]). The classic CI overstates certainty for these two.
- **MBB10 narrows some small samples** (A OOS both [0.03, 0.81], A-ETH [0.19, 1.59], GC-ETH [0.12, 1.12]). This is an artefact: with 36-111 trades there are only a few distinct blocks of 10, so the resampled sets vary less than the real uncertainty. These narrower intervals are not evidence of an edge and must not be quoted as such.
- **The conclusion of 6.1 stands under the month block:** no OOS expectancy CI, of any engine or coin, excludes zero.
- Use: the month-block CI is the reference for TERMINATE (section 4). The classic table stays for comparison. Neither CI is a pass gate; C7's E − 1·SE > 0 is a separate gate (section 3).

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
| 2026-12-04 | Revision 3 | C20 S-d threshold ≤ 15% (FAIL today); new C21 total notional ≤ 59% of capital, fixed per engine; section 9 proposal with simulation | owner limit 15%; 59% derived arithmetically (15 / 25.1), not fitted to returns | Yes: 55% (revision 4) |
| 2026-12-04 | Owner decisions on revision 3 | **55% total notional** (not 59%); fixed shares A 27.5%, GC 13.75%, TS 13.75% of total capital (55% of each engine's own equity); no automatic reallocation; gap limit stays ≤ 15% in a 25% move; no capital transfer between engines; no strategy or stop change; live not approved | owner: 59% left only 0.2 points of margin; lower return accepted | — |
| 2026-12-04 | Forward counters | Series S (strategy signals, R) continues from the preset start dates; Series P (capped realisable portfolio) starts on the date the cap goes live (date to be recorded here); daily report splits full / reduced / skipped (engine allocation) / skipped (minimum) and before / after the limit | owner: the cap changes sizes, not signals; the realisable result must not be mixed with uncapped history | — |
| 2026-12-04 | Revision 4 | C21 at 55%; C20 recomputed per position at current prices; C19 minimum-notional check; C7 note (E − 1·SE separate from the CI); block bootstrap added, classic kept; TERMINATE uses the month-block CI; 40% stress reported against 15% | owner review of revision 3 | — |
| 2026-12-04 | Finding (revision 4 calculation) | **An entry-only 55% cap gives 60.5% peak notional and a 15.2% loss in a 25% gap**, above 15%, because winning positions grow after entry. An entry cap of 53% gives 14.8%. Open owner decision, section 9 | calculation, not a decision; the option chosen must be recorded here before implementation | — |
| 2026-12-04 | Finding (revision 4 calculation) | At S5 capital (575 USDT) 53% of trades fall under the exchange minimum notional; at 2,300 USDT 11% | calculation; S5 design is an open owner decision | — |
| 2026-12-04 | Owner direction on revision 4 (advice, not final approval) | D3 rejected; D2 not now; D1 re-evaluated at **50%** (A 25%, GC 12.5%, TS 12.5%); exchange minimum never worked around, `SKIPPED_MIN_NOTIONAL` recorded and not counted as executed; **S5 postponed** until a pre-set coverage; proposed one account with virtual allocation and a central atomic risk control | owner: 53% buffer too thin; S5 results at low coverage not comparable with the backtest | — |
| 2026-12-04 | Calculation (same dataset, 50/53/55%) | 50% at entry: peak 57.3%, 25% gap 14.4%, 40% move 23.0%, OOS 6.2%/yr; minimum-notional coverage 47% at 575 USDT, 87% at 2,300, 96% at 4,600 | section 9.2, C19; estimates, repo backtest pending | — |
| 2026-12-04 | Owner decisions on revision 4b | (1) **50% notional limit at entry** as design candidate (A 25%, GC 12.5%, TS 12.5%). It is a limit at entry, not a hard total exposure cap; historical peak 57.3%; 25% gap 14.4% and 40% move 23.0% are replay estimates, not a repo backtest. (2) **S5 coverage ≥ 95% overall and ≥ 90% per engine × coin**, denominator all valid signals, reported by count and by risk; skipped trades never counted as executed. (3) **One USDⓈ-M futures sub-account per engine**: no automatic transfers, master account read-only, any sub-account anomaly pauses all new entries. Opening sub-accounts and API permissions need separate security and operations approval. (4) S5 postponed until coverage and all other criteria pass. No approval for code, commit, push or deploy | owner. Coverage thresholds chosen after the coverage results were known (not independent; must not be changed to improve results). The single-account proposal withdrawn: futures one-way netting | — |
| 2026-12-04 | Owner decisions on the coverage curve | 95% overall and 90% per unit kept (not raised: that would change criteria after the results); units within 1 point flagged as WARNING; 9,200 USDT total capital recorded as an **estimated lower bound, not a requirement or funding decision**; GC-ETH ceiling 93.57% recorded as an open constraint; `SKIPPED_MIN_NOTIONAL` and `SKIPPED_ENGINE_ALLOCATION` reported separately; capital-coverage curve kept in C19; before S5: official exchange filters, a real order simulation with rounding, a coverage re-run, and coverage on forward data. Revision 4b is not a deployment approval | owner | — |
| 2026-12-04 | S5 capital definition | S5 capital is a **fixed amount verified by minimum-order coverage and operational requirements**, not 25% of planned full capital. 9,200 USDT is an estimated lower bound (A 4,600 / GC 2,300 / TS 2,300); not a capital requirement or funding decision until the official exchange filters and an order simulation are done. S5: ≥ 3 months and ≥ 30 executed live trades plus all other criteria. S6 capital and go-live by a separate written decision. Allocations kept; no transfers between engines | owner: S5 validates execution, risk control and operations, not a share of capital; the 25% rule implied about 36,800 USDT full capital. Documentation design decision only; no approval for code, commit, push, funding or deploy | — |
| 2026-12-04 | S5 trade count and sizing details | 30 executed trades counted in total across the three engines, with per-engine counts reported; concentration in one engine does not validate the others; skipped signals never count. The 50% limit at entry holds after quantity rounding and counts pending orders and partial fills | owner | — |
| 2026-12-04 | Next step (proposed, **not approved, not started**) | Validation stage, with separate approval: (1) the 50% limit at entry in the repo backtester; (2) official Binance Futures filters for the 9,200 USDT estimate; (3) order rounding and minimum-notional simulation; (4) the capital-coverage curve regenerated; (5) an independent review of the revision 4/4b results. Revision 4b stays a local documentation design until then | owner: stop revising the document, verify instead | — |
| 2026-12-05 | Production-filter results (owner approval to record them) | Official production filters (BTC step 0.001, min notional 50; ETH step 0.001, min notional 20). The 50% replay gives **8,050 USDT** as the mathematical minimum where both gates pass, and **9,200 USDT** as the operational evaluation scenario. Neither is an S5 approval, a capital decision or a go-live approval. The GC-ETH count bottleneck is recorded as an open finding (allocation, not capital); its ceiling of about 92-94% is a hypothesis. Demo/production differences added to C15/C18. Count and A are both reported; the dual gate is the owner's proposal, not yet adopted | owner, 2026-12-05. The validation stage (steps 1-2) is done: research package v4, independently reproduced up to v3.1 | — |
| pending | Dual coverage gate (count + A) adopted?; T18 code tests; full signal universe; GC-ETH bottleneck decision; final S5 capital; code approval | — | owner decisions | — |
| pending | Series P start date | — | recorded when the cap goes live | — |
| pending | Owner approval of v1 | — | — | — |

Diagnoses for C4-barred units (recorded before their forward evaluation):

| Unit | Recorded | Diagnosis and prediction | Confirmed on forward data? |
|---|---|---|---|
| A-BTC | — | none yet. The 2026-12-04 OOS analysis (PROGRESS.md) describes the failure: full initial stops in 35% of trades vs 15% IS, trades reaching +1R 37% vs 54%. A diagnosis with a cause and a forward-testable prediction still has to be written and accepted by the owner. | — |

## 9. Portfolio risk control: notional cap per engine (design only, not implemented)

### 9.1 Rule (owner, 2026-12-04)

- **When a new position is opened**, the engine's open notional at current prices, including the new position and its pending entries, must be ≤ X% of its own account equity.
  - X: **50% (design candidate, owner, 2026-12-04)**; 55% was decided first and rejected after the drift finding.
  - This is a **limit at entry, not a hard cap on total exposure**: open notional can rise afterwards through gains (historical peak 57.3% at 50%). No new entry is taken while it is at or above X.
- With the weights 0.5 / 0.25 / 0.25:
  - at 50%: A 25%, GC 12.5%, TS 12.5% of total capital;
  - at 55%: A 27.5%, GC 13.75%, TS 13.75%.
- Shares are fixed. When an engine is stopped, its share stays unused: no automatic reallocation and no capital transfer between engines.
- Sizing order:
  1. a new position is sized as today (risk ÷ stop distance, 95% margin headroom, leverage ≤ min(5, liquidation-safe));
  2. it is then reduced so the engine stays within its share;
  3. if the reduced position falls under the exchange minimum, no order is sent. The trade is recorded as `SKIPPED_MIN_NOTIONAL` (or `SKIPPED_ENGINE_ALLOCATION` when the engine has no room left within its fixed allocation) and kept in Series S as a shadow trade.
- The cap changes position size only: signals, stops, exits and R per trade are unchanged.

### 9.2 Mathematical check of 55%, 53% and 50%

**Arithmetic at entry.** In a 25% gap with stops failing, each position loses 25% of its notional, plus exit costs of 0.1% on the remaining 75%: 0.25 + 0.75 × 0.001 = **25.075% of notional**.
- 55% × 25.075% = **13.8%** of capital, under the 15% limit with 1.2 points of margin.
- In a 40% move the loss per notional is 0.40 + 0.60 × 0.001 = 40.06%, so 55% × 40.06% = **22.0%**. Revision 3 rounded this to 22.1%.

**Per position, at current prices.** The owner asked not to assume the same loss for every position, so the backtest was replayed every hour:
- every open position at its own current notional (quantity × that hour's close ÷ its engine's equity × weight);
- its own stop distance;
- its own direction.

Results:
- No stop distance in the data was wider than 25%, so max(gap, stop distance) equals the gap for every position.
- In the worst hours all open positions were on the same side: 2020-08 with the cap, 2023-08 without it. So "all positions against", "one market direction" and "conservative max(gap, stop)" give the same number.

**Drift: the finding of revision 4.** The cap is applied when a position is opened. A position that moves in its favour grows afterwards: a long whose price rises 10% has 10% more notional. So the open notional can exceed 55% without any new entry:

Same dataset for every row: replay of 1,210 A/GC/TS backtest trades 2020-26, positions valued at every hourly close. Fills, fees, slippage and funding are the backtester's. A reduced trade keeps the same fill price and its result is scaled by the size, which slightly overstates costs for smaller orders. Max DD is on closed-trade equity.

| Cap at entry | Peak open notional | 25% gap: all against | one direction | max(gap, stop) | 40% move, stops fail | Full / reduced / skipped (cap) | Return/yr full 2020-26 | Return/yr OOS 2025-26 | Max DD |
|---|---|---|---|---|---|---|---|---|---|
| none (today) | 110.9% | 27.81% | 27.81% | 27.84% | 44.4% | 1,210 / 0 / 0 | 21.7% | 19.6% | 9.3% |
| 55% (rejected) | 60.5% | **15.16%** | 15.16% | 15.18% | 24.2% | 880 / 313 / 17 | 15.7% | 8.3% | 7.8% |
| 54% | 59.8% | 15.0% | — | — | — | — | — | — | — |
| 53% (buffer too thin) | 59.2% | 14.85% | 14.85% | 14.86% | 23.7% | 860 / 330 / 20 | 15.3% | 7.4% | 7.8% |
| 52% | 58.6% | 14.7% | — | — | — | — | — | — | — |
| **50% (candidate)** | **57.3%** | **14.37%** | 14.37% | 14.38% | **23.0%** | 831 / 350 / 29 | 14.6% | 6.2% | 7.7% |

Reading:
- 50% leaves a 0.6-point buffer under 15% on this one historical path.
- The future peak can be higher than the historical one, so 14.4% is an estimate, not a guarantee. A repo backtest with the cap must confirm it.
- Cost: OOS return 6.2%/yr vs 8.3% at 55% and 19.6% uncapped.

The 2026-12-04 revision 3 figures (55%: 13.8%, drawdown 7.6%) used notional at entry price and missed this drift. Revision 4 replaces them.

**Engine stop check (current prices, hourly):**

| Engines running | 55%: peak / 25% gap / 40% move | **50%: peak / 25% gap / 40% move** |
|---|---|---|
| A, GC, TS | 60.5% / 15.2% / 24.2% | 57.3% / 14.4% / 23.0% |
| A, TS (GC stopped) | 46.4% / 11.6% / 18.6% | 43.1% / 10.8% / 17.3% |
| A, GC (TS stopped) | 45.5% / 11.4% / 18.2% | 42.7% / 10.7% / 17.1% |
| GC, TS (A stopped) | 32.3% / 8.1% / 12.9% | 30.5% / 7.7% / 12.2% |
| A only | 31.1% / 7.8% / 12.5% | 28.4% / 7.1% / 11.4% |

- No engine takes another engine's share. Each engine's peak is the same whether the others run or not.
- Where an engine is above its share (A only at 50%: 28.4% vs 25%), the cause is its own drift, not reallocation.

**Conclusions:**
- **The 55% entry cap does not keep the 25% gap loss at or under 15%: the result is 15.2%.** 50% at entry gives 14.4%.
- The 40% move with failed stops loses 23.0-24.2% under every cap considered, **above the 15% limit**. Only a notional of about 37% or less would keep a 40% move under 15% (15 ÷ 40.06 = 37.4%). This tail is reported in every review and is not limited by this design.
- All figures are a replay of backtest trades. They are estimates, not a repo backtest, and the future peak can be higher than the historical one.

### 9.3 Options for the drift

Owner evaluation, 2026-12-04:
- **D3 rejected:** it conflicts with the pre-set 15% limit.
- **D2 not now:** trimming winners changes the strategy's return distribution and would need its own backtest.
- **D1 re-evaluated at 50% instead of 53%:** 53% leaves only 0.2 points of buffer.

The owner's direction is advice on technical design, not a final approval; the final value is recorded in section 8.

| Option | What it means | 25% gap loss | Cost | Remarks |
|---|---|---|---|---|
| D1: lower entry cap to 53% | same rule, 53% instead of 55% (A 26.5%, GC 13.25%, TS 13.25%) | 14.8% | OOS return 7.4%/yr vs 8.3% | 0.2-point margin again, on one historical path. 50% gives 14.4% (0.6-point margin) |
| D2: 55% measured continuously, with a trim | when an engine's current notional goes above a ceiling (for example 60%), part of a position is closed back to 55% | ≤ 15% by construction (≤ 60% × 25.075% = 15.0%) | not simulated; it cuts winners | Closing part of a winning position changes trade outcomes, so it comes close to a strategy change. It would need its own version, backtest and approval |
| D3: keep 55% at entry, accept 15.2% | as decided, with drift reported | 15.2% | none | Conflicts with the owner limit ≤ 15%. Allowed only if the owner records an explicit exception in section 8 |

In every option, while an engine's current notional is at or above its cap, no new entry is taken for that engine. That is part of the rule (the remaining room is ≤ 0), not a gate.

### 9.4 Account structure (open owner decision)

**Owner's default proposal (2026-12-04):**
- one Binance account, with a virtual allocation per engine (A 25%, GC 12.5%, TS 12.5%);
- one central risk control over all engines:
  - total notional across all engines, including pending entry orders;
  - atomic reservation, so simultaneous orders cannot exceed the cap;
  - a stopped engine's allocation is not used by the others;
  - every trade tracked by engine_id and clientOrderId.

**Facts from the code and the exchange, for that decision:**
1. **Market.** The bot trades USDⓈ-M futures (longs, shorts, leverage). A Spot account cannot hold short positions or futures, so the account in question would be a USDⓈ-M futures account (or its sub-accounts), not Spot.
2. **Today:**
   - A trades on its own Binance futures testnet account;
   - GC and TS are paper (simulated, no Binance account);
   - so no two engines share an account now.
3. **The code refuses two engines on one account on purpose** (`src/db/accountRegistry.ts`).
   - Each testnet/live engine registers a fingerprint of its API key, and a second engine with the same key refuses to start.
   - Reason, from the code: the bot uses one-way mode. An account holds **one net position per symbol**, so two engines on one account trade, size and stop each other's positions:
     - A long BTC and GC short BTC cancel each other on the exchange;
     - A long and GC long merge into one position, and one engine's reduce-only close or stop acts on the merged position;
     - reconciliation from the exchange (the source of truth) can no longer tell which engine owns what.
   - Hedge mode only separates long from short, not engine from engine.
4. A single account with virtual allocation therefore needs more than a central cap:
   - a per-engine position ledger;
   - one order router for all engines, with atomic reservation (for example a row lock in the shared database);
   - netting rules and per-engine stops on a shared position;
   - changes to `protectOrClose()` and reconciliation.

   That touches `src/exchange/`, `src/engine/` and `src/risk/` deeply. It is a separate project with its own security review, not part of this change.

**Decision (owner, 2026-12-04): one Binance USDⓈ-M futures sub-account per engine** under one master account. It replaces the single-account proposal, which did not account for futures one-way netting.
- The total cap is the sum of the fixed per-engine caps, each enforced locally on its own account.
- There is no cross-engine race, so no atomic reservation between engines is needed. Pending entries are counted per account (9.5, T8).
- A stopped engine's sub-account simply stays idle: no reallocation by construction.
- Transfers between sub-accounts stay manual and owner-only.
- A read-only central check in the daily report sums all three accounts' open notional and the gap stress. A total above the cap triggers PAUSE for all engines (C21).
- This keeps the existing one-account-per-engine safety check and the engine's own clientOrderId prefix (`clientId()` already carries a per-engine tag).

| | Single account + virtual allocation | Sub-account per engine |
|---|---|---|
| Total cap enforced by | central atomic reservation | sum of fixed per-account caps |
| Positions of two engines on one symbol | netted or merged on the exchange | separate |
| Code change | large (router, ledger, stops, reconciliation) | small (sizing limit + report) |
| Existing safety check | must be removed | kept |
| Central view of total risk | built in | read-only sum in the daily report |

**Conditions of the sub-account architecture (owner, 2026-12-04):**

| Engine | Share of total capital (50% at entry × weights) | Account |
|---|---|---|
| A | 25% | own futures sub-account |
| GC | 12.5% | own futures sub-account |
| TS | 12.5% | own futures sub-account |

- No engine exceeds its own sub-account's allocation.
- An engine's unused capital is never moved to another engine.
- **No automatic transfers between sub-accounts.** Every transfer needs explicit owner approval and is done by the owner. The bot never holds transfer permission.
- **The master account only reads:** equity, open notional, open positions and pending orders of the three sub-accounts. Master-level reporting is read-only: no trading or transfer permission is used by it.
- An unexpected risk or a reconciliation error in **any** sub-account puts **new entries of all engines** in PAUSE. Open positions keep their stops (section 4).
- GC and TS are paper today, so no sub-account is opened for them now. This architecture is a design decision for when an engine moves to real futures execution.
- **Opening real futures sub-accounts and granting API permissions needs a separate security and operations approval.** It is not covered by this file or by any code approval.

### 9.5 Risk-sizing design (for the implementation step; not written)

**Config, `src/config.ts`:**
- New `MAX_NOTIONAL_FRACTION`, per engine, of its own equity. Default = the owner's final value (candidate 0.50; see 9.3 and section 8).
- Validation: 0 < value ≤ the recorded value. The engine refuses to start on an invalid value.
- The 2% risk and 5x leverage limits are unchanged.

**Sizing, `src/risk/sizing.ts`:**
- New inputs:
  - `openNotional`: Σ |positionAmt| × markPrice of all positions on the engine's account, plus open entry orders × their price;
  - `equity`.
- `room = cap × equity − openNotional`.
- `qty = min(riskQty, marginQty, room ÷ entryPrice)`, rounded **down** through `src/risk/precision.ts`. The 50% limit is checked again **after rounding**: the rounded quantity × price must still fit within the room.
- `openNotional` includes partially filled entries: the filled quantity counts as position, and the unfilled remainder counts as a pending order until it is cancelled or filled.
- If `room ≤ 0`: reject with reason `NOTIONAL_CAP`.
- If `qty × price` is under the exchange minimum: reject with reason `MIN_NOTIONAL`.
- The result carries the category: full, reduced, `SKIPPED_ENGINE_ALLOCATION`, `SKIPPED_MIN_NOTIONAL`.
- It is a sizing limit next to the 95% margin headroom, not a gate. `src/risk/gates.ts` stays at 8 gates.

**Engine, `src/engine/engine.ts`:**
- `openNotional` comes from the exchange (positions and open orders), not from local state. The exchange is the source of truth.
- If the mark price is missing or older than one candle, the entry is rejected (fail closed).
- Exits, stops, `protectOrClose()`, the kill switch and `clientId()` are not touched.

**Backtest, `src/backtest/`:**
- Calls the same sizing function, with `openNotional` at the current candle close. This keeps live/backtest parity.
- A repo backtest with the cap replaces the estimates of 9.2.

**Paper exchange, `src/exchange/paper.ts`:** reports the same position and mark-price data as Binance, so the cap behaves the same in paper.

**Reports (daily report, `paperReport.ts`):**
- the four trade categories;
- Series S, including shadow trades, and Series P with its start date;
- the current notional per engine, and the 25% and 40% gap loss from open positions.

**Open question, needed before the design is final:** does each engine run on its own Binance (sub-)account?
- The rule uses "its own account equity".
- If two engines share one account, each engine's equity and open notional must be separated by a slice, which is a larger design.

### 9.6 Test scenarios (to be written with the code; all must pass before review)

| # | Scenario | Setup | Expected |
|---|---|---|---|
| T1 | All six positions open | A, GC and TS each long BTC and ETH, entered in turn | each engine ≤ its share at entry; total ≤ the cap at entry; later entries are reduced, not refused, while room > minimum |
| T2 | Three engines active at the same candle | simultaneous signals in all three | each engine is limited only by its own account; no shared state; the result is independent of order |
| T3 | One engine stopped | GC stopped, A and TS signalling | A and TS limits unchanged (no reallocation); total ≤ 37.5% at entry (at 50%) |
| T4 | BTC and ETH in the same direction | one engine long both coins | both coins count toward the engine's notional; stress treats both as against |
| T5 | Stops fail | stress function with stops ignored, 25% and 40% moves | loss = Σ current notional × gap + exit costs; a report flag when above 15%; `protectOrClose()` behaviour unchanged |
| T6 | Below exchange minimum | reduced quantity under the minimum notional | no entry order and no stop order sent; recorded as "skipped: minimum"; no partial state |
| T7 | Drift above the cap | an existing position grew to 60% of equity | new entry rejected (`NOTIONAL_CAP`); the existing position and its stop untouched |
| T8 | Pending entry order | an unfilled entry order on the account | its notional is counted before the next entry is sized |
| T9 | Adopted or manual position | a position the engine did not open | counted in `openNotional` (exchange is the source of truth) |
| T10 | Stale or missing mark price | price older than one candle, or a failed request | entry rejected (fail closed); no order |
| T11 | Rounding | room just above a step size | quantity rounded down; never above the cap |
| T12 | Short positions | negative `positionAmt` | absolute value used; shorts count the same as longs |
| T13 | Equity falls | a drawdown lowers equity | room shrinks accordingly; no position is closed by the cap |
| T14 | Retry / idempotency | the same entry retried with the same `clientId()` | no double count of notional, no double entry |
| T15 | Invalid config | cap 0, negative, or above the recorded value | engine refuses to start |
| T16 | Parity | identical inputs to the backtester and the engine | identical quantity and category |
| T17 | Central check | three accounts' open notional summed above the total cap | report flag and PAUSE for all engines (C21); no position closed |
| T18 | Partial fill | an entry order partly filled, remainder still open | filled quantity moves to the open position, the remainder stays reserved as a pending order; total exposure never exceeds the allocation at any moment; the next entry is sized on the rest only |
| T19 | Limit after rounding | **test fixture** (not the real BTCUSDT filters): room allows 0.0149, stepSize 0.001 | rounded **down** to 0.014; notional recomputed after rounding; if it is over the room or under the exchange minimum, no order is sent |

### 9.7 Security-review scope (for the implementation PR)

**In scope:**
- `src/risk/sizing.ts`: the new limit, rounding, rejection reasons;
- `src/risk/precision.ts`: only if touched;
- `src/config.ts`: the new value and its validation;
- `src/engine/engine.ts`: where open notional and mark price come from, fail-closed paths, ordering against entry;
- `src/exchange/types.ts`, `binance.ts`, `paper.ts`: any new read of positions, open orders or mark price;
- `src/backtest/`: parity;
- the daily report and `paperReport.ts`: no secrets in the output;
- the tests T1-T19.

**Questions for the reviewer:**
- Can any error path send an order larger than the cap (fail open)?
- Can a sign error (short positions) or a stale price undercount notional?
- Can two engines on one account race each other?
- Is any stop, exit, kill-switch or `clientId()` behaviour changed?
- Is `gates.ts` unchanged?

**Out of scope, and must stay unchanged:**
- strategy files in `src/strategy/`;
- `src/risk/gates.ts`;
- the risk-per-trade and leverage limits;
- stops and exits;
- the kill switch;
- `.env` and keys.

### 9.8 Decision matrix for the notional control

| Item | Status |
|---|---|
| Notional limit at entry | 55% at entry **rejected** (15.2%); 53% **rejected** (buffer 0.2 points); **50% at entry: design candidate** (owner). Replay estimate: peak 57.3%, 25% gap 14.4%. Not a hard total cap; repo backtest pending |
| Fixed per-engine share | **Decided** (at 50%: A 25%, GC 12.5%, TS 12.5%) |
| Automatic reallocation between engines | **Rejected** |
| Capital transfer between engines | **Rejected** |
| Series S (strategy) counter | **Continues** from the preset dates |
| Series P (capped portfolio) counter | **New start** on the go-live date of the cap (date pending) |
| Drift handling | D3 **rejected**; D2 **not now**; D1 at **50%** under evaluation |
| 40% move, stops fail (23.0% at 50%) | **Reported, above 15%**; not limited by this design |
| S5 capital vs exchange minimum (C19) | **S5 postponed.** Coverage ≥ 95% overall and ≥ 90% per engine × coin, denominator all valid signals (chosen after seeing results; not to be changed to improve results). 9,200 USDT total capital = **estimated lower bound, not approved**; GC-ETH exactly at 90% (edge WARNING). `SKIPPED_MIN_NOTIONAL` and `SKIPPED_ENGINE_ALLOCATION` reported separately; minimum never worked around |
| GC-ETH count bottleneck | **Open finding.** Production filters: 89.6-91.8% across capital, not improving with capital. Cause: GC's allocation already used by its own BTC position (allocation skips, and minimum skips from leftover room). Ceiling of about 92-94% is a **hypothesis**. The threshold is not lowered |
| S5 definition | **Decided: fixed, verified amount.** Production-filter replay: 8,050 USDT is the mathematical minimum (both gates); 9,200 USDT (A 4,600 / GC 2,300 / TS 2,300) is the operational evaluation scenario. Neither is approved. S6 capital by a separate decision |
| Demo vs production filters | **Documented (C15/C18):** BTC step 0.001 vs 0.0001, price band ±3% vs ±5%, order limit 200 vs 10,000; testnet evidence does not cover production rounding |
| T18 / full signal universe | **Not tested / missing**; required before an S5 decision |
| Account structure (9.4) | **Decided: one futures sub-account per engine**; no automatic transfers; master account read-only; any sub-account anomaly → PAUSE of all new entries |
| Opening real sub-accounts, API permissions | **Separate security and operations approval** (not given) |
| Code, tests T1-T19 | Pending separate owner approval |
| Security review | Pending (scope 9.6) |
| Repo backtest with the cap | Pending |
| Live (S5) | **Not approved** |
