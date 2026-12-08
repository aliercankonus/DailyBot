# Shadow GC: L-account validation plan and test scenarios (draft, 2026-12-05)

Scope: plan only. No code, deploy, commit, engine change, T18, S5 or capital decision.
Approved in principle: shadow design, architecture A (daily separate container), M0 reference, M2 candidate, M3 separate risk scenario, 90-day first look, ≥ 12-month rule for a model change.

## 1. What engine-st actually does (read from the code; L must copy this, not the backtester)
| Item | engine-st paper (`src/exchange/paper.ts`, `src/engine/engine.ts`) | Backtester |
|---|---|---|
| Entry fill | mark price (premiumIndex) at order time, plus slippage | next candle open, plus slippage |
| Stop trigger | 1m **mark** bars since the last check | strategy-interval candle, pessimistic |
| Stop fill | contract open on a gap; else stop + contract-mark basis at the bar open; plus slippage | stop price, minus slippage |
| Trailing | `updateStop` on each closed 1h candle; moved only if it improves by ≥ 1 tick; if already crossed: close at market | same rule, no tick check |
| Size | `sizePosition` from the paper wallet equity at entry (compounding), filters from market data | constant risk on backtest equity |
| Fee / slippage | `TAKER_FEE` (default 0.0005), `SLIPPAGE` from env | `DEFAULT_BACKTEST` |
| Funding | each settlement while open, rate × qty × settlement mark | 8h settlement on candle data |

So the shadow needs two L variants:
- **L-exact:** reproduces engine-st (paper fill model, engine-st equity, 1m mark/contract bars). Used only for validation.
- **L-fixed:** the same strategy on fixed capital with the shared shadow fill model. It is the like-for-like control for M0/M2/M3.
- An L-exact pass proves the strategy, sizing and cost logic; L-fixed vs L-exact differences then come only from the capital and fill-model choice, and are reported.

## 2. Phase 0: data inventory (read-only; before any code)
Run on the VPS, read-only. The owner can run them, or I can if approved; outputs contain no secrets.
1. `positions` of engine-st: count, first/last entry, closed/open, the columns `planned_risk`, `risk_amount`, `entry_quantity`, `fees`, `realized_pnl`.
2. `signals` of engine-st: accepted signals with gate, NO_SIGNAL and IN_POSITION rows per candle (completeness: one row per closed 1h candle per symbol).
3. `events`: counts per kind (POSITION_OPENED/CLOSED, PNL_BOOKED, TRAIL_*, FILLED_THROUGH_STOP, FUNDING_UNAVAILABLE, data-gap events).
4. Paper state in `bot_state`: fills (with client ids), fundingLog (kept 180 days), fundingPaid, stopCreatedAt, gap counters.
5. engine-st non-secret settings only: `TAKER_FEE`, `SLIPPAGE`, risk per trade, `PAPER_START_BALANCE`, market-data source (PROD or demo), SYMBOLS, interval. **Only these keys are printed; the env dump is never shown.**
6. Engine restarts and outages in the period (container start times, DATA_STALE / EXECUTION_UNSAFE events), so known gaps are excluded up front, not after seeing differences.

## 3. Known data gaps (stated now, not discovered later)
| Gap | Effect | Handling |
|---|---|---|
| Successful trailing-stop moves are not logged as events (`trailStop` only updates `positions.stop`) | historical stop paths cannot be compared step by step | historical: compare the final stop and the exit fill (its client id encodes the candle of the last stop, `S<candle36>`); forward: the shadow job takes an hourly read-only snapshot of open positions' `stop` |
| Binance publishes no historical exchangeInfo | past filters unknown | use own daily snapshots from day 1; before that, the two snapshots we have (PROD, DEMO), flagged as `FILTER_ASSUMED`; a one-step quantity difference with otherwise equal inputs is flagged `POSSIBLE_FILTER_CHANGE` |
| Real account commission needs a signed request (`/fapi/v1/commissionRate`) | the PROD rate cannot be read without a key | paper validation uses engine-st's `TAKER_FEE` (it is what paper charges); the PROD rate is checked once sub-accounts exist, with a read-only key: owner decision, not part of this plan |
| `fundingLog` keeps 180 days | older funding per trade only from `realized_pnl` | recompute from public funding history; compare per trade where the log exists |
| Paper premiumIndex mark at the fill second is not stored | entry price can only be bracketed by the 1m mark bar | tolerance below uses the bar range |

## 4. Data sources and integrity rules
- **Inputs:**
  - 1h and 1m contract klines, 1m mark-price klines, funding rates;
  - data.binance.vision daily/monthly files, with their published CHECKSUM files verified;
  - the VPS public API only to fill today's gap.
- **Closed candles only:** a candle is used only if its close time is before the run's cut-off. A file for the current UTC day is never used.
- **UTC normalisation:**
  - all times are stored as integer ms UTC;
  - the timestamp unit is detected per file (ms vs µs), and a mixed unit stops the run.
