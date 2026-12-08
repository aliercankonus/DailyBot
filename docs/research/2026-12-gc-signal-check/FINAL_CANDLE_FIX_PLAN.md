# Plan: the engine decides only on final candles (draft, 2026-12-05)

Plan only. No code, no backtest rerun, no shadow code, no container or deploy, no T18/S5, no commit.

## 1. Problem (evidence)
- In 20 of 742 GC decisions the engine used a non-final close of the decision candle.
  - Each is reproduced by one close change within the candle's range.
  - All 20 were recorded ≤ 6.9 s after the close; 0 of 620 rows recorded ≥ 10 s differ (z = −7.34).
  - The effect is present both before and after 0496ae9.
- **Code cause:**
  - `BinanceFutures.getClosedCandles` (src/exchange/binanceFutures.ts:195) treats a candle as closed as soon as `closeTime < serverTime`.
  - `Engine.onCandle` (src/engine/engine.ts:827) processes the newest candle on the first tick that sees it, then sets `lastProcessed`.
  - The final version of that candle is therefore never re-evaluated.
- **Scope:** `onCandle` is shared, so this applies to all three engines:
  - A (4h, testnet);
  - GC (1h, paper);
  - TS (4h, paper).
  - It covers entry decisions, `shouldExit` (A's time stop), `trailStop` and the be2/befee overlays: every closed-candle decision.

## 2. What "final" can mean on Binance REST
- `/fapi/v1/klines` has **no finality flag**. Only the websocket kline has `x` (closed), and that flag does not guarantee a final close either.
- A fixed wait (e.g. 10 s) matches the data seen so far, but it is not a guarantee. As you noted, it is not used alone.
- **Practical definition (proposal):** a candle is FINAL when two reads of it, taken at least `CONFIRM_GAP` apart and the later one at least `MIN_SETTLE` after its close, return the same fingerprint.
  - Fingerprint = open, high, low, close, volume, quote volume, **number of trades**, taker buy volume (kline fields 1–5, 7, 8, 9).
  - The trade count and volume change with any late trade, even when the close does not.
- This is a stability proof, not a guarantee from Binance. Its strength is measured forward (section 6, R6) and reported as such.

## 3. Proposed design
### 3.1 Exchange layer (`src/exchange/binanceFutures.ts`)
- `parseKline` also reads `quoteVolume` (r[7]) and `trades` (r[8]) into optional `Candle` fields. They are optional so the CSV, backtest and research code are not affected.
- `getClosedCandles` keeps its contract: closed = `closeTime < serverTime read before the klines`. Its name stays truthful ("closed", not "final").
- No sleep or extra request inside the exchange.

### 3.2 Engine (`src/engine/engine.ts`, `onCandle`): candle confirmation before any decision
- Per symbol, in memory: `pending = { openTime, fingerprint, firstSeenAt }`.
- On each tick, after `getClosedCandles`:
  1. If `last.openTime <= lastProcessed`: return, as today.
  2. If there is no pending entry for this candle, or its fingerprint differs: store or replace it, emit `CANDLE_REVISED` if it differed, and return (no decision this tick).
  3. If the fingerprint is the same, `now − pending.firstSeenAt ≥ CONFIRM_GAP` and `now − last.closeTime ≥ MIN_SETTLE`: the candle is FINAL. Run the existing path unchanged (in-position, exit, trail, evaluate, gates, entry), using the candles of this read.
- **Proposed values:**
  - `MIN_SETTLE` = 30 s: 3× the observed edge, and far below the 15-min `maxCandleDelayMs`.
  - `CONFIRM_GAP` = 1 tick: the next tick, ~60 s, at least 15 s.
- **Expected decision time:** ~60–120 s after the close, instead of 0–60 s today. No sleep inside the tick, so stop management for other symbols is never delayed.
- **Persistent instability:**
  - The pending entry keeps being replaced. The existing `dataFresh` check (`now − closeTime ≤ 15 min`) still applies at decision time.
  - After 15 min of instability the candle goes through the existing DATA_STALE path and is recorded like today.
  - No new gate (the cap stays at 8). Confirmation is an input-readiness rule like "candle not yet closed", not a strategy or risk filter.
- **Restart:** pending is in memory only. After a restart the first read starts confirmation again. The cost is one extra tick, never a wrong decision; nothing is added to the DB.
- **Unchanged:**
  - Client ids: stop ids still use the candle `openTime`, so retries stay idempotent.
  - `protectOrClose`, risk limits, gates, strategies, funding attachment, `lastProcessed` semantics, the weights engine (1d) and the report readers.
- **Paper:** paper delegates `getClosedCandles` to the PROD market data, so GC and TS get the same rule. Paper stop triggers on 1m mark bars are a separate path and are not affected.

### 3.3 Evidence logging (diagnostics only)
- **`CANDLE_REVISED` event** when a later read differs from the first: symbol, candle, both fingerprints, the seconds after close of each read. This is the independently captured raw evidence your method note asks for.
- **The signal row's `detail`** gets a suffix `| final@+NNs` (confirmation delay). No schema change.
- If a schema change is preferred instead: a nullable `confirmed_at` column via `IF NOT EXISTS`. This needs separate approval; it is not needed.

## 4. Alternatives considered
| Option | Why not chosen (or chosen) |
|---|---|
| Fixed wait of N s after close, single read | simple, but it assumes the observed edge is universal; no evidence of finality |
| Sleep + re-read inside the same tick | blocks the tick (stops of the other symbols); same evidence quality as cross-tick |
| Websocket kline `x=true` | new long-lived connection, reconnect logic and new failure modes; `x` is not a finality guarantee |
| Rebuild the 1h close from 1m klines | the 1m klines have the same late-close property; double reads |
| **Cross-tick fingerprint confirmation + MIN_SETTLE (chosen)** | no sleep, no new connection, no new request (the tick already reads the klines), measurable |

## 5. Side effects
1. **Entry timing:** entry moves ~1 min later. The backtest enters at the next candle's open; live already enters 0–60 s later, and will now enter ~60–120 s later. The price cost is measured in R4. Old backtest results are not accepted automatically.
2. **Signal changes:** only on candles where a provisional close crosses the decision boundary (EMA gap within ~0.04%). This is rare, but it hits exactly the GC cross candles. R3 gives an upper bound.
3. **A (testnet, real orders on testnet):** `shouldExit`, time stop and trailing all move by the same ~1 min. A's results so far were produced under the old behaviour; label them accordingly.
4. **Trailing stops:** the stop is updated ~1 min later after each close. The position stays protected the whole time (the old stop remains).
5. **Gates and data freshness:** DATA_STALE comes into play only after 15 min of instability; this is expected to be extremely rare and is counted.
6. **API load:** no extra request; the fingerprint comes from the read already made.
7. **Tests:** engine tests that expect a decision on the first tick need a second tick (the confirmation). They are updated explicitly. No test default switches confirmation off, because that would leave the path untested.
8. **Comparability:**
   - Decisions before the deploy are labelled "old candle standard" in reports.
   - L-exact uses the old rules (with PROVISIONAL_CLOSE) before the deploy and FINAL_CLOSE only after it.
9. **Rollback:** redeploy the previous image. No feature flag, because a flag would be an override path, and the CLAUDE.md rule on exceptions applies.

## 6. Replay and test plan (each step reported before the next)
| Id | What | Data | Pass condition |
|---|---|---|---|
| R0 | **Read-only probe, optional, before any code** (needs approval): a small script polls `/fapi/v1/klines` for BTC/ETH 1h every 1 s from HH:00:00 to HH:01:00 for ~48 h and logs fingerprint changes. Not the engine, no orders, public endpoint. | live public REST | gives direct proof of non-final closes, with how often and how long; fixes MIN_SETTLE on evidence |
| R1 | Unit tests: a fingerprint change blocks the decision; a stable read decides on the confirmation tick; MIN_SETTLE is respected; restart while pending; symbols independent; trail and exit use the confirmed candle; stop client ids unchanged; gate count still 8; existing `getClosedCandles` tests unchanged | fakes | all green, `npm run typecheck` clean |
| R2 | **Provisional injection:** a fake exchange returns, for the first 0–7 s after the close, the provisional close that `lastclose.mts` inferred for each of the 20 rows, then the final candle | archive + 20 inferred closes | new engine: 742/742 MATCH against the archive; old engine reproduces the 20 DIFF rows (shows the test can fail) |
| R3 | **Fragility bound:** for each closed candle 2021→2026, change the close by ±0.04% and check whether the decision (GC entry, A/TS entry and exit, trail level) changes | archive | count and list of fragile candles per strategy, i.e. the most signals the fix could change; reported, not "pass/fail" |
| R4 | **Entry-delay cost:** backtest entries at the open vs at open +60 s and +120 s (1m klines), same signals | archive 1m/1h/4h | PnL, PF, DD, trade count per strategy, full period and out-of-sample from 2025-01-01, as a delta to today; recorded in PROGRESS.md |
| R5 | `npm test`, `npm run typecheck`; `/e2e-code-review` including the security reviewer (src/engine and src/exchange change) | repo | no open finding of severity important |
| R6 | **Forward on GC paper first** (separate deploy approval), then TS, then A | live | post-fix rows: 100% MATCH against the archive, 0 PROVISIONAL_CLOSE; count of CANDLE_REVISED; confirmation delay p50/p99; 0 DATA_STALE caused by instability (or each one explained) |

- **Backtest code:** unchanged. It already uses final candles, which is the target standard.
- **R4 is research only:** it measures the cost of the later entry without changing the backtester. If you later want the backtest to model the delay, that is a separate change, and per CLAUDE.md it needs a rerun and the out-of-sample result in PROGRESS.md.

## 7. Order and approvals
1. Approve this plan, and decide on R0 (probe yes/no).
2. R0 (if approved), then fix MIN_SETTLE from its data.
3. Code + R1/R2 on a branch, no deploy.
4. R3/R4 research report.
5. R5 review.
6. Separate deploy approval for GC paper (R6); TS and A follow only after a GC result.

## 8. Open questions for you
- R0 probe: run it before coding? (recommended: yes; it turns "strongly supported" into direct evidence)
- MIN_SETTLE 30 s and CONFIRM_GAP one tick: OK as starting values, to be fixed after R0?
- Signal `detail` suffix (no schema change) vs a `confirmed_at` column (schema change)?

---------------------------------------------------------------------------------------------------
# Revision 2, after the owner review (2026-12-05)
Status:
- The owner approved R0 (read-only measurement) only.
- No engine code, tests, backtest, shadow, DB change, container, deploy, commit or push.
- Sections 2–3 above are now **hypotheses**; the mechanism is chosen only after R0 and the WS study.

## R2.1 R0 measurement (approved), status: script ready, NOT YET RUN
- **Where it runs:**
  - This cloud session cannot reach `fapi.binance.com`: HTTP 451, restricted location. So R0 cannot run here.
  - It must run on the VPS **host**. That is the same IP the engines already use for PROD market data; no container is involved.
  - Running it is the owner's step in the hPanel terminal. I have no exec route to the VPS (stated earlier).
- **Script:** `step3/r0/r0_probe.py`, Python 3.8+ standard library only. sha256 is in the report.
  - Public endpoints only: `/fapi/v1/time` and `/fapi/v1/klines`.
  - No API key, no order endpoint, no DB, no engine, no Docker.
- **Schedule per hourly close T (server time):**
  - reads at T+0, +1, … +60 s (every second), then +120, +300 and +600 s;
  - targets: BTC and ETH 1h; at 4h closes also the 4h candle (A and TS);
  - `startTime = candle open, limit = 2` returns exactly the target candle plus the forming one.
- **Recorded per request (raw, verbatim, JSON lines, one file per close):**
  - local send and receive time (ms);
  - HTTP status;
  - `X-MBX-USED-WEIGHT-1M` and `Date` headers;
  - the **full response body** (all kline fields: openTime, OHLC, volume, closeTime, quote volume, trade count, taker volumes).
  - Server time is read each second; its offset dates every read in server time.
- **Rate safety:**
  - ≈ 192 requests per close (320 at 4h closes), ≈ 10,750 in 48 h;
  - peak ≈ 3–5 requests per second, during the first minute only.
  - On HTTP 418/429 the rest of that close is skipped and logged.
  - The measured header weight covers the whole IP, engines included, and is reported.
  - The weight per request and the IP limit are from my knowledge, **not verified**: the Binance docs host is not reachable from this session. The header measures the real value.
- **Analysis (`analyze`), using the +600 s read as the reference:**
  - candles with any post-close change, and how many of those changed the close itself;
  - time of the last non-final read (median, p90, max), and counts still non-final at ≥ 10, 30, 60, 120, 300 s;
  - for the rule "two identical reads, the later ≥ 30 s, gap ≥ 15 s": accepted pairs, and how many were accepted but not final;
  - a full list of each changed candle with its versions;
  - sha256 of every raw file. The raw files stay on the VPS for audit.
- **Limits of R0, stated in advance:**
  - 48 closes × 2 symbols (+ 24 4h reads) is a small sample, and a change after +600 s is invisible to it.
  - It cannot prove finality; it measures the distribution.
  - Between +60 and +120 s there are no reads, so a change there is seen only as "changed by +120 s".
- **Dry run here:** a local mock server (`step3/r0test/mock.py`) imitating both endpoints, with a provisional close for 2 s. The run and analysis both work: 4 candles detected, versions listed.

## R2.2 WebSocket `x=true`: feasibility (study only, no code)
- **Facts I could verify** (official Binance connector source on GitHub; the docs host was unreachable):
  - stream `<symbol>@kline_<interval>`;
  - base `wss://fstream.binance.com` (`/ws` or `/stream`);
  - "push updates to the current klines every 250 milliseconds".
- **From my knowledge, not verified here:**
  - payload `k.x` = "is this kline closed", `k.n` = trade count;
  - connections are cut after 24 h; server ping, client must pong;
  - Binance has announced changes to USDⓈ-M WebSocket routes. To be checked against the docs before any design.
- **What `x=true` would give:**
  - the exchange's own "closed" event with the full final kline in the payload;
  - it arrives right after the close, so there is no 30–120 s wait.
  - **Not known:** whether the `x=true` payload can still be revised afterwards (the REST effect may come from the same source). This needs measuring too (R0b below).
- **Fit with the current architecture:**
  - The engine is a stateless 60 s polling loop.
  - WS needs a long-lived connection per engine (or a shared market-data process), reconnect with gap backfill over REST, and liveness monitoring.
  - It also needs a rule for when WS is down: fall back to REST stability, never "decide anyway".
  - This touches `src/exchange/` (a new interface method) and the engine tick, which is a larger change than REST stability.
  - The paper exchange uses the same PROD market data, so all three engines would gain the WS dependency.
- **Proposal R0b** (needs separate approval, after R0):
  - a read-only WS recorder on the VPS host for 48 h, logging the `x=true` message plus REST reads at +60/+120/+600 s of the same candle.
  - It needs a WebSocket client (not in the Python stdlib), i.e. a package installation on the host. That is why it is not part of R0.
- **Decision rule:**
  - REST stability alone, if R0 shows changes end well before 30 s and no false accepts;
  - WS (with REST fallback) if REST shows late or long revisions, or false accepts.

## R2.3 Verification record (owner preference: a separate auditable record)
- **Proposed table `candle_confirmations`** (one per engine DB, `CREATE TABLE IF NOT EXISTS`, so `schema.sql` stays idempotent):

| Column | Meaning |
|---|---|
| symbol, interval, candle_open_time | which candle (unique together) |
| first_observed_at | first read after the close (ms) |
| confirmed_at | when it was confirmed, or null |
| first_payload_hash, confirmed_payload_hash | sha256 of the canonical kline row of each read |
| first_payload, confirmed_payload | the raw kline rows themselves (small JSON), so a hash can be checked and the changed fields shown |
| reads | number of reads until the decision |
| confirmation_method | REST_STABILITY or WS_FINAL |
| status | CONFIRMED / REVISED (confirmed after at least one change) / UNCONFIRMED (no confirmation before DATA_STALE) |

- **Link:** every `signals` row and every candle-driven action (exit, trail) refers to the confirmation by (symbol, interval, candle_open_time). A decision without a CONFIRMED/REVISED row is an engine defect, and that is testable.
- **Writes:** diagnostics only. A failed write never delays stop management (same rule as `recordSignal`). It is counted, and a missing row is reported as a gap.
- **Without a schema change:** the same fields could go into `events` (detail JSON). It is weaker: no unique key and no join guarantee. Not recommended.
- **This is a DB schema change:** separate approval at the coding stage.

## R2.4 Test plan changes
- **All three engines, mandatory:** R3 (fragility), R4 (entry/exit/trail delay cost) and regression tests run for A (trendlvfcd+timestop+befee, 4h), GC (gcross1h+be2, 1h) and TS (tsmom4h, 4h). A GC paper result alone is not enough for TS or A.
- **R2 is not sufficient alone.** The 20 cases are NO_SIGNAL only.
- **R2b:** a provisional-close injection on historical candles where each strategy actually acts:
  - GC crossovers (LONG and SHORT);
  - A breakouts and time-stop exits;
  - TS entries and flips;
  - be2/befee break-even moves;
  - trailing-stop updates.
  - Each is run with a close shifted inside the candle range during the first seconds, then the final close.
  - **Pass:** the new engine acts exactly as on the final candle (same side, entry candle, stop, client id). The old engine shows the difference wherever the shift crosses the boundary, which proves the test can fail.
- **R1 additions:**
  - **DATA_STALE:** a candle that never stabilises for 15 min produces **no** decision, entry, exit or trail on that candle, and is recorded as UNCONFIRMED. The next candle is processed normally.
  - Restart during confirmation.
  - Confirmation record written for every decision.
- **Values:** `MIN_SETTLE` 30 s, the gap of 1 tick (≥ 15 s) and the 60–120 s delay stay **test hypotheses** until R0 (and R0b, if run).

## R2.5 Order (updated)
1. Owner runs R0 on the VPS host (commands in the report); 48 h + 10 min.
2. Owner runs `analyze` and pastes its output; I report and stop.
3. Decision: REST stability vs WS (R0b if needed), and the values.
4. Separate approvals: coding (incl. the `candle_confirmations` schema), R1/R2/R2b, R3/R4 for A/GC/TS, review, then deploy GC → TS → A.

---------------------------------------------------------------------------------------------------
# Revision 3: owner review on the market (Spot vs USD-M), rate safety (2026-12-05)
## R3.1 Which feed R0 must measure: USD-M futures, not Spot (evidence)
- The owner asked to switch to Spot (`api.binance.com/api/v3/klines`). The repo shows the engines use **only** USD-M futures:
  - **Binance paths in `src/`:** every one is `/fapi/v1/*` or `/fapi/v2/*`: klines, time, exchangeInfo, premiumIndex, fundingRate, markPriceKlines, order, algoOrder, positionRisk. There is **no** `/api/v3` reference anywhere.
  - **`src/config.ts`:**
    - paper market data is hard-wired to `https://fapi.binance.com` (line 116);
    - live allows only `https://fapi.binance.com` (line 17);
    - testnet market data is limited to fapi / demo-fapi / testnet.binancefuture (line 20).
  - **CLAUDE.md:** "Binance USDⓈ-M futures trading bot (long + short)". Funding, mark price, shorts and leverage do not exist on Spot.
  - **The 742-row check** reproduced 722 rows exactly from data.binance.vision **USD-M futures** archives. Spot prices differ from the perpetual's (basis), so this match would not occur with Spot candles.
- **Therefore:** R0 keeps `fapi.binance.com/fapi/v1/klines`, and the server time comes from the same API (`/fapi/v1/time`); the local clock is never the reference.
  - A Spot measurement would measure a different feed, which no engine reads.
- `data-api.binance.vision` is a Spot market-data mirror, so it is not applicable either. The VPS already reaches fapi (the engines run there).
- **Self-check added:** at start the probe reads `/fapi/v1/exchangeInfo` and refuses to run (STOPPED) unless BTCUSDT and ETHUSDT are listed as `PERPETUAL` contracts. That proves it is the USD-M perpetual feed.

## R3.2 Rate-limit safety (shared IP with the engines)
- **Hard stop, no retry, exit code 3, reason written to `/root/r0/STOPPED`**, on any of:
  - HTTP 418, 429 or 403;
  - any `Retry-After` header;
  - the IP's used weight (`X-MBX-USED-WEIGHT-1M`, engines included) above **50%** of the limit read from exchangeInfo;
  - 10 consecutive network errors.
- **Load:**
  - ≈ 3 requests per second (5 at 4h closes), during the first minute after the close only. Then 3 single reads at +2/+5/+10 min, and nothing for ~49 min.
  - With weight ≈ 1 per request (klines with limit 2, time), that is ≈ 180–300 weight in the busiest minute.
  - The weight per request is my knowledge and unverified; the real limit is read from exchangeInfo, and the real use is logged from the header.
- **Engine traffic** is mostly once per 60 s tick (1000-candle klines, mark price, account reads), so it is not concentrated in the same second.
  - The 50% stop leaves at least half the limit to the engines even in the worst case.
  - The engines' own retry logic is unchanged.
- The analysis reports max / p99 / median header weight, the request count by HTTP status, and the STOPPED reason if any.

## R3.3 Mock tests (local mock of fapi time / klines / exchangeInfo; `step3/r0test/mock.py`)
| Case | Result |
|---|---|
| normal | runs to the end; 4 candles with a provisional→final change detected, versions listed; exchangeInfo limit 2400 and PERPETUAL logged |
| HTTP 429 | stopped, exit 3, "HTTP 429" |
| HTTP 418 | stopped, exit 3 |
| HTTP 403 | stopped, exit 3 |
| used weight 1300 of 2400 | stopped, exit 3, "used weight 1300 > 50%" |
| Retry-After header with HTTP 200 | stopped, exit 3 |
| symbols not PERPETUAL (a Spot-like exchangeInfo) | refused to start, exit 3 |
| no server at start | exits with "cannot read server time; nothing started" |
| server dies mid-run | stopped after 10 consecutive network errors, exit 3 |
| analyze after a stop | prints the STOPPED reason and the request statuses |

- **Script:** `step3/r0/r0_probe.py`, 251 lines, sha256 `49e2b96e011259ad958404bc98d9e064da03dc2614680895ef622a0b345909a8`.
- Not run on the VPS. Waiting for the owner's decision on R3.1.

---------------------------------------------------------------------------------------------------
# Revision 4: R0 probe v2 after the owner's code review (2026-12-06)
- **Scope:** scratchpad only. Not run on the VPS; no request to Binance; no engine, DB, container, deploy, commit or push.
- **Script:** `step3/r0/r0_probe.py` v2, 433 lines, sha256 `8a9884d1c26a7f934d03e70c22ee65b2bd85e43968e95f2a95302fe031dff51e`.
- **Tests:** `step3/r0test/mock.py` + `runtests.sh`; results in `step3/r0test/RESULTS.txt`.

## Fixes
| # | Finding | Fix |
|---|---|---|
| 1 | an incomplete run could look successful | `analyze` ends with **INTEGRITY: PASS / INCOMPLETE / FAILED** (exit 0/1/2): FAILED = STOPPED, foreign or mixed run_id, no manifest; INCOMPLETE = no COMPLETED marker, a planned close with no record, a candle without a valid reference, or VALID < 95% of the expected observations |
| 2 | silent fall back to the local clock | an observation without a successful `/time` read in the same slot is **NO_SERVER_TIME** and excluded |
| 3 | late reads not in the verdict | every request has its own planned time, `send_ms` and `lag_ms`; a kline sent > 1,000 ms after plan is **LATE** and excluded |
| 4 | HTTP 5xx not counted | 10 consecutive failures (network error **or 5xx**) stop the run |
| 5 | missing weight header skipped the check | any response without a valid integer `X-MBX-USED-WEIGHT-1M` stops the run |
| 6 | exchangeInfo not raw | the original response is kept verbatim in `exchangeinfo-raw.json` (sha256 in the manifest); the parsed summary is separate |
| A | +600 s treated as final | named **REFERENCE_SNAPSHOT**; **STILL_CHANGING_AT_REFERENCE** when the +300 s read differs from it; a fixed line "FINALITY: NOT PROVEN by R0" in every analysis |
| B | the lag of the /time call reused for klines | the lag is computed per request against the slot's planned time |
| C | old files mixed into a new run | a run refuses a non-empty directory; every record carries a unique `run_id`; STOPPED/COMPLETED from another run make it FAILED |
| D | default limit used when exchangeInfo failed | no start without a valid REQUEST_WEIGHT/MINUTE limit and PERPETUAL contracts |
| E | the two-read rule accepted a read before the close | both reads must be VALID and after the close in server time; accepted pairs and **unique candles** wrongly accepted are reported separately |
| 8 | states not separated | MISSING / HTTP_ERROR / NO_CANDLE / NO_SERVER_TIME / LATE / BEFORE_CLOSE / VALID per expected observation; STOPPED reason; planned closes without a record |

- **Observation classes:**
  - The expected observations are planned closes × targets × offsets.
  - An observation is VALID only if all hold: HTTP 200 with the target candle in the body, server time known for the slot, sent ≤ 1 s late, and taken after the close.
- **Files per run:** `manifest.json` (run_id, script sha256, parameters, planned closes, exchangeInfo summary), `exchangeinfo-raw.json`, `raw.jsonl` (every request, full body), `COMPLETED` or `STOPPED`.

## Test scenarios (scaled schedule: offsets 0..10 s, reference +10 s, near +8 s, rule later ≥ 4 s, gap ≥ 2 s)
See RESULTS.txt; summary in the owner report.

---------------------------------------------------------------------------------------------------
# Revision 5: R0 probe v3 after the owner's second review (2026-12-06)
- **Script:** `step3/r0/r0_probe.py` v3, 512 lines, sha256 `47c2393f7bc1a354ed3b6c2ca9610af69e799ab36baffd7b15723cae198ec70a`.
- **Tests:**
  - `r0test/mock.py` (sha256 74c4a27a…4e68);
  - `r0test/runtests.sh` (sha256 07c0edfd…dd41), CLI only;
  - output in `r0test/RESULTS.txt`.
  - 42 scenarios, all with the expected outcome.
- **Not done:** VPS, Binance, engine, DB, container, deploy, commit and push all untouched.

| Review item | Change |
|---|---|
| 1 `--base` not applied | v2 already had `if a.base: BASE = a.base` at the end of the file (module level, so it rebinds the global). To make it provable, v3 writes the base URL into the manifest, prints it at start and in the analysis, and the test shows the mock's own request count equal to the raw.jsonl record count (29 = 29) |
| 2 early requests valid | an observation must fall in its slot window [o − 0.25 s, o + 1.5 s] (server time); earlier = **EARLY**, later = **LATE** |
| 3 "no change" from a single read | a candle with only the reference read valid is **INSUFFICIENT_COMPARISON**, excluded from "no change observed", and makes the run INCOMPLETE |
| 4 parameters | hours > 0, ≥ 2 offsets, integers ≥ 0, strictly increasing, checked before any request (no directory created); "no close in the window" stops the run; analysis re-checks the manifest; zero expected observations → FAILED |
| 5 missing files | manifest.json, raw.jsonl and exchangeinfo-raw.json are required → controlled FAILED; the exchangeInfo raw file must match its sha256 in the manifest |
| 6 completion count | COMPLETED (and STOPPED) carry the record count; the analysis checks it against raw.jsonl and the max seq; sequence gaps and duplicates → FAILED |
| 7 sequential requests and LATE | after the slot's /time read, all kline reads of the slot are sent **in parallel**, so 4 targets at a 4h close are not delayed by each other. Validity uses the **observed** server time of each kline (request midpoint + slot offset − close) against the slot window, not the send order. A slot that starts late because the previous one overran is LATE (seen in the `kline_delay` test: 6 LATE) |

**Methodology** (also in the script header):
- one slot per close and offset:
  1. the /time read at server time close + o;
  2. then the kline reads, sent in parallel;
- each observation is dated in server time with that slot's /time offset;
- the comparison uses the actual observed time;
- the window only decides whether the observation belongs to its planned slot.

## Revision 6 (2026-12-06): R0 v4, owner's v3 review

| Owner item | v4 change |
|---|---|
| rule_settle / rule_gap | (In v3 they were defined as CLI options, so there was no runtime error.) As the owner prefers: the whole method (offsets, early_tol, window, rule settle/gap, min valid share) is written to the manifest at run time; `analyze` has its own sub-command with only `--out`, reads the method ONLY from the manifest and re-validates it. Passing a method argument to analyze is rejected (exit 2). |
| Clock uncertainty | Slot offset interval [serverTime − recv − 1 ms, serverTime − send + 1 ms]; observation interval [k_send + off_lo − close, k_recv + off_hi − close]. VALID only if the whole interval is after the close and inside [o − 0.25 s, o + 1.5 s]; partly outside → TIME_UNCERTAIN (never VALID). Interval widths (median/p99/max) printed. Comparisons use the interval midpoint. |
| Logical duplicates | A second kline record with the same (close_ms, offset_s, symbol, interval), or a second /time record for the same slot, makes the run FAILED with the keys listed; nothing is silently overwritten. |
| NaN / inf / invalid | `check_params` uses `math.isfinite` for hours, rule settle/gap, window, early_tol (and min valid share at analysis); applied before a run (nothing created) and to the manifest at analysis (FAILED). Non-integer offsets rejected cleanly. |
| Tests | 56 CLI scenarios (42 old + 14 new: time_uncertain, hours nan/inf, settle nan, gap −1/inf, text offsets, 5 manifest tampers, kline and time logical duplicates). Helper `r0test/tamper.py` edits copies only. |

Still: FINALITY is NOT PROVEN by R0; the VPS run needs separate approval.

## Revision 7 (2026-12-06): R0 v5, owner items A (file seals) and B (boundary tests)

- A. After manifest.json is written its sha256 goes to stderr. COMPLETED and STOPPED carry
  `manifest_sha256 <hex> raw_sha256 <hex>` (raw.jsonl closed first); the same line goes to stderr. The manifest does
  not contain its own hash. `analyze` recomputes both, prints them, and is FAILED on a missing or different seal.
  The local seal is not a signature: a forger who edits a file and its seal passes it (test `forged_resealed`);
  the owner records both hashes independently after the VPS run and compares them before the analysis.
- B. Classification moved unchanged into the pure functions `obs_interval()` and `classify_time()`; order of tests
  unchanged. 22 deterministic boundary cases (run twice, identical output). Added guard: a non-finite / non-numeric
  time value or lo > hi is INVALID_TIME and makes the run FAILED (before v5 a NaN time passed every comparison as
  False and would have been VALID).
- Tests: 63 CLI scenarios (56 previous, no regression in exit code or integrity status; 7 new seal/NaN scenarios)
  plus the 22 boundary cases.

## Revision 8 (2026-12-06): R0 v6, owner's v5 review (MAJOR-01..03)

- MAJOR-01 clocks: every request records wall (send/recv_ms) and monotonic (mono_send/recv_ms) times. A wall-clock
  step = |Δwall − Δmono| > 5 ms + 500 ppm·Δmono (500 ppm = kernel maximum NTP slew). Checked inside each request,
  between the slot's /time and kline reads (observation → CLOCK_STEP, never VALID) and between consecutive records
  (run → at best INCOMPLETE). Both tolerances are in the manifest and validated. classify_time, offsets, windows and
  the two-read rule are unchanged.
- MAJOR-02 analyzer: seals checked before anything is parsed (mismatch → FAILED at once); manifest structure
  (manifest_error) and every raw line (record_error: object, types, kind fields, monotonic not backwards) validated;
  no traceback on `[]`, text or missing fields. `main(argv)` added so a test wrapper can run the real code.
- MAJOR-03 tests: runtests.sh asserts exit codes, INTEGRITY and a message for every scenario and exits 1 on any
  failure; test_classify.py (53 pure unit cases) included; clockjump.py steps the wall clock ±800 ms in a real run.

## Revision 9 (2026-12-06): R0 v7, owner's v6 review (commit 9fc5102)

- MAJOR-01 kline body: `kline_body_rows` / `kline_row_error` check the Binance response itself: a JSON array of
  arrays with integer open times; the target candle at most once; exactly 12 fields; integer open/close time with
  closeTime = openTime + interval − 1; price/volume fields decimal strings, finite, ≥ 0 (prices > 0); trades an
  integer ≥ 0. Otherwise BAD_RESPONSE → FAILED (never VALID, never "no change"). 11 tamper scenarios + 27 unit cases.
- MAJOR-02 clock sampling: two monotonic reads bracket each wall read; the midpoint is stored with half the distance
  as sampling uncertainty (`mono_*_unc_ms`), and `clock_step` allows tol + both uncertainties + 500 ppm. A pause of
  the process between the reads no longer looks like a step. Evidence: the v6 probe under 20 ms injected pauses
  (schedjitter.py) reported 25 false steps (INCOMPLETE); v7 reports 0 at 20 ms and 50 ms, while ±800 ms real steps
  are still detected.
- MINOR-01 files: `sha256_file` returns None on OSError; `file_error` checks every required file and end marker
  before the seal check (directory, broken symlink, permission); raw.jsonl read errors and non-UTF-8 bytes → FAILED.
  Permission bits cannot be tested here because the tests run as root.
- Unchanged: classify_time, obs_interval, offsets, 0.25 / 1.5 s window, settle/gap rule.
- Tests: 337 assertions, 0 failed (runtests.sh exit 0); 93 pure unit cases.

## Revision 10 (2026-12-06): R0 v8, owner's v7 review (commit dccebf1)

- fail_now(): reads STOPPED only through read_text (never raises); an unreadable STOPPED is reported as
  "(present but not readable: ...)" and the FAILED result is kept. The later STOPPED/COMPLETED reads and the seal
  read use the same helper. Tests: STOPPED as a directory, a broken symlink, non-UTF-8, and with a missing
  raw.jsonl; each asserts "no Traceback".
- kline_row_error(): every decimal field, including the 12th ("ignore"), must fully match the ASCII pattern
  `[0-9]+(\.[0-9]+)?` before the range check (no sign, exponent, spaces, underscores, non-ASCII digits,
  NaN/Infinity). Real Binance row layout tested ("56094.10", "0.000", "0").
- Found by a new fuzz test (not in the owner's list; fixed because it crashed the analyzer): a forged huge `seq`
  made the gap check build range(1, seq) and exhaust memory; missing sequence numbers are now counted without it.
  planned_closes must be hourly closes between 2017 and 2103 (huge values overflowed the date formatting).
- fuzz_analyze.py: random mutations of copies of a good run (resealed); 2 × 3000 cases, 0 crashes; 600 cases run
  inside runtests.sh. Mutations that still PASS are listed: unused fields, or values that remain valid.
- Unchanged: classify_time, obs_interval, offsets, window, settle/gap rule, monotonic sampling and uncertainty.
- Tests: 373 assertions, 0 failed; 112 pure unit cases.
- Not fixed (outside the v8 scope, owner decision): OHLC consistency inside a row (e.g. high below close) is not
  checked; the kline record's own open_ms is not cross-checked (the analysis uses the planned open time); method
  values in the sealed manifest have no upper bounds.

## Revision 11 (2026-12-06): R0 v9, owner's v8 review (commit fef2464)

- Run limits, checked before any request or directory: hours ≤ 168 (plan: 48), 2..200 offsets, each 0..3000 s
  (a close's slots end before the next close), at most 100,000 planned kline observations, computed from hours and
  offsets before any list is built; settle and gap in (0, 600] s. `--hours 1e308` and similar exit 1 with no
  directory. fuzz_run.py: 400 random parameter sets in runtests.sh, 2000 in FUZZ_LONG.txt, 0 problems.
- OHLC: high ≥ max(open, close, low) and low ≤ min(open, close, high), compared with decimal.Decimal.
- Record consistency: a kline record's open_ms must equal close_ms − interval.
- Manifest method: the values a run cannot change (early_tol 0.25, window 1.5, min valid 0.95, clock tolerance 5 ms,
  slew 500 ppm) must equal the script's constants; settle/gap/hours/offsets within the run limits; planned closes
  consecutive and not more than the hours allow. The analysis prints METHOD: PRODUCTION or METHOD: TEST.
- The mock's kline rows were made OHLC-consistent (high 120, low 90); the forged-reseal test now uses a valid-looking
  close (110.5), because the old forged value (99999) is now rejected by the OHLC check.
- Unchanged: classify_time, obs_interval, offsets, window, settle/gap rule, monotonic sampling and uncertainty.
- Tests: 435 assertions, 0 failed; 135 unit cases; long fuzz output kept in scripts/r0test/FUZZ_LONG.txt.

## Revision 12 (2026-12-06): R0 v9.1, owner's v9 review (commit 3b29b4d)

- METHOD: PRODUCTION now requires the production source as well as the method (`method_label`, pure): base exactly
  https://fapi.binance.com (constant PROD_BASE; `--base` can no longer produce a PRODUCTION label), symbols exactly
  BTCUSDT and ETHUSDT, both PERPETUAL in the recorded exchangeInfo summary, default offsets, default 30/15 s rule.
  Otherwise METHOD: TEST with every differing item listed.
- Tests: 9 unit cases (mock base with defaults, trailing slash, Spot base, reordered/extra symbols, non-perpetual,
  scaled offsets, test rule) and 3 analysis scenarios (defaults + mock base → TEST; production base → PRODUCTION;
  production base + one symbol → TEST). 442 assertions, 0 failed; 144 unit cases.
- Limit (unchanged, documented): the label reads the manifest; someone who rewrites the manifest and its seal can
  forge it. The VPS run must therefore be started without `--base`, and the manifest hash recorded independently.

## Revision 13 — owner acceptance criteria for the engine fix (2026-12-06)

Design is not final until the R0 result (2026-12-08). A passing R0 validates the measurement only, not the fix.

1. A forming (open) candle never produces a trading decision, under any condition.
2. A signal formed on a provisional close is never rewritten afterwards.
3. After a restart, no second decision for the same closed candle.
4. Backtest and live handle candles with the same semantics.
5. Behaviour for late / not-yet-final candles is defined explicitly.
6. Before deploy: replay test over historical data.

## Revision 14 — implementation on branch `claude/final-candle-confirm` (2026-12-08), NOT deployed

Owner approvals (2026-12-08): design, R1/R2 coding on a separate branch, migration file on the branch (no
live DB), read-only check of A's market-data source, read-only R0 raw replay. No VPS change, no deploy,
real money closed. R0 stays INTEGRITY: INCOMPLETE / FINALITY: NOT PROVEN.

**Rule** (`src/engine/candleConfirm.ts`): a candle is confirmed after two reads with an identical
fingerprint of the nine kline fields (open, high, low, close, volume, quote volume, trades, taker buy base,
taker buy quote); the later read >= 30 s after the close and >= 15 s after the END of the first read of the
identical run, all in server time (`getClosedCandlesObserved`: server time read before the klines, plus the
locally measured request duration as the upper bound). Any change restarts the run (A -> B -> A safe).

**Engine lifecycle** (`Engine.onCandle` / `confirmCandle`):
- No candle-driven decision (entry, strategy exit/time stop, trail, break-even, IN_POSITION row) before
  confirmation; `lastProcessed` is not advanced while waiting.
- Reconcile, protectOrClose, stop restore, EXIT/REDUCE obligations run before the candle work and never wait.
  A pending reduction waits for the candle decision at most REDUCE_DEFER_MS (5 min, unchanged), so the
  confirmation adds ~60-120 s of over-risk at most after a close, bounded.
- Not confirmed 15 min after the close: CANDLE_UNCONFIRMED (audit + event), no decision; the exchange stop
  keeps protecting. Entry: DATA_STALE gate unchanged (a late confirmation is not entered). In-position
  decisions (time stop, trail) run when the candle confirms later, before the next candle.
- A newer candle supersedes an unconfirmed one (SUPERSEDED, never decided). An older read is ignored.
- State persisted in bot_state (`candleConfirm:<symbol>:<interval>`), validated on read (an inconsistent or
  forged state is treated as none). Restart continues a pending run; a confirmed-but-undecided candle is
  retried with the same deterministic client id.
- Audit table `candle_confirmations` (schema.sql, IF NOT EXISTS, one engine per DB): statuses CONFIRMED,
  UNCONFIRMED, SUPERSEDED, REVISED_AFTER_CONFIRM, RECONFIRMED; first/last payload + sha256, reads, changes,
  delay. The CONFIRMED row is written before the state and retried on later reads of the same candle;
  fail-open (an audit failure never blocks the decision; a gap left after the decision shows as CANDLE_AUDIT_FAILED). A change after
  lastProcessed advanced is not observed (the engine no longer reads a decided candle).
- Not a gate (cap 8 unchanged). Backtester unchanged. Weights engine (1d, paper-only donchian strategies,
  not used by A/GC/TS) is out of scope.

**A's market-data source** (read-only, no env read): A's recorded decision closes equal the R0 PROD
(`fapi.binance.com`) values to the cent, including provisional versions. A therefore reads PROD, and R0
applies to it. Live evidence of the defect: A decided on provisional closes at least 3 times in 2 days
(BTC 4h 12-08 08:00 47841.80 at +1.8 s, final 47848.80; ETH 4h 12-08 08:00 1457.76 at +2.6 s, final
1458.06; ETH 4h 12-07 04:00 1488.96 at +1.0 s, final 1488.97), all NO_SIGNAL (no trade affected).

**R0 replay:** raw.jsonl is not reachable read-only from the session (no VPS file-read operation; a new
container would be a VPS change). The replay uses the sealed run's analysis log: 14 hardest candles (most
versions, +6.4 s changes, A->B->A, trades-only changes, A's two provisional 4h candles), close + trades only,
at R0's own read times and at the engine cadence (60 s, every phase 0..59 s). Result: no confirmation of a
provisional version; every decision equals the +600 s reference. Limits: two fields not all nine; 14 of 116
changed candles; +60..+120 s unmeasured by R0.

**Tests (2026-12-08):** 629 passed without Postgres, 659 with a local disposable Postgres 16 (new table,
upsert, schema applied twice); typecheck clean. Mutation check: MIN_SETTLE_MS = 0 -> 17 failures,
MIN_GAP_MS = 0 -> 3 failures. Legacy engine tests use `primed()` (simulated earlier read at +1 s through the
real rule); confirmation tests do not.

**Reviews:** security + code review of a33b443: no critical/major finding; minor findings fixed in 841280d
(state validation, audit retry, RECONFIRMED, event dedupe, one-engine-per-DB documented); verification pass on
841280d: no important finding, two nits fixed in e4fd20e.

**Open (next stages, separate approvals):** R2b on historical action candles for A/GC/TS, R3 fragility,
R4 entry-delay cost (backtest unchanged; live decisions ~1-2 min later may differ from old backtests, label
pre-fix results "old candle standard"), full raw.jsonl replay if the owner provides the file
(sha256 a546487023682cccc6e654010ce26ba7ffcd41bdbcd8f47b7667ca95095cd62b), /e2e-code-review before any merge,
deploy GC paper -> TS -> A only with explicit approval.

## Revision 15 — R2b / R3 / R4 and audit counters (2026-12-08), NOT deployed

Results, method and the merge recommendation: `R2B_R3_R4_REPORT.md` (same folder). Code change in this revision: confirmation-record write attempts and failures are counted per symbol in bot_state `candleAuditStats:<symbol>:<interval>` and each failure is logged to stderr (owner: audit failures must not block but must be measured). R0 status and the open replay scope are unchanged.

## Revision 16 — owner review follow-up (2026-12-08), NOT deployed

A engine/backtest gap closed (`A_ENGINE_BACKTEST_GAP.md`; research-loader bug, not the engine or the rule); R2b/R3/R4 A figures re-run (`R2B_R3_R4_REPORT.md` rev 2). R0 full replay designed and tooled, waiting for an owner-approved copy of raw.jsonl (`R0_FULL_REPLAY_DESIGN.md`); the replay scope stays OPEN. GC fragility: GitHub issue #1. No change to the confirmation mechanism in this revision.
