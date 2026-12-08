# Plan: (1) read-only check of the 710 recorded GC decisions, (2) forward L-exact monitoring (draft, 2026-12-05)

Plan only: no code, no file copy, no container, no deploy, no engine/position/T18/S5 change, no commit.
Accepted by the owner: forward L-exact; ≥ 20 closed GC trades as the first review threshold (not proof by itself); A testnet not used for GC; 575 USDT paper vs 2,300 USDT research scenario kept apart; fee, slippage and risk values not accepted from compose defaults.

---------------------------------------------------------------------------------------------------
## Part 1: the 710 recorded signal decisions

### 1.1 What the engine does (from the code)
- Each tick: `getClosedCandles(symbol, "1h", STRATEGY_WINDOW = 1000)`, then on a new closed candle:
  - with no position: `strategy.evaluate` (+ `explain` when there is no signal) -> one `signals` row per candle;
  - with a position: an IN_POSITION row.
- GC = `golden-cross(ema50/200) 1h` with the be2 overlay, warm-up 210.
  - LONG on the bar where EMA50 crosses above EMA200, SHORT where it crosses below; stop = close ∓ 3 × ATR14.
- **The EMAs are seeded at the start of the 1000-candle window.** The values depend on that exact window, so the replay must give the strategy the same 1000 closed candles, not a longer history.
  - The backtester does the same: `strategy.window ?? STRATEGY_WINDOW`; GC sets no window.
- A NO_SIGNAL row stores the `explain` text, e.g. "ema50 55093.09 below ema200 58476.03 (gap -5.79%)". So each row gives two checkable numbers, not just "no signal".

### 1.2 Data needed (read-only)
| Data | How | Note |
|---|---|---|
| `signals` rows of trader_gc since 2026-11-19 (symbol, candle_open_time, side, accepted, gate, detail, created_at) | one read-only SELECT on the VPS | ~710+ rows by now, small; full query in 1.5 |
| BTCUSDT and ETHUSDT 1h klines, from 1000 candles before 2026-11-19 13:00 to the last decision | data.binance.vision monthly + daily files with their CHECKSUMs | ~1,400 candles per symbol |
| Strategy code at the version the engine ran | git: image 0496ae9 (live) and the image before it, if the period spans a redeploy | the comparison uses the deployed code |
| Deploy times in the period | release-1 log / PROGRESS.md (decision rows start at release 6e5117e, 2026-11-19 13:39 UTC; later redeploys up to 0496ae9) | split the decisions by image; check that the GC strategy code did not change between those images |

### 1.3 Comparison and tolerances (fixed before running)
For each recorded row (symbol, candle_open_time):
1. Rebuild the window: the last 1000 closed 1h candles ending at that candle, from the archive.
2. Run the deployed `evaluate` and `explain`.
3. Compare.

| Check | Tolerance |
|---|---|
| Decision type (LONG / SHORT / no signal) | exact |
| `explain` EMA50 and EMA200 | equal after the same `fmt` rounding (identical text). If not identical, \|rel diff\| ≤ 1e-9 with a named cause, else fail |
| Gap % | identical text |
| Coverage | every closed candle since the start has exactly one row per symbol; none missing, none duplicated |
| Candle data | archive OHLC = what the engine used. A mismatch makes the row "data differs", not a strategy failure |

- **Result categories:** MATCH / DATA_DIFFERS (cause named) / CODE_VERSION (decision before a redeploy) / MISMATCH (unexplained).
- **Pass rule:** 0 MISMATCH, and every non-MATCH row has a named cause.
- **Scope statement:** this checks the signal layer only. All decisions so far are "no signal", so the cross case (an actual entry signal) is **not** covered.
  - To exercise the cross logic, the same code is run on historical crossings in the archive. That is only a code-equals-backtest check, not an engine check.

### 1.4 Expected sources of difference (listed in advance)
- **Kline fetch timeouts** (3 SYMBOL_ERROR events): the engine retried. The row should still match, and its `created_at` is later.
- **A redeploy inside the period:** the strategy code is the same unless the image changed it. Rows are split by image.
- **Archive vs REST kline differences:** rare. They count as DATA_DIFFERS only if the OHLC itself differs.

### 1.5 The read-only query (to be run by the owner in hPanel, or by me if a shell route is approved)
```
docker exec dailybot-db-1 psql -U trader -d trader_gc -At -F, -c "SELECT symbol, candle_open_time, coalesce(side,''), accepted, coalesce(gate,''), replace(detail, ',', ';'), created_at FROM signals WHERE candle_open_time >= 1795046400000 ORDER BY symbol, candle_open_time"
```
- SELECT only.
- No password is printed: `psql` runs inside the db container as the local user.
- Output is ~700 lines of CSV, pasted back or saved by the owner.
- 1795046400000 = 2026-11-19 00:00 UTC.

---------------------------------------------------------------------------------------------------
## Part 2: forward L-exact monitoring