- **Missing, duplicate or out-of-order candles:**
  - the run stops for that day with `DATA_INTEGRITY` (symbol, interval, expected vs found open times);
  - no fill-forward, no interpolation;
  - the report shows the day as incomplete.
- **Determinism:**
  - each run writes a manifest: input file hashes, filter snapshot hash, config hash, code git sha;
  - re-running with the same manifest must give byte-identical outputs, else fail;
  - a changed input hash for a past day is an error, not a silent update.
- **Frozen at the 12-month start:**
  - data source, fee, slippage and funding policy;
  - model definitions and hashes;
  - capital label (9,200 USDT reference, not funding), evaluation criteria.
  - Any change restarts the clock.

## 5. L-exact reconciliation: tolerances (fixed before the first comparison)
Each engine-st closed position must match one L-exact position. Matching key: symbol, side, signal candle open time.

| Field | Tolerance | Why |
|---|---|---|
| Signal candle time and side | exact | pure strategy of closed candles |
| Every closed 1h candle per symbol has the same decision (signal / NO_SIGNAL / IN_POSITION) | exact | completeness |
| Initial stop | exact after tick rounding (relative 1e-9) | pure function |
| Entry time | same minute as the DB `entry_time` (input, not predicted) | engine tick timing is not modelled |
| Entry price | inside the 1m mark bar [low, high] × (1 ± slippage) of the entry minute; median absolute diff to the bar open ≤ 3 bps reported | premiumIndex second not stored |
| Quantity, given the engine's recorded equity (backed out from `planned_risk`) | exact (Decimal floor, same filters) | sizing logic |
| Quantity, with L's own reconstructed equity | ≤ 1 step and only if the equity difference < 0.1%; else fail | equity path |
| Final stop before exit | exact | trailing logic |
| Exit reason and exit 1m bar | exact | trigger logic |
| Exit price | inside the 1m contract bar range ± slippage; median ≤ 3 bps reported | basis / fill model |
| Fees | ≤ 0.01 USDT per fill | formula |
| Funding | same settlement count; ≤ 0.01 USDT or 1% per settlement | rate × qty × mark |
| Realized PnL per trade | ≤ 0.05% of entry notional, or fully explained by the field differences above | accumulation |
| Cumulative realized PnL | ≤ 1% of the sum of absolute trade PnL | drift |

**Pass rule:**
- 100% of trades are matched one to one, with no extra trades on either side;
- at least 95% of trades are inside every tolerance;
- every other trade carries a named, pre-listed cause (data gap, engine outage or restart, manual intervention, filter change, funding unavailable);
- **0 unexplained trades.**
- Any unexplained difference blocks M0/M2 reporting until resolved.

## 6. Test scenarios
Unit tests use small fixed candle fixtures; reconciliation tests use a frozen copy of real engine-st data.

**Data and integrity**
- TS-01: a forming candle (close time ≥ cut-off) is never passed to the strategy.
- TS-02: a missing 1h or 1m candle -> `DATA_INTEGRITY`, no trade decision for that day, nothing filled in.
- TS-03: duplicate or out-of-order candles -> `DATA_INTEGRITY`.
- TS-04: a µs-timestamp file and a ms file give the same normalised times; a mixed file stops the run.
- TS-05: a CHECKSUM mismatch on a downloaded file stops the run.
- TS-06: two runs with the same manifest give identical output hashes; a changed past input hash fails.

**Strategy and position logic (each account independent)**
- TS-07: on identical candles the shadow produces the same signals as `src/strategy` (it imports the same strategy object; no copy).
- TS-08: an account that skips a signal is flat and evaluates the next candle again; an account in a position does not evaluate.
- TS-09: four accounts on the same data never share state; changing M2's rule leaves L, M0 and M3 outputs byte-identical.
- TS-10: strategy exit takes precedence over a stop update on the same candle.
- TS-11: a trailing stop moving by less than 1 tick is not moved; a new stop already crossed -> close at market (`TRAIL_STOP_CROSSED`).

**Fills, costs, filters**
- TS-12: entry open already past the stop -> `GAP_INVALID`, logged, no position.
- TS-13: the stop triggers on the mark bar and fills at the contract price + basis (L-exact); a gap fills at the contract open.
- TS-14: the 1m bar range starts before the stop existed -> no trigger on that bar (paper rule).
- TS-15: fees and slippage are booked separately per fill; funding at each settlement while open, none at a settlement exactly at the exit time (rule copied from paper).
- TS-16: Decimal floor to step; `minQty`, `maxQty` and `MIN_NOTIONAL` rejects are categorised (MIN_QTY / MIN_NOTIONAL).
- TS-17: a filter change between two daily snapshots: trades before use the old one, after use the new one; days without a snapshot are flagged `FILTER_ASSUMED`.

