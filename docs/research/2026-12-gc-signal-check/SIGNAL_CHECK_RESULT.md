# GC decision check + code history (read-only), 2026-12-05

## 1. Git: GC code from 6e5117e to the live image 0496ae9
- 6e5117e (2026-11-19 13:33, first decision rows) is an ancestor of 0496ae9 (2026-12-02 22:50); 176 commits between.
- First release run of 0496ae9 on the VPS: 2026-12-02 23:07 UTC (release-1 log).

**Strategy closure checked:** `src/strategy/popular.ts` (createGoldenCross), `src/core/indicators.ts` (ema, atr), `src/strategy/trendBreakout.ts` (fmt), `src/strategy/exitOverlays.ts` (be2 / withExits), `src/strategy/registry.ts`, `src/strategy/types.ts`, `src/core/types.ts`.
- **popular.ts and indicators.ts: no commit at all in the range.** The EMA/ATR math and the GC evaluate/explain did not change in any image in between, not only at the two ends.
- Commits touching the other files:

| Commit | Change | Effect on GC |
|---|---|---|
| 498ba43 (11-19) | `window?` field in Strategy (backtest only; the live engine ignores it); registry adds 15m research entries | none: GC sets no window, the engine always uses 1000 |
| 2f65c47 (11-21) | adds the `befee` preset | none: be2 unchanged |
| 96755d5, bb7213b, 8d4c689 (11-21/22) | A's funding filter and break margin (trendBreakout.ts, registry entries trendlvfc/trendlvfcd) | none: `fmt` unchanged; GC entries unchanged |

- 0496ae9..HEAD: no commit on these files.

**Decision path in the engine:** `getClosedCandles(symbol, "1h", 1000)` -> `evaluate` / `explain` -> `signals` row.
- The window (1000) and the GC path (no funding attached) are the same at both ends.
- **One real change, d6ba3c8 (2026-12-02):** `getClosedCandles` now reads the server time *before* the klines.
  - Before, both were read in parallel. In a rare race, a candle still forming when the klines were read could pass the "closed" filter.
  - Decisions made before 2026-12-02 23:07 ran with the old version. A row hit by that race would show CODE_VERSION: an EMA computed from an incomplete last candle.
  - The window length was 1000 in both versions (limit + 1 requested, `slice(-1000)`).

**Verdict:** the GC strategy code did not change between 6e5117e and 0496ae9. The only decision-path change is the closed-candle boundary race fix; the full row check will show whether it ever fired.

## 2. Decision check: what could be done read-only
- I have no read-only SQL route. Hostinger has no exec/SQL; the app API needs a secret token; `vps_docker_get` exposes secrets.
- **Rows checked now:** every GC decision with EMA values that exists in read-only logs already collected: engine-st "no signal" log lines and report DECISION lines. 44 rows, 22 per symbol, 2026-11-28 23:00 .. 2026-12-05 11:00.
- **Candles:** data.binance.vision USDⓈ-M 1h monthly 2026-09..11 and daily 2026-12-01..04, all CHECKSUMs verified.
  - These are public market data, in `sigcheck/data`, not engine data.
  - The 2026-12-05 daily file is not published yet.
- **Method:** the deployed strategy object (`getStrategy("gcross1h+be2")`) on exactly the last 1000 closed 1h candles ending at the recorded candle. Window gaps or short windows are flagged.

| Category | Rows |
|---|---|
| MATCH (decision type and the EMA50 / EMA200 / gap text identical) | **26** (BTC 13, ETH 13) |
| DATA DIFFERS | 0 |
| CODE VERSION | 0 |
| UNEXPLAINED | **0** |
| Not checkable yet (2026-12-05 candles; archive file not published) | 18 |

**Window sensitivity, for one row (BTC 2026-12-04 07:00):**
| Window | Result |
|---|---|
| 300 | EMA200 58346.97: differs |
| 999, 1000, 1001 | 58476.03: identical at 2-decimal display |
| 1499 | 58475.96: differs |

- So the match confirms the data, the code and a ~1000-candle window.
- The displayed 2 decimals cannot tell 999 from 1001, so "exactly 1000" is confirmed by the code, not by the numbers.

## 3. Full check of all rows: the read-only query (hPanel)
Rows needed: 2026-11-19 13:00 .. 2026-12-04 23:00 (archive available), ~742 rows (371 per symbol).

Completeness first (SELECT only):
```
docker exec dailybot-db-1 psql -U trader -d trader_gc -c "SELECT symbol, gate, count(*), count(DISTINCT candle_open_time), to_timestamp(min(candle_open_time)/1000) AS first, to_timestamp(max(candle_open_time)/1000) AS last FROM signals WHERE candle_open_time < 1796428800000 GROUP BY 1,2 ORDER BY 1,2"
```

Then the values, one short line per row (SELECT only, ~30 KB):
```
docker exec dailybot-db-1 psql -U trader -d trader_gc -At -F'|' -c "SELECT symbol, candle_open_time, coalesce(gate,'ACCEPTED'), coalesce(side,''), substring(detail from 'ema50 ([0-9.]+)'), substring(detail from 'ema200 ([0-9.]+)'), substring(detail from 'gap (-?[0-9.]+)%') FROM signals WHERE candle_open_time < 1796428800000 ORDER BY 1,2"
```
- 1796428800000 = 2026-12-05 00:00 UTC.
- No password is shown (local socket inside the db container).
- Nothing is written.
- The output pasted back is compared with the same script. Rows for 12-05 onwards can be added once the daily archive file appears.

