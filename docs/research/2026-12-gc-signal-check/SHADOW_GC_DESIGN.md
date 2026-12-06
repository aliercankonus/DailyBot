# GC allocation shadow: design and data requirements (draft, 2026-12-05)

Status: design only. No code, no deploy, no commit. M0 stays the reference. M2 is the shadow candidate, M3 a separate risk-reduction study. M4 is dropped (equivalent to M2).

## 1. Key fact that shapes the design
- **The live GC engine (engine-st, paper) has no allocation limit today.** No allocation code exists in the repo.
- M0 (pooled 50%) is therefore a design candidate, not the running model.
- Live GC signals cannot simply be re-sized per model:
  - the strategy only looks for a signal while that symbol is flat;
  - a virtual account that skipped or shrank a trade can be flat when live GC is not, so it may get other signals.
- So each virtual account must **run the same pure strategy itself** on the same closed candles.
  - CLAUDE.md requires strategies to be pure functions of closed candles, so this is exact and cheap.
- **Limitation of r9/r10:** those replays drop a skipped signal. The real engine would re-evaluate on the next candle and could enter later. The shadow removes this limitation; r9/r10 numbers may move slightly once it does.

## 2. Virtual accounts (same signals logic, same prices, independent positions)
| Account | Allocation rule | Purpose |
|---|---|---|
| L | none (as engine-st runs today) | control: must reproduce engine-st paper trades; validates the shadow model |
| M0 | pooled 50% of GC capital | reference |
| M2 | pooled 50%, each symbol at most 35% (same for BTC and ETH) | candidate |
| M3 | pooled 50%, target size x 0.5 | risk-reduction study, reported separately, never ranked against M0/M2 |

- Capital: fixed virtual GC capital, constant, no compounding. Reference scenario 2,300 USDT (= 9,200 x 0.25). This is a **scenario label, not a capital approval**. Also reported in % of GC capital.
- Risk per trade, stop, exit and trailing rules: the GC preset as deployed (`gcross1h+be2`), unchanged.

## 3. Processing (per closed 1h candle, BTCUSDT then ETHUSDT)
1. Each account: if flat on the symbol, call `strategy.evaluate`; otherwise run the exit / stop-update logic for its own position.
2. Entry at the next candle open plus slippage. If the open is already past the stop, skip and log `GAP_INVALID`.
3. Size: risk-sized target, then:
   - apply the account's allocation room (open notional at the last close);
   - floor to the PROD `MARKET_LOT_SIZE` step;
   - check `minQty`, `maxQty` and `MIN_NOTIONAL`.
4. Stops: the backtester's pessimistic intrabar rule (stop assumed hit first; a candle touching both is a stop-out).
5. Costs: taker fee and slippage per fill as in `DEFAULT_BACKTEST`; real funding at each 8h settlement.

## 4. What is recorded (append-only, one row per event)
- **Signal row** (every signal, every account):
  - time, symbol, side, entry, stop, target qty, room, raw qty, final qty;
  - category FULL / REDUCED / SKIPPED_ENGINE_ALLOCATION / SKIPPED_MIN_NOTIONAL (+ MIN_QTY / MIN_NOTIONAL) / GAP_INVALID;
  - planned risk, policy risk, executed risk.
- **Position rows:** open, stop moves, exit (reason, price), fees, funding, realized PnL.
- **Hourly row per account:** equity, unrealized PnL, open notional per symbol (% of GC capital).
- **Daily summary per account:**
  - count coverage, A, B;
  - missed and reduced counts per symbol;
  - realized and unrealized PnL separately;
  - fees and funding separately;
  - PF, max DD.
- **Counterfactual columns:** for each signal M0 skips or reduces, the PnL it would have made at full target size and in M2.
- **Provenance per day:** candle source, filter snapshot hash, code version (git sha), config hash.

## 5. Data requirements
| Data | Source | Frequency | Note |
|---|---|---|---|
| 1h klines BTCUSDT, ETHUSDT (closed only) | Binance USDⓈ-M PROD public klines | hourly | GC runs on 1h; never use a forming candle |
| Funding rate history | PROD public `fundingRate` | 8h | for funding cost |
| exchangeInfo filters | PROD public `exchangeInfo` | daily snapshot + hash | filters can change; a change is logged |
| Fee / slippage assumptions | `DEFAULT_BACKTEST` values, frozen at start | once | changing them restarts the period |
| engine-st `signals` / `positions` | VPS Postgres, read-only SELECT | daily | only for the L control check |
| Warm-up history | existing candle downloads (`npm run download`) | once | strategy warm-up before day 1 |

- All of it is public market data plus a read-only DB query. No API key, no order endpoint.
- This environment gets HTTP 451 from Binance, so collection must run on the VPS (as the report job does) or from the data.binance.vision daily files (one-day delay).

## 6. Where it runs (options; needs your approval later)
- **A. Daily batch (recommended):**
  - a separate one-shot job, like `dailybot-report`;
  - recomputes all accounts from the fixed start date on the closed candles;
  - deterministic and re-runnable, no live process, cannot affect the engines.
- **B. Live sidecar:** a process following every candle. Faster feedback, but more moving parts; no benefit for a 90-day study.
- Both need code and a deploy, which are not approved. Nothing is written or deployed now.

## 7. Safety boundaries
- No `Exchange` instance, no API key, no order or account endpoint in the shadow code.
- Read-only database user for the engine-st query. The shadow writes only its own tables or files.
- No change to engine, strategy, gates, risk limits, config or open positions.
- Separate container. Its failure cannot stop or slow any engine.

## 8. Evaluation plan (fixed before the start, not changed after seeing results)
- Period: 90 days from the start date. Frozen config: preset, fees, slippage, capital, filter-snapshot policy.
- **Statistical power is low.**
  - Historically M0 and M2 differ materially (> 5% of GC capital in size) on about 8 trades per 90 days, and GC-ETH has about 10 signals per 90 days.
  - 90 days can **validate the shadow and measure GC-ETH opportunity cost**; it cannot prove one model better.
- **90-day checks (pass/fail):**
  1. L reproduces engine-st: same entries and exits, size difference within rounding, PnL difference explained.
  2. Every signal of every account has exactly one category; no missing hours.
  3. Daily outputs are reproducible (re-run gives identical results).
- **Reported at 90 days (no decision attached):**
  - for M0, M2, M3: PnL realized and unrealized, PF, max DD, trades, missed and reduced rates per symbol, A, B, BTC/ETH capital use, fees, funding;
  - M2 − M0 with its decomposition (new trades / size changes BTC / ETH).
- **Model change rule (proposal):** a switch from M0 to M2 is considered only when all of the following hold:
  - at least 12 months of shadow;
  - at least 30 material divergent trades;
  - the M2 − M0 difference positive with a block-bootstrap CI excluding 0;
  - M2 max DD no worse than M0 + 2 points.
  - Otherwise M0 stays.
- M3 is reported separately as a risk-reduction option (return per unit risk, DD). Any adoption is a risk decision, outside the allocation question.
