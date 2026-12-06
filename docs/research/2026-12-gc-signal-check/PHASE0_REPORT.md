# Phase 0: engine-st (GC paper) data inventory, 2026-12-05 (read-only)

## How it was read
- The Hostinger API has no SQL or exec operation.
- The app API needs `API_TOKEN`, which is a secret, so it was not used.
- `vps_docker_get` returns secrets, so it was not used.
- Sources actually used (all read-only, no secret displayed):
  1. `vps_docker_logs` (read-only): engine-st log through 2026-12-05 12:25 UTC, report log.
  2. The last `paperReport` output (2026-12-04 08:44 UTC). It is built from SELECTs on trader_gc (positions, signals, events, equity) and its fills.
  3. Repo: `docker-compose.vps.yml` defaults, `src/config.ts`, `PROGRESS.md`.
- No container was started, stopped or restarted. No file, DB or config changed. No order endpoint used.

## Findings
| Item | Value | Source |
|---|---|---|
| GC paper history start | 2026-11-19 13:39 UTC: engine retargeted to the live slice, new DB `trader_gc`, 575 USDT | PROGRESS.md line 367; report |
| Length | ~16 days | report "period 15.0 days" at 12-04 + logs to 12-05 |
| GC trades total / closed / open | **0 / 0 / 0** | report: "closed trades 0", "open positions: none"; logs to 12-05 12:25: no entry, order or position line |
| BTC / ETH split | 0 / 0 | same |
| First / last trade | none | same |
| Initial / current stop records | none (no positions) | same |
| Funding records | none (no positions) | report: wallet change 0.00 |
| Fees | 0.00 | report |
| Equity | 575.00 -> 575.00, max DD 0% | report |
| Decision log | BTC 355/355 and ETH 355/355 closed 1h candles with a decision row (11-19 13:00 .. 12-04 07:00), none missing; all NO_SIGNAL (EMA50 below EMA200) | report |
| Events (7 days) | SYMBOL_ERROR x3: kline fetch timeout (ETH 12-03 12:15), fetch failed (BTC 11-22 07:12, 07:47). No decision row missing despite them | report |
| Current state | healthy ticks; EMA50/200 gap BTC −5.8% (12-04), ETH −6.6% (12-05 11:00): no cross close | logs |
| Kill switch | off | report |

## Settings (compose defaults; `.env` overrides not read because the env holds secrets)
| Setting | Value | Note |
|---|---|---|
| TAKER_FEE | 0.0005 | default; not confirmed against `.env` |
| SLIPPAGE | 0.0005 | default; not confirmed |
| RISK_PER_TRADE (GC) | 0.01 | default; not confirmed |
| PAPER_START_BALANCE (GC) | 575 | confirmed indirectly: report equity starts at 575.00 |
| MAX_LEVERAGE / MAX_OPEN_POSITIONS | 3 / 2 | default / fixed in compose |
| MAX_DRAWDOWN (GC kill switch) | 0.50 | default |
| Market data / filters | PROD public data (GC_BINANCE_BASE_URL empty by default) | not confirmed |

- Side note on commission: A's testnet fills show commission / notional = 0.0400% (e.g. 0.40414793 USDT on 0.641 × 1576.24). That is the testnet rate, not PROD; paper charges 0.05%. The PROD account rate remains unverified (needs a signed read).
- These settings can be confirmed without exposing secrets by printing only the named keys on the VPS, e.g. `docker exec dailybot-engine-st-1 printenv TAKER_FEE SLIPPAGE RISK_PER_TRADE PAPER_START_BALANCE BINANCE_BASE_URL`. That needs a shell (hPanel); there is no API operation for it.

## L-exact usability
| Layer | Usable sample | Verdict |
|---|---|---|
| Signal decisions (each closed 1h candle) | 710 decisions, all NO_SIGNAL | can be checked; tests only the "no signal" case, not a cross |
| Entry, size, stop, trailing, exit, fees, funding, PnL | **0 trades** | **cannot be validated; no historical sample** |
| Historical trailing-stop path | 0 | not applicable; when trades come, intermediate moves are not logged (stated earlier) |

**Conclusion:**
- A historical L-exact validation is **not possible**. It must not be reported as passed.
- With 0 trades, even "validated on a limited sample" does not apply.
- Expected GC frequency from the backtest is ~6.9 trades / 30 days, but signals come in clusters, and today both EMA gaps are −6% (no cross close).

## Options (decision for the owner; nothing done)
1. **Forward-only validation:**
   - L-exact compares engine-st trades as they happen;
   - an hourly read-only snapshot of open-position stops covers the trailing path;
   - the sample grows with time;
   - the pass/fail statement waits for a minimum count, proposed ≥ 20 GC trades, with the count always shown.
2. **Validate the shared machinery on engine A (testnet) as well:** the same engine code with real exchange fills, not the paper model.
   - Few trades (4 closed in the report), and a different strategy.
   - It tests replay vs a real exchange (fees, funding, fills).
   - It does not replace GC validation.
3. **Signal layer now:** check the 710 recorded decisions against the strategy on the same closed candles. This is possible today without engine access, but needs code (approval) and the candle data.
4. **Refresh the inventory:** a report re-run (hPanel `docker start -a dailybot-report-1 | tail -80`) brings the SELECT summary to today. Logs already show no GC activity through 12-05 12:25.

## Note on 575 USDT
- GC paper runs on 575 USDT (the 2,300 USDT plan slice), not on the 9,200 reference label.
- 575 USDT GC = 2,300 USDT total. At that level minimum-notional effects are much stronger. In the r8 PROD curve at 2,300 total, with the 50% allocation model:
  - count coverage: ALL 91.2%, GC-BTC 86.9%, GC-ETH 90.4%;
  - GC-BTC: 28 minimum-notional skips.
  - Today's engine has no allocation limit, so its skips will differ again.
- So L-exact (575, engine-st's own equity) and L-fixed (reference label) will differ in skips. This is expected and will be reported per trade.