## 4. Full check of all recorded rows (owner ran the two SELECTs, 2026-12-05)
**Completeness:**
- BTCUSDT 371 rows, 371 distinct candles; ETHUSDT 371 / 371.
- Range 2026-11-19 13:00 .. 2026-12-04 23:00, no gap, no duplicate.
- All rows NO_SIGNAL (no ACCEPTED, no IN_POSITION, no other gate).

**Inputs:**
- `recorded.txt` (sha256 86ae523c…6862, the pasted SELECT output);
- `recomputed.txt` (sha256 5218ab06…f9, `recompute.mts`: deployed strategy object, last 1000 closed candles from the CHECKSUM-verified archive).

| Category | Rows |
|---|---|
| MATCH (decision type, EMA50, EMA200 and gap identical) | **722** |
| DATA DIFFERS (decision type the same; EMA values differ in the 2nd decimal) | **20** (BTC 13, ETH 7) |
| CODE VERSION | 0 |
| **UNEXPLAINED** | **0** |

**Cause of the 20 DATA DIFFERS rows (tested, `lastclose.mts`):**
- For each of the 20, **one** change of the decision candle's close, and nothing else, reproduces **both** recorded EMA values and the gap exactly.
- The change is between −0.037% and +0.016% of the close: BTC up to 9.6 USDT, ETH up to 0.59 USDT. In every case it lies within the candle's high–low range.
  - One row (BTC 11-28 00:00) is at the edge: −0.1 gives 59870.0 = the candle low.
- Ratio check: the EMA50 / EMA200 shifts are about 201/51 = 3.9 : 1, which is what a change in the last close alone gives.
- **Reading:** the engine read the decision candle while Binance had not finalised its close. The candle was past its close time by server time, but the close was still the provisional value.
  - The next hour's row matches again, because the final candle was used then.
- 14 of the 20 come from images before 0496ae9, and **6 come after it** (deployed 2026-12-02 23:07; 12-03 09:00, 12-03 10:00, 12-04 13:00 ×2, 14:00, 15:00).
  - So the d6ba3c8 fix (server time read before the klines) did **not** remove it. The klines endpoint itself can return a not-yet-final close for a short time after the close.
- About 2.7% of candles overall (20 / 742): 14 / 646 before the 0496ae9 deploy (2.2%), 6 / 96 after it (6.3%). The deploy boundary is 2026-12-02 23:07 UTC (1796252820000).

**What it means:**
- **Signal layer:** for the 742 "no signal" decisions, the engine's code and window reproduce every row; there is no unexplained difference.
- **The cross case is still not covered.** No ACCEPTED row exists.
- **Risk found:** on a candle where EMA50 and EMA200 are within about 0.04% of a cross, a provisional close could make the engine decide differently from the final candle, and so from the backtest and the shadow.
  - Near a cross this can create or miss a signal.
  - This is an engine-level finding. No fix is proposed or made here, since that is an engine change and needs approval.
- **For L-exact:** the shadow cannot assume archive candle = engine input. A provisional-close difference is a pre-listed, named cause (`PROVISIONAL_CLOSE`), accepted only if one close change reproduces the recorded values.
- **Optional confirmation, a SELECT only:** the seconds between candle close and `created_at` for these 20 rows vs the rest. If they cluster in the first seconds after the hour, the reading is confirmed.

## 5. created_at timing (owner ran the SELECT, 2026-12-05)
- Input: `timing.txt` (742 rows, sha256 0b611f76…cabc); analysis `timing.py`, output `timing_out.txt`.
- Delay = created_at − candle close (open + 3600 s). Deploy boundary 1796252820000.

| Image | Group | n | min | p10 | median | p90 | max (s) |
|---|---|---|---|---|---|---|---|
| old | MATCH | 632 | 0.3 | 7.4 | 34.0 | 55.0 | 60.5 |
| old | DIFF | 14 | 0.2 | 0.4 | 2.3 | 3.1 | 4.6 |
| 0496ae9 | MATCH | 90 | 3.3 | 8.9 | 32.4 | 55.5 | 60.1 |
| 0496ae9 | DIFF | 6 | 0.5 | 0.5 | 2.5 | 4.4 | 6.9 |

| Delay bucket | rows | DIFF |
|---|---|---|
| < 1 s | 8 | 4 (50%) |
| 1–2 s | 5 | 3 (60%) |
| 2–3 s | 20 | 8 (40%) |
| 3–5 s | 26 | 4 (15%) |
| 5–10 s | 63 | 1 (1.6%) |
| ≥ 10 s | 620 | 0 |

- Mann-Whitney U = 280, z = −7.34.
- **Verdict: timing condition of PROVISIONAL_CLOSE met.** All 20 DIFF rows were recorded ≤ 6.9 s after the close (19 of 20 within 5 s); none of 620 rows recorded ≥ 10 s differs. Same pattern before and after 0496ae9.
- Within the first 5 s, 19 of 59 rows (~32%) read a not-final close. The engine's tick lands anywhere in the minute, so the first-seconds share is random; the higher post-deploy rate (6.3%) fits more early ticks, not a new cause.
- Engine unchanged; no fix made. Waiting for final candles is a separate decision.