**Allocation accounts**
- TS-18: M0 room = 50% × GC capital − open notional at the last close; M2 adds the 35% per-symbol cap; M3 halves the target. Fixed hand-checked cases, including both symbols open.
- TS-19: each signal has exactly one category: FULL / REDUCED / SKIPPED_ENGINE_ALLOCATION / SKIPPED_MIN_NOTIONAL / GAP_INVALID.
- TS-20: planned, policy and executed risk; A and B on a hand-checked case; realized and unrealized PnL reported separately.

**Safety**
- TS-21: static check that the shadow modules import no `Exchange` implementation (`binanceFutures`, `paper`), read no API-key variable and open no order or account endpoint.
- TS-22: the DB user is read-only; an attempted write to engine tables fails, and the test expects that failure.

**Reconciliation (golden data)**
- TS-23: L-exact against the frozen engine-st export, with the tolerances and pass rule in section 5.
- TS-24: L-fixed vs L-exact difference report (capital and fill model only); no pass/fail, explained per trade.

## 7. Order of work (each step needs your approval when code or the VPS is involved)
1. Phase 0 inventory (read-only queries). Result: how many engine-st GC trades exist, since when, and which gaps apply.
2. Freeze a golden export of engine-st data, with hashes.
3. Write the shadow core and tests TS-01 to TS-22. Code approval needed.
4. Run TS-23 offline here on the frozen export. Fix only shadow code, never the engine.
5. If L-exact passes: run L-fixed, M0, M2 and M3 on the same data and window.
6. Container for architecture A. Deploy approval needed.
7. The first complete, validated day becomes the start date. The 90-day first look starts; the 12-month clock starts with the frozen manifest.

Risk: if engine-st has only a few GC trades so far, TS-23 has a small sample. Phase 0 tells us; the pass rule stays the same, and the forward 90 days add trades.

## Addendum 2026-12-05: PROVISIONAL_CLOSE (from the 742-row check)
- **Finding:** in 20 of 742 GC decisions, the engine's EMA values are reproduced exactly when **only the decision candle's close** is changed, by −0.037% to +0.016%, always inside the candle's range.
  - Reading: the engine read a candle past its close time whose close was not final yet.
  - 6 of these come after 0496ae9.
- **New pre-listed cause `PROVISIONAL_CLOSE`** for L-exact. A row or trade qualifies only if:
  1. a single change of the decision candle's close reproduces every recorded value exactly (EMA50, EMA200, gap; for a trade also signal side and stop);
  2. the changed close lies within the final candle's high–low range;
  3. the record time is consistent with an early read (timing check, pending).
  - Anything else stays UNEXPLAINED.
- **Two questions kept separate:**
  - **(a) Validating current behaviour:**
    - L-exact compares against what the engine actually did. It reconstructs the engine's input with rule 1 and reports each case as PROVISIONAL_CLOSE.
    - A decision type that differs (signal vs no signal, or a different side) because of a provisional close is a reportable event of its own, not a pass.
  - **(b) Which standard the research accounts use:**
    - L-fixed, M0, M2 and M3 use **final candles only**, the same as the backtest, so the allocation comparison is not mixed with an engine timing artefact.
    - The difference between (a) and (b) is reported per decision.
- **No engine change.** Whether the engine should wait for a final candle is a separate decision, needing a code change and a replay check.

- 2026-12-05 update: timing condition confirmed on the 742 historical rows (all 20 DIFF rows recorded <= 6.9 s after the close, 0 of 620 rows at >= 10 s; z = -7.34). Forward rule: a PROVISIONAL_CLOSE claim also requires created_at within the first ~10 s after the close; otherwise UNEXPLAINED.

## Owner decision 2026-12-05: FINAL_CLOSE / PROVISIONAL_CLOSE
- Every shadow decision input is labelled with one of two candle types:
  - **FINAL_CLOSE:** the final candle (archive / CHECKSUM-verified, or a confirmed engine read after the fix).
  - **PROVISIONAL_CLOSE:** a decision the engine made on a not-yet-final close after the candle's close time.
- A difference is a pre-listed PROVISIONAL_CLOSE **only if all three hold**:
  1. created_at is within 10 s after the candle close;
  2. the implied close lies inside the same candle's final high–low range;
  3. the recorded EMA50, EMA200 and gap (for a trade also side and stop) are reproduced exactly with that close.
  - If any one fails, the row is **UNEXPLAINED**.
- **Main performance comparisons (L-fixed, M0, M2, M3) use FINAL_CLOSE only.** PROVISIONAL_CLOSE appears only in L-exact (validation of current behaviour) and in a separate per-decision count.
- **Method note:** timing + EMA reproduction show a strong association. Direct proof that the Binance REST endpoint returned a non-final close needs independently captured raw reads. These come from the forward evidence step in `step3/FINAL_CANDLE_FIX_PLAN.md`; until then the cause is "strongly supported", not "proven".
- After a final-candle engine fix is deployed, the expected count of PROVISIONAL_CLOSE rows is 0. Any such row after the fix is an engine defect, not an explained difference.