### 2.1 Two separate result sets
| Set | Capital | What it is |
|---|---|---|
| **L-exact (paper)** | engine-st's own paper equity (575 USDT start, as it evolves) | must reproduce engine-st; validation only |
| **Research scenario** | virtual 2,300 USDT GC slice (label from the 9,200 reference; not funding, not an approval) | L-fixed, M0, M2, M3; never mixed with the paper numbers |

The paper balance is never changed.

### 2.2 What is captured, and how
| Data | When | How | Needs |
|---|---|---|---|
| engine-st `positions` (id, symbol, side, quantity, entry_price, entry_time, entry_candle_open_time, initial_stop, stop, stop_order_id, planned_risk, risk_amount, entry_quantity, exit_*, realized_pnl, fees) | hourly at HH:10 UTC | read-only SELECT | read-only DB role (see 2.4) |
| Paper account state (fills with client ids, fundingLog, stops, stopCreatedAt) | hourly | read-only SELECT of the `bot_state` row(s) | same |
| `signals` and `events` since the last snapshot | hourly | read-only SELECT | same |
| 1h and 1m contract klines, 1m mark klines, funding | daily, closed only | data.binance.vision + CHECKSUM | none (public) |
| PROD exchangeInfo | daily | public endpoint from the VPS | none |

- Snapshots go to the shadow's own storage only, never to engine tables.

### 2.3 Hourly trailing-stop record (design)
- GC trails once per closed 1h candle (`trailStop`): the stop moves only if it improves by at least one tick, with a new stop client id `…-S<candle base36>`.
- The engine ticks about every minute, and the move happens shortly after the close. An HH:10 snapshot sees every move of the candle that closed at HH:00, so one snapshot per candle loses nothing.
- **Recorded per open position per hour:** snapshot time, position id, stop, stop_order_id, and the candle the client id encodes.
- **Gaps:**
  - A missed snapshot is a gap and is reported.
  - The next snapshot still shows the latest stop and its candle, so only the intermediate value is lost, and that is flagged.
- **Cross-checks:**
  - The paper `stopCreatedAt` / client ids give the candle of each move.
  - L-exact's own stop path, computed from candles, must equal the recorded stop at each hour.
- **Historical scope vs forward scope, reported separately:**
  - historical: none (0 trades);
  - forward: every hourly step.

### 2.4 Permissions (each needs a separate approval)
- **A read-only Postgres role** (e.g. `shadow_ro`) with SELECT on trader_gc `positions`, `signals`, `events`, `equity`, `bot_state`. Nothing else.
  - Creating it is a DB change.
  - The existing API token is not used: it can flip the kill switch, which is more than read access.
- **The shadow job's own storage:** a separate schema/database or files on a separate volume.
- **A one-shot daily container** for the replay (architecture A) and a light hourly snapshot step. This is a deploy.

### 2.5 L-exact per trade (when engine-st trades)
1. **Detect:** a new `positions` row, or a POSITION_OPENED event.
2. **Signal:** L must have produced the same signal on the same candle (Part 1 logic).
3. **Inputs taken from the engine, not predicted:** entry minute (`entry_time`), equity at entry (backed out from `planned_risk` / risk per trade).
4. **Compare:** quantity (exact after Decimal floor with the day's filters), initial stop (exact), entry price inside the 1m mark bar × (1 ± slippage).
5. **While open:** hourly stop vs L's computed stop (exact), funding per settlement.
6. **At exit:** reason, 1m bar, price inside the contract bar ± slippage, fees, funding, realized PnL. Tolerances are as in SHADOW_L_VALIDATION_PLAN.md section 5.

### 2.6 Reporting rule
- Every report shows: closed trades n, of which within all tolerances k, explained m, **unexplained u**.
- **Status labels:**
  - **NOT EVALUATED:** n = 0.
  - **IN PROGRESS:** 0 < n < 20.
  - **FIRST REVIEW:** n ≥ 20 and u = 0. This is not "proven".
  - **FAILED:** u > 0 at any n. M0/M2 reporting stops until it is resolved.
- **Expected pace:** ~6.9 GC trades per 30 days in the backtest, in clusters. Today both EMA gaps are about −6%, so the first trade may take weeks. Reaching 20 trades can take several months; no date is promised.

### 2.7 Settings verification (before day 1)
- **Values needed:** TAKER_FEE, SLIPPAGE, RISK_PER_TRADE, PAPER_START_BALANCE, BINANCE_BASE_URL of engine-st.
- **Safe method:**
  1. First `docker ps --format '{{.Names}}'` to confirm the container name.
  2. Then `docker exec dailybot-engine-st-1 printenv TAKER_FEE SLIPPAGE RISK_PER_TRADE PAPER_START_BALANCE BINANCE_BASE_URL`.
- `printenv` with explicit names prints only those variables. None of them is a secret. It changes nothing in the container.
- **Do not use:**
  - `printenv` or `env` without names;
  - `docker inspect` (prints every variable, keys included);
  - `vps_docker_get`.
- If BINANCE_BASE_URL is empty, paper uses PROD public data. That is expected; the value is recorded either way.
- The values are recorded in the shadow manifest. A later change restarts the clock.
