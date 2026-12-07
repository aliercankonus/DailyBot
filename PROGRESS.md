# Progress

## Goal
Binance USDⓈ-M futures bot (long + short) with a proven out-of-sample edge, running on a Hostinger VPS. Phases and gates: `docs/PLAN.md`.

## Decisions
- 2026-12-06 OWNER RULE (standing): commit and push to the working branch are allowed without asking each time; DEPLOY is forbidden without the owner's explicit approval (also: no merge to main, no VPS/container change, no real-money mode). R0 VPS run, engine fix and shadow still need separate approval.
- 2026-12-06 OWNER: dashboard login removed (no username/password; read-only page, noindex, no write endpoints). Owner was told it is then open to anyone with the URL. Needs deploy (separate approval) to take effect.
- 2026-12-06 OWNER: 48 h R0 VPS run approved (procedure in docs/research/2026-12-gc-signal-check/R0_VPS_RUNBOOK.md, compose scripts/r0/r0-probe.compose.yml).
- 2026-12-06 20:33 UTC DEPLOYED (owner "Deploy et"): IMAGE_TAG 0496ae9 -> 57591ebd940b0f2bd24e06b3abda80963b2af68b (main = 0496ae9 + dashboard without login only; branch engine/backup work NOT included). Env unchanged apart from IMAGE_TAG (DASHBOARD_PASSWORD left, now ignored). All services healthy, migrate/report OK, kill switch off. Rollback: IMAGE_TAG=0496ae9506854ff6c8c208c9fd55e6a62a29a2cf.
- 2026-12-06 19:54 UTC R0 started as VPS project r0-probe (run 20261206T195454Z-a0b5205a, script sha OK, start manifest sha256 dad198de07b2056b6e52f777ded066689881c7fd2df95aeeb9342a242ff8d7ec); ends ~2026-12-08 20:05 UTC.
- 2026-12-06 dashboard check: image ghcr.io/aliercankonus/dailybot:57591ebd940b0f2bd24e06b3abda80963b2af68b = main commit 57591ebd940b0f2bd24e06b3abda80963b2af68b; recorded on the branch in 8b9d1eb (merge 5c190cf brought it in). Routes: only GET/HEAD /, /health, /api/overview; everything else 404, no write endpoint. Public data: engine mode/strategy, kill-switch state, equity series, open positions incl. stop prices, last 200 decisions, last 50 events, trade stats. Engine APIs (kill switch, token) only on 127.0.0.1:8081-8083. Not verified from the session (proxy blocks the host): the page opening from outside, and whether traefik exposes any other container (traefik config not read).
- 2026-12-06 OWNER ORDER: 1 dashboard check, 2 R0 result (2026-12-08), 3 final-candle fix, 4 accounting as one package (old vs new compare + read-only Binance recon, review before deploy), 5 backup with a real restore, 6 GC shadow (separate approval), 7 G-LS only after current forward results (design doc first, no engine work now), 8 real money closed until Phase 1. R0 design is frozen until the result.
- 2026-12-07 OWNER DECISION — FUTURE MULTI-ASSET EXPANSION (PARKED; NOT CURRENT SCOPE): After R0 is closed and the existing crypto system has passed its data-finality, execution/accounting, backup/restore, and forward-validation gates, evolve DailyBot from a Binance USDⓈ-M Futures system into a multi-asset quantitative trading platform. Preserve a shared, market-neutral core (strategy runtime, backtesting/research, risk and portfolio accounting, observability, audit, CI and operations), but isolate venue/broker adapters, instrument specifications, market-data/session calendars, execution semantics, costs and strategies by market. Planned sequence: (1) define explicit Instrument/Market/Venue abstractions and provider-neutral market-data/execution contracts without disturbing the current Binance path; (2) add Gold research first, choosing and validating the instrument/provider explicitly (XAU/USD spot/CFD and/or exchange-traded Gold Futures), including contract sizing, trading hours, spread, financing/funding and roll rules as applicable; (3) add equities with a broker adapter and explicit handling for exchange calendars, corporate actions (splits/dividends), halts, liquidity and short-sale constraints; (4) develop and validate market-specific strategies independently—do not copy crypto parameters or assume a crypto edge transfers; (5) only after each market independently passes its own backtest, out-of-sample, forward, execution and operational gates, introduce unified cross-market portfolio risk (currency, leverage/margin, correlation, concentration, gap and stress exposure). No new market implementation, broker connection, deployment or real-money trading is authorized by this roadmap entry; each requires a separate scoped decision/approval.
- 2026-12-06 PRE-REGISTERED (before running) — RESEARCH ONLY — NO PARAMETER CHANGE — NO DEPLOY: A trailing-ATR study. Strategy trendlvfcd+timestop+befee, BTC+ETH 4h, data.binance.vision 2020-01-01..2026-12-01, real funding, default costs/risk/sizing; only trailAtr varies: 2, 2.5, 3 (reference), 3.5, 4. IS 2020-2024, OOS 2025-01-01+. Metrics: PF, E(R), max DD, avg winner (R), MFE capture (sum R / sum MFE R over winners and all), giveback ((MFE-R)/MFE, median over trades with MFE >= 1R). Decision rule: 3 ATR stays the reference. It is only RE-EVALUATED (not changed) if an alternative beats 3 in OOS on PF and E by >= 10% each, with DD not worse by > 2 pp, also better in IS, better in both OOS years (2025, 2026), and its neighbour on the same side (2.5 for 2, 3.5/2.5 for the 3.5/2.5 side, 3.5 for 4) is also better than 3. Otherwise 3 ATR is kept. Live giveback ~40% on the open BTC short is an ESTIMATE (MFE ~320 USDT inferred from peak equity 5338 and wallet 5018), not a measurement; future MFE should come from position events.
- 2026-12-06 ROUND 44 RESULT — RESEARCH ONLY — NO PARAMETER CHANGE — NO DEPLOY (research/round44_trail; data to 2026-11-01, not 2026-12-01: funding archive is monthly). OOS 2025-26 trailAtr 2 / 2.5 / 3 / 3.5 / 4: PF 0.92 / 1.25 / 1.59 / 1.61 / 1.56, E -0.03 / 0.14 / 0.345 / 0.358 / 0.33R, DD 13.8 / 15.1 / 12.3 / 13.2 / 14.0%, avg winner 1.20 / 1.62 / 2.06 / 2.01 / 1.93R, 2026 PF 0.64 / 0.88 / 1.47 / 1.49 / 1.47. IS PF 1.71 / 1.89 / 2.13 / 2.29 / 2.33. Capture (all trades) OOS 0.19 at 3 (0.17-0.19 for 3-4); median giveback for MFE>=1R trades OOS 0.57-0.80 (3: 0.69; includes break-even exits). Decision rule applied: no alternative beats 3 in OOS by >= 10% on PF and E (3.5: +1% / +4%, DD +0.9 pp) -> 3 ATR KEPT. Reading: tighter trailing (2, 2.5) clearly hurts OOS (2026 PF < 1); 3-4 is a plateau, so 3 is not a lucky single point. The live ~40% giveback (estimate) is below the backtest median.
- 2026-12-06 OWNER: round 44 CLOSED. A trailAtr 3 FROZEN; revisit only with a new hypothesis or independent data (no repeated re-optimisation). Limits kept visible: OOS 2025-26 is not independent (used in earlier filter rounds); data ends 2026-11-01 (Nov 2026 not covered, same for all variants). Future giveback reports split by outcome (win / break-even / loss) and by MFE >= 1R / 2R / 3R. Next: R0 (2026-12-08), final-candle fix, accounting package, persistent live MFE/giveback per position, grow the forward sample.
- 2026-12-07 FIRST NEW CLOSE on the deployed image (57591eb = 0496ae9 engine code): A BTCUSDT SHORT 5ed7b81c-da30-4ec1-ac48-33eabdf2d0f0, entry 2026-12-03 08:00 0.0201 @ 56094.1 (initial stop 58499.40, risk 48.35), last trailed stop 47187.9, closed 2026-12-07 03:00:47 UTC by the exchange stop (EXCHANGE_CLOSE) @ 47177.8; net 179.1875 USDT from 2 fills (PNL_FILLS), fees 0.8303 USDT; ~+3.7R. Gross 0.0201 x 8916.3 = 179.22, minus fees, plus funding received as short. Trade-evidence chain (algoId/actualOrderId/tradeIds) NOT captured: engine log lines of 03:00 rolled out of the last-300 window and re-running the report container (vps_docker_start) was refused by the session permission system; wallet reconciliation including this trade runs ~22:55 UTC. Result PENDING for the chain check.
- 2026-12-07 OWNER: A ETHUSDT SHORT c6df704e (entry 2026-12-03 08:00 @ 1576.24, initial stop 1651.42, trailed 1625.29 at 12:00, closed 16:00 TRAIL_STOP_CROSSED @ 1607.13, net -20.70 = -0.43R: price -19.80, fees -0.82, funding -0.09) classified NORMAL STRATEGY LOSS, no engine fault. Mechanism: at the 16:00 close befee (MFE >= 1R) moved the stop to ~1571.5, already crossed, so market exit; the stop is only updated at 4h closes. MFE ~+1.3R from a low of 1478.04 is an ESTIMATE (20-bar low in the decision log, not checked against Binance klines; intrabar order not verified); giveback example for the split report (MFE >= 1R, closed as a loss). New research hypothesis, PARKED until after the final-candle fix: trailing-stop update frequency (4h / 1h / 15m closes) at the same 3 ATR, same price source, finality rule, trigger logic and fill model in backtest and live. Correction: the earlier intrabar harness (research/intrabar, trendlv15c/15i) varied ENTRY timing only (stops at 4h closes in both), so update frequency is untested. Intrabar stop updates are not going live; 3 ATR unchanged.
- 2026-12-07 OWNER: update-frequency study scope fixed (still PARKED, order R0 -> final-candle fix -> accounting -> this study). Variants 4h / 1h / 15m stop updates, 3 ATR each. Metrics: PF, E(R), max DD, avg winner, MFE capture, giveback, trade count, fees and slippage, stop-update cost. Do not assume more frequent is better. Extra condition: 1h/15m variants must model exchange stop replacement realistically (new stop accepted, old cancelled, API latency, possible overlap/conflict), otherwise the backtest edge may not exist live. 3 ATR and 4h updates kept; no live change, no deploy.
- 2026-11-17: Rewrite instead of repairing `dailytradingbot` (see `docs/legacy-review.md`).
- 2026-11-17: TypeScript + Postgres + Docker Compose on the VPS; Lovable/Supabase dropped.
- 2026-11-17: Futures, long + short, isolated margin, one-way mode. Max 5x leverage, max 2% risk/trade enforced in config.
- 2026-11-19: Focus on BTC + ETH (user). Portfolio 0.5 A-LV+timestop 4h + 0.25 golden cross 1h + 0.25 tsmom 4h (round 12). Live start capital 2,000 EUR. 2% rule applies to weight legs too (enforced outside paper).
- 2026-11-17: First candidate strategy: 4h trend breakout (Donchian 20, EMA 50/200, ATR 14, stop 2 ATR, trail 3 ATR).
- 2026-11-17: Stop orders: both Binance Algo Order API and legacy `/fapi/v1/order` implemented behind `BINANCE_STOP_API`; which one works must be confirmed on testnet (Binance docs were not reachable from the build environment).

## Done
- Project bootstrapped from agent-patterns (core + recommended extras).
- Core: indicators, strategy, sizing (liquidation-aware), 7 gates, precision helpers.
- Backtester: next-bar-open fills, intrabar stops, fees/slippage/funding, portfolio limits, in/out-of-sample split, ±20% robustness, acceptance check.
- Exchange: Binance futures client (signed REST, idempotent client ids, filters), paper exchange (live data, simulated account, 1m intrabar stops).
- Engine: entry, protect-or-close, trailing stop (place new, then cancel old), reconciliation, kill switch, daily loss / drawdown limits, Telegram.
- Postgres repo + schema, Fastify API (token auth, kill switch), Dockerfile, docker-compose, VPS guide.
- Tests: 52 passing (indicators no-look-ahead, sizing, gates, backtest honesty, engine scenarios on a fake exchange, paper exchange, Postgres, API, config).

- 2026-11-17: Full /e2e-code-review (6 developer units + tester + security + verifier). 1 critical (fixed: .gitignore hid src/data), 9 major and ~40 minor findings, all verified and fixed:
  - engine: pending-entry record + adoption (no unprotected position if the DB insert fails after a fill), stop placed before notifications, trailing failure keeps the old stop, no invented exit price, idempotent kill switch, drawdown re-arm fixed (peak reset on manual OFF), fresh balance per entry, reconcile runs even if balance fails, fixed 1000-candle window shared with the backtest.
  - Binance client: placeStop idempotent, -1021 resync, 429/418 handling, spent client ids, LOT_SIZE vs MARKET_LOT_SIZE, `auto` stop API (algo → legacy fallback), paginated fills; first test file (32 tests).
  - risk: gates fail closed on NaN, sizing validates inputs and counts round-trip costs as risk, precision fixes.
  - backtest: fixed window (fast, live parity), MTM fallback, configured symbol order, MTM equity sizing, settlement-time funding, robustness sweep perturbs multipliers.
  - paper: stop replay bug, flips, reduce-only stops, margin checks, approximate isolated liquidation.
  - deploy/API: per-service secrets, container hardening, CI permissions + build on PRs, heartbeat healthcheck, lock liveness check, bounded shutdown, camelCase API, 401 rate limit, engine-set kill switch needs force + reason.
  - Tests: 140 passing (Postgres included).

- 2026-11-17: Added strategies B (`pullback`, 1h, 4h trend from complete 4h buckets only) and C (`meanrev`, 1h, Bollinger + ADX regime). Strategies may now declare `shouldExit` (target / time stop): backtest fills it at the next open, the engine closes at market. Live `entryCandleOpenTime` is now the fill candle, matching the backtest. Engine selects the strategy with `STRATEGY`; the strategy sets the interval. Tests: 158 passing.

- 2026-11-17: Literature review (see "Research" below). Added D (`funding`, 1h, funding z-score crowding: short extreme positive / long extreme negative), E (`xsmom`, daily cross-sectional momentum on 20 coins, top/bottom 4, weekly, with a time-series gate; portfolio backtester `src/backtest/portfolio.ts`, backtest only, no live support yet) and F (`tsmom`, daily time-series momentum ensemble over 5-360 day lookbacks, long only by default). Backtests now charge real signed funding where history exists. Acceptance adds a per-year consistency rule (every out-of-sample year PF > 1) because many strategies are now tested on the same data. Tests: 186 passing.

- 2026-12-03: BNB commission accounted per asset (owner): never converted to USDT, not in the USDT PnL; booked USDT net is final once the BNB amount is known (pending only when it is missing); per-asset wallet reconciliation (BNB wallet change = BNB income rows between daily snapshots); MATCH only when every asset adds up. Binance tradeId (income) = userTrades id: checked by the report row by row from the stored data at the first approved deploy (cannot be read from live without a restart). Not deployed; owner decides.

- 2026-12-04 daily report: TAMAM. A 5125.46 (+2.51%), BTC short open with the stop past entry (locks ~+10 USDT); the ETH close (-20.70) is now in the wallet reconciliation with residual 0.00. GC/TS flat. Only transient klines timeouts. P0 backup waits for Gate 1 (owner bucket/env).
- 2026-12-04 owner edge review, A live (trendlvfcd+timestop+befee) re-run unchanged (BTC+ETH 4h, data.binance.vision to 2026-11-01, real funding, split 2025-01-01): combined IS 262 tr PF 2.13 E 0.480R DD 11.2% | OOS 111 tr PF 1.59 E 0.345R DD 12.4% (reproduces round 24). Per symbol OOS: BTC 63 tr PF 1.06 E 0.05R (2025 PF 1.11, 2026 1.01) vs ETH 48 tr PF 2.41 E 0.74R (2025 3.73, 2026 1.98): the OOS edge comes from ETH; BTC is ~break-even since 2025 (IS BTC 2.25 / ETH 2.15). Worst calendar year (equity): 2021 +6.5% (trade net ~0, DD 7.1%); worst DD year 2026 11.0%. Caveat: the 2025-26 half was looked at in every filter round (pass = better in both halves), so it is not a clean holdout; live (from 2026-11-19, 4 closed trades) is the only untouched sample. Backtest daily-return correlations (round 26): A-GC 0.60, A-TS 0.52, GC-TS 0.57; A alone Sharpe 1.51 | 1.29 vs A/GC/TS 0.5/0.25/0.25 1.37 | 1.24. No change made (owner: no new filters, observe).
- 2026-12-04 BTC OOS diagnosis for A (owner: diagnose, change nothing; exports in docs/analysis/). BTC OOS 63 tr sumR +2.9: longs -4.1R (PF 0.77), shorts +7.0R (PF 1.46). The winner mechanism is intact (trail-stop exits avg +1.72R OOS vs +1.73R IS) but there are fewer of them: trail exits 29% of trades (IS 41%), full initial stops 35% (IS 15%), MFE >= 1R in 37% (IS 54%) = more failed breakouts. Fees 842 USDT ate 81% of the 1038 gross. Top 5 trades +24.1R, the other 58 -21.2R. Not caused by the filters: BTC OOS is weak in every variant (plain trend PF 1.05, +lv 1.16, +fc 1.17, +decisive break 1.06) while ETH is strong in every variant (1.46 / 1.59 / 1.76 / 2.41). Note: the decisive-break margin lowered BTC OOS (1.17 -> 1.06) and raised ETH (1.76 -> 2.41); its combined OOS gain came from ETH only. Filter rejections in OOS (candles beyond the range, not entered): BTC weak break 50, ATR cap ~27, funding 16. Regime buckets (ADX, efficiency, ATR%, EMA gap) show no stable pattern between IS and OOS (small samples, not actionable).
- 2026-12-04 portfolio risk analysis (owner; backtest BTC+ETH to 2026-11-01, legs as deployed: A trendlvfcd+timestop+befee 4h, GC gcross1h+be2, TS tsmom4h, 1% risk of own slice, weights 0.5/0.25/0.25, daily rebalanced). Full | OOS 2025-26: A alone Sharpe 1.50 DD 11.0% | 1.13 11.0%; portfolio 1.41 11.1% | 1.17 11.1%; A scaled to the same vol 1.50 | 1.13. Daily correlation A-GC 0.49 | 0.58, A-TS 0.48 | 0.57, GC-TS 0.51 | 0.45, but on days when both hold positions 0.64-0.86 (A-TS 0.80 | 0.86); P(TS loses | A loses, both active) 75% | 82%, P(GC loses | A loses) 66% | 69%; all three lose on 29% | 33% of the days all three are active. Overlap: while A holds a position GC holds the same symbol+side 72% of the time, TS 60%. BTC and ETH both held 62% of the time, 90% of that in one direction. Open initial risk (upper bound, ignores break-even stops) median 0.50%, p90 1.50%, max 2.00% of total capital (= all 6 slots: 2x0.5% + 4x0.25%). Losing exits: 27% are followed within 24 h by a losing exit of another leg. Funding cost 16.4% of capital over 2020-26, mostly 2020-21 (worst month 2.0%); OOS 0.7%. Conclusion: GC/TS add almost no diversification (mostly the same trend bet on the same two coins); the portfolio's worst case is bounded by the 2% total-risk cap, not by diversification. No change made.
- 2026-12-04 docs/LIVE_DEPLOYMENT_CRITERIA.md v1 DRAFT (owner request): stages S1 IS -> S2 OOS -> S3 testnet execution -> S4 forward -> S5 limited live (25% capital, >= 3 months and >= 30 trades) -> S6; criteria C1-C19 with threshold / why / measurement / status / action; stop conditions; decision matrix. Backtest gates reuse the pre-existing ACCEPTANCE (2026-11-17). Matrix today: A not eligible (forward 4 < 100, backup and stop chain pending, A-BTC fails per-coin OOS), GC not eligible (IS/OOS max DD 31.2% / 21.9% > 20% at 1% risk), TS not eligible (OOS 73 trades, E 0.22R). Nothing changed in strategies or live settings. Binding only after owner approval.
- 2026-12-04 LIVE_DEPLOYMENT_CRITERIA revision 2 (owner review: thresholds kept, no strategy change, no live approval): C4-failed units barred unless 100 forward trades AND a pre-recorded independent diagnosis confirmed on forward data; WARNING/PAUSE/TERMINATE states; C12 initial-stop risk of all open positions + C20 stress (max notional 112% of capital; 0.5% slippage 2.6%, failed stops +3% 5.4%, 10% gap 11.3%, 25% gap 28.2% of capital -> owner acceptance needed); 95% bootstrap CIs: no OOS expectancy CI excludes zero for any engine or coin (A OOS [-0.09, 0.85]R); Decision history section. Awaiting owner v1 approval.
- 2026-12-04 LIVE_DEPLOYMENT_CRITERIA revision 3: owner REJECTED the 28.2% loss in a 25% gap; new limit <= 15% of capital (design approved, not implementation). C21 proposal: each engine open notional <= 59% of its own equity (= 59% of total, fixed per engine, no reallocation; sizing limit, not a gate). Trade-replay simulation: max notional 121% -> 59%, 25% gap 30.3% -> 14.8%, 40% move stops-fail 48.4% -> 23.7%, DD 9.3% -> 7.8%, return full 21.7 -> 16.5%/yr, OOS 19.8 -> 9.6%/yr; 289 of 1210 trades reduced, ~29 skipped; with GC or TS stopped A stays at 30%, total 44%. Shared 60% pool rejected (reallocation). Not implemented.
## Research (2026-11-17, from abstracts; full texts were not reachable)
- Strongest recent evidence: multi-lookback trend/time-series momentum with volatility sizing on top coins (Zarattini, Pagani & Barbon 2025; Liu & Tsyvinski, RFS 2021). -> strategy F.
- Cross-sectional momentum: weak net of costs, decays after 2022 (Han, Kang & Ryu 2023; Grobys et al. 2025); a time-series gate helps. -> strategy E with gate.
- Funding carry works only delta-neutral (spot leg needed) and collapsed in 2025 (BIS WP 1087; arXiv 2510.14435). Extreme-funding contrarian evidence is weak. -> strategy D is a long shot.
- Next candidates if needed: CTREND-style cross-sectional trend factor (Fieberg et al., JFQA 2025).

- 2026-11-17: Added weight-based portfolio backtester (`src/backtest/weights.ts`: next-open execution, no-trade band, signed funding, MTM), G (`donchian`: 9-lookback Donchian ensemble, trailing midpoint stops, inverse-vol sizing, gross cap), H (`carry`: cross-sectional funding carry, dollar-neutral), benchmarks (`btchold`, `ewhold`). Equity metrics (CAGR, Sharpe, max DD, yearly returns) are printed for every strategy; weight strategies are accepted on OOS Sharpe >= 1.0, max DD <= 20%, every OOS year positive. Robustness sweep skips switches and zero-valued parameters. Daily data and funding now start 2020-01-01. Tests: 199 passing.

