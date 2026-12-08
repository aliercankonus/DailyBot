# A: engine vs backtest trade gap (408 / 367): every trade classified

Date: 2026-12-08. Branch `claude/final-candle-confirm`, research only; nothing merged or deployed.
Owner request: classify one by one the 41 trades between the 408 backtest trades and the 367 engine entries, give each difference a reason code, and decide whether the final-candle change causes any of them.
Script: `research/final_candle/agap.mts`. Results:
- `research/final_candle/results/agap-before-loader-fix.json`
- `agap.json`
- `agap-fill-as-backtest.json`

## Result in one line

**None of the difference comes from the final-candle rule, and none of it comes from the live engine.**
- The 41 came from a bug in my R2b/R3/R4 research data loader (A's funding-crowding filter got no funding data in the research backtest) plus a counting difference.
- After the fix, the engine enters every one of the 373 backtest trades on the same candle and side.
- 357 trades are identical to the exit.
- The other 16 are explained: 14 by the test harness's entry price, 2 by the end of the data.

## Method

For every backtest trade, the real live `Engine` (with the final-candle rule) runs over the trade's window:
- same candles and funding;
- reads at +1 / +61 / +121 s;
- the exchange stop triggers when a closed candle's range crosses it.

The run is classified from the engine's own records: order calls, signal rows with gate and detail, and position rows.

Every trade is also run with `primed()`, which makes the first read the confirming one (the old decide-on-first-read timing). **If both runs give the same class, the difference is not caused by the final-candle rule.** In all three stages the reference and primed classes were identical (408/408, then 373/373).

## Stage 1: the 41 (before the fix)

| Code | Count | Explanation |
|---|---|---|
| ENTERED (same signal candle, same side) | 360 | |
| NO_SIGNAL_FUNDING_CROWDED | 48 | The engine rejected the signal through A's funding-crowding filter ("funding … BLOCKED: long/short side crowded"). The research backtest took these trades. |
| R2b counting difference | +7 | R2b counted every entry inside a trade's window. 7 were re-entries on other candles inside an overlapping window, not misses. |

So 408 − 48 + 7 = 367. All 41 are accounted for.

**Cause of the 48.**
- `research/final_candle/common.mts` read `needsFunding` from the registry entry. The flag lives on the strategy object (`create().needsFunding`), so the research backtest's candles had no `fundingRate`.
- The crowding filter then returns "cannot evaluate", which never blocks. The live engine attaches funding itself and applied the filter.
- Verified on ETHUSDT 4h 2020-06-08 20:00: research backtest window `fundingRate` undefined, filter `null`; engine window 960/960 rates, filter `true` (crowded).
- **The repo's own backtest CLI is not affected.** `src/cli/backtest.ts` and `src/backtest/catalog.ts` read the flag from `create()`. Results recorded earlier in PROGRESS.md were not made with this loader.
- Only A uses a funding filter; GC and TS results are unchanged.
- Fixed in `common.mts`. All A results (R2b, R3, R4) were re-run; the corrected numbers are in R2B_R3_R4_REPORT.md.

## Stage 2: after the fix, 373 backtest trades

| Code | Count | Final-candle related? |
|---|---|---|
| ENTERED, identical through the exit (side, initial stop, exit candle, exit kind) | 357 | – |
| EXIT_TIMING_ENTRY_REF | 14 | no (same in the primed run) |
| END_OF_DATA | 2 | no |

Entries: 373/373 on the same candle and side. Initial stop: 373/373 equal. Long/short: 0 differences.

**EXIT_TIMING_ENTRY_REF (14).**
- In the test harness the engine fills at the signal candle's close without slippage. The backtest fills at the next open + 0.05% slippage.
- A's exits are measured in R from the entry price: BE at 1 R, the loser time stop at −0.5 R, early invalidation at −0.4 R, and the trailing stop tightens only.
- A slightly different entry price moves trades sitting at one of those edges:
  - 8 trades exited on a different candle (stop 6, signal 2);
  - 6 trades were still open at the end of the comparison window because the engine exit was later.
- Proof: with the harness entry fill set to the backtest's entry price (`--fill-as-backtest`), 371/373 are identical and the remaining 2 are END_OF_DATA.
- Live, the engine's entry price is the real fill (next open plus delay plus slippage), as in the backtest. This difference is a harness simplification, not a live defect. The live analogue, a fill price that moves with the decision delay, is what R4 measures.

**END_OF_DATA (2).** BTC and ETH SHORT entered 2026-10-30 00:00. The backtest force-closes open trades at the end of the data (`END`); the engine correctly keeps them open.

| Trade (entry) | Side | Backtest exit | Engine | Code |
|---|---|---|---|---|
| BTC 2020-02-11 20:00 | LONG | SIGNAL 02-14 08:00 | later (still open at window end) | EXIT_TIMING_ENTRY_REF |
| ETH 2021-07-19 16:00 | SHORT | STOP 07-21 04:00 | STOP 07-20 16:00 | EXIT_TIMING_ENTRY_REF |
| ETH 2021-10-14 12:00 | LONG | STOP 10-17 12:00 | later | EXIT_TIMING_ENTRY_REF |
| BTC 2021-11-26 12:00 | SHORT | SIGNAL 11-27 16:00 | later | EXIT_TIMING_ENTRY_REF |
| ETH 2022-01-19 08:00 | SHORT | SIGNAL 01-19 20:00 | later | EXIT_TIMING_ENTRY_REF |
| BTC 2022-02-20 08:00 | SHORT | STOP 02-21 16:00 | STOP 02-21 12:00 | EXIT_TIMING_ENTRY_REF |
| BTC 2023-05-12 08:00 | SHORT | SIGNAL 05-13 08:00 | SIGNAL 05-13 12:00 | EXIT_TIMING_ENTRY_REF |
| BTC 2024-04-30 12:00 | SHORT | STOP 05-03 12:00 | STOP 04-30 20:00 | EXIT_TIMING_ENTRY_REF |
| BTC 2024-06-03 16:00 | LONG | SIGNAL 06-04 08:00 | SIGNAL 06-04 12:00 | EXIT_TIMING_ENTRY_REF |
| BTC 2024-10-06 16:00 | LONG | STOP 10-07 16:00 | STOP 10-07 08:00 | EXIT_TIMING_ENTRY_REF |
| ETH 2024-12-16 20:00 | LONG | SIGNAL 12-17 08:00 | later | EXIT_TIMING_ENTRY_REF |
| BTC 2025-07-09 20:00 | LONG | SIGNAL 07-10 12:00 | later | EXIT_TIMING_ENTRY_REF |
| BTC 2025-10-29 20:00 | SHORT | STOP 10-31 08:00 | STOP 10-30 08:00 | EXIT_TIMING_ENTRY_REF |
| BTC 2026-05-28 00:00 | SHORT | STOP 05-29 12:00 | STOP 05-29 16:00 | EXIT_TIMING_ENTRY_REF |
| BTC 2026-10-30 00:00 | SHORT | END 10-31 | open | END_OF_DATA |
| ETH 2026-10-30 00:00 | SHORT | END 10-31 | open | END_OF_DATA |

## Checklist (owner's items)

| Item | Result |
|---|---|
| Same date range | Identical: the engine uses the same candle array and window as the backtest trade. |
| Signal conditions | Identical after the loader fix (373/373 entries). Before the fix: the funding filter had no data in the research backtest. |
| Candle close times | Identical: decisions only on closed candles; the reference and primed runs agree. |
| New signal while in position | The engine records IN_POSITION and does not enter. 7 re-entries inside overlapping windows explained the 367 count. |
| Stop, BE and trailing order | Identical when the entry price is equal (371/373, the remaining 2 are end of data). |
| Trade filters and missing data | One cause found: missing funding data in the research loader (fixed). 1m data: 0 missing. |
| Caused by the final-candle change? | **No.** The reference and primed (old timing) classes were identical in every stage. |

## Limitations
- The engine runs per trade window (it starts flat at the signal candle), not as one continuous multi-symbol account. maxOpen and cross-symbol interactions are covered by the backtest, not by this comparison.
- FakeExchange fills at the mark price; the exchange stop triggers on the candle range at the candle close.