- 2026-11-18: Full review of the old bot by four agents (exits, risk/sizing, strategy templates, strategy modules). Key facts: the old bot traded SPOT with notional (not risk) sizing and ~15 stacked size multipliers; none of the 18 strategy templates ever reached a trade (one gate pipeline ran instead, under three names); of 23 exit mechanisms only the entry SL/TP reached the exchange, the rest were database-only, overlapping and partly crashing (undeclared variables); ~20 probe/override entries existed only to undo other gates. Cleaned, testable versions added: S1 failed-breakout reversal (1d), S2 squeeze breakout (4h), S3 capitulation/blow-off reversal (1d), S4 daily trend pullback (`src/strategy/oldIdeas.ts`); exit overlays in R units (break-even, lock tiers, R trailing, time stops; `src/strategy/exitOverlays.ts`, usable as `strategy+preset`); backtest risk modifiers (`--dd-scale`, `--loss-streak`). Not ported (reasons in the review): Kelly sizing, hedging, indicator size multipliers, decay/micro-lock/emergency exits (minute-tick based, below fee level), OI forecaster and AI veto (not backtestable), order-flow proxies (not real order flow). Tests: 217 passing.

## Deployment
- 2026-11-21 OWNER DECISION: A live -> trendlvfc+timestop+befee (round 21 funding crowding filter: no long when the last settled funding > 90th pct of the previous 540 4h candles = 90 days, no short below the 10th; missing data never blocks). CLI backtest with real signed funding, BTC+ETH 4h 2020-2026: A+befee IS PF 1.62 E 0.325R DD 13.6% / OOS 1.47 0.274R 18.0% / CAGR 20.4% Sharpe 1.20 DD 18.0% -> A-FC+befee IS 1.80 0.393R 12.8% / OOS 1.56 0.322R 16.2% / CAGR 23.2% Sharpe 1.37 DD 16.2%; 2025 PF 1.53 -> 1.61, 2026 1.41 -> 1.52; robustness (OOS): pct 0.72 PF 1.93, bars 432 / 648 PF 1.56 / 1.57. Engine: a failed funding fetch now logs FUNDING_UNAVAILABLE and the tick continues (position management never depends on funding). Expectations for A: 460 trades, win 0.43, PF 1.68, avgR 0.37, vol 0.162, DD 0.162.
- 2026-11-21 lock at 3R on top of A+befee (owner), BTC+ETH 4h 2020-2026: A+befee IS PF 1.71 / OOS 1.45, net 19.2k; lock 1R at 3R 1.71/1.45 19.2k (no change); lock 1.5R 1.73/1.45 19.7k; lock 2R 1.70/1.46 18.9k; lock 2.5R 1.57/1.30 14.2k. Already without a lock, the 87 trades that reached 3R never exited below +0.90R (avg 3.86R): at 3R the 3-ATR chandelier already sits ~+1.5R (R = 2 ATR), less when ATR has widened. A lock adds nothing below 2R and hurts at 2.5R. Not adopted.
- 2026-11-21 partial take-profit on top of A+befee (owner: 'take some profit at 1.5R'), BTC+ETH 4h 2020-2026, pass = better in both halves: A+befee IS PF 1.71 E 0.342R / OOS 1.45 0.255R, total net 19.2k; +25% at 1.5R 1.59/1.29, 13.8k; +33% at 1.5R 1.55/1.24, 12.2k; +50% at 1.5R 1.46/1.14, 9.1k; +25% at 2R 1.61/1.30, 14.4k; +25% at 3R 1.66/1.33, 16.0k; +25% at 1.5R & 3R 1.53/1.18, 11.0k. All FAIL; win rate unchanged (befee already turns those trades into small wins); every partial TP removes size from the few big winners that pay for A. No TP.
- 2026-11-22 volatility-regime risk on A live (trendlvfcd+timestop+befee; weights on R, ATR% rank within the last 50 bars): A 131R/PF 2.43/DD 10.8R IS, 36R/1.65/10.9R OOS; bottom 20% x1.3 + top 20% x0.7: 121R/2.26 | 39R/1.73 (2022: 2R vs 7R) FAIL; top 20% x0.7 only: 121R/2.39/9.6R | 34R/1.66 FAIL; bottom 20% x1.3 only: 131R/2.31 | 41R/1.71 FAIL (more R only via more risk, PF down in IS). Other suggestions of that note were already tested: stop 2.4 ATR (round 7 robustness: OOS PF 1.37 -> 1.29), ATR period 11/17 (flat/worse), ATR > 3% already blocks entries, leverage cap 3x already bounds size, chandelier/R-trailing/partial TP (rounds 2-5, 14-16, 2026-11-21).
- 2026-11-22 recent-period scan of the whole catalogue (BTC+ETH, to 2026-11-21; R per strategy, last 30 days / 2025-26 PF / 2020-24 PF): best last 30 days = gcross1h+be2 +12.6R (1.62 / 1.67), squeeze +12.3R (1.01 / 1.07), A live trendlvfcd+timestop+befee +7.9R (1.80 / 2.43), st1d +6.5R (1.60 / 1.67), st4h +4.7R (1.08 / 1.27), turtle +4.1R (1.82 / 4.70, but 65% DD). Losing recently and long-term: meanrev, night, volbo, ma2050, pullback, funding. Reading: the strategies that made money in the last month are mostly ours (GC, A) - the live engines missed it only because they started after the entries (start-up gap, round 19); squeeze's month is luck (no edge in either half). Supertrend daily (st1d) holds up in both halves on BTC/ETH too: candidate for a portfolio test as a 4th leg, not adopted.
- 2026-11-22 weak-break analysis on history (BTC+ETH 4h 2020-01..2026-10, trades the old rule took vs the 0.25-ATR margin): 143 weak breaks (about 1.7 a month for both symbols) won 41%, avg +0.13R, total +18.4R, full stops 19%; decisive breaks (314) won 46%, avg +0.47R, full stops 20%. By break distance: 0-0.1 ATR +0.35R avg (58), 0.1-0.25 ATR -0.02R (85), 0.25-0.5 +0.43R (102), 0.5-1 +0.53R (129), > 1 +0.43R (83). Reading: weak breaks are not more likely to be stopped out; they are lower-value trades, and skipping them lowers variance and drawdown more than it costs. The 0-0.1 bucket being good while 0.1-0.25 is flat says the effect is noisy at the edges; live checking needs months, not 1-2 weeks (about 2 weak breaks a month). Decision detail now logs 'break X ATR' (signed distance beyond the extreme) and the report counts categories (taken, weak break, funding block, atr block, no break, no trend).
- 2026-11-22 OWNER DECISION: A live -> trendlvfcd+timestop+befee (round 24 decisive-break margin 0.25 ATR on top of the funding filter and befee). CLI backtest with real funding, BTC+ETH 4h 2020-01..2026-10: IS 262 trades, win 48.9%, PF 2.13, E 0.480R, DD 11.2%; OOS 111, 40.5%, 1.59, 0.345R, 12.4%; full CAGR 22.7%, Sharpe 1.45, max DD 12.3% (A-FC before: IS PF 1.80 DD 12.8%, OOS 1.56 DD 16.2%, CAGR 23.2%, Sharpe 1.37, DD 16.2%). Weak breaks the margin rejects are logged in the decision detail as 'BLOCKED: weak break (...)' (parallel log the owner asked for). Expectations for A: 373 trades / 2496 days, win 0.46, PF 1.85, avgR 0.44, vol 0.149, DD 0.123. Owner note: re-check 0.30 after a few months of live data.
- 2026-11-22 OWNER DECISION: engine A (testnet) decides on MAINNET candles and funding (MARKET_DATA_BASE_URL=https://fapi.binance.com via A_MARKET_DATA_BASE_URL; keyless public calls only) while orders, stops, positions, balance and fills stay on Binance demo (src/exchange/marketDataSplit.ts). Reason: the demo printed a BTC wick to 50000 (mainnet low 55127) that distorted A's 20-bar low and ATR; the demo rehearsal should decide like live. Stops still trigger on the demo mark price; a stop already through it falls back to protectOrClose. Security review: no defects (no key reaches the market-data host; freshness, lastProcessed and backstop stay consistent). No strategy change.
- 2026-11-21 OWNER: break-even must also cover fees -> A live strategy is trendlv+timestop+befee (new preset: stop to entry + 0.3% at MFE 1R). Buffer test (BTC+ETH 4h 2020-2026): 0.2% IS PF 1.73 / OOS 1.44, 88 break-even exits avg +2.34 USDT, 27 still slightly negative (funding, slippage); 0.3% IS 1.71 / OOS 1.45, 90 exits avg +5.29, 6 negative (gaps); 0.4% 1.72 / 1.40, 5 negative. Full backtest befee: IS 347 trades win 45.2% PF 1.65 E 0.342R DD 13.4%; OOS 152 / 38.8% / 1.42 / 0.255R / 18.3%; full CAGR 20.9%, Sharpe 1.23, DD 18.3%. Expectations for A: 499 trades, win 0.43, PF 1.54, avgR 0.32, vol 0.166, DD 0.183. Trades that never reach +1R (about 83% of losers) still lose up to 1R.
- 2026-11-21 OWNER DECISION: A live strategy trendlv+timestop -> trendlv+timestop+be (stop to entry + 0.2% once MFE >= 1R; exits otherwise unchanged). Backtest exactly as live (BTC+ETH 4h, 2020-01..2026-11-20, data.binance.vision, taker+slippage 0.05%/side, 1% risk): IS (to 2025) A 340 trades win 35.0% PF 1.60 E 0.349R DD 14.8% -> A+be 345 / 41.5% / 1.66 / 0.352R / 13.5%; OOS (2025-26) A 150 / 29.3% / 1.37 / 0.239R / 19.2% -> A+be 152 / 32.9% / 1.41 / 0.251R / 18.4%; full period CAGR 20.3% -> 21.2%, Sharpe 1.18 -> 1.24, max DD 19.2% -> 18.4%; every year within noise (2023 -2.6%, others up). Robustness (OOS, each parameter +-20%): PF 1.04-1.58, same shape as A (trailAtr 2.4 is the weak point in both). Better in both halves, so it also passes the pre-registered rule. (The earlier 'neutral' result was trendlv+be WITHOUT the time stop.) A had 3 demo trades, so the demo record is barely affected. Paper expectations for A updated: 497 trades, win 0.39, PF 1.55, avgR 0.32, vol 0.166, DD 0.184.
- 2026-11-21 root cause of the ETH loss, second look: the 3-ATR chandelier uses the CURRENT ATR, which grew during the drop itself (ETH ATR ~2.8% at the low), so the stop could only reach low 1547 + 3 x ATR = ~1686, above entry, at the trade's best point (MFE 1.8R). Tested a trail on the ATR frozen at entry (stop = extreme + k x R/2, tighter of the two), pre-registered 'better in both halves': k=3 IS PF 1.37 / OOS 1.10 (A 1.43 / 1.37), k=2.4 1.22 / 0.87, k=3.6 1.40 / 1.11; winners >= 5R drop 15 -> 9 / 3 / 10. FAIL: the widening ATR is what keeps A in the big trends. Exits tested for this loss: be2 (no help), be at 1R (neutral, candidate for the 30-trade post-mortem), TP ladders (worse), frozen-ATR trail (worse).
- 2026-11-21 TP / break-even for A (owner: 'with a TP the worst case should be 0'): BTC+ETH 2021-2026, 421 trades, 68% losers; 240 of 288 losers (83%) never reached +1R before the stop (154 < 0.5R, 86 at 0.5-1R, 48 at 1-2R, 0 >= 2R), so no TP/break-even can make the worst case 0. Winners +293R, losers -202R; 15 winners >= 5R give 118R. Variants (IS PF / OOS PF / full Sharpe / CAGR): A+timestop 1.39/1.37/0.85/13.1%; +be (stop to entry+0.2% at 1R) 1.36/1.41/0.82/12.6%, win 42%/36% (about neutral: OOS better, IS and 2021 worse); +tp1 (half at 1R + BE) 1.01/0.87/-0.10/-1.6%; +tp2 (half at 2R + BE) 1.19/1.05/0.43/4.7%; +step 1.20/1.15/0.51/6.3%. Only 'be' does not hurt; candidate for A's 30-trade post-mortem, not adopted now.
- 2026-11-21 ETH loss review (A demo): ETH short @1652.16 (20.11 16:00 signal, matches mainnet) ran to a low of 1547 (MFE ~1.8R: 105 points vs a 58.8-point initial stop), then ETH bounced ~9% and the exchange stop at 1686.1 (3-ATR chandelier: low 1547 + 3 x ATR, never loosened) filled between 12:00 and 16:00 on 21.11: about -21 USDT (-0.6R). Classification: normal strategy loss / structural giveback, no bug (stop on the exchange, filled as designed, POSITION_CLOSED event, no errors). be2 would NOT have saved it (MFE 1.8R < 2R; corrected 21.11); be at 1R would have. be2 re-tested for A on BTC+ETH 2021-2026: A+timestop IS PF 1.39 / OOS PF 1.37, Sharpe 0.85, DD 19.2%; A+be2 IS PF 1.34 / OOS PF 1.34, Sharpe 0.76, DD 20.5% -> worse; not adopted (consistent with round 6: giveback is a small cost next to the big winners). A after 3 trades: +38.6 USDT (+0.77%), win 33%, PF 2.73, avg R 0.28 (backtest 0.31).
- 2026-11-21 daily review: A (demo) equity 5078.53 (+1.57%), 2 closed trades (win 50%, avg R 0.65), max DD 1.1%. 20.11 16:00 signals (mainnet 12:00 candle: BTC close 59445 < 20-bar low, ETH 1654.33 < low) -> demo shorts BTC @59506.1 / ETH @1652.16, matching mainnet. BTC closed 21.11 04:00 by TRAIL_THROUGH_PRICE, about +1.3R: the DEMO printed a BTC wick to 50000 (mainnet low on 20.11 was 57700), the 3-ATR chandelier jumped below price and the engine closed at market (designed behaviour; the backtest would do the same on that candle). Demo order responses carry NO avgPrice field (raw log 04:00: fields list without avgPrice) -> the fill-price fallback resolved it (no FILL_PRICE_MISSING) - settles the 'mapping or demo' question: demo. ETH short open, stop trailed 1710.99 -> 1686.1. First trade (20.11 00:00) without the bug, mainnet replay: +1.36R open at the end of 20.11 (MFE 1.91R, stop trailed to 61504), i.e. the bug cost about 1.4R on that signal. One demo klines 408 timeout (07:53), handled by retry. GC/TS: no signal (no cross; TS long-only, momentum -1).
- 2026-11-20 market review (BTC/ETH, 18.11 12:00 -> 20.11 00:00 UTC, mainnet archive replay of all three strategies): every live decision matches the replay (A's 20.11 00:00 BTC short signal identical: close 61959.3, stop 64189.6; ETH no breakout; TS momentum -1.0 = no long; GC no cross). Missed profit is a START-UP GAP, not a calculation error: BTC -19% / ETH -21% since 5-6.11; the backtest holds GC shorts from 5.11/6.11 (+6.4R / +6.8R open) and an A BTC short from 12.11 (+4.9R open), but the live engines started (GC 19.11, A on demo 19.11) after those entry bars and GC/A only enter on the cross/breakout bar. TS is long-only, so it sat out the fall (TS short variant is already on the later-test list). Idea for later (needs a pre-registered backtest, not during the paper freeze): 'join an existing signal at start-up' vs waiting for the next fresh signal.
- 2026-11-20 daily review: A (Binance demo) first trade = BTCUSDT short, entry 61975, exit 61989.2 after 47 s, net -1.53 USDT (-0.03R). Cause: BUG, not the strategy (demo returned avgPrice 0 -> stop computed at 1955 -> rejected -2021 -> protectOrClose closed at market). Fixed (7191c7a + review fixes, deployed 07:09) and the row was repaired from the exchange fills (08:17). The strategy's own outcome for this signal (stop ~3.2% above entry) is not known yet; compute it from the 2026-11-20 data.binance.vision archive tomorrow (fapi.binance.com is geo-blocked from the session). Liquidation collector fixed (07:24, /market websocket route). GC/TS: no trades, no errors.
- 2026-11-18 23:41 UTC: phase-2 code deployed (dc6060e): registry, per-engine base URLs, partial-fill retry, report service; all containers healthy, first report A -0.09% (2 shorts open), ST/GLS flat. Deploy content limit 8192 chars.
- 2026-11-18 23:12 UTC: paper portfolio live on the VPS (image 1b510ff, after /e2e-code-review: REQUEST_CHANGES → fixes in 62cc9c7 and 1b510ff, re-verified). Three engines, each with its own database and a 10,000 USDT paper account: `engine` (A-LV + time stop, 4h, 5 coins, db trader), `engine-st` (Supertrend(10,3) daily, 20 coins, db trader_st), `engine-gls` (G-LS weights, daily rebalance after 00:00 UTC, db trader_gls). APIs on 127.0.0.1:8081 / 8082 / 8083. Kill-switch drawdowns 35% / 25% / 40%. All containers healthy; migrate created trader_st and trader_gls. Before testnet/live: (done in 134ec90/bf8b0be) one Binance (sub-)account per engine enforced via the engine_accounts key-fingerprint registry (testnet/live refuses to start without it), per-engine base URL, partial fills retried. OPEN DECISION for the user: how the 2% per-trade risk rule applies to G-LS legs (today: portfolio volatility target 25%/yr, gross <= 2x equity, 4 ATR catastrophic stop per leg; a per-leg cap would change the tested strategy and needs a new backtest).
- 2026-11-17: Hostinger VPS (KVM 2, Düsseldorf) Docker project `dailybot`, MODE=paper. db/api/engine healthy, migrate exit 0, engine ticking every 60s (~1.5s per tick). API on 127.0.0.1:8081. Secrets live in the project environment in hPanel.

## Next
0. Decide: build engine support for weight strategies (daily rebalance orders + exchange-side catastrophic stops) and forward-test G-LS (and G) in paper mode at a 15% vol target. This is the only out-of-sample test left that is not contaminated by research.
1. Old-bot ideas: done (three rounds, all fail; see Backtest results).
3. Testnet run: confirm `BINANCE_STOP_API`, full order lifecycle.
4. Dashboard (React) reading the API.
5. Not yet done: Docker image build was not tested in the build environment (no Docker daemon); first `docker compose up --build` on the VPS is the check.

6. P0 DB backup (2026-12-03): code, tests and docs on the branch (docs/BACKUP.md); not deployed. CI image-check passed on 57b15b2 (image builds with pg 16.16; backup and isolated restore pass inside the image). Exit criterion (a restore test on the VPS) is open: it needs the owner's bucket and keys, then an approved deploy. Branch review accepted by the owner at 24697af (not a deploy approval); P0 open until the real VPS restore test passes.

## Backtest results

### 2026-11-17 — trend-breakout(20, 50/200, atr14 x2/3), 4h, BTC/ETH/SOL/BNB/XRP, data 2021-01 → 2026-11
Run on the VPS by the `research` service (image d7f6871). Costs: taker 0.05%/side, slippage 0.05%/fill, funding 0.01%/8h, risk 1%/trade.

| | trades | win rate | PF | expectancy | net return | max DD |
|---|---|---|---|---|---|---|
| In-sample (< 2025) | 636 | 35.5% | 1.25 | 0.14R | +94.8% | 22.7% |
| Out-of-sample (≥ 2025) | 320 | 30.6% | 1.09 | 0.11R | +18.7% | 35.3% |

OOS per symbol: ETH +0.31R, SOL +0.24R, BTC +0.01R, BNB 0.00R, XRP −0.08R. 2026 YTD is negative (−1690 USDT).
Robustness (±20% per parameter): PF 0.98–1.15, no parameter value reaches the gate; trailAtr 2.4 drops to PF 0.98.

**Phase 1 gate: FAIL** (PF 1.09 < 1.3, expectancy 0.11R < 0.3R, DD 35% > 20%). The edge is small and not robust enough for real money. Do not go live with this strategy. The paper engine keeps running to validate the infrastructure, not the strategy.

### 2026-11-17 — B and C, 1h, same 5 coins, same costs (image af06212)

| | IS trades | IS PF | OOS trades | OOS PF | OOS expectancy | OOS max DD | Years profitable |
|---|---|---|---|---|---|---|---|
| B pullback(4h ema20/50, rsi14@35, 1.5 ATR, 2R) | 1046 | 0.88 | 469 | 0.71 | −0.24R | 62% | 0 of 6 |
| C mean-reversion(bb20x2, adx<20, 1.5 ATR, 24 bars) | 2325 | 0.61 | 1127 | 0.65 | −0.21R | 82% | 0 of 6 |

Robustness: no ±20% variant of either reaches PF 1.0. **Both FAIL clearly.** Costs dominate on 1h: C paid 4403 USDT in fees on 1127 OOS trades. Conclusion: intraday indicator strategies on these coins have no edge after costs; focus on daily-horizon strategies (D/E/F).

### 2026-11-17 — A (re-run with real funding), D, E, F (image 5518637, historical signed funding for all)

| | Universe / risk | IS trades | IS PF | OOS trades | OOS PF | OOS exp. | OOS max DD | OOS 2025 PF | OOS 2026 PF |
|---|---|---|---|---|---|---|---|---|---|
| A trend-breakout 4h | 5 coins, 1%, max 3 | 636 | 1.25 | 320 | 1.12 | 0.12R | 34.8% | 1.33 | 0.95 |
| D funding crowding 1h | 5 coins, 1%, max 3 | 926 | 0.90 | 418 | 0.60 | −0.23R | 58.8% | 0.65 | 0.52 |
| E xs-momentum 1d (top/bottom 4, weekly, TS gate) | 20 coins, 0.5%, max 8 | 644 | 1.33 | 315 | 0.91 | −0.02R | 6.3% | 0.90 | 0.91 |
| F ts-momentum ensemble 1d (long only) | 20 coins, 0.5%, max 10 | 144 | 2.17 | 72 | 0.55 | −0.18R | 11.6% | 0.74 | 0.25 |

Notes:
- F with shorts allowed (robustness row): OOS 157 trades, PF 0.99, DD 8.5%. Long-only trend is hurt by the 2025-26 bear/chop regime, consistent with live trend ETFs (BTOP −15.9% in 2025).
- E has low drawdown but no OOS edge; its IS edge (PF 1.33) disappeared after 2024, consistent with the literature on decaying cross-sectional momentum.
- D loses in 4 of 6 years. Extreme-funding contrarian has no edge after costs here.
- Robustness sweep flaw found: zero-valued params (exitScore) and switches (tsGate) are not perturbed meaningfully; fix before the next run.

**All six candidates (A-F) FAIL.** No strategy is approved for real money.

### 2026-11-17 — G, H, E, F and benchmarks, daily, 20 coins, data from 2020 (image 7c365bd)

Calendar-year returns (full-period run; G and E/F size risk conservatively, so compare Sharpe and sign, not raw %):

| | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 | 2026 YTD | CAGR | Sharpe | Max DD | OOS (2025+) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| G Donchian ensemble (long only) | +2.2% | +0.6% | −0.4% | +4.6% | +15.2% | +0.4% | −1.5% | 2.9% | 0.85 | 4.3% | Sharpe −0.34 FAIL |
| H funding carry (dollar-neutral) | −8.7% | +171% | −9.9% | −14.8% | +2.9% | +23.0% | +22.1% | 17.0% | 0.76 | 38.2% | Sharpe 0.60 FAIL |
| E xs-momentum | +6.1% | +11.1% | −3.5% | +3.8% | +20.2% | −2.0% | −2.1% | 4.6% | 0.64 | 11.0% | PF 0.91 FAIL |
| F ts-momentum (long only) | +0.3% | +10.6% | −3.4% | +10.2% | +17.8% | −1.1% | −4.4% | 4.1% | 0.36 | 28.8% | PF 0.55 FAIL |
| BM1 BTC buy & hold | +241% | +17% | −66% | +138% | +97% | −11% | −29% | 22.5% | 0.64 | 79.4% | — |
| BM2 equal-weight 20 coins | +146% | +501% | −67% | +112% | +72% | −37% | −26% | 36.0% | 0.80 | 76.3% | — |

Findings:
- No strategy is profitable in every year; none passes the out-of-sample gate.
- G has the best full-period Sharpe (0.85) with tiny drawdowns, and the typical trend profile: small losses in 2022/2025/2026 while benchmarks lost 11-67%. Its sizing under-shoots the 25% vol target (realised vol 3.7%) because of the 1/N risk budget; returns scale with exposure, Sharpe does not.
- H is fragile: 2021 (+171%) carries the whole result, 2022-23 lose, and the 2025 result differs between runs that start on different days (+5.4% vs +23.0%) — path/rebalance-day dependent.
- E and F: same profile as G but weaker.

### 2026-11-18 — G with portfolio-level volatility targeting (25%), long-only vs long/short (image fa89bce)

| | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 | 2026 YTD | CAGR | Sharpe | Max DD | OOS 2025+ |
|---|---|---|---|---|---|---|---|---|---|---|---|
| G long only | +104% | +113% | −17.0% | +120% | +64.6% | +7.8% | −11.5% | 44.2% | 1.27 | 44.3% | Sharpe 0.06, DD 44% FAIL |
| G-LS long/short | +70.3% | +29.0% | +23.3% | +10.7% | +44.4% | −17.8% | +33.4% | 25.4% | 0.92 | 32.6% | Sharpe 0.31, DD 25.5% FAIL |
| BTC buy & hold | +241% | +17% | −66% | +138% | +97% | −11% | −28% | 22.5% | 0.64 | 79.4% | — |
| Equal-weight 20 | +146% | +501% | −67% | +112% | +72% | −37% | −25% | 36.3% | 0.80 | 76.3% | — |

Findings:
- Best results of the whole research. G long-only: highest full-period Sharpe (1.27); G-LS: positive in 6 of 7 years including 2022 (+23%) and 2026 (+33%) when the market fell 25-66%.
- Neither passes the strict out-of-sample gate (2025-26 is a hard regime for trend: G lost −11.5% in 2026, G-LS −17.8% in 2025).
- Robustness: ±20% on volTarget/volLookback/maxGross changes OOS Sharpe by at most ~0.2; no cliff.
- Drawdown scales roughly with the volatility target: at a 15% target, G-LS max DD would be ~20%.
- About ten candidates have now been tested on the same data; treat the best in-sample numbers with suspicion. The only clean test left is forward (paper) trading.

### 2026-11-18 — Old-bot ideas, three rounds (image 11c9014, same costs and funding, split 2025-01-01)

Round 1: cleaned old strategies (S1/S3/S4 daily on 20 coins from 2020, S2 4h on 5 coins from 2021)

| | IS PF | OOS trades | OOS PF | OOS DD | Full CAGR | Full Sharpe | Losing years |
|---|---|---|---|---|---|---|---|
| S1 failed breakout | 0.74 | 639 | 0.90 | 25.3% | −14.2% | −0.78 | 6 of 7 |
| S2 squeeze breakout | 0.90 | 402 | 1.03 | 32.9% | −5.2% | −0.07 | 4 of 6 |
| S3 capitulation | 0.27 | 78 | 1.29 | 4.3% | −5.4% | −1.47 | 5 of 7 |
| S4 daily pullback | 0.77 | 259 | 0.94 | — | −3.6% | −0.44 | 5 of 7 |

Round 2: old exit mechanisms as overlays on A (4h breakout, 5 coins)

| | IS PF | OOS PF | OOS E | OOS DD | Full Sharpe | 2026 |
|---|---|---|---|---|---|---|
| A baseline | 1.25 | 1.12 | — | 34.8% | ~0.74 | — |
| A+be (stop to entry+0.2% after 1R) | 1.30 | 1.11 | 0.10R | 33.9% | 0.74 | −6.2% |
| A+lock (tiered profit lock) | 1.34 | 1.04 | 0.05R | 36.9% | 0.77 | −17.2% |
| A+trail (R trailing from 1.2R) | 1.17 | 1.04 | 0.05R | 37.9% | 0.56 | −15.2% |
| A+timestop (cut non-moving losers) | 1.21 | 1.14 | 0.12R | 34.0% | 0.67 | −2.4% |

Round 3: old risk modifiers (`--dd-scale --loss-streak`)

| | IS PF | OOS PF | OOS DD | Full CAGR | Full Sharpe | Full DD |
|---|---|---|---|---|---|---|
| A + risk modifiers | 1.21 | 1.01 | 19.1% | 5.8% | 0.47 | 17.8% |
| A+timestop + risk modifiers | 1.16 | 1.03 | 18.4% | 4.4% | 0.40 | 17.2% |

Findings:
- All fail. The old strategies have no edge after costs (S1-S4 negative over the full period; S3's OOS PF 1.29 rests on 78 trades after an IS PF of 0.27).
- Exit overlays move results by a few hundredths of PF; profit locks and R trailing raise IS PF and lower OOS PF (overfit signature: they cut the large winners a trend system lives on). Only the time stop is neutral-to-slightly positive.
- Risk modifiers halve drawdown but cut return by more (Sharpe 0.74 → 0.47): trend losses cluster just before the big winners, so de-risking after losses misses them. Lower fixed risk gives the same drawdown at a better Sharpe.
- Conclusion: the old bot's problems were execution and complexity, not missing filters; none of its ideas adds an edge. Best candidates remain G / G-LS (forward test).

### 2026-11-18 — Round 4: partial take-profits (TP1/TP2) on A (image a74c71e)

Break-even after TP1 in all; a candle touching stop and TP is a stop-out; TP fills at level minus slippage.

| | Levels (R: fraction of original size) | IS trades | IS win | IS PF | OOS win | OOS PF | OOS E | OOS DD | Full CAGR | Full Sharpe |
|---|---|---|---|---|---|---|---|---|---|---|
| A baseline | none (trailing only) | — | — | 1.25 | — | 1.12 | — | 34.8% | — | ~0.74 |
| A+tpold (old bot exact) | 0.66:50%, 1.32:30%, 2:20% | 1185 | 64.4% | 0.82 | 58.5% | 0.65 | −0.15R | 61.0% | −23.6% | −1.66 |
| A+tp1 | 1:50% | 744 | 50.0% | 1.03 | 44.9% | 0.83 | −0.07R | 36.8% | −3.7% | −0.12 |
| A+tp12 | 1:33%, 2:33% | 744 | 50.0% | 0.97 | 44.9% | 0.75 | −0.12R | 42.8% | −9.2% | −0.47 |
| A+tp23 | 1.5:40%, 3:30% | 673 | 39.7% | 1.10 | 33.3% | 0.89 | −0.05R | 42.4% | +1.2% | 0.16 |

Findings:
- Every ladder makes A worse, and the earlier the TP the worse: the old bot's ladder turns a profitable system into −24%/year with a 64% win rate (avg win 0.45R vs avg loss 0.97R). This is the "high win rate" trap: winners are capped at 2R while losers stay 1R, and a trend system lives on a few large winners.
- Trade count nearly doubles with tpold (1185 vs 649 for A+be): break-even stops after TP1 end trades early and the strategy re-enters, paying fees again.
- Caveat: break-even in the TP1 candle is assumed stopped (pessimistic). Checked in round 5 below.

### 2026-11-18 — Round 5: stepped stop toward a 2R target, and TP ladders without break-even (image 2e7a586)

| | Rule | IS PF | OOS win | OOS PF | OOS E | OOS DD | 2025 PF | 2026 PF | Full CAGR | Full Sharpe |
|---|---|---|---|---|---|---|---|---|---|---|
| A baseline | trailing 3 ATR only | 1.25 | — | 1.12 | — | 34.8% | — | — | — | ~0.74 |
| A+step | BE at 1R (50% of 2R), +0.5R at 1.5R, +1R at 2R, then 1R behind the peak | 1.16 | 41.9% | 0.97 | 0.00R | 35.0% | 1.19 | 0.73 | 7.5% | 0.43 |
| A+steptight | same, 0.75R behind the peak | 1.08 | 41.6% | 0.97 | 0.00R | 38.2% | 1.18 | 0.72 | 3.5% | 0.27 |
| A+tpoldnb | old ladder, no break-even | 1.16 | 52.2% | 0.96 | −0.01R | 29.0% | 1.12 | 0.77 | 6.4% | 0.47 |
| A+tp1nb | 1R:50%, no break-even | 1.17 | 41.7% | 0.95 | −0.01R | 33.2% | 1.19 | 0.72 | 6.1% | 0.41 |

Findings:
- The pessimistic break-even rule explained most of tpold's collapse (Sharpe −1.66 → 0.47 without break-even), but even the most favourable ladder is clearly worse than A without TPs (OOS PF 0.96 vs 1.12, Sharpe 0.47 vs 0.74). Conclusion holds: no partial TP for A.
- Stepped stops (the user's "move the stop as price approaches the target") also lower OOS PF to 0.97 and Sharpe to 0.43/0.27; the tighter, the worse. The 3-ATR trailing stop already follows price; a tighter R-based step adds stop-outs on normal pullbacks inside trends.
- Across rounds 2, 4 and 5, every exit that takes profit earlier than the 3-ATR trail hurts A; only the loser time stop is neutral-to-positive.

### 2026-11-18 — Round 6: same-side cap (max 2) + re-entry cooldown (3 candles after a stop)

| | IS PF | IS DD | OOS trades | OOS PF | OOS E | OOS DD | 2025 PF | 2026 PF | Full CAGR | Full Sharpe | Full DD |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A baseline | 1.25 | — | — | 1.12 | — | 34.8% | — | — | — | ~0.74 | — |
| A + cap + cooldown | 1.23 | 21.6% | 262 | 1.04 | 0.06R | 28.6% | 1.31 | 0.82 | 9.6% | 0.54 | 27.5% |
| A+timestop + cap + cooldown | 1.18 | 18.5% | 273 | 1.09 | 0.08R | 27.6% | 1.35 | 0.87 | 9.1% | 0.52 | 26.4% |

Findings: the portfolio rules cut drawdown by ~7 points (fewer correlated positions), but return falls more than risk, so Sharpe drops. They are a risk-budget choice, not an edge. 2026 remains the losing year in every variant; the next step is to find out why (loss attribution, `--analyze`).

### 2026-11-18 — Round 7: loss attribution of A (`--analyze`, 957 trades 2021-2026, 321 OOS)

Where the result comes from (all data, sum of R):
- Winners: 66 trades of 3R+ (7% of trades) = +364R; 94 trades of 1-3R = +168R; 168 small winners = +74R.
- Losers: never more than 0.25R in profit (bad entry/false breakout) 201 trades = −208R; 0.25-1R then stopped 308 = −235R; 1R+ then given back 120 = −37R.
- By time held: 1-6 candles 247 trades = −197R (false breakouts); 19+ candles 312 trades = +395R.
- Longest losing streak: 23 trades (OOS). At 1% risk that is a ~20% drawdown by itself.

Causes and what follows from them:
1. Giving back profit is a small cost (−37R). That is why break-even, lock, trail, stepped stops and TP ladders cannot help: they cut the +364R from big winners to save a fraction of −37R.
2. Most losses are false breakouts that never work (−443R in two groups). They are the price of catching the 7% big trends; only filters that remove false breakouts without removing big trends can help. The loser time stop (closes non-movers early) is the one exit that targets this group and is the one that helped.
3. Volatility at entry: ATR/price <1% PF 2.3, 1-2% 1.20, 2-3% 1.04, >=3% 0.88 (all data); OOS >=3% PF 0.10 (21 trades); in-sample >=3% avgR +0.06 vs 0.98 for <1%. Same direction in both periods → testable filter (`trendlv`, maxAtrPct 3%).
4. ADX at signal >=30: OOS PF 0.63/0.29, but in-sample ADX>=30 trades were as good as ADX<30 (avgR ~0.16 vs ~0.13). An ADX cap would be fitted to the OOS period — not adopted.
5. Shorts are weaker than longs (PF 1.07 vs 1.29) but positive in both periods and they carry 2022 and 2026; shorts while BTC is above its EMA200 lose (PF 0.68, 45 trades) — small sample, noted only.
6. 2026: longs win 18% (PF 0.77), shorts PF 1.13. A choppy, falling year for breakouts; worst months 2026-05, 2026-10, 2026-07.

How to reduce losses (in order of evidence): (a) lower risk per trade (DD scales with risk: 0.5% ≈ half the drawdown, the 23-loss streak ≈ −11%); (b) the loser time stop; (c) volatility filter (round 8); (d) combine with an uncorrelated return stream (G-LS) instead of adding more filters to A.

### 2026-11-18 — Round 8: volatility filter, and portfolios (image 13e0043)

Single strategies (4h, 5 coins, 1% risk):

| | IS PF | OOS trades | OOS PF | OOS E | OOS DD | 2025 PF | 2026 PF | Full CAGR | Full Sharpe | Full DD | OOS PF range ±20% |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A | 1.25 | 321 | 1.13 | 0.12R | 34.8% | 1.33 | 0.95 | 16.3% | 0.70 | 34.6% | 1.00-1.18 |
| A-LV (ATR < 3%) | 1.24 | 306 | 1.20 | 0.17R | 34.4% | 1.52 | 0.97 | 16.4% | 0.73 | 34.3% | 1.06-1.27 |
| A-LV + time stop | 1.22 | 321 | 1.20 | 0.16R | 32.9% | 1.46 | 1.00 | 15.8% | 0.72 | 31.8% | 1.06-1.27 |

Portfolios (50/50 of capital, daily rebalanced; each leg with its own default risk; A legs start 2021, so 2020 is half G-LS and half cash):

| | Corr. | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 | 2026 | CAGR | Vol | Sharpe | Max DD | From 2025: Sharpe / DD |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A + G-LS | 0.40 | +32.2% | +17.7% | +14.7% | +28.5% | +33.6% | +5.2% | +14.1% | 20.8% | 22.2% | 0.96 | 22.1% | 0.51 / 22.1% |
| **A-LV+timestop + G-LS** | 0.35 | +32.2% | +17.0% | +21.7% | +20.5% | +25.8% | +9.2% | +16.6% | 20.6% | 21.2% | **0.99** | **20.7%** | 0.66 / 20.7% |
| A-LV+timestop + G | 0.29 | +45.0% | +51.2% | +0.3% | +70.9% | +34.5% | +25.1% | −4.9% | 29.8% | 22.4% | 1.28 | 31.2% | 0.47 / 31.2% |
| (G-LS alone) | | +70.3% | +29.0% | +23.3% | +10.7% | +44.4% | −17.8% | +33.4% | 25.4% | 29.3% | 0.92 | 32.6% | 0.31 / 26.8% |

Findings:
- The volatility filter is the first change to A that improves the out-of-sample result (PF 1.13 → 1.20) while staying robust (every ±20% neighbour ≥ 1.06, maxAtrPct 2.4% / 3.6% both fine) and leaving in-sample unchanged. Adopted.
- A-LV + time stop + G-LS (50/50) is the best result of the project: positive in every calendar year 2020-2026, max drawdown 20.7%, Sharpe 0.99. The two legs lose in different years (A in 2026, G-LS in 2025), correlation 0.35. It still misses the strict out-of-sample gate (Sharpe 0.66 < 1.0 from 2025), and the volatility filter and time stop were chosen after seeing 2025-26 data, so the true forward result will be worse than this backtest.
- About 35 variants have now been tested on the same 2020-2026 data. Decision: freeze the parameters here and treat paper trading from now on as the only valid test.

### 2026-11-18 — Round 9: the most recommended public strategies at their published settings (image 31557d8, `--brief`)

The user asked for a wide search of indicator and other methods (videos, blogs, papers). Sources: independent default-setting tests (edgoro.com, dev.to 49-strategy and tessen.ai 13-strategy reviews), LazyBear squeeze (TradingView), Padysak & Vojtko 2022 (SSRN 4081000) and Quantpedia follow-ups (10-day max/min, 21-23 UTC seasonality), Larry Williams volatility breakout, Turtle rules, Connors RSI(2). No parameter was tuned; daily strategies run on 20 coins at 0.5% risk, 4h/1h on 5 coins at 1%.

| | Strategy | IS n / PF | OOS n / PF | OOS DD | 2025 / 2026 PF | Full CAGR | Sharpe | DD | Yearly |
|---|---|---|---|---|---|---|---|---|---|
| P1-1d | **Supertrend(10,3) daily** | 460 / 1.87 | 187 / 1.22 | 9.4% | 0.82 / 1.69 | 13.3% | 0.82 | 19.7% | +2.9 +46.7 −1.2 +33.9 +4.2 +3.1 +10.0 |
| P1-4h | Supertrend(10,3) 4h | 654 / 1.22 | 333 / 1.06 | 28.2% | 1.25 / 0.91 | 10.9% | 0.59 | 27.8% | +23.4 −2.3 +11.8 +27.2 +13.5 −5.8 |
| P2 | MACD + EMA200 4h | 588 / 0.96 | 293 / 1.23 | 21.4% | 1.21 / 1.24 | 3.3% | 0.27 | 30.5% | IS loses |
| P3 | LazyBear squeeze 4h | 1139 / 0.90 | 519 / 1.06 | 24.0% | 1.07 / 1.05 | −3.9% | −0.09 | 46.4% | IS loses |
| P4 | Ichimoku daily | 449 / 1.60 | 227 / 1.00 | 11.5% | 0.53 / 1.70 | 5.9% | 0.51 | 18.3% | 2025 −8.0 |
| P5 | 10-day max/min (Padysak-Vojtko) | 6963 / 0.96 | 2818 / 0.84 | 23.7% | 0.82 / 0.87 | −4.8% | −0.42 | 46.7% | costs eat it |
| P6 | Volatility breakout k=0.5 (1h) | 3848 / 0.92 | 1795 / 0.86 | 68.9% | 0.83 / 0.93 | −31.5% | −0.79 | 92.2% | fails |
| P7 | 21-23 UTC seasonality (1h) | 4419 / 0.61 | 2076 / 0.52 | 76.2% | 0.56 / 0.44 | −49.0% | −3.99 | 98.2% | fails |
| P8 | Turtle system 2 daily | 349 / 1.98 | 158 / 1.02 | 14.6% | 0.91 / 1.10 | 24.0% | 0.74 | 65.0% | 2021 +207%, then flat |
| P9 | Golden cross daily | 94 / 1.59 | 33 / 1.81 | 7.8% | 1.69 / 2.29 | 1.5% | 0.17 | 34.0% | too few trades |
| P10 | Connors RSI(2) daily | 1201 / 0.76 | 548 / 0.79 | 11.9% | 0.93 / 0.64 | −5.0% | −0.66 | 33.5% | 60% win, loses |
| ref | A-LV + time stop | 537 / 1.22 | 321 / 1.20 | 32.9% | 1.46 / 1.00 | 15.8% | 0.72 | 31.8% | |

Findings:
- Supertrend(10,3) on the daily chart over 20 coins is the one new candidate: profitable in both periods, 6 of 7 years positive (2022 −1.2%), max DD 19.7% at 0.5% risk. Next: robustness and portfolios (round 10).
- Short-horizon ideas (10-day max/min, volatility breakout, hour-of-day seasonality) have real gross effects in the papers but do not survive 0.1% per side costs on futures; Connors RSI(2) wins 60% of trades and still loses (the same high-win-rate trap as the old TP ladder).
- MACD and squeeze look fine after 2025 but lose before it: no stable edge.

### 2026-11-18 — Round 10: Supertrend robustness, relative value vs BTC, portfolios (image 5143e09)

Supertrend(10,3) daily, 20 coins, 0.5% risk: OOS PF across ±20% of period and multiplier 1.16 / 1.30 / 1.16 / 1.30 (no cliff). 2025 trades PF 0.82 but the 2025 equity year is +3.1%.

Relative value vs BTC (dollar-neutral, standard settings) — all fail:
| | Full CAGR | Sharpe | Max DD | Notes |
|---|---|---|---|---|
| ETH/BTC z-score reversion (20, 2) | −26.1% | −0.65 | 89.8% | ETH/BTC trended for years; reversion keeps fighting it |
| 19 alts/BTC reversion | −23.1% | −0.88 | 86.5% | same |
| 19 alts/BTC ratio trend (50d) | 11.8% | 0.51 | 44.4% | 2021 +161%, then mostly losing; OOS Sharpe −0.48 |

Portfolios (daily rebalanced; each leg with its own default risk):
| | Correlations | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 | 2026 | CAGR | Sharpe | Max DD | From 2025 Sharpe / DD |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Supertrend-1d + G-LS (50/50) | 0.60 | +33.5% | +38.5% | +11.2% | +22.5% | +23.5% | −7.4% | +21.9% | 20.0% | 0.98 | 22.9% | 0.43 / 15.7% |
| Supertrend-1d + A-LV+timestop (50/50) | 0.32 | +1.7% | +24.9% | +8.4% | +32.1% | +6.3% | +21.8% | +5.5% | 14.1% | 0.90 | 20.3% | **0.79** / 20.3% |
| **Supertrend-1d + A-LV+timestop + G-LS (⅓ each)** | 0.32 / 0.60 / 0.35 | +21.7% | +27.1% | +13.7% | +25.3% | +18.4% | +7.4% | +14.8% | 18.5% | **1.04** | **18.6%** | 0.68 / 16.8% |
| (previous best: A-LV+timestop + G-LS) | 0.35 | +32.2% | +17.0% | +21.7% | +20.5% | +25.8% | +9.2% | +16.6% | 20.6% | 0.99 | 20.7% | 0.66 / 20.7% |

Findings:
- The three-way portfolio is the best result of the project: positive every year 2020-2026, Sharpe 1.04 (first above 1.0), max drawdown 18.6% (first under the 20% limit), from 2025 Sharpe 0.68 and DD 16.8%. Supertrend was taken from public sources at its default settings and only tested here, which adds independent evidence; it is correlated with G-LS (0.60) but not with A (0.32).
- Relative-value (pairs) ideas do not work on these coins at standard settings.
- Recommended paper portfolio is now the three-way split. Parameters frozen as before.

### 2026-11-18 — Round 11: the user's guide baseline (AI Flow Lab "Self-Improving AI Trader"), image 3e779d3

MA20 > MA50 long-only on BTCUSDT 1h (enter on the cross up, exit on the cross down, 3 ATR catastrophic stop; the guide's own costs were 0.15% per switch, ours 0.1% per side + funding):
| IS trades / PF | OOS trades / PF | OOS E | OOS DD | Full CAGR | Sharpe | Max DD | Yearly |
|---|---|---|---|---|---|---|---|
| 421 / 1.00 | 188 / 0.78 | −0.09R | 25.5% | −3.6% | −0.15 | 31.0% | −7.0 −18.0 +16.3 +12.0 −15.0 −4.4 |

Finding: as expected, no edge after costs (about 100 switches a year; fees+funding ≈ 2,600 USDT over the period on 10k). The guide's useful part is its process (one versioned change at a time, validation on later data, post-mortem after N paper trades), which is now in the paper report (post-mortem notice every 30 closed trades).

### 2026-11-19 — Round 12: BTC + ETH only, every timeframe (local, data.binance.vision archive 2020-01 → 2026-11-18)
User request: focus on BTC and ETH, best result per timeframe, start with 2,000 EUR. Data: Binance public archive (candles 15m/1h/4h/1d + funding), same costs (0.05% taker + 0.05% slippage per side, historical funding), split 2025-01-01. No parameters were tuned: published/pre-registered settings only, so the selection bias is the choice among 23 strategies x 4 timeframes.

Screen (23 strategies x 15m/1h/4h/1d, `--brief`, best per timeframe, full-period equity view):
| Timeframe | Best | IS PF | OOS PF | CAGR | Sharpe | Max DD | Note |
|---|---|---|---|---|---|---|---|
| 15m | none | | | | | | every strategy loses to costs (e.g. capitulation −42%/yr) |
| 1h | golden cross EMA50/200 (`gcross1h`) | 1.37 | 1.61 | 25.9% | 0.87 | 39.4% | the only 1h strategy positive in both periods; 2021 −13.5% |
| 4h | A-LV + time stop (`trendlv+timestop`) | 1.58 | 1.40 | 19.8% | 1.15 | 18.9% | positive every year 2020-2026; ±20% robust (only trailAtr 2.4 drops to PF 1.04) |
| 4h | tsmom on 4h bars (`tsmom4h`) | 2.08 | 1.58 | 12.6% | 1.01 | 14.6% | long only, ±20% robust |
| 1d | G-LS (`donchianls`) | | | 25.8% | 0.90 | 44.2% | OOS Sharpe 1.06, robust, but legs far above the 2% rule |
(trade strategies at 1% risk of their own capital; Supertrend daily on BTC/ETH only Sharpe 0.59)

2% rule for G-LS (new `maxLegRisk`: |weight| x catastrophic-stop distance <= 2% of equity, `donchianls2`):
| | Full CAGR | Sharpe | Max DD | OOS Sharpe |
|---|---|---|---|---|
| G-LS BTC/ETH uncapped | 25.8% | 0.90 | 44.2% | 1.06 |
| G-LS BTC/ETH capped 2% | 7.3% | 0.73 | 14.0% | 0.09 |
| G-LS 20 coins uncapped | 25.7% | 0.93 | 32.6% | 0.34 |
| G-LS 20 coins capped 2% | 23.7% | 0.89 | 30.4% | 0.40 |
Decision: the 2% rule is kept and now enforced in code: outside paper mode a weight strategy must cap each leg at 2% (`validateEngineStrategy`), so live G-LS can only be `donchianls2`. On BTC/ETH the cap leaves G-LS with almost nothing, so G-LS is not in the BTC/ETH portfolio.

Portfolios (combo CLI, daily rebalanced, BTC/ETH, legs correlated 0.54-0.60):
| Weights | Full CAGR | Sharpe | Max DD | From 2025 CAGR / DD | Yearly |
|---|---|---|---|---|---|
| A-LV+timestop alone | 19.8% | 1.15 | 18.9% | 17.4% / 18.9% | +52.4 +7.5 +9.1 +27.9 +12.2 +17.4 +15.0 |
| **0.5 A + 0.25 gcross1h + 0.25 tsmom4h** | **20.3%** | **1.18** | **15.2%** | **19.7% / 15.2%** | +61.1 +1.9 +3.8 +30.1 +15.2 +12.4 +24.7 |
| 0.4 / 0.3 / 0.3 | 20.4% | 1.15 | 15.9% | 20.1% / 14.4% | +62.6 +0.7 +2.8 +30.5 +15.7 +11.4 +26.6 |
| 0.34 A + 0.33 gcross1h + 0.33 G-LS-2% | 13.9% | 1.12 | 12.7% | 12.2% / 12.7% | |
| 0.5 A + 0.5 G-LS (uncapped, not allowed live) | 23.7% | 1.11 | 23.7% | 26.0% / 16.0% | |

**Chosen for paper → live (2,000 EUR ≈ 2,300 USDT):** 0.5 A (4h) + 0.25 GC (golden cross 1h) + 0.25 TS (tsmom 4h), BTC+ETH, each engine 1% risk of its own slice (≈ 0.5% / 0.25% / 0.25% of total capital per trade). Paper engines retargeted on 2026-11-19 with the live slice sizes (1150 / 575 / 575 USDT) so minimum notionals behave as live (BTCUSDT minimum 100 USDT: TS on BTC can be skipped in very volatile weeks). Caveats: legs are correlated (one market, two coins), 2021-2022 were nearly flat, and these are backtests (selection among 92 runs).
Review (/e2e-code-review, REQUEST_CHANGES → fixed): guard `mode` is now required (compiler enforces cfg.MODE), guard tests added (uncapped `donchian`/`donchianls` rejected on testnet/live), ATR <= 0 no longer gives an infinite cap, `maxLegRisk` is excluded from the robustness sweep, combo rejects bad intervals/empty legs, test that every compose BOT_NAME has an expectation. Known limit before G-LS goes live: the exchange stop is re-placed only when the position size changes and the 0.02 band can skip small resizes, so a leg's risk can drift above 2% between resizes (by at most the band, ~2% of equity in notional); G-LS is not in the BTC/ETH live plan.

### 2026-11-19 — Round 13: order-flow (taker buy/sell balance) confirmation for A (local, data.binance.vision 2020-01 → 2026-11-18)
User question: are volume / order-flow data (funding, open interest, liquidations, taker balance) useful? Funding was already tested (D crowding PF 0.65, H carry Sharpe 0.60: both fail). Taker balance is in the kline archive (column 9, taker buy base volume), so it was tested first.
Rule (pre-registered, not tuned): `minTakerShare` 0.5 — the breakout candle's aggressive volume must be majority on the trade's side (taker buy / volume >= 0.5 for a long, taker sell share >= 0.5 for a short). Registry `trendlvtk` = A-LV + this filter. BTC+ETH 4h, 1% risk, same costs, split 2025-01-01.

| | trades (all) | OOS trades | OOS PF | OOS E | OOS DD | CAGR | Sharpe | max DD |
|---|---|---|---|---|---|---|---|---|
| A-LV + time stop (live) | 490 | 150 | 1.36 | 0.235R | 19.2% | 20.2% | 1.17 | 19.2% |
| + taker >= 0.5 (`trendlvtk+timestop`) | 478 | 146 | 1.40 | 0.259R | 18.4% | 21.0% | 1.22 | 18.4% |

Robustness of the filter: 0.4 = the baseline (no trade removed), 0.6 = 1 trade in 2 years (a cliff, not a plateau).
Finding: the filter removes only ~2.5% of trades (12 of 490); breakout candles that close above the 20-bar high almost always have buyer-majority taker volume already, so the information is mostly in the price. The small improvement (PF +0.04, Sharpe +0.05) is within noise for 12 trades and the 0.6 cliff shows no usable gradient. NOT ADOPTED; the live set stays frozen. Infrastructure kept (candles and CSVs carry `takerBuyVolume`, parseKline reads it, filter off by default) for open-interest/liquidation work later.

### 2026-11-19 — Round 13b: open-interest confirmation for A (data.binance.vision daily `metrics`, 5-min OI; BTC from 2020-09, ETH from 2021-12)
Rule (pre-registered, not tuned): `oiLookback` 6 bars (24h) — a breakout needs OI at the signal close above OI 24h earlier (new positions rather than short covering). Missing OI does not block (so ETH before 2021-12 and BTC before 2020-09 equal the baseline). Registry `trendlvoi`. Same setup as round 13.

| | OOS trades | OOS PF | OOS E | OOS DD | CAGR | Sharpe | max DD |
|---|---|---|---|---|---|---|---|
| A-LV + time stop (live) | 150 | 1.36 | 0.235R | 19.2% | 20.2% | 1.17 | 19.2% |
| + OI rising 24h (`trendlvoi+timestop`) | 130 | 1.43 | 0.277R | 17.3% | 18.0% | 1.12 | 17.3% |

Net per year (all data), baseline vs OI filter: 2020 7105 / 7464, 2021 301 / −255, 2022 1476 / 1510, 2023 5162 / 4194, 2024 2953 / 590, 2025 4277 / 4595, 2026 4204 / 3182. OOS robustness: oiLookback 5 → PF 1.46, 7 → PF 1.45 (stable).
Finding: better out of sample (PF 1.36 → 1.43, DD 19.2% → 17.3%) but worse in sample where the data exists (2021 turns negative, 2023 and 2024 much lower) and worse over the full period (CAGR −2.2 pts, Sharpe −0.05). An edge that appears only out of sample is the same pattern that rejected the ADX cap (round 7): NOT ADOPTED. Re-check on paper-period data later (pre-registered rule unchanged) if wanted; the live engine would also need an OI feed (`/futures/data/openInterestHist`).

### 2026-11-19 — Loss attribution of the live set (BTC+ETH, `--analyze`, all data 2020-01 → 2026-11)
- A (490 trades): losses are false breakouts. 165 trades closed within 1-6 candles for −119R; losers that never reached +0.25R −89R, reached 0.25-1R −121R, gave back 1R+ only −18R. The 40 trades at 3R+ made +254R (more than the total). The time stop exits failing trades at −0.64R on average instead of −1R (98 trades). ATR 2-3% at signal is marginal (PF 1.04). 2026 longs weak (PF 0.87), 2025 shorts weak (PF 0.87): the two sides alternate.
- GC (522): 314 stop-outs at −1.09R (−342R) vs 206 cross exits at +2.65R (+546R). 155 losers were 1R+ in profit before the fixed 3-ATR stop hit (−139R given back): the only large "given back" bucket in the set. Idea for after the paper period (not now: parameters frozen): a trailing stop for GC, tested as one pre-registered change.
- TS (267): losers are small (−0.5R, score exit), only 18 stop-outs; losses happen in 1-18 candles, profits in 49+ candles; 2022 (bear, long only) PF 0.14.

### 2026-11-19 — Round 14: trailing stop for GC (user request; pre-registered 3-ATR chandelier = GC's own initial stop distance)
`gcross1htr`: highest high (lowest low) since entry ∓ 3 × ATR(14) on 1h, tighten only; exit on the reverse cross unchanged. BTC+ETH, split 2025-01-01.

| | IS trades | IS win | IS avg win | IS PF | OOS PF | CAGR | Sharpe | max DD |
|---|---|---|---|---|---|---|---|---|
| GC (live, fixed 3-ATR stop) | 369 | 23% | 4.85R | 1.35 | 1.48 | 24.0% | 0.82 | 37.7% |
| GC + 3-ATR trail | 501 | 34% | 0.97R | 0.92 | 0.76 | −4.5% | −0.40 | 33.0% |
Robustness: trail 2.4 → OOS PF 0.77, 3.6 → 0.62. Finding: the trail stops winners out on ordinary 1h noise (avg win 4.85R → 0.97R); GC's edge is the few long trends that run from cross to cross. The "given back" losers are the price of holding those. REJECTED, same lesson as A (rounds 4-7).

### 2026-11-19 — Round 15: why the GC trail failed, and wide profit protection (user request)
GC MFE table (all data, 522 trades): MFE 0-1R 243 trades −246R (bad entries); 1-2R 78 trades, 76 losers −73R; 2-3R 59 trades, 47 losers −36R; 3-5R 60 trades, 28 losers +12R; 5-10R 51 trades +144R; 10R+ 31 trades +414R. Winners capture 50% of their MFE (avg MFE 9.7R, avg win 4.8R).
Why the 3-ATR trail failed: trades reaching 10R+ fell from 31 to 1 (a 1R-wide trail on 1h is hit by ordinary noise), and stopped-out positions free the slot, so later whipsaw crosses are taken (704 trades vs 522; MFE < 0.5R trades 162 → 311).
Pre-registered fixes (protection only after a large MFE, distances in R, no tight trail), BTC+ETH 1h, split 2025-01-01:

| GC exit | IS PF | OOS PF | OOS E | avg win (IS) | CAGR | Sharpe | max DD |
|---|---|---|---|---|---|---|---|
| live (fixed 3-ATR stop) | 1.35 | 1.48 | 0.445R | 4.85R | 24.0% | 0.82 | 37.7% |
| `+be2` stop to entry at MFE 2R | 1.43 | 1.47 | 0.389R | 5.11R | 26.8% | 0.90 | 25.7% |
| `+lock3` lock +1R at MFE 3R | 1.40 | 1.39 | 0.358R | 3.75R | 28.9% | 0.96 | 22.6% |
| `+wide3` stepped stop 3R behind peak from 3R | 1.37 | 1.16 | 0.178R | 4.25R | 20.5% | 0.81 | 31.2% |
be2 robustness (trigger ±20%): 1.6R → IS 1.43 / OOS 1.45, DD 26.5%; 2.4R → IS 1.37 / OOS 1.48, DD 27.4%. Portfolio 0.5 A + 0.25 GC + 0.25 TS: live Sharpe 1.18 / DD 15.7% / OOS Sharpe 0.95; with GC+be2 Sharpe 1.21 / DD 15.9% / OOS Sharpe 0.93.
Finding: wide protection keeps the big winners (be2 avg win 5.11R vs the trail's 0.97R) and cuts GC's own drawdown by a third (37.7% → 25.7%), robust to its trigger; but the gain is in sample (mostly 2021), out of sample it is flat (PF 1.48 → 1.47) and the portfolio barely moves. lock3 and wide3 are worse out of sample. Not adopted now (parameters frozen during paper); be2 is the candidate to re-check on paper-period data at GC's post-mortem.

### 2026-11-19 — Round 16: three more ways to keep GC's profits (user: "there must be a solution")
Pre-registered, different mechanisms from round 15: `gcross1hdt` chandelier at 3 × DAILY ATR(14) (wide, daily-noise scale); `gcross1hema` exit on a close through EMA50 once MFE >= 3R (structure exit); `gcross1h+tp5` take 1/3 off at 5R (research only, live refuses TPs).

| GC exit | IS PF | OOS PF | OOS E | CAGR | Sharpe | max DD | robustness (OOS PF at ±20%) |
|---|---|---|---|---|---|---|---|
| live | 1.35 | 1.48 | 0.445R | 24.0% | 0.82 | 37.7% | |
| be2 (round 15) | 1.43 | 1.47 | 0.389R | 26.8% | 0.90 | 25.7% | 1.45 / 1.48 |
| 3 × daily ATR trail | 1.26 | 1.42 | 0.399R | 19.3% | 0.73 | 30.1% | 1.21 / 1.40 |
| EMA50 exit after 3R | 1.11 | 1.18 | 0.197R | 7.9% | 0.44 | 33.4% | 1.18 / 1.14 |
| 1/3 off at 5R | 1.29 | 1.35 | 0.332R | 18.2% | 0.75 | 31.2% | |
Finding: all three lower returns; the earlier the exit reacts, the worse (EMA50 exit worst). Over seven exit designs (rounds 14-16) only be2 helps, and only on drawdown. GC's winners already capture 50% of their MFE; the part given back on the way out of a trend is what pays for the 10R+ tails. Conclusion: per-trade giveback is a structural cost of trend following, not a bug; the account-level answer is diversification (3 engines, correlation ~0.55) and sizing, not tighter exits. be2 stays the only candidate for GC's post-mortem.

### 2026-11-19 — Round 17: be2 adopted for GC (owner's decision), tested for TS
Owner: "we have no profit protection; protect without cutting the trade". GC had zero paper trades, so changing it now does not contaminate the paper record. GC live strategy: `gcross1h` → `gcross1h+be2` (stop to entry + 0.2% once MFE >= 2R; exits otherwise unchanged). Backtest all data: 574 trades, win 20%, PF 1.44, E 0.41R, avg win 5.11R, CAGR 26.8%, Sharpe 0.90, max DD 25.7% (was 37.7%); OOS PF 1.47 (was 1.48). Paper expectations (paperStats GC) updated to these numbers.
TS + be2: no effect (IS PF 2.22 → 2.26, OOS identical 1.51, max DD identical 13.1%; 1.6R / 2.4R the same) because TS's losers almost never reach 2R (2 of 17 trades in the 2-3R bucket lost) and its score exit already protects. TS unchanged.

### 2026-11-19 — Round 18: decide every 15 minutes on the forming 4h candle? (user question)
Harness `src/strategy/intrabar.ts`: A-LV + time stop on 15m candles (data.binance.vision 2020-01 → 2026-11-18), stops/exits updated only at 4h closes in both variants, so only entry timing differs. `trendlv15c` = entries at 4h closes (control); `trendlv15i` = entries at every 15m close on the forming 4h candle.

| | trades | IS PF | OOS PF | OOS E | fees+funding | CAGR | Sharpe | max DD | losing years |
|---|---|---|---|---|---|---|---|---|---|
| wait for the 4h close (control) | 477 | 1.66 | 1.47 | 0.300R | 4,350 | 21.5% | 1.23 | 19.4% | none |
| every 15 min, forming candle | 606 | 1.41 | 1.54 | 0.325R | 5,616 | 21.9% | 1.14 | 18.2% | 2022 (−3.2%) |
Finding: deciding on the forming candle adds 27% more trades (breakouts that do not hold to the close) and 29% more costs; in sample PF falls 1.66 → 1.41, Sharpe 1.23 → 1.14 and 2022 turns negative; the OOS gain (PF 1.47 → 1.54) is the out-of-sample-only pattern again. NOT ADOPTED: the live engine keeps deciding at closed candles. (The control on 15m data is close to the 4h backtest, Sharpe 1.23 vs 1.17: the harness is sound.)

### 2026-11-20 — Round 19: join the strategy's open position at engine start-up? (user request)
Question: the live engines missed the 5.11-20.11 fall (backtest GC +6.4R/+6.8R, A BTC +4.9R open) because they started after the entry bars. Rule tested: at start-up, if the strategy holds a position, enter at once with the strategy's CURRENT stop and leave when the strategy leaves. Method: BTC+ETH single-symbol backtests 2021-01..2026-11-19 (data.binance.vision), a start day every day at 00:00 UTC; joined R = (move from the start price to the strategy's exit - fees/slippage) / distance to the current stop; days whose stop is < 0.2% away skipped. Samples are overlapping days of the same trades (not independent). Pre-registered pass: mean joined R > 0 in BOTH halves (split 2025-01-01).
| strategy | joined IS (2021-24) | joined OOS (2025-26) | fresh trades IS / OOS (reference) | verdict |
|---|---|---|---|---|
| A trendlv+timestop | +0.10R (n=607 days, win 30%) | +0.73R (n=319, win 35%) | +0.21R / +0.24R | passes, weak: IS +0.10 is within noise (~±0.12) and below a fresh trade; OOS lifted by the 2025-26 trends (ETH +0.97) |
| GC gcross1h+be2 | -0.04R (n=1630) | +0.16R (n=804) | +0.16R / +0.40R | FAIL (IS negative) |
| TS tsmom4h | +0.05R (n=950) | -0.05R (n=390) | +0.22R / +0.20R | FAIL (OOS negative) |
Conclusion: no change. Joining mid-trend is worth much less than a fresh signal (the good part of the move is usually gone, and the current stop is often far); only A is marginally positive and not robust in IS. Missing an ongoing trend after a start is a one-off cost of starting, not a recurring loss. Script: session scratchpad join.mts (not committed).

### 2026-11-21 — Round 20: native 15m strategies, holding as long as the exits allow (owner request)
Pre-registered, default parameters, BTC+ETH 2021-01..2026-11-20 15m (data.binance.vision), split 2025-01-01, 1% risk. Costs: taker 0.05% + slippage 0.05% per side (standard); sensitivity "maker" 0.02% + 0.01% (optimistic: assumes every order, stops included, fills as a limit order).
| strategy (15m) | trades IS/OOS | IS PF | OOS PF | maker IS / OOS PF | avg hold |
|---|---|---|---|---|---|
| S1 Donchian-20 breakout, A rules | 5412 / 2671 | 0.72 | 0.70 | 0.90 / 0.89 | 2.8h |
| S2 S1 + only with the 4h EMA50/200 trend | 3047 / 1506 | 0.69 | 0.68 | 0.89 / 0.90 | 2.8h |
| S3 Golden cross EMA50/200 | 1192 / 614 | 0.94 | 0.79 | 1.08 / 0.94 | 31.8h |
| S4 S3 + only with the 4h trend | 772 / 395 | 0.86 | 0.91 | 1.01 / 1.06 | 30.0h |
| S5 Supertrend(10,3) | 5847 / 3048 | 0.82 | 0.83 | 0.96 / 1.03 | 8.6h |
| S6 mean reversion (strategy C) | 4154 / 2054 | 0.51 | 0.32 | 0.76 / 0.66 | 1.2h |
| S7 intraday momentum (Shen et al. 2022: 00:00-00:30 UTC sign -> 23:30-24:00) | 1460 / 689 days | gross -0.7 / +0.4 bp per trade (BTC/ETH), hit 50-51% | | net -5 to -7 bp even at maker cost | 30 min |
Conclusion: nothing works on 15m. With real (taker) costs every strategy loses in both periods; even the optimistic maker case is break-even at best. Cause: on 15m the stop is ~0.5-1% away, so the 0.2% round trip costs 0.2-0.4R per trade (on 4h ~0.06R), and 15m breakouts are mostly noise. Holding longer (S3/S4, ~30h) does not fix it. Consistent with Laly (2025): no 15-300 minute momentum/contrarian strategy beats the benchmark after costs. Script: scratchpad m15.mts (not committed).

### 2026-11-21 — Round 21: ideas from a wide search (web, YouTube write-ups, GitHub/freqtrade, Claude skill repos)
Search finding: no public strategy with a verified live record; most "best" claims are unverifiable backtests or overfit (freqtrade showcase repos, a viral TradingView rebuild at coin-flip odds). Testable ideas from the literature and write-ups, each on A live (trendlv+timestop+befee), BTC+ETH 4h 2020-01..2026-11-20, pre-registered pass = PF and E better than A+befee in both halves:
| idea | IS n / PF / E | OOS n / PF / E | net (2 x 10k) | verdict |
|---|---|---|---|---|
| A+befee (live) | 347 / 1.71 / 0.342R | 152 / 1.45 / 0.255R | 19.2k | - |
| T1 no entries from weekend candles (weekend-effect papers) | 314 / 1.72 / 0.336R | 133 / 1.67 / 0.346R | 18.1k | FAIL (IS E lower) |
| T2 funding crowding: skip longs when the last funding > its 90-day 90th pct, shorts < 10th | 309 / 2.00 / 0.433R | 133 / 1.51 / 0.285R | 22.3k | PASS |
| T3 only after volatility contraction (ATR% < 100-bar median; squeeze idea) | 225 / 1.84 / 0.398R | 89 / 1.34 / 0.175R | 12.0k | FAIL |
| T4 pullback-in-trend entry (RSI(3) < 20 / > 80 in A's trend; "reversion layer") | 717 / 1.02 / 0.018R | 270 / 1.31 / 0.142R | 4.3k | FAIL |
T2 robustness (IS PF / OOS PF / net): p85 2.13 / 1.60 / 23.8k; p95 1.87 / 1.42 / 20.5k; 60d 1.94 / 1.56 / 22.1k; 120d 2.00 / 1.44 / 21.2k; p80 2.28 / 1.75 / 25.8k. IS improves in every variant; OOS improves in 4 of 6, flat in 2 (p95, 120d); both symbols improve (BTC PF 1.58 -> 1.68, ETH 1.62 -> 1.87); gain mostly 2022-2023, 2025-26 about equal. Reading: entering a breakout when the perp is already crowded on that side tends to fail; a real but modest out-of-sample effect. Candidate for A (needs a funding-aware trendlv variant; live engine already attaches funding for needsFunding strategies). Not deployed: owner's decision.

### 2026-11-21 — Round 22: Fibonacci retracement entries (owner question)
Pre-registered: A's trend (EMA50 vs EMA200), 50-bar impulse (low before high for longs), enter when a candle touches the retracement level and closes back on the trend side, stop beyond the 78.6% level, A's exits (chandelier, time stop, befee). Control: the same rule at non-Fibonacci ratios. BTC+ETH 4h 2020-01..2026-11-20 (IS PF / OOS PF / net, 2 x 10k): A live breakout 1.71 / 1.45 / 19.2k; 0.382 0.94 / 1.41 / 1.4k; 0.45 1.08 / 1.42 / 3.7k; 0.50 1.14 / 1.09 / 2.5k; 0.55 1.19 / 1.55 / 6.4k; 0.618 1.08 / 1.74 / 6.0k; 0.70 0.75 / 1.90 / 1.0k.
Conclusion: 0.618 is not special (0.55 beats it before 2025, 0.70 beats it after); every ratio is near break-even before 2025 and better after, i.e. a regime effect, not a Fibonacci effect. All far below the breakout (net 1-6k vs 19k). Not adopted.

### 2026-11-22 — Round 23: an external review's suggestions, tested on A live
A live = trendlvfc+timestop+befee, BTC+ETH 4h 2020-01..2026-10, size changes as weights on R; pass = more total R AND better return/maxDD in both halves. Regimes in R: 2020-21 / 2022 bear / 2023-24 bull / 2025-26.
| suggestion | IS R, PF, DD | OOS R, PF, DD | regimes | verdict |
|---|---|---|---|---|
| A live | 130R, 2.06, 12.7R | 35R, 1.51, 15.6R | 67 / 14 / 49 / 35 | - |
| funding hard +-0.025% block (instead of percentile) | 129R, 2.05, 12.7R | 32R, 1.42, 18.0R | 68 / 10 / 51 / 32 | FAIL |
| funding soft +-0.010% = half size, +-0.025% block | 97R, 2.01, 11.8R | 34R, 1.49, 18.0R | 39 / 10 / 48 / 34 | FAIL (0.01% is Binance's default rate, so it halves most longs) |
| top-trader account L/S fixed: long > 1.7 / short < 0.55 blocked | 137R, 2.23, 12.7R | 17R, 1.25, 15.6R | 65 / 14 / 58 / 17 | FAIL (top traders are long-biased: L/S > 1.7 in 38% of BTC and 70% of ETH candles, < 0.55 almost never) |
| top-trader L/S above its 90-day 90th pct blocked | 132R, 2.07, 12.7R | 35R, 1.51, 15.6R | 68 / 14 / 49 / 35 | no effect (blocks 1 trade; overlaps the funding filter) |
| ATR 2-3% = 70% size | 120R, 2.08, 12.7R | 38R, 1.58, 14.4R | 61 / 8 / 50 / 38 | FAIL (better after 2025, worse before) |
| x1.5 size when GC and TS agree | 188R, 2.12, 16.9R | 44R, 1.46, 22.3R | 93 / 20 / 75 / 44 | FAIL (more R only through more risk; OOS return/DD 2.27 -> 1.96) |
Already settled: decide on real market data (done 2026-11-22); loss-streak / drawdown risk cuts failed in round 3 (OOS PF 1.12 -> 1.01); risk per trade is already volatility-based (stop = 2 ATR, 1% risk). Data: L/S and OI from data.binance.vision um/daily/metrics (5-min, from 2020-09 BTC / 2021-12 ETH). Nothing adopted.

### 2026-11-22 — Round 24: signal quality, regime, confirmation (external review, second round)
Same setup as round 23 (A live, BTC+ETH 4h 2020-01..2026-10; pass = more total R and better return/maxDD in both halves). Exits were not retested: rounds 2-3, 5, 14-16 and 2026-11-21 (TP ladders, partial TP at 1.5-3R, lock at 3R, R trailing, frozen-ATR trail, be variants) already cover them; only befee helped.
| idea | IS R, PF, DD | OOS R, PF, DD | regimes 20-21/22/23-24/25-26 | verdict |
|---|---|---|---|---|
| A live | 130R, 2.06, 12.7R | 35R, 1.51, 15.6R | 67/14/49/35 | - |
| Q1 volume > 1.5x 20-bar average on the signal candle | 124R, 2.18, 11.5R | 39R, 1.67, 11.3R | 61/17/47/39 | FAIL (IS R lower; PF and DD better in both) |
| Q2 decisive break: close beyond the 20-bar extreme by >= 0.25 ATR | 131R, 2.43, 10.8R | 36R, 1.65, 10.9R | 70/7/54/36 | PASS |
| Q3 regime: EMA50 10-bar slope in the trade direction | 121R, 2.09, 10.7R | 34R, 1.53, 15.6R | 60/11/50/34 | FAIL |
| Q4 GC or TS must agree, else skip | 124R, 2.08, 11.2R | 36R, 1.54, 15.6R | 64/13/47/36 | FAIL |
Q2 robustness (IS R/PF/DD | OOS R/PF/DD): k=0.15 130/2.20/12.6 | 37/1.64/12.7; 0.20 131/2.30/11.4 | 33/1.56/12.7; 0.30 125/2.36/10.8 | 42/1.85/10.9; 0.35 126/2.40/10.6 | 44/1.99/9.0; 0.50 102/2.32/10.0 | 42/2.03/9.1. Every k raises PF and lowers max DD in both halves with about the same total R (about 20% fewer trades); weak spot: the 2022 bear (6-13R vs 14R). The note "close below the average of the 3 lowest lows" in the review would be a weaker break, not a stronger one (that average sits above the lowest low), so the ATR margin was used instead. Candidate for A (owner's decision).

### 2026-11-22 — Round 25: regime filters on A live (trendlvfcd+timestop+befee)
Same setup as rounds 23-24 (BTC+ETH 4h 2020-01..2026-10; pass = more total R and better return/maxDD in both halves). IS R/PF/DD | OOS R/PF/DD:
A live 131.0/2.43/10.8 | 35.9/1.65/10.9. F1 daily EMA50/200 must agree: 64/2.02/10.7 | 21/1.72/6.5 FAIL (halves the trades and the profit). Owner's exact version (daily EMA50/200 agrees and |gap| >= 0.5%, else no trade): 64.7/2.05/10.7 | 16.3/1.54/7.4, trades 373 -> 227 (-39%), 2022 1R vs 7R: FAIL on profit and PF in both halves (the daily EMA200 spans ~200 days and turns long after A's 4h EMAs, so it removes the early-trend trades that pay most). F2 ADX(14) < 20 skip: 114/2.79/6.8 | 10/1.20/13.1 FAIL (collapses after 2025). F4 EMA50/200 gap < 1.5% skip: 94/2.25/9.9 | 22/1.53/9.8 FAIL. F5 momentum not strongly against: identical to A (never binds: A's EMA trend condition already implies it). F6 ATR rising (ATR now > ATR 10 bars ago): 130.7/3.34/9.3 | 36.4/1.96/5.6, misses the pass by 0.3R in IS. F3 "price near the middle of the 20-bar range" was not run: A only enters beyond the 20-bar extreme, so it can never bind.
F6 robustness (lookback L): 5: 114.7/2.41/10.8 | 39.3/1.80/9.4; 8: 122.7/2.88/9.7 | 33.9/1.79/6.6; 12: 111.7/2.81/8.1 | 31.1/1.77/6.2; 15: 111.1/3.01/9.2 | 31.5/1.84/5.4; 20: 113.4/3.27/7.1 | 33.7/1.94/6.6. Every L raises PF and cuts OOS drawdown (5.4-9.4R vs 10.9R) but usually costs 6-15% of the IS profit; L=10 sits at the top of its neighbours (suspicious), and stacking a second entry filter on the decisive-break rule cuts trades to about 70%. Not adopted (failed the pre-registered rule); candidate to re-check at A's 30-trade post-mortem.
Price-structure regimes (standard settings): swing structure (last 5-bar pivot low higher for longs / pivot high lower for shorts): 121.2/2.87/7.3 | 28.8/1.66/12.3 FAIL (better before 2025, worse after); Kaufman efficiency ratio(20) >= 0.3: 101.5/2.41/10.6 | 20.5/1.47/10.2 FAIL (2022 -3R); Choppiness(14) < 61.8: identical to A (a 20-bar breakout candle is never choppy). Conclusion after rounds 23-25: no regime filter helps A; its EMA trend condition, the ATR cap, the funding filter and the decisive-break margin already do that job. Further entry-filter searches on the same data mostly risk fitting noise.

### 2026-11-22 — Round 26: Supertrend(10,3) daily as a 4th portfolio leg (owner request)
BTC+ETH, daily-rebalanced blends (src/cli/combo.ts), each leg at its catalogue risk; full period 2020-2026 | from 2025.
Legs alone: A live (trendlvfcd+timestop+befee) Sharpe 1.51 | 1.29, DD 12.3%; GC Sharpe 0.93 | 1.03, DD 29.1%; TS Sharpe 1.00 | 0.69, DD 14.6%; Supertrend daily Sharpe 0.61 | 0.91, DD 6.0%, CAGR 2.1% at its 0.5% risk (Sharpe does not depend on the risk level).
Correlation of daily returns with Supertrend: A 0.43, GC 0.52, TS 0.55 (A-GC 0.60, A-TS 0.52, GC-TS 0.57).
Portfolios: A/GC/TS 0.5/0.25/0.25: CAGR 23.0%, vol 16.0%, Sharpe 1.37, DD 12.0% | Sharpe 1.24, DD 12.0%. Plus Supertrend 0.4/0.2/0.2/0.2: CAGR 18.7%, vol 13.2%, Sharpe 1.36, DD 10.0% | 1.24, 10.0%. 0.375/0.1875/0.1875/0.25: Sharpe 1.36 | 1.24, DD 9.5%.
Conclusion: risk-adjusted return does not improve (Sharpe 1.37 -> 1.36 full, 1.24 -> 1.24 from 2025); the lower drawdown only comes from lower total risk (vol 16.0% -> 13.2%). Rule of thumb: a new leg helps when its Sharpe exceeds correlation x portfolio Sharpe; full period 0.61 < 0.5 x 1.37 = 0.69. Not added. Next: live monitoring of A/GC/TS.

## Deep research (2026-11-17, second pass; second-hand from search summaries)
- No directional strategy was verifiably profitable in every year 2020-2026. Trend funds/ETFs lost in 2022 and 2025; their strength is small losses versus buy-and-hold.
- The only family without losing years is hedged/market-neutral carry (needs a spot leg) and its yield has compressed to near T-bills in 2026.
- Closest candidates to test next: (G) daily Donchian ensemble, 9 lookbacks 5-360d, trailing stop at the channel midpoint, volatility targeting (Zarattini, Pagani & Barbon 2025); (H) cross-sectional funding carry, long the lowest third / short the highest third by 7-day average funding, dollar-neutral (weak evidence, holdout Sharpe ~1.1 claimed).

### 2026-11-24 — Round 27: liquidation-cascade fade (owner approved "Araştır"), PRE-REGISTERED before any result
Idea: when open interest (OI) falls fast while price moves hard, the move is forced closing (liquidations), not opinion; once it stops, price tends to retrace (e.g. 21.11: OI flush to 55126, then +12%). Data: OI 5-min from data.binance.vision um/daily/metrics (BTC from 2020-09, ETH from 2021-12), 1h klines.
Rule (fixed before looking at results), per symbol on closed 1h bars:
- dOI = OI at bar close / OI 4 bars earlier - 1; move = (close - close 4 bars earlier) / ATR(14, 1h).
- Long-liquidation cascade: dOI <= -3% and move <= -3 ATR -> arm a LONG; short squeeze: dOI <= -3% and move >= +3 ATR -> arm a SHORT. Armed for the next 6 bars.
- Trigger: the first armed bar that closes against the cascade (close > open for a long, < for a short); enter at the next bar's open.
- Stop: the cascade extreme (lowest low / highest high from 4 bars before the cascade bar to the trigger bar) -/+ 0.25 ATR. Target 1.5R, time stop 24 bars; stop is assumed hit first when a bar touches both.
- Costs 0.2% of price per round trip (taker 0.05% x2 + slippage 0.05% x2), charged in R. One position per symbol.
Pass rule: in BOTH 2020-24 and 2025-26: >= 30 trades, net R > 0 and PF >= 1.2; and most of the neighbours (dOI 2/3/5% x move 2/3/4 ATR) net positive in both halves. Only then: a blend test with A/GC/TS (new leg helps if its Sharpe > correlation x portfolio Sharpe).
Result (BTC+ETH 1h, OI 5-min; 2020-24 | 2025-26 | long | short): base dOI 3% / move 3 ATR: 204tr -53.4R PF 0.59 | 54tr -23.1R PF 0.43 | long 172tr -48.9R PF 0.56 | short 86tr -27.7R PF 0.54. All 9 neighbours negative in both halves (PF 0.32-0.69; e.g. 2%/2ATR 699tr -149R | 222tr -82R; 5%/4ATR 56tr -14R | 4tr -2R). Without costs still negative (258tr -41R, PF 0.72, win 36% vs 40% needed at a 1.5R target), so it is not a cost artefact. Check on the motivating case: the 20-21.11 BTC drop was NOT an OI flush (OI changed -1.5%..+1.6% per 4h while price fell 3-4 ATR; OI rose during the 20.11 leg = new shorts), so the rule correctly did not fire there. FAIL: fading OI-flush moves after the first counter candle loses; the move tends to continue. The mirror (follow the flush) was not pre-registered and is not tested here (would be fitting on the same data). Liquidation collector keeps running; re-check with real forceOrder volumes (not the OI proxy) once months of data exist.

### 2026-11-24 — Round 28: short new futures listings (owner request "Yeni listelenen coinlerde short test et"), PRE-REGISTERED before any result
Idea: new Binance USDT perpetuals tend to drift down in their first weeks (listing hype fades, early holders and unlocks sell). Universe: every USDT perpetual in the data.binance.vision archive, delisted ones included (less survivorship bias), whose first monthly 1h file is 2020-02 or later; stablecoin pairs and dated contracts excluded. Data: first 3 monthly 1h kline files + funding per symbol.
Rule (fixed before looking at results):
- Entry: short at the open of the 1h candle 24 h after the first candle (skips the listing hour chaos).
- Stop: 1.10 x the highest high of the first 24 h (above the listing pump), but at least 10% above entry; filled at the stop, or at the open if a candle opens beyond it.
- Exit: time stop 30 days after entry (at that candle's open); no target. Symbols without 30 days of data after entry are dropped.
- Costs: 0.2% of price per round trip plus historical funding (a short receives positive funding), both in R.
Pass rule: listings in BOTH 2020-24 and 2025-26: >= 30 trades, net R > 0 and PF >= 1.2; and most neighbours (entry delay 0 / 24 / 72 h x hold 14 / 30 / 45 days) net positive in both halves. Reported too: max concurrent shorts and worst month (alt-season squeeze risk). If it passes, it would be a separate engine (dynamic symbols, its own risk budget), not a change to A/GC/TS.
Result (906 listings with data, 2020-02..2026-10; scripts scratchpad tools/nl_dl.py + newlist.py, not committed): base (24 h delay, 30 days): 2020-24 383tr +59.0R PF 1.32 win 51% | 2025-26 499tr -6.8R PF 0.97 win 50%; max 56 shorts open at once; worst month 2026-06 -18.1R. FAIL (2025-26 negative). Neighbours (2020-24 | 2025-26 R, PF): 0h/14d -13.5 0.95 | +71.2 1.22; 0h/30d +24.8 1.08 | +52.9 1.15; 0h/45d +23.1 1.08 | +41.5 1.11; 24h/14d +26.5 1.17 | +21.2 1.12; 24h/45d +71.3 1.36 | -10.0 0.96; 72h/14d +11.2 1.09 | +11.3 1.08; 72h/30d +39.7 1.27 | -12.3 0.93; 72h/45d +44.4 1.27 | -28.7 0.86. None reaches PF >= 1.2 in both halves; the longer holds that worked before 2025 lose after it. Decomposition of the base: without costs and funding 2025-26 is +3.2R (PF 1.01): the price drift itself has vanished, and funding turned against shorts (2020-24 +9R, 2025-26 -5.6R: new listings are now crowded shorts). Reading: a well-known effect that the market has arbitraged away since 2025. Not adopted; besides, it would need 40-60 simultaneous alt shorts (squeeze risk).

### 2026-11-24 — Round 29: "best indicator values" sweep of popular indicators (owner request; Telegram-signal motivation)
BTC+ETH, long/short at full notional (always in or flat), decided at the close and held from the next bar, costs 0.1% per side, funding ignored; best setting chosen on 2020-24 by Sharpe, then checked on 2025-26 (script scratchpad indsweep.py, not committed). Yearly log return / Sharpe, 2020-24 | 2025-26 (buy & hold: 58%/0.82 | -29%/-0.55):
- 1h: EMA cross best (9,100) 52%/0.77 | -55%/-1.12, 0/28 settings positive after 2025; MACD (16,34,13) -33%/-0.49 | -97%/-1.97, 0/27; RSI reversion (21, 20/80) -9%/-0.38 | -15%/-0.96, 0/12; Bollinger reversion (50,3) -56%/-1.25 | -26%/-0.85, 0/12; Supertrend (10,4) 11%/0.16 | -15%/-0.31, 0/9; Donchian (100) 34%/0.52 | -24%/-0.50, 1/5.
- 4h: EMA cross best (5,150) 74%/1.14 | 55%/1.13, 22/28 settings positive after 2025; MACD (16,34,13) 25%/0.39 | -33%/-0.67, 0/27; RSI reversion -11%/-0.43 | -18%/-1.18, 0/12; Bollinger reversion -36%/-0.89 | -20%/-0.66, 0/12; Supertrend (14,4) 39%/0.60 | 14%/0.29, 6/9; Donchian (55) 43%/0.67 | 18%/0.37, 2/5.
Reading: only slow 4h trend rules (EMA trend, Supertrend, Donchian) survive both halves; the indicators most used in signal channels (RSI, MACD, Bollinger) lose with every setting, and nothing on 1h survives 2025-26. The surviving family is the one A and GC already trade (EMA50/200 trend + 20-bar Donchian), with stops and 1% risk instead of full notional (A Sharpe 1.51 | 1.29). No change.

### 2026-11-24 — Round 30: EMA 5/150 (best of the round-29 sweep) vs A (owner request)
BTC+ETH 4h 2020-01..2026-10, real funding, costs as standard (script scratchpad ema5150.mts). CAGR / vol / Sharpe / max DD, 2020-24 | 2025-26:
- A live (EMA50/200): 24.3% / 14% / 1.62 / 10.2% | 18.6% / 17% / 1.08 / 12.3%; 262tr 126R PF 2.36 | 111tr 38R PF 1.70.
- A with EMA 5/150 as its trend filter: 25.0% / 15% / 1.53 / 12.0% | 20.2% / 18% / 1.10 / 14.8%; 347tr 130R PF 2.04 | 143tr 41R PF 1.63. A few more R from ~30% more trades, but return/maxDD worse in both halves (2.38 -> 2.08; 1.51 -> 1.36): FAIL on the standing rule.
- EMA 5/150 raw, always in, full notional: 32.3% / 68% / 0.74 / 46.4% | 35.6% / 51% / 0.85 / 41.9% (with funding the sweep's Sharpe 1.14 falls to 0.74-0.85); vol-matched to A (x0.23): 10.8% / 16% / 0.73 / 11.7% | 9.6% / 12% / 0.84 / 11.5%. 490 position flips in 6.8 years.
- 50% A + 50% EMA 5/150 (vol-matched): Sharpe 1.33 | 1.10 vs A 1.62 | 1.08; correlation 0.50; as a leg its Sharpe 0.73 < 0.50 x 1.62. Not added.
Conclusion: at the same risk A earns about twice as much (Sharpe 1.62 vs 0.73 before 2025, 1.08 vs 0.84 after); no change.

### 2026-11-24 — Round 31: trade-size-filtered CVD ("CVD Pro", ATAS article) (owner: "Test et"), PRE-REGISTERED before any result
Article claim (anecdotal, no statistics): CVD of large trades follows the trend ("smart money"), CVD of small trades runs against it, and price/CVD divergence warns of exhaustion. Earlier: unfiltered taker balance as an A filter changed nothing (round on order flow). Data: Binance futures aggTrades (each taker order's fills at one price; size + aggressor side), BTC+ETH 2023-01..2026-10, aggregated per hour into trade-notional bins. Split: 2023-24 vs 2025-26.
Definitions: size thresholds from the PREVIOUS month's trade-notional distribution (by trade count; no look-ahead; the first month only seeds): large = above its 99th percentile, small = below its median. Delta per 4h bar = taker-buy minus taker-sell notional within the bucket, divided by the bar's total notional.
- T1 (main claim): Spearman correlation of a bar's large delta with the next 4h return must be > 0 with t > 2 in both halves and for both symbols; for the small delta < 0 with t < -2.
- T2 (A filter): skip an A signal when the signal bar's large delta has the opposite sign of the trade. Pass = the standing rule: more total R and better return/maxDD (in R) in both halves.
- T3 (divergence): close above the prior 20-bar high while the large-trade CVD level is below its prior 20-bar maximum -> short at the next open (mirror -> long). Stop 1.5 ATR(14) beyond the signal bar's extreme, target 1.5R, time stop 12 bars, costs 0.2% per round trip, one position per symbol. Pass: >= 30 trades, net R > 0, PF >= 1.2 in both halves.
Result (aggTrades BTC+ETH 2023-02..2026-10, 92 monthly files, 8214 4h bars per symbol; scripts scratchpad tools/cvd_agg.py, cvd_test.py, atrades.mts, not committed):
- T1 FAIL. Spearman r (t) of the large-trade delta with the next 4h return: BTC 2023-24 -0.029 (-1.8), 2025-26 -0.008 (-0.5); ETH -0.030 (-1.9), -0.002 (-0.1): if anything slightly NEGATIVE, never significant. Small-trade delta: BTC +0.018 (+1.2), +0.008 (+0.5); ETH +0.015 (+0.9), -0.007 (-0.5): not the contrarian sign the article claims. Neither "smart money" nor "retail is wrong" shows up in 4h returns.
- T2 passes the letter of the rule but on 6 trades: 2023-24 107tr 38.6R PF 2.11 DD 10.7R -> 104tr 40.0R PF 2.20 DD 10.7R (removed 3 trades, -1.5R); 2025-26 111tr 38.2R PF 1.70 -> 108tr 38.7R PF 1.72 (removed 3, -0.5R). A breakout candle almost always has large-trade buying in its direction already (same finding as the unfiltered taker filter: 12 of 490 removed). +1.9R over 218 trades is noise, T1 shows no predictive power behind it, and live use would need an aggTrade websocket feed. NOT ADOPTED.
- T3 FAIL: fade of unconfirmed 20-bar extremes 2023-24 105tr +4.3R PF 1.10; 2025-26 125tr +5.1R PF 1.09 (needs 1.2).
Conclusion: size-filtered CVD adds nothing to BTC/ETH 4h decisions; the information is already in the price.

### 2026-11-27 — Round 32: failed-breakout reversal ("turtle soup") for the 57-62k range (owner: "how would we catch the swings"), PRE-REGISTERED before any result
Why: earlier mean reversion bought every dip and lost; the 25.11 case was different: price pierced the 20-bar low by a hair (A rejected it as a weak break) and reversed +3.6%. Rule fades only FAILED breaks, the complement of A.
Rule (BTC+ETH 4h, 2020-01..2026-11-25, both sides, no trend filter):
- Long: some bar in the last 3 (t-2..t) made a low below the 20-bar low L (L = lowest low of the 20 bars before that piercing bar) and bar t closes back above L -> long at the next open. Short mirrors at the 20-bar high.
- Stop: lowest low since the piercing bar - 0.25 ATR(14) (short: highest high + 0.25 ATR). Target: the 20-bar channel midpoint; skip if the target is < 1R away. Time stop 18 bars (3 days). Stop first when a bar touches both. Costs 0.2% per round trip, funding ignored. One position per symbol.
Pass: in BOTH 2020-24 and 2025-26: >= 30 trades, net R > 0, PF >= 1.2; most neighbours (lookback 10/20/55 x time stop 12/18/30) net positive in both halves. Then a blend test with A (correlation, Sharpe rule).
Result (script scratchpad soup.py, not committed): base N20/T18: 2020-24 1608tr -303.1R PF 0.75 win 33% | 2025-26 616tr -135.2R PF 0.71 win 34%; long 966tr -146.2R PF 0.78, short 1258tr -292.1R PF 0.70. All 9 neighbours negative in both halves (PF 0.66-0.79). Without costs still negative (-112R PF 0.89 | -41R PF 0.90): not a cost artefact. This week (18-25.11) the rule took 7 trades, 3 won, about -0.5R: on 25.11 the BTC long after the 04:00/08:00 hair-break was stopped when the 12:00 bar went on to 57256, and only then did the rally come. FAIL: a failed break of a 20-bar extreme on 4h is followed by a real break about as often as by a reversal; fading it loses, chasing the weak break (what the 0.25 ATR rule blocks) also loses, so sitting out is right.

### 2026-11-27 — Round 33: A live on more coins (owner: "find what works"), PRE-REGISTERED before any result
Why: trend following gains mainly from breadth (more uncorrelated markets -> more trades, smoother equity), and A has only 2 symbols (~4.5 trades/30d). An early plain trend-breakout test on 5 coins (2026-11-17) was mixed per coin; A live (ATR cap, funding filter, decisive break, befee, time stop) was never run on a wider universe.
Universe fixed in advance, no per-coin selection: BTC, ETH + SOL, BNB, XRP, DOGE, ADA, AVAX, LINK, LTC (large caps listed on Binance futures before 2021). 4h, 2020-01..2026-10, real funding, standard costs, split 2025-01-01.
Variants: base = A live on BTC+ETH, 1% risk, max 2 open (as live). V1 = 10 coins, 0.5% risk, max 4 open (same total open risk as base). V2 = 10 coins, 1% risk, max 4 open.
Pass (V1 is the decision variant): Sharpe higher than base in BOTH halves and max drawdown not higher than base in either half. V2 and per-coin numbers are reported for information only.
Result (script scratchpad multi.mts; tools/fr_dl.py for funding; not committed). CAGR / Sharpe / maxDD, trades, R, PF; 2020-24 | 2025-26:
- base BTC+ETH 1% max2: 24.3% / 1.62 / 10.2%, 262tr 126R PF 2.36 | 18.6% / 1.08 / 12.3%, 111tr 38R PF 1.70.
- V1 10 coins 0.5% max4: 20.0% / 1.41 / 9.8%, 805tr 206R PF 1.71 | 9.8% / 0.60 / 18.5%, 386tr 47R PF 1.26. FAIL (Sharpe lower in both halves, DD higher after 2025).
- V2 10 coins 1% max4: 40.5% / 1.42 / 18.5% | 14.6% / 0.56 / 34.3% (more return only through more risk).
- Per coin alone (1%, R and PF 2020-24 | 2025-26): BTC 63R 2.31 | 3R 1.09; ETH 62R 2.42 | 35R 2.61; SOL -1R 0.95 | 2R 1.09; BNB 25R 1.52 | 16R 1.62; XRP 6R 1.20 | -4R 0.86; DOGE 15R 1.61 | 2R 1.09; ADA 15R 1.43 | 9R 1.44; AVAX -5R 0.80 | 5R 1.26; LINK 5R 1.16 | 1R 1.04; LTC 3R 1.08 | 1R 1.05.
Reading: A's logic is positive over the full period on 9 of 10 coins it was never tuned on (robustness evidence that it is not fitted to BTC/ETH), but the alts are much weaker (PF ~1.0-1.6) and move with BTC, so with a fixed risk budget they take slots from the better BTC/ETH signals: more trades, lower quality. Not adopted. BNB/ADA look best, but picking them after the fact would be selection bias; a candidate only if they keep it up in live paper data.

### 2026-11-27 — Round 34: range tools with positive public claims (owner: "deep research, best top/bottom finder"), PRE-REGISTERED before any result
Web research: rigorous sources are negative for simple crypto mean reversion (arXiv 2608.21888; anomiq 1-min VWAP z-score: flat/negative after costs; CoinQuant hourly VWAP: -33% over 15 months; dev.to 49-strategy test: all MR negative). Positive claims come from unverified blogs: volume profile Sharpe 0.70 and VWAP 0.79 (dev.to table), daily ADX < 22 + price within 5% of SMA50 gate with PF 1.45-1.65 (tradernest), Bitcoin MR works in low-volume regimes (QuantifiedStrategies). The four claims are tested as stated, BTC+ETH, 2020-01..2026-11-22, costs 0.2% per round trip, funding ignored, one position per symbol, split 2025-01-01:
- P1 volume-profile value-area fade (1h): profile of the previous 168 1h bars (50 price bins, volume by close); value area 70% around the POC. Long when a close returns above VAL after a close below it; stop = lowest low since the dip - 0.25 ATR(14,1h); target POC; time stop 48 bars. Short mirrors at VAH. Neighbour: 336-bar profile.
- P2 regime-gated RSI (4h entries, daily gate): trade only when daily ADX(14) < 22 and the daily close is within 5% of SMA50 (previous completed day). Long at RSI(14,4h) <= 30, short at >= 70; exit when RSI crosses 50 or after 12 bars; stop 2 ATR(14,4h). Neighbour: RSI 25/75.
- P3 low-volume-regime dip buy (daily, long only): regime = 20-day average volume below its 100-day average; long at the next open when the close is the lowest of the last 5 closes; exit at the next open after a close above the previous day's high, or after 5 days; stop 2 ATR(14,daily). Neighbour: 3-day low.
- P4 weekly anchored VWAP bands (1h): VWAP and volume-weighted std from the Monday 00:00 UTC anchor (from the 24th bar of the week); long when the close is below VWAP - 2 std and daily ADX(14) < 25, short above + 2 std; target VWAP; stop 1 ATR(14,1h) beyond the entry; time stop 24 bars. Neighbour: 2.5 std.
Pass (each): BOTH halves >= 30 trades, net R > 0, PF >= 1.2, and the neighbour net positive in both halves.
Result (script scratchpad range34.py, not committed; trades, R, PF, win; 2020-24 | 2025-26):
- P1 volume profile 168: 1235tr -188R PF 0.73 44% | 450tr -42R PF 0.83 46%; neighbour 336: 744tr -0.4R PF 1.00 | 346tr -33R PF 0.83. FAIL.
- P2 ADX<22 + SMA50 gate, RSI 30/70: 119tr -29R PF 0.58 | 59tr -12R PF 0.63; 25/75: 55tr -11R 0.65 | 24tr -4R 0.71. FAIL (the claimed PF 1.45-1.65 does not reproduce).
- P3 low-volume 5-day-low dip (long): 202tr +8.4R PF 1.20 win 64% | 90tr -17R PF 0.46; 3-day: 267tr +6.6R 1.12 | 121tr -17R 0.56. FAIL (worked before 2025, collapses after).
- P4 weekly VWAP 2 std: 799tr -292R PF 0.61 | 363tr -128R PF 0.62; 2.5 std: 284tr -90R 0.65 | 120tr -32R 0.71. FAIL.
Conclusion: none of the four publicly claimed range tools survives costs on BTC/ETH; with rounds 7, 20, 27, 31, 32 this closes range/top-bottom picking on BTC/ETH candles. High win rates (44-64%) do not offset the larger losses.

### 2026-11-27 — Round 35: confluence of the range tools (owner: "why test them one by one, combine them"), PRE-REGISTERED before any result
Multiple-testing guard: 15 signals give 105 pairs / 455 triples, some of which would pass by luck, so ONE score rule is fixed in advance; the >= 4 variant is a neighbour, not a second chance.
On each closed 1h bar, five long votes: (1) close below the 168-bar volume-profile VAL; (2) close below weekly anchored VWAP - 2 std; (3) RSI(14,1h) <= 30; (4) close below Bollinger(20,2) lower band; (5) the bar's low pierced the prior 80-bar (= 20 x 4h) low and the close is back above it. Short votes mirror. Regime: previous day's ADX(14) < 25.
Entry: regime on and >= 3 votes -> enter at the next open. Stop 1.5 ATR(14,1h); target = weekly VWAP; skip if the target is < 1R away; time stop 24 bars. BTC+ETH 2020-01..2026-11-22, costs 0.2% per round trip, one position per symbol. Pass: both halves >= 30 trades, net R > 0, PF >= 1.2, and the >= 4-vote neighbour net positive in both halves.
Result (script scratchpad conf35.py, not committed): >= 3 votes: 2020-24 944tr -257R PF 0.64 win 33% | 2025-26 384tr -125R PF 0.59; long 633tr -156R PF 0.67, short 695tr -226R PF 0.58. >= 4 votes: 483tr -142R PF 0.63 | 197tr -71R PF 0.55. FAIL, and worse than the single tools: the five votes all measure "price is far below its recent average", so they agree mostly during strong moves, exactly when fading loses most (the 4-vote shorts PF 0.48). Combining correlated losing signals concentrates the losing situations instead of cancelling noise.

### 2026-11-28 — Round 36: TimesFM (Google time-series foundation model) as a direction forecaster (owner: "Dene"), PRE-REGISTERED before any result
Model: TimesFM 2.5 200M (PyTorch, zero-shot, no fine-tuning), input = the last 512 closed 4h log closes, output = median forecast; BTC+ETH 2020-01..2026-11-25. Leakage caveat: the pretraining corpus and cutoff are not fully public, so 2025-26 is the half that matters most; 2020-24 must still not be negative.
- T1 direction: at every 4h close, forecast sign of the next 4h return (horizon 1) and next 24h return (horizon 6, median of step 6 vs last close). Pass: hit rate > 52% with binomial z > 2 in BOTH halves for BOTH symbols, AND a sign-following long/short strategy (held one bar for h1, six bars for h6, costs 0.1% per side on each flip) net positive in both halves.
- T2 A filter: skip an A trade when the h6 forecast at its signal bar points against the trade. Standard rule: more total R and better R/maxDD in both halves.
Result (scripts scratchpad tfm_run.py / tfm_eval.py, not committed; 29,228 forecasts):
- T1 hit rates (2020-24 | 2025-26): BTC h1 49.8% (z -0.3) | 50.7% (+0.9); BTC h6 48.1% (-3.8) | 47.9% (-2.8); ETH h1 49.5% (-0.9) | 50.5% (+0.7); ETH h6 48.7% (-2.6) | 51.2% (+1.5). Sign strategy net log return negative in all 8 cells (-0.27 .. -7.19). FAIL: no cell reaches 52%; h6 is, if anything, slightly contrarian (below 50%), and inverting it after the fact would be data mining.
- T2 A filter: all 257tr 111.8R R/DD 10.5 | 111tr 38.2R R/DD 3.6; kept 101tr 33.3R R/DD 2.4 | 44tr 16.2R R/DD 2.2. FAIL: it removes 60% of trades and the removed ones are as good (PF 2.42 / 1.70) as the kept ones.
Conclusion: zero-shot TimesFM has no usable direction skill on BTC/ETH 4h closes; it is not added to the engines or to the brief.

### 2026-11-29 — Round 37: TimesFM where the literature says it helps (owner: "use it ideally"), PRE-REGISTERED before any result
Literature: zero-shot foundation models have no return skill (round 36 agrees), but on realized volatility TimesFM 2.5 roughly matches or narrowly beats log-HAR (arXiv 2607.05291, 2505.11163; HAR stays hard to beat), and a finance-fine-tuned TimesFM 1.0 (pfnet, arXiv 2412.09880) claims crypto-daily Sharpe 0.26 vs AR(1) 0.17.
Data: BTC+ETH 1h klines 2020-01..2026-11-22; daily realized vol RV_d = sqrt(sum of squared 1h log returns per UTC day). Forecast for day d uses days < d only. Split 2025-01-01.
- V1 accuracy: target log RV of day d (h1) and log of the mean RV of days d..d+6 (h7). TimesFM 2.5 zero-shot on the last 512 daily log RV (median). Baselines: log-HAR (OLS on log RV_d-1, log mean RV 7d, log mean RV 30d; refit each day on all past days) and EWMA (log of sqrt of EWMA(0.94) of RV^2). Pass: TimesFM MSE (log) below log-HAR in BOTH halves for BOTH symbols at h1 AND h7.
- V2 use in A (risk can only go down): A's trade R scaled by min(1, median of the model's forecasts over the prior 365 days / forecast for the entry day). Compare unscaled, HAR-scaled, TimesFM-scaled. Pass: TimesFM-scaled R/maxDD above both others in BOTH halves.
- V3 pfnet fin checkpoint (only if it loads on this machine): daily direction, last 512 daily log closes, sign strategy held one day, 0.1% per side on flips. Pass as round 36 T1 (hit > 52%, z > 2 both halves both symbols, net positive). Its training data likely overlaps 2020-24, so 2025-26 decides.
Result (scripts scratchpad vol37.py, vol37_dow.py, v3_pfnet.py, not committed):
- V1 MSE log RV (tfm | log-HAR | EWMA). h1: BTC 0.152 | 0.210 | 0.292 and 0.138 | 0.209 | 0.282; ETH 0.136 | 0.168 | 0.235 and 0.154 | 0.199 | 0.268 (DM z -4.9 .. -8.3). h7: BTC 0.082 | 0.078 and 0.070 | 0.071; ETH 0.081 | 0.079 and 0.075 | 0.074. FAIL (h7 not better). Diagnostic, not part of the rule: log-HAR + 6 day-of-week dummies gives h1 0.162 / 0.141 (BTC) and 0.143 / 0.156 (ETH), so most of TimesFM's h1 edge is the weekend low-vol cycle; in 2025-26 the two are tied (DM z -0.2 / -0.1).
- V2 A sizing (R, maxDD, R/DD): 2020-24 183tr unscaled 56.8R 10.7 5.32 | HAR 57.9R 10.6 5.46 | TimesFM 55.6R 10.6 5.24; 2025-26 111tr 38.2R 10.6 3.61 | 40.5R 9.6 4.21 | 40.7R 9.5 4.27. FAIL (TimesFM not best in 2020-24; differences are small either way).
- V3 pfnet fin checkpoint (loaded via TimesFM 1.0 on Python 3.10): hit BTC 52.6% (z +1.9) | 49.8%; ETH 51.1% | 48.5%. Sign strategy net BTC +0.90 | +0.31, ETH +0.64 | -0.37 log (buy&hold +0.88 | -0.45, +0.15 | -0.69). FAIL: no skill out of sample; its BTC 2025-26 gain comes from staying short in a falling market, not from hits.
Conclusion: TimesFM's only real ability on our data is volatility, and a 9-parameter regression with weekday dummies matches it out of sample. Nothing is adopted. Possible later use (not now): a weekday-aware vol forecast for the brief or for sizing, which needs no neural net.

### 2026-11-29 — Round 38: market-neutral and time-of-day ideas with published evidence (owner: "find what takes us a step further"), PRE-REGISTERED before any result
Why these: the owner wants profit even inside a 57-62k range. Directional range tools failed (rounds 7-35); these do not need a direction. Sources: Padysak & Vojtko hour-of-day (Quantpedia, Gemini 2015-22, 21:00-23:00 UTC strongest); crypto cross-sectional momentum (Liu & Tsyvinski; long leg strongest); funding carry (Schmeling, Schrimpf & Todorov 2023; a pre-registered GitHub replication says daily turnover eats it, hence weekly here).
Universe: BTC, ETH, ADA, AVAX, BNB, DOGE, LINK, LTC, SOL, XRP perpetuals (a coin joins once it has 60 days of data), 4h klines + 8h funding, 2020-01..2026-11-22. Split 2025-01-01. Costs: 0.1% per side on traded notional (taker + slippage); funding cash flows included (a long pays the rate, a short receives it).
- S1 hour-of-day: long BTC from the 21:00 UTC open to the 23:00 UTC open daily (1h klines), same for ETH, equal weight. Neighbours 20:00-23:00 and 22:00-24:00. 2020-22 overlaps the source sample, so 2025-26 decides.
- S2 weekly cross-sectional momentum: every Monday 00:00 UTC rank by trailing 28-day return; long the top 3, short the bottom 3, equal notional, hold one week. Neighbour: 14-day lookback. Diagnostic only: long-leg-only vs BTC.
- S3 weekly funding carry: every Monday rank by the mean funding rate of the last 7 days; short the top 3 (receive funding), long the bottom 3. Neighbour: 21-day mean.
Pass (each): net return positive and annualized Sharpe >= 0.5 in BOTH halves, neighbour net positive in both halves. A pass only earns a paper-engine proposal to the owner with these numbers; no live change.
Result (scripts scratchpad r38.py, r38_dec.py, not committed; net, Sharpe, maxDD; 2020-24 | 2025-26):
- S1 hour-of-day 21-23: -88.5% -2.16 | -63.8% -3.56; nbrs 20-23 and 22-24 also deeply negative. FAIL. The effect exists gross (+0.078% per 2h window) but is less than half the 0.2% round-trip cost.
- S2 momentum 28d: +220.6% 0.89 DD 32% | -22.6% -0.78 DD 36%; 14d: +122% 0.65 | -16.5% -0.45. FAIL (worked to 2024, reversed since 2025, like round 34's P3).
- S3 funding carry 7d: +189.9% 0.76 DD 31% | +18.9% 0.77 DD 15%; nbr 21d: +234% 0.77 DD 44% | -2.3% -0.00. FAIL by the neighbour rule (near miss). Decomposition of the 7d version (simple sums): price +119.5 / funding +39.1 / cost -19.5 | price +22.7 / funding +4.2 / cost -8.0, so the gain is mostly crowded high-funding coins underperforming, not the funding cash itself.
Conclusion: nothing adopted. S3 is the only market-neutral idea that stayed positive after 2025; it is not robust enough for money. Proposal to the owner: track the S3 weekly ranking in the report (report only, no orders) for 3-6 months as a true forward test before any paper engine.

### 2026-11-30 — Backtest/live parity, first measurement (test/parity.test.ts; no engine change)
Same closed candles, equity 10 000, fees 0.05%, slippage 0.05%, Binance filters; the live fill is placed at the backtest's modelled fill (next open + slippage).
- Entry decision: identical for A, GC, TS (same side, same entry candle, same fill price). Asserted.
- Quantity / initial stop (KNOWN GAP, `it.fails`): the backtest keeps the strategy's stop and sizes on the fill price; the engine sizes on the signal close and moves the stop to keep the close-to-stop distance from the fill.
  No gap: A qty 71.12 live vs 68.54 backtest (+3.8%), stop 104.33 vs 104.27; GC 34.38 vs 33.65 (+2.2%), 124.81 vs 124.75; TS 43.16 vs 42.06 (+2.6%), 102.04 vs 101.90 (fixture stop distances 1-2%; real A stops are ~3-4%, so ~+1.5% size).
  +2% gap: A live 71.12 @ stop 106.44 vs backtest 27.98 @ 104.27 (live stop sits above the signal close, much tighter than the strategy's); GC 34.38 @ 127.36 vs 18.09 @ 124.75.
  Real Binance 4h data 2020-2026: open vs previous close differs by > 0.2% in 0 of 15 107 BTC candles and 3 of 15 107 ETH candles (max 0.13% / 0.61%), so gaps at the open are rare; the live analogue is price moving between the close and the order.
- Not yet measured: daily-loss / max-drawdown gates (engine only), funding schedule (backtest: fixed 8 h at candle open; paper: real settlement times and marks).
Update (same day, owner approved "Devam"): the engine now sizes at the expected fill (close +/- SLIPPAGE) against the strategy's stop and keeps that stop (commits 14a1103, 284f33d, 9fba05c, 4974c05). Parity tests assert equal initial stop in every case; equal quantity is asserted only in scenarios where the reference prices coincide (engine sizes at signal close + slippage, backtest at next open + slippage; they differ whenever next open != close); a fill beyond the stop is closed at once (backtest skips it). Security review: a fill farther from the stop than expected could exceed the planned risk, so the excess is reduced at once (cap 1.25x planned; flatten below min qty) and the stop is re-placed for the reduced size before the full-size one is cancelled. Remaining inherent difference: quantity after a gap at the open (sized before the fill is known). Backtest unchanged, so recorded backtest results stay valid. Open: daily-loss / max-DD gates in the backtest, funding schedule.

### 2026-11-30 — Backtest funding at real settlements (owner: fix before strategy research)
Before: historical funding was snapped onto an 8h grid (a 2h/4h settlement collapsed into the 8h slot) and charged at the candle open. Now: each real settlement time (floored to the minute, Binance stamps are ms late), its rate, and the mark price at that settlement (FundingPoint.markPrice; candle open only when missing, counted in fundingStats). Funding CSV gains a markPrice column (download keeps Binance's markPrice; old 2-column files still load). portfolio.ts and weights.ts still use their old funding paths (not used by A/GC/TS; to align when the funding-ranking candidate is built).
Comparison on the same data (BTC+ETH 2020-01..2026-11-22, marks from 1h mark-price klines at the settlement hour; 27/9 settlements without a mark), old vs new, per half (2020-24 | 2025-26):
- A: funding 1838.67 -> 1838.27 | 165.22 -> 165.23 USDT; net +0.99 | +0.47 USDT; R +0.004 | -0.000.
- GC: funding 5493.63 -> 5492.83 | 375.35 -> 375.38; net +2.53 | +1.80 USDT; R +0.010 | -0.000.
- TS: funding 2480.85 -> 2480.61 | 266.51 -> 266.52; net +0.38 | +0.05 USDT; R +0.002 | -0.000.
Trade counts unchanged. Negligible for BTC/ETH: their funding stayed on 8h in the whole sample and 1h/4h candles open on the settlement hour, so mark ~ open. It matters where intervals change: SOL had 98 settlements at 2h and 3 at 4h (101 off the 8h grid) that the old code missed; relevant for the 7-day funding-ranking candidate.

### 2026-11-30 — Round 39: funding ranking as an idle-period complement to A/GC/TS — RESEARCH REVISION of round 38 S3, PRE-REGISTERED before any result
Status: the 7d and 21d versions were already seen on this history in round 38 (7d positive, 21d failed). These rules are rewritten on the same history, so this round is a research revision, NOT an independent validation. A forward (out-of-sample in time) evaluation starts only after the rules below are frozen; no live/paper change follows from this round alone.
Universe and data: BTC, ETH, ADA, AVAX, BNB, DOGE, LINK, LTC, SOL, XRP perpetuals (a coin joins after 60 days of data), 4h klines and every real funding settlement, 2020-03-02..2026-11-22. Split 2025-01-01.
Candidate (fixed):
- Every Monday 00:00 UTC rank by the 7-day daily-equivalent funding: sum of all settlement rates with time in (t - 7d, t], divided by 7 (comparable across 1h/2h/4h/8h intervals). Short the 3 highest, long the 3 lowest, equal notional, gross 1.0x of the candidate's capital, held one week. Neighbour (reported, part of the rule): 21-day version (sum / 21).
- Costs: 0.1% per side on traded notional (taker 0.05% + slippage 0.05%); stress: 0.2%. Funding cash flows at each real settlement: -side x rate x quantity x settlement mark. Mark source counted separately: API markPrice per settlement (not available in this archive data, count reported) vs open of the 1h mark-price kline at the settlement hour (approximation); candle open only where neither exists (counted).
Idle periods: from the actual A/GC/TS backtest trades (current code, BTC+ETH, real funding): a 4h bar is idle only if no position of any of the three engines overlaps it. A missing signal alone is not idle.
Variants: (C) candidate always on; (I) candidate held only during idle bars (flattened when any engine holds a position, re-entered when idle; every flatten/re-entry pays costs).
Portfolios: Base = A, GC, TS at 1/3 of capital each (each engine's own backtest equity curve, returns compounded per 4h bar). With candidate = A, GC, TS, candidate at 1/4 each, for (C) and (I).
Decision table, per half and per cost level: net return, max drawdown, worst calendar week, return/maxDD, and the candidate's PnL earned during idle bars; plus the share of calendar months with positive idle-period contribution.
Pass (all must hold): in BOTH halves at BOTH cost levels, (1) candidate idle-period contribution > 0 and (2) the portfolio with the candidate has return/maxDD >= Base; (3) the 21d neighbour's idle-period contribution >= 0 in both halves at 1x cost; (4) idle contribution positive in >= 50% of months in 2025-26 at 1x cost. Evaluated separately for (C) and (I).
Result (research/round39: r39.py, export_engines.mts, results.json). Idle bars (no A/GC/TS position overlapping the 4h bar): 10.4% of 2020-24, 9.2% of 2025-26. Mark sources: API markPrice 0 (not in the archive), 1h mark-kline open 43 098, candle open 135 (always-on 7d run).
Portfolios (Base = A/GC/TS 1/3 each; +cand = 1/4 each). Base: 2020-24 +161.6%, maxDD 13.3%, worst week -4.2%, ret/DD 12.18 | 2025-26 +45.0%, maxDD 12.4%, worst week -2.6%, ret/DD 3.62.
- 7d always-on (C), 1x cost: +190.5%, DD 12.8%, wk -6.1%, ret/DD 14.87, idle contribution +3.73%, months+ 43% | +41.8%, DD 8.9%, wk -1.9%, ret/DD 4.70, idle +0.01%, months+ 48%.
- 7d C, 2x cost: +175.5%, 13.1%, ret/DD 13.38, idle +3.10% | +38.7%, 9.2%, ret/DD 4.22, idle -0.17%.
- 7d idle-only (I), 1x: +104.4%, ret/DD 9.39, idle +1.17% | +29.0%, ret/DD 3.00, idle -1.34% (2x: idle -1.94% | -2.86%).
- 21d neighbour C, 1x: idle +4.08% | -0.44%; 21d I: +0.95% | -1.87%.
Decision: FAIL for both variants. (C) fails (1) at 2x cost in 2025-26 (idle -0.17%), (3) 21d neighbour idle -0.44% in 2025-26, (4) only 48% of 2025-26 months positive. (I) fails (1) and (2) everywhere: flattening and re-entering around the engines' trades costs more than the idle periods earn.
What it does show: always-on, the candidate lowers the portfolio's drawdown (2025-26 12.4% -> 8.9%) and raises ret/DD in both halves at both cost levels, but lowers 2025-26 return (45.0% -> 41.8%) and earns ~nothing in the ~9% of time the engines are idle. It diversifies; it does not fill the idle periods. Not adopted; no forward test started from this round.

### 2026-11-30 — Round 40: diversifiers for the A/GC/TS portfolio (owner: "çeşitlendirici yolla devam"), PRE-REGISTERED before any result
Goal: candidates whose returns are weakly correlated with the A/GC/TS portfolio and improve its return/drawdown without giving up much return. Same data, grid, engines' equity curves, cost levels (1x / 2x) and portfolio construction as round 39 (Base = A/GC/TS 1/3 each; +candidate = 1/4 each, constant mix per 4h bar).
Candidates (fixed):
- P1 ETH/BTC ratio mean reversion (new): s = ln(ETH) - ln(BTC) on 4h closes; z = (s - mean) / std over the last 120 bars (20 days). Signal on a closed bar, fill at the next bar's open: z > 2 -> short ETH / long BTC; z < -2 -> long ETH / short BTC; each leg 0.5 of capital (gross 1.0). Exit when z crosses 0, or |z| > 3.5 (stop), or after 60 bars. Costs 0.1% per side per leg (2x: 0.2%); funding at real settlements on both legs. Neighbour: 240 bars, entry |z| > 2.5.
- P2 funding cash-and-carry, BTC and ETH separately, half the capital each (new as a portfolio component; round 38 only listed yearly funding): long spot + short perp of equal notional 0.8 x capital (rest as perp margin). Enter at a Monday 00:00 UTC when the 7-day daily-equivalent funding (sum / 7) > 0; exit at a Monday when it is <= 0. Income = funding received on the short perp at each real settlement (rate x qty x settlement mark). Costs per side: spot 0.1% + perp 0.05% + 0.05% slippage per leg (2x: doubled). Approximation stated in advance: the hedge is treated as perfect (spot-perp basis changes ignored). Neighbour: enter/exit threshold 0.01%/day.
- P3 7d funding ranking always-on: the round 39 rule, frozen. Already seen on this history; reported for comparison only, cannot pass here.
Table per half and cost level: candidate return, maxDD, correlation of daily returns with Base, portfolio return, maxDD, worst week, return/maxDD.
Pass (P1, P2 each): in BOTH halves at BOTH cost levels (1) portfolio return/maxDD >= Base, (2) portfolio return >= 0.9 x Base return, (3) daily-return correlation with Base < 0.3; and (4) the neighbour satisfies (1) in both halves at 1x. A pass only qualifies the candidate for a frozen-rule forward paper test; no live change.
Result (research/round40). Implementation fix before the decision: P2's legs are resized every Monday so the notional stays 0.8 x capital as pre-registered (first run let the notional drift with price, +262% in 2020-24, discarded).
Base (A/GC/TS): +161.6% DD 13.3% ret/DD 12.18 | +45.0% DD 12.4% ret/DD 3.62. Rows: candidate return, DD, daily correlation with Base | portfolio return, DD, ret/DD (2020-24 | 2025-26), 1x cost:
- P1 ETH/BTC mean reversion: -55.5%, DD 59.8%, corr -0.07 -> port +71.7%, DD 19.2%, 3.73 | -35.2%, 37.3%, -0.28 -> +19.5%, 9.4%, 2.08. Neighbour (240 bars, 2.5): -34.9% | -19.2%. FAIL (loses money; the ratio trends rather than reverts on 4h).
- P2 cash-and-carry: +69.1%, DD 1.3%, corr +0.12 -> port +136.6%, DD 8.5%, 16.06 | +2.7%, 1.4%, +0.05 -> +33.5%, 9.7%, 3.45. 2x: +55.6% | -0.5%. Neighbour: +60.9% | -0.6%. FAIL: 2025-26 ret/DD 3.45 < 3.62 and return 33.5% < 0.9 x 45.0%; also 2020-24 return 136.6% < 0.9 x 161.6%. Uncorrelated, but funding income in 2025-26 is too small to carry a quarter of the capital.
- P3 funding ranking (frozen, reference only): -0.05 | -0.06 correlation; port ret/DD 14.87 | 4.70 (1x), 13.38 | 4.22 (2x); return 190.5% | 41.8% (1x), 175.5% | 38.7% (2x, below 0.9 x Base).
Conclusion: no new candidate passes. All three are weakly correlated with Base (|corr| <= 0.3); only P3 adds return/DD in both halves, and it was already seen on this history. A quarter of the capital is expensive against a base that already returns 45% in 2025-26.

### 2026-11-30 — Round 41: small diversifier sleeve (10%), standalone positive required, PRE-REGISTERED before any result
Lesson from round 40: low correlation is not enough; a sleeve must earn on its own and must not take too much capital from a base that returned 45% in 2025-26.
Portfolio: Base = A/GC/TS 1/3 each. With sleeve = A/GC/TS 30% each + candidate 10% (constant mix per 4h bar). Same data, grid, cost levels (1x / 2x) as rounds 39-40.
Candidates (new):
- D1 A on alts as a sleeve: the live A strategy (trendlvfcd+timestop+befee, unchanged) backtested with the repo engine on ADA, AVAX, BNB, DOGE, LINK, LTC, SOL, XRP (4h, real funding), max 4 open positions, risk per trade as A's default. Neighbour: max 2 open positions.
- D2 low-volatility factor: every Monday 00:00 UTC rank the 10 coins (BTC, ETH + the 8 alts, 60 days of data required) by the standard deviation of 4h log returns over the last 28 days; long the 3 lowest-vol, short the 3 highest-vol, equal notional, gross 1.0, held one week; costs 0.1%/side (2x: 0.2%), funding at real settlements. Neighbour: 56-day vol.
References at 10% (already seen; cannot pass): P3 funding ranking (round 39 rule), P2 cash-and-carry (round 40).
Pass (D1, D2 each): in BOTH halves at BOTH cost levels (1) the candidate's own net return > 0, (2) portfolio return/maxDD >= Base, (3) portfolio return >= 0.97 x Base return, (4) daily-return correlation with Base < 0.5; and (5) the neighbour satisfies (1) and (2) in both halves at 1x. A pass qualifies only for a frozen-rule forward paper test.
Result (research/round41). Base: +161.6% ret/DD 12.18 | +45.0% ret/DD 3.62. Rows: sleeve return, DD, daily correlation with Base -> portfolio (30/30/30/10) return, DD, ret/DD; 2020-24 | 2025-26; 1x (2x):
- D1 A on alts (max 4): +78.8%, DD 26.4%, corr 0.42 -> +154.6%, 11.3%, 13.66 | +53.7%, 33.5%, corr 0.62 -> +46.8%, 13.7%, 3.43. 2x: 3.16 in 2025-26. Neighbour (max 2): 13.71 | 3.30. FAIL: correlation 0.62 > 0.5 and ret/DD below Base in 2025-26 (same trend exposure as A).
- D2 low-vol factor (28d): -87.3%, DD 135% (short leg on the highest-vol coin blew up, e.g. DOGE in early 2021; a real account would be liquidated) | +27.2%, 15.8%, corr -0.12 -> ret/DD 3.87. Neighbour (56d) the same picture. FAIL (standalone loss 2020-24; tail risk unacceptable).
- References (already seen, cannot pass): P3 funding ranking at 10%: ret/DD 15.21 | 3.97 (2x 14.56 | 3.82), return 173.9% | 43.8% (2x 168.2% | 42.6%), corr -0.05 | -0.06; it meets every condition except return >= 0.97 x Base at 2x in 2025-26 (42.6% < 43.65%). P2 cash-and-carry at 10%: ret/DD 3.55 | 3.48 in 2025-26 (< 3.62).
Conclusion: no new candidate passes. Trend on alts duplicates A; shorting the most volatile coins carries ruin risk. The only consistent diversifier remains the funding ranking (P3): at 10% it lifts ret/DD in both halves at both costs for a return cost of 0-3%. Its only path forward is a frozen-rule forward paper test.

### 2026-11-30 — Round 42: P3 funding ranking with a 30% per-position stop (owner: "%30 ile yaz ve test et"), PRE-REGISTERED before any result
Status: P3 has been examined on this history in rounds 38-41, so this is a research comparison, not validation. Both versions will be frozen for forward tracking whatever the result; this round decides which one is the primary.
Rule (P3 unchanged otherwise: weekly Monday 00:00 UTC, 10 coins, 7-day daily-equivalent funding = sum / 7, short top 3 / long bottom 3, equal notional, gross 1.0, costs 0.1%/side, 2x 0.2%, funding at real settlements):
- Stop: each position is closed when price moves 30% against it from its weekly entry price (short: high >= 1.30 x entry; long: low <= 0.70 x entry), checked on 4h bars; fill at the stop price, or at the bar open if the bar opens beyond it; exit cost charged. Funding settlements inside the stop bar are charged (pessimistic). A stopped slot stays empty until the next Monday.
Report: standalone return, maxDD, worst week, worst single-position weekly loss, number of stops; portfolio at 10% (A/GC/TS 30% each) ret/DD and return; both halves, both cost levels. Sensitivity 20% / 40% stops reported for information only, not for choosing.
Primary version: the stop version becomes primary if, in both halves at 1x, its standalone maxDD and worst week are no worse than without the stop AND its standalone return is >= 80% of the no-stop return; otherwise the no-stop version stays primary and the stop version is tracked alongside.
Result (research/round42/r42.py, results.json). Standalone P3 (2020-24 | 2025-26, 1x): return, maxDD, worst week; stops and worst single-position week are whole-sample.
- No stop: +224.6%, 34.2%, -13.3% | +28.5%, 13.9%, -3.9%; worst position-week -18.7% of P3 capital; portfolio (10%) ret/DD 15.21 | 3.97.
- 30% stop: +275.4%, 40.3%, -15.9% | +17.5%, 14.1%, -4.7%; 86 stops; worst position-week -5.3%; portfolio ret/DD 16.05 | 3.77. At 2x: 2025-26 P3 +7.5%, portfolio ret/DD 3.62 (= Base).
- Sensitivity only: 20% stop +229.7% | +7.2% (2x: -2.5% in 2025-26), 207 stops; 40% stop +357.1% | +23.2%, 35 stops.
Decision (pre-registered rule): the stop version is NOT primary. Its maxDD and worst week are worse in both halves and its 2025-26 return is 61% of the no-stop return (< 80%). The stop does cut the single-position tail (-18.7% -> -5.3% of P3 capital), but stopped shorts are usually the hedge that would have reverted, so the remaining book is less balanced in the weeks that matter. Both versions are frozen for forward tracking; no-stop is primary, 30%-stop tracked alongside.

### 2026-11-30 — Round 42 rerun: reproducible code, full-portfolio 2x, stop counterfactual (owner review)
Corrections to rounds 39-42 as recorded above:
- The "2x" rows applied double cost to the candidate only; A/GC/TS kept 1x returns. They were a candidate cost stress, not a 2x portfolio. Now every engine is re-run at 2x fee and slippage (`research/lib/engines.mts --cost 2`) and the candidate pays 0.2%/side.
- The shared code ran from a scratch directory. It now lives in `research/lib` with data paths as parameters (README there has the fresh-environment commands); this rerun used a freshly downloaded data dir.
- Funding archive ends 2026-10-31 (complete months only). Earlier runs had November prices without November funding; canonical end is now 2026-11-01. Base 2025-26 therefore reads +38.4% (was +45.0%).
Result (canonical, 2020-24 | 2025-26). Base A/GC/TS 1/3: 1x +161.6% ret/DD 12.18 | +38.4% 3.09; 2x +106.1% 7.44 | +22.2% 1.78.
- P3 no stop, standalone 1x: +224.6% DD 34.2% worst week -13.3% | +27.6% 13.9% -3.9%. Portfolio 10%: ret/DD 15.21 | 3.43. Full 2x: P3 +162.6% | +17.1%, portfolio ret/DD 9.84 | 1.98 (Base 7.44 | 1.78).
- P3 30% stop, 1x: +275.4% 40.3% -15.9% | +16.6% 14.1% -4.7%. Portfolio 16.05 | 3.24. Full 2x: portfolio 10.37 | 1.83.
- Sensitivity: 20% stop portfolio 16.83 | 3.07 (P3 2x 2025-26 -3.0%); 40% stop 17.21 | 3.37.
- Return source, whole sample, P3 no stop 1x (sum of weekly contributions / week-start capital): price +152%, funding +44%, cost -30%. Most of P3's return is the price move of the ranked legs, not funding collected.
- Settlement marks: 43,098 from 1h mark klines, 135 from the 4h price, 0 from an API markPrice (archive has none).
Stop events (30%, each with the same position held to Monday instead):
- 2020-24: 77 stops, 47 would have done better held; average stopped -30.1% of notional vs held -31.0%.
- 2025-26: 9 stops, 7 would have done better held; stopped -30.1% vs held -24.3%.
- Whole sample 86 stops (61 shorts, 25 longs); median held-minus-stopped +4.1 points; worst held outcomes -113% (BNB short), -109% (XRP short), -95% (DOGE short).
- Book after a stop (longs, shorts): (3,2) 43 times, (3,1) 13, (2,3) 17; a stop usually leaves the book net long.
Reading: the claim "the stopped short usually reverted" holds by count (54 of 86) and explains the 2025-26 shortfall (9 stops x ~6 points better held x 1/6 weight is about 9 points of the 11-point gap, the rest is the empty slot's lost funding). In 2020-24 the average held loss was slightly worse than the stop, and the held tail reached -113% of notional: the stop removes that tail.
Decision unchanged: the pre-registered rule still keeps no-stop primary (30% stop has worse DD and worst week in 2020-24 and 60% of the no-stop 2025-26 return). Both are tracked forward.

### 2026-11-30 — P3 forward tracker in the daily report (owner approved both versions)
- `src/report/p3Tracker.ts` (pure) + `src/report/p3Report.ts`: the frozen P3 rule, versions "stopsuz (ana)" and "%30 stoplu". Public 4h candles and funding (API markPrice; candle price as counted fallback) from fapi.binance.com in the report container. No orders.
- Simulation starts Monday 2026-11-30; forward start Monday 2026-12-07 00:00 UTC. Weeks before the start are printed as "geçmiş simülasyon" and excluded from "takip başlangıcından beri" and from the drawdown.
- First basket + start time + rules string stored once in `bot_state` key `p3Forward` of the main `trader` database (INSERT ... ON CONFLICT DO NOTHING); every later report recomputes the first basket and prints "doğrulandı" or a UYARI on mismatch.
- Report per version: basket (long/short, weights, 7d funding score, entry, fixing time), this week / last completed week / since start (net), price / funding / cost split, current and max drawdown, every stop with its hold-to-Monday counterfactual and the long/short count after it; data quality: newest candle, missing 4h bars, funding gaps > 8h, API vs fallback marks.
- Parity with research/lib/common.py on 2025-01-06..2026-11-01 (research data, 1h-kline marks fed as markPrice): 94 weeks, 0 basket mismatches, weekly returns equal except the first week (entry cost from flat vs the research's prior book, 2.2e-4); 9 stop events with stopped/held equal to 1e-16.

### 2026-12-01 — Round 43: 1h extreme-move reversal, 2h hold (owner proposal), PRE-REGISTERED before any result
Status: new hypothesis on BTC/ETH (Xue & Zhou: last-hour return predicts the next 1-4 h with the opposite sign; an independent frozen BTC spot test for Jan-Aug 2026 did not confirm the next hour, p=0.42). Research only; a pass qualifies only for a frozen-rule forward paper test.
Rule (BTCUSDT and ETHUSDT perpetual, 1h candles, data research/lib/fetch_data.py, end 2026-11-01):
- At the close of each 1h bar t: r_t = close_t / close_(t-1) - 1. Threshold = 95th percentile of |r| over the previous 720 closed bars (t-720 .. t-1, current bar excluded). If |r_t| > threshold: signal opposite to r_t (r_t > 0 -> short, r_t < 0 -> long).
- Entry at the open of bar t+1 (first executable price). Exit at the open of bar t+3 (2 h hold). Sensitivity only: exit at the open of bar t+5 (4 h).
- One position per symbol: a signal while that symbol is in a position is ignored. Notional per trade = 0.5 x sleeve equity (gross at most 1.0, no leverage).
- Costs per side on notional: 0.10% (taker 0.05% + slippage 0.05%), 2x: 0.20%. Funding: every real settlement inside (entry, exit], at the 1h mark-kline open of the settlement hour (4h candle price where none), sign by side.
- Sleeve return booked at the first 4h grid point at or after the exit time (portfolio grid is 4h).
Portfolio: Base4 = 0.3 x (A + GC + TS) + 0.1 x P3 (no stop), constant mix per 4h bar. With candidate = 0.9 x Base4 + 0.1 x candidate. At 2x every component pays double (A/GC/TS from research/lib/engines.mts --cost 2, P3 0.2%/side).
Halves: 2020-24 (in-sample, history), 2025-26 = unseen.
Pass (all, 2h version only): in 2025-26 at 2x cost (1) candidate net return > 0, (2) portfolio return/maxDD with candidate > Base4; and (3) the same two hold at 1x in 2025-26. 2020-24 and the 4h version are reported, not used to pass.
Also reported: trades per 30 days; trades and candidate net return in weeks where A, GC and TS had no position open at any time; gross mean return per trade before costs (to see whether any edge exists before costs).
Result (research/round43/r43.py, results.json). 2020-24 | 2025-26:
- 2h, 1x: 3485 | 1269 trades (59 | 57 per 30 days). Mean per trade before costs +0.043% | -0.022%; after costs -0.156% | -0.222%; win 46% | 41%. Sleeve -95.1% | -76.4%. Base4 ret/DD 15.21 -> 5.57 | 3.43 -> 1.47.
- 2h, 2x: sleeve -99.9% | -93.4%; Base4 ret/DD 9.84 -> 0.22 | 1.98 -> -0.48.
- 4h (sensitivity), 1x: before costs +0.055% | -0.076% per trade; sleeve -91.7% | -79.7%.
- Weeks with no A/GC/TS position open: 1 week in 2020-24 (50 trades, sleeve -29% in 2h), none in 2025-26 in the backtest.
Decision: FAIL on every condition. The reversal exists before costs in 2020-24 (+0.04% per trade) but is far below the 0.20% round-trip cost, and in 2025-26 it is negative even before costs. Consistent with the frozen BTC spot test that did not confirm it. Not pursued; no forward test.

### 2026-12-01 — Is 12 days without GC/TS entries unusual? (owner question, after round 43)
Measure (research/round43/idle12.py, idle12.json): rolling 12-day windows starting at every UTC midnight, backtest ENTRIES (not open positions) of A/GC/TS from the 1x engine export. Windows overlap, so these are frequencies, not independent probabilities.
- GC and TS both with zero entries: 8.8% of windows in 2020-24, 11.9% in 2025-26 (about 1 in 8). All three zero: 1.5% | 1.7%.
- A entries per 12 days: mean 1.92 | 2.16; 3 or more in 32% | 35% of windows (2025-26: 0 7%, 1 27%, 2 31%, 3 20%, 4 9%, 5+ 6%).
- Live 2026-11-19..12-01: GC 0, TS 0, A 3. Both inside the backtest's normal range: the GC/TS pause happens in about one window in eight, A's 3 entries in about one in three. Correction: the earlier "no week without a position" reading measured open positions per calendar week and does not answer this question.
- Joint pattern (GC+TS zero entries AND A >= 3 entries in the same 12 days): 2.5% of windows in 2020-24, 3.0% in 2025-26 (about 1 in 33); given GC+TS zero, A had >= 3 entries in 28% | 26% of those windows. Not a reason to loosen rules (owner agrees).
- Decision-log coverage now in the daily report (every closed candle per symbol must have a signals row; candles closed while a position was open on the symbol are counted separately because the engine makes no entry decision then, engine.ts getOpenPosition branch). First run 2026-12-01 21:30: GC 296/296 and TS 74/74 per symbol, none missing; A BTC 71/74 and ETH 69/74 with gaps 11-20 16:00..11-21 00:00 (BTC) and ..11-21 08:00 (ETH) = exactly A's BTC and ETH shorts of 20-21.11 (handoff 2026-11-21).
- Report wording (owner review): "MISSING" = no decision row (candle not evaluated OR row not written); each gap now lists error events in its window. Candles skipped because a position was open are labelled "not evaluated for entry: position open". The summed-equity line is labelled "testnet and paper mixed: read each engine's own return" (A is testnet, GC/TS paper).
- Review of 1cbf543 (owner, three findings, all accepted and fixed): (1) coverage now uses a fixed calendar: configured symbols (REPORT_SYMBOLS), the engine's own interval (REPORT_STRATEGY_<BOT> -> registry), engine start = first equity row; a symbol with 0/1 rows is reported and every second missing 4h row reads 3/6, not "none missing". (2) The engine records gate IN_POSITION once per candle skipped because a position is open (fire-and-forget, bounded by the repo proxy; security review: no findings); for older history the positions-table fallback counts a candle only if the position was still open at its close (no exit grace), so a position closed a minute before the close no longer hides a missing row. (3) The summed-equity label is built from the engines' modes ("all paper", "paper and testnet mixed", ...). Reviewer cases are unit tests in test/decisions.test.ts.
- First fixed-calendar run (2026-12-01 22:07): only gaps were 11-19 08:00 (A/TS 4h) and 11-19 08:00..12:00 (GC 1h), i.e. candles closed before decision rows were first stored (release 6e5117e, 2026-11-19 13:39 UTC). The check now starts at max(engine start, that release). A's 3+5 in-position candles show as "inferred from the positions table" (they predate IN_POSITION rows).
- Review of 31321ba (owner, two findings, accepted and fixed): (1) positions-table inference now applies only to candles closed before the IN_POSITION release (2026-12-01 22:08 UTC); after it, a candle without its IN_POSITION row is MISSING even while a position is open. (2) One IN_POSITION row per symbol and candle: partial unique index signals_in_position_once + INSERT ... ON CONFLICT DO NOTHING (no extra await in the engine; the memory repo applies the same rule); schema.sql first deletes duplicate IN_POSITION rows (idempotent) so the index can always be created. Tested: unit test for the release boundary, Postgres test (retry is a no-op, other gates may repeat), migration run twice on a table with duplicates.

### 2026-12-01 — External review of f37a80f: P1 fixes
- P1 #1/#2 (engine): a partly filled strategy exit and a risk reduction that fell short are now stored as an obligation (bot_state `obligation:<symbol>`, EXIT / REDUCE), retried after reconcile on every tick, blocking new entries and degrading the tick until done; while open, that symbol's candle work is skipped that tick (no close/trail at a stale size; candle not marked processed). REDUCE uses the signed stop distance (a stop trailed past entry has no risk). Tests reproduce the reviewer's cases (10 -> 4 closed, 6 left; risk 200 -> 180 vs 100 planned) and fail on the old engine. Security review: two minor findings (stale-size second close in the same tick; abs distance after a profitable trail), both fixed with tests that fail without the fix.
- P1 #3 (backtest): each timestamp is now processed in phases across all symbols (exits at the open, entries at the open, intrabar stops/funding/TP, close-time decisions); equity points are stamped at the candle close they include (was the open). Tests: symbol order A/B vs B/A gives the same fills; with max 1 position an intrabar stop no longer frees the slot at the same open; equity time = close.
  Measured on the canonical data (research/lib, end 2026-11-01), same settings: A final 38,847.20 -> 38,842.45 (-0.01%), GC 52,007.70 -> 52,014.33 (+0.01%), TS 22,617.50 -> 22,617.49; same trades (408 / 570 / 267, none added or removed), sizes/net differ slightly on 359 / 568 / 190 trades. Round 42 rerun (research/round42/results.json updated): the one-bar equity-time look-ahead made the research portfolio look better: Base ret/DD 12.18 -> 11.33 (2020-24) and 3.09 -> 2.98 (2025-26); 2x 7.44 -> 6.97 and 1.78 -> 1.70; P3 at 10% still improves ret/DD in every cell (2025-26 1x 2.98 -> 3.31, 2x 1.70 -> 1.90). No decision changes.
- Review of 78a19c7 (owner, three findings, fixed): (1) the reduction target now lives on the position row (positions.planned_risk, idempotent ALTER; written in the same insert as the position, also on adoption from a pending entry), so a failed obligation write or a restart no longer forgets it; every tick after reconcile the row is checked and the reduction resumes. (2) While a reduction is pending, a newly closed candle is decided first: no reduction order that tick, the candle handler runs on the exchange quantity and a full strategy exit replaces the reduction (one order per tick). (3) Backtest: the final equity point is merged into the last close point (times strictly increasing; the separate point stepped 1 ms back). Round 42 rerun: 0 difference on every metric (that point lies past the research grid). Tests for all three fail on 78a19c7.
- Security review of 6238360 (two minor findings, fixed): SEC-01 the new-candle deferral of a pending reduction is bounded to 5 minutes after the candle close (then it reduces even if the candle handler never ran: balance failures, stale candles, a throwing handler); test fails on 6238360. SEC-02 reduction orders use a client id derived from the current quantity (`T<qty base36>`, a retry at the same size finds the same order) and each resized stop gets a per-size id (`S<qty base36>`, no reuse of an older, larger S1 stop); preventive (the fake exchange cannot reproduce the reuse).
- Review f37a80f P2 #5 (closed candles) and #4 (paper stops), owner acceptance tests: getClosedCandles reads the exchange time BEFORE the klines and filters by it (a request started before the close with a response after it does not mark that candle closed; the next call returns the final candle once). Paper: stops and liquidation trigger on 1m mark-price klines (contract klines as counted fallback: state.markFallbacks), fills at contract price (mark gap: contract open; else stop + contract-mark basis at the bar open; on a gap the contract open can be better than the stop, as a real market fill would be); a stop is valid from creation until cancel (cancelStop replays up to now first, so a move before a stop change triggers the OLD stop); triggers in the stop's creation minute or the position's opening minute are not taken and are recorded (PAPER_TRIGGER_AMBIGUOUS, state.ambiguous); fill time never precedes the stop/entry. Tests: pre-entry low, stop change, mark vs contract divergence, gap, fallback count; the first three and the closed-candle test fail on the old code. Security review: no findings.
- Review of d6ba3c8 (owner, three P2, fixed in 5795b4c) and its security review (two minor, fixed): a failing mark-kline request records "mark-unavailable" and the scan decides nothing (retried); a reduce-only close is never blocked by a failed or incomplete scan (recorded as close-before-scan), while an opening/adding order is refused until the scan completes; a missing mark kline for a CLOSED bar younger than 5 minutes is waited for (no contract estimate booked as a fill), older ones fall back to the contract bar (counted); the forming minute without its mark kline is skipped but does not hold back the end-of-scan current-mark check: a stop already active that the verified current mark has crossed is filled at the latest contract price (this also decides a stop's first minute). Tests for all five cases fail on the previous code.
- Review of 5795b4c (owner, three P2 + the 5-minute fallback, fixed in 89143dc; security review: no findings): cancelled stops keep their validity window [created, cancelled) until every bar up to the cancel minute is decided (late mark data is applied to the stop active then, also after it was cancelled); a reduce-only close is simulated at the timestamped contract price when the mark endpoint is down; the instant trigger needs a timestamped mark observation made after the stop became active and fills at the first contract price stamped at/after it (at that time); a mark kline missing for more than 5 minutes is recorded as a gap (`mark-gap`) and never produces a fill or PnL from contract prices, so paper results contain no estimated fills. Tests for all cases fail on 5795b4c.
- Review f37a80f P2 #6 (paper wallet/position atomicity), owner acceptance tests: every state-changing paper call (orders, stop place/cancel, position/stop reads that trigger stops) persists the whole account (wallet, fills, fees, position, client ids, stops) as one JSON snapshot BEFORE it returns; a failure before the write rolls memory back; a failed write (possibly committed, response lost) reloads the store, and until it can be read back calls refuse; a retry of a booked client id is a no-op. Tests: crash during a partial close (restart: quantity, wallet and fees reconcile: wallet = start + realized - fees - funding, position = buys - sells, orders = fills), committed write with a lost response retried with the same client id (no second fill/fee/wallet change, in-process and after restart), store unreadable, tick-end save never overwriting a committed write with a stale snapshot. Security review: no findings; its correctness notes applied (tick-end save reloads first, unchanged state not rewritten, funding throttle reset on rollback; single-caller assumption documented).
- Review of 17bf343 (owner, three P2, fixed in 9985b19 + 5f1ed38; security review: no findings, its one note applied): (1) versioned writes: the paper account carries `version`; every write is a compare-and-set on bot_state (`casState`: absent row or legacy row without a version = 0), so a write that times out and lands after the reload can no longer be overwritten by a stale snapshot (the next write gets a version conflict and reloads; the landed fill is then returned as `reused` on retry). (2) The tick-end/shutdown save refuses while a paper call is running (no intermediate state such as a funding change is written). (3) Empty store after a failed first write: the pre-call snapshot at version 0 stays the account and the next write creates the row (a missing row at version > 0 is an error). End to end (test/paperRestartE2E.test.ts): engine + paper, the process dies right after a partial risk reduction is durable in the paper account but before the engine row is updated; after restart the row quantity equals the paper quantity, risk is within plan, no second reduction, wallet reconciles. Each of the three unit tests fails with its fix removed. Deployed 5f1ed38 at 09:42 UTC 12-02 (no positions open). Next: item 2, one PnL computation from persisted fills.

### 2026-12-02 — Item 2: one PnL computation (review f37a80f) + fresh paper reads (review 5f1ed38)
- Review 5f1ed38 (owner, P2, first acceptance test of item 2): after a lost-response write with the store unreadable, paper getFills()/getFundingFees()/getBalance() could answer from the stale memory snapshot (1 fill in memory, 2 in the DB). They now finish the pending reload first and throw while the store cannot be read. Test fails on 5f1ed38.
- src/engine/pnl.ts positionPnl(): the position's fills run from its first opening fill (entryTime - 5 s) until the net quantity is back to zero, and never past the next position's entry on the symbol; net PnL = sum of the exit fills' realized PnL (exchange-computed against the average entry, so partial exits and risk reductions count) - commissions of all its fills + funding rows in [entry, last exit]. Final only when flat and funding is known.
- Used by every booking path: engine close (closeCore), exchange-side close (recordExchangeClose), a new pending-PnL sweep (every 5 min, closed rows of the last 14 days with realizedPnl null) and the repair tool (src/report/repairTrades.ts; also fetches funding now; needsRepair includes realizedPnl null). Closing never waits for a successful read: if fills/funding are unreadable or exit fills are late, the row is CLOSED with realizedPnl null (PNL_PENDING) and booked from the same fills later (PNL_BOOKED). The old engine close computed gross from the final close quantity only, so a partly filled exit or a reduction lost that part's PnL.
- Acceptance tests: positionPnl unit tests (partials, holding-period funding, earlier/later positions excluded, not final until flat); engine: 40% exit at p1 + rest at p2 books 0.4q(p1-E) + 0.6q(p2-E) - fees - funding (fails on the old engine); paper end to end: reduction, crash, restart, close -> row PnL = paper wallet change and = repair-tool result (fails on the old engine); pending PnL booked later when fills return. Security review: one finding (an opposite-side next position's entry fill could complete an earlier row whose exit fills are missing, double-counting) fixed by bounding each slice at the next entry, with a test. Risk gates unaffected (daily loss uses equity).
- Deployed 9d53654 at 10:09 UTC 12-02 (no positions open). Real-money mode stays off.
- Review of 9d53654 (owner, three P2: PnL item stays open until fixed; fixed in 3e2e8a6 + 7aad4e5): fills are now tied to their position by client order id. Paper fills record the order's/stop's client id; Binance fills get it from a cached order lookup (best effort, max 20 per call, stops at the first failure and retries after 10 min). A position owns its signal-candle "E" id and every non-"E" id of its entry candle (incl. the legacy te- prefix); another position's or engine's id never counts; id-less fills (liquidation, an exchange-created order, a failed lookup) are used only where their time is unambiguous, else PNL_AMBIGUOUS and the PnL stays pending. (#1) repair: an id-less opening fill before the recorded entry or other id-less fills in the entry window = ambiguous (no longer the previous trade's +20 for a +100 position); (#2) a position's fills end at the first fill with another position's id (exchange clock), not 5 s before the next local entry stamp, so an exit 2 s before the next entry is kept; without ids such a fill = ambiguous, never silently cut; (#3) positions.entry_quantity (filled entry before any reduction, idempotent ALTER): the fills must open and close exactly that quantity (4 of 10 bought and sold is not a closed 10-lot). Legacy rows without it: own entry fills by id, else the row quantity (a reduced legacy row stays pending rather than guessed). Report and dashboard: pending-PnL trades are out of win rate/PF/avg R/net and counted separately ("PnL pending: n"; dashboard "bekliyor"). Tests reproduce all three owner scenarios plus opposite-side next entry and another engine's fills. Security review: two minor (lookup through a rate limit/ban; legacy te- ids) fixed with tests. Deployed 7aad4e5 at 11:07 UTC (no positions open).
- Review of 7aad4e5 (owner, two P2; PnL item stays open): fixed in 535dbb8 + 3c08e28. (#1) a legacy row without entry_quantity is verified by the exchange's executed quantity of its entry order (Exchange.getOrderQty by the entry client id, engine prefix then te-), never by the sum of the fills found; neither known = pending ("entry quantity not verified"). (#2) the next position's local stamp always bounds the fills; only a fill carrying THAT next position's own id replaces it (exact); a later position's or another engine's id never lifts it, and an id-less fill after such a fill = ambiguous. Owner scenario (position 3 known, position 2 unresolved) now pending instead of -2 USDT. Algo stops: fills of a triggered algo stop get our clientAlgoId via GET /fapi/v1/algoOrder actualOrderId (stops placed/seen open by this process; not verified on the testnet account yet). Security review 535dbb8: three minor (triggering stop given up; uncached getOrderQty during a rate limit; repeated algo queries) fixed in 3c08e28 with tests. 502 tests pass (PostgreSQL included). Deployed 3c08e28 at 21:46 UTC (no positions open).
- Validation round on 3c08e28 (owner; PnL stays a separate validation item): 10cd897 + 4c4cf5d + e1aea50. Entry order counts only when it is the opening side, not reduce-only and final (partly filled then cancelled = what it executed; working or zero = pending); Binance getOrder checks the echoed client id. A stop's record (stop id on the row, describeStop) ties a triggered algo fill after a restart. Every booked PnL writes PNL_FILLS (fills with order/client/algo ids); a read-only startup audit (PNL_AUDIT, after candle work on a clean tick, stops at the first failed read) recomputes the last 30 days. Report: "accounting: wallet change vs booked net". Pending rows go through one splitPending for report and dashboard. Tests: partial/cancelled/wrong-side/reduce-only entry orders, four positions, lost stop id, rate-limited lookups, audit read-only, pending out of all stats. Security reviews 10cd897 (audit could add load/delay candle work; describeStop uncached when unsupported; warning noise) and e1aea50 (none) fixed. 514 tests pass.
- REAL BINANCE CHECK (A testnet, audit 2026-12-02 22:21 UTC): the audit first showed "entry order not found" for all three rows: MarketDataSplit (A's wrapper) did not forward getOrder/describeStop (fixed e1aea50). After the fix, from Binance: all 3 entry orders FILLED with the exact quantities; ETH stop = algo 1000000296006668, clientAlgoId te-ETHUSDT-mwp60hs0-Smwpn5s00, FINISHED, actualOrderId 16876703004 = the exit fill's orderId (algo chain verified on real data). Recomputed from fills: -1.5309 + 61.6324 - 21.5078 = 38.5938 = wallet change 38.59 (exact). Booked rows (old code, before item 2) differ: BTC 4ddd4386 booked 62.5463 vs 61.6324 (gross, no fees/funding), ETH 2fef8ffd -21.3987 vs -21.5078 (no funding): together -1.02 = the report's mismatch. Correcting those two rows waits for the owner.
- Owner decision 2026-12-02 (correct the two old rows as audited accounting records, never overwrite): a989d87 (+67daee7). New table pnl_corrections (old/new PnL, delta, old/new fees, evidence JSON with Binance trade ids, entry/exit order ids, commissions, funding tranIds, calc version, approver, time; UNIQUE(position_id, calc_version), ON CONFLICT DO NOTHING). The startup audit writes a correction only for an approved row (src/engine/pnlCorrections.ts) when the fills verify now and recompute to the approved net within 1e-6; otherwise PNL_CORRECTION_REFUSED. Booked rows unchanged; report, dashboard and stats use the latest correction (CLOSED_EFFECTIVE_SQL). Deployed 22:31 UTC; written 22:32: BTC 4ddd4386 62.5463 -> 61.6324 (-0.9139), ETH 2fef8ffd -21.3987 -> -21.5078 (-0.1091), total -1.0229 (the owner's table used rounded booked values: -1.0254). Second start 22:37: no new rows (PNL_CORRECTED still 2), audit diff 0 on all 3 rows; report "accounting: wallet change 38.59 vs booked net 38.59 | matches"; fees now 3.04 (all entry+exit commissions; the old rows missed some). Final PnL approval still open: the first new stop close must be verified through algo order -> actualOrderId -> fill -> clientAlgoId -> position -> net PnL, with its commission and funding on the same position (PNL_FILLS evidence vs Binance). Wallet match is not proof if deposits/withdrawals happen. Real-money mode off; strategy parameters unchanged.
- Owner review of a989d87 (corrections accepted; PnL engine NOT yet approved; three items tracked separately): a4c9cb5 + 0496ae9.
  - B wallet reconciliation: the engine reads the Binance income ledger (all types/assets, 7-day windows, 20 s budget, last attempt in bot_state) once per start and daily from the first equity snapshot, and records WALLET_RECON: Δwallet = realized + funding - fees + deposits - withdrawals + other (+ residual). Report: one line per category, other-asset rows listed, and the trade part (realized + funding - fees) compared with the booked (corrected) trades. Old "accounting" line relabelled (not proof on its own). getIncome failures are informational.
  - C correction safety: pnl_corrections.source_hash (sha256 of the booked row) + record_hash (numbers, evidence, approver), computed in SQL; applied only while both match, else stale: booked number used, PNL_CORRECTION_STALE warned, no silent rewrite. Insert only while the booked PnL/fees are the corrected originals. Backfill only for the two approved corrections (recorded and evidence net = approved number). Deployed: both show valid with source 2f8b6d8a278d / 87c4b4526cf5.
  - A first new stop close: the report prints for every trade closed after 2026-12-02 22:00 UTC the raw fills (trade/order/client/algo ids, commission asset) and funding rows, and checks each link (algo stop -> actualOrderId -> exit fill -> clientAlgoId -> position; entry/exit quantities incl. partial fills; commissions and funding add up to the net). A non-USDT commission now keeps the PnL pending (it was silently 0).
  - Security review a4c9cb5: no critical/major; minor fixed in 0496ae9 (time budget + persisted attempt, informational failure, narrow backfill); fail-closed float-text note accepted. 532 tests pass (PostgreSQL included). Deployed 0496ae9 22:52 UTC (no positions).
  - First real WALLET_RECON (A testnet, Binance income 2026-11-19 09:30 .. 12-02 22:53 UTC, 12 rows): wallet 5000.00 -> 5038.59 = realized 41.62 + funding 0.01 - fees 3.04 + deposits 0 - withdrawals 0 + other 0, residual 0.00; trade part 38.59 = booked (corrected) net 38.59. No other-asset rows. Restart 23:07 did not repeat the reads (WALLET_RECON still 1).
- Owner review of 0496ae9 (B and C conditionally accepted; PnL engine still not approved; DEPLOY ONLY ON THE OWNER'S DECISION): ac644e0 + follow-up, on branch claude/handoff-continuation-4dg4ec, NOT on main, NOT deployed.
  - A: the chain checks now gate booking in the engine (were report-only): exit fill of an algo stop needs that stop's exchange record triggered into that order (the stop named on the fill is described, also an older stop replaced by a trail, accepted only if its clientAlgoId is this position's); client ids on all fills, trade ids where the exchange reports them; quantities, commissions, funding add up. One missing link = PNL_AMBIGUOUS, pending (risk gates use equity, unaffected).
  - B: report matches the ledger row by row against the booked fills (COMMISSION/REALIZED_PNL by trade id with equal amounts, FUNDING_FEE by tranId, both directions); verdict MATCH only with residual 0, no other-asset rows (BNB never converted or added), full row match, untruncated ledger (newest 5000 rows kept, cut flagged), comparable and equal trade net. Income paging cursor = newest time of a full page (order independent); window boundaries contiguous; page limit throws. Unverified until deployed: that Binance income tradeId equals the userTrades id (if not, the report shows NOT MATCHED, fail-closed).
  - C: deleted correction never recreated (bot_state marker, PNL_CORRECTION_MISSING); stale corrections named in the report stats line and the dashboard ("düzeltme geçersiz!"). Tests: each of 12 hashed fields alone -> stale; new_pnl/evidence edit -> stale; 3 concurrent PgRepo writers -> one row; 3 concurrent engines -> one correction and one PNL_CORRECTED; delete -> not recreated.
  - Security review ac644e0: no critical/major; minor (older stop firing during a trail left PnL pending forever) fixed with tests; ledger rows truncation keeps the newest. 549 tests pass (PostgreSQL included).
