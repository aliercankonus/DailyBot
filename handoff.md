# Handoff — DailyBot BTC/ETH paper portfolio (round 12) — 2026-11-19

GOAL (verbatim, user messages in order, Turkish):
- "Simdi bizim agentic pattern adinda bir baslangic repomuz var, onun uzerine insa edelim bu sistemi hatalari duzeltip eksiklikleri giderip sistemi ekleyerek. Cunku lovable da calismayacak artik ve bizim hostinger de vps imiz var onu kullanabiliriz"
- "Siradiyla basla ve herseyin dogru daha onceki gibi ama dogru fix ve iyilestirmelerle calistigindan emin ol"
- "En iyi arastirmayi yap, en iyi stratehiyi bul"
- "Senden derin arastirma yapmani iatiyorum. 2020-2026 arasinda hep kar ettiren stratejiler neler olmus. Stop lossu düzgün, dogru zamanda dogru hareketi yapan"
- "Sadece tp veya sl degil her steatejiyi incele, illa ayni kodu alman gerekmiyor. Ama o kodu okuyup aorunlari cozup en iyi versiyonu kullanman lazim."
- "Benim demek istedigim sl tp gibi risk faktorleri ve diger stratejileri kullanalim diye. Yoksa eski kodu kullanalaim oradaki fazla indikator stragejileri kullanalim demiyorum. Mesela tp1 tp2 ve diger ise yarar seyleri kullanalim"
- "Ya iste bunun gibi eski kodda ne ise yarar seyler yapmisiz. Bunlari incele"
- "Ama en azından hedefe ulastikca stop loss o anki fiyata getirmeyi eklememiz alzim. Diyelim ki hedefin yuzde 50 sine ulastik stopnloss ons gore gubcelleniyor"
- "Tamam en iyi sonucu bulana kadar arastir ve bul, zararlarida nasil engelleriz sebepleri neler incele"
- "Tamam 8. Tur sonrasi en iyi ihtinalleri birlwtirip bana guzel analiz yap ve geleceknplanalrimizi ortaya ciksin"
- (2026-11-19) "At first lets focus on eth snd btc. And i want you to find best of best results. You have past data and you can find how we can profit for each timeline.  If you say 2 percent is good for gls, do it. I will start with 2000 euro capitql amount. I will give telegram and binance testnet keys soon"
- "Hayirbtum indikatorn veya baska method stratejileri aradtir derin bir sekilde. Internet videolari aramalari gez. Ben bu sonuctan memnun degilim. Sen dunyanin en iyi traderisin ve daha once en cok kazanan en az kaybeden botunu yapmis kisisin. Buna gore aradtirmani yap test et va bana haber ver"

CONSTRAINTS (verbatim): Binance USDⓈ-M futures, long + short ("Futures long + short"), TypeScript, new repo (https://github.com/aliercankonus/DailyBot), runs on the user's Hostinger VPS. Plus everything in `CLAUDE.md` (risk limits 2%/5x not to be raised, max 8 gates, strategy changes need a recorded backtest). Reply to the user in Turkish.

## Decisions and rulings
- Old repo (`aliercankonus/dailytradingbot`) is a source of ideas only. All its useful risk/exit tools were ported and tested (rounds 1–6); inventory and reasons are in PROGRESS.md.
- Every exit that takes profit earlier than A's 3-ATR trail hurts (break-even, lock tiers, R trail, stepped stop, TP1/TP2 incl. the old bot's exact ladder `tpold`). Reason (round 7 loss attribution): given-back profit is only −37R vs +364R from the 7% of trades that reach 3R+. Do not reopen this without new evidence.
- Adopted: volatility filter (`trendlv`, maxAtrPct 3%) and the loser time stop (`+timestop`). Not adopted: ADX cap (only works OOS = curve fitting), dd-scale/loss-streak (lower Sharpe), same-side cap/cooldown (optional risk-budget knob).
- Round 9 tested the 11 most recommended public strategies at published settings (Supertrend 4h/1d, MACD+EMA200, LazyBear squeeze, Ichimoku, Padysak-Vojtko 10-day max/min, Larry Williams vol breakout, 21-23 UTC seasonality, Turtle 55/20, golden cross, Connors RSI2). Only Supertrend(10,3) daily on 20 coins (`st1d`) works in both periods (IS PF 1.87, OOS 1.22, robust ±20%). Round 10: relative value vs BTC (`ethbtcmr`, `altbtcmr`, `altbtctrend`) all fail.
- CURRENT PLAN (round 12, 2026-11-19, user: focus BTC+ETH, 2,000 EUR): 0.5 `trendlv+timestop` (4h) + 0.25 `gcross1h` + 0.25 `tsmom4h`, BTC+ETH only, 1% risk per engine slice. Backtest 2020-01 → 2026-11: CAGR 20.3%, Sharpe 1.18, max DD 15.2%, every year positive. G-LS gets the 2% per-leg rule (`donchianls2`, enforced outside paper) and is not in the BTC/ETH plan.
- SUPERSEDED (round 10, 20-coin portfolio): equal thirds `st1d` (daily, 20 coins, 0.5% risk) + `trendlv+timestop` (4h, 5 coins, 1% risk) + `donchianls` (G-LS, daily, 20 coins): positive every year 2020–2026, CAGR 18.5%, Sharpe 1.04, max DD 18.6%; from 2025 Sharpe 0.68, DD 16.8%. (Previous best A-LV+timestop + G-LS 50/50: Sharpe 0.99, DD 20.7%.)
- PARAMETERS ARE FROZEN (~35 variants in rounds 1-11, 92 strategy/timeframe runs in round 12, no parameter tuned). Paper trading is now the only valid test.

## Artifacts
- Report for the user (Turkish, published, version 2 covers rounds 1–10): https://claude.ai/artifact/FqxTDUMpNa1PHf6EjBdvzD — source file was in the session scratchpad (`dailybot-rapor.html`); to update from a new session, read the artifact by URL and republish with `url`.
- `PROGRESS.md` — every round's table (rounds 1–12), loss attribution, portfolio tables, Decisions, Deployment.
- The report artifact does not yet cover round 12 (BTC/ETH); update it if the user wants a written report.
- Round 12 commits on `main` (CI green): dc641bd BTC/ETH portfolio + 2% leg cap + guard, 736181c / 2863577 handoff. Earlier commits: 31557d8 popular strategies + `--brief`, 4852a8a relative value, f15aae7 round 10 recorded; earlier 88b607f TP support, a74c71e same-side cap/cooldown, 2e7a586 stepped stops, 337e3f0 `--analyze`, 1c211be `trendlv`, 13e0043 combo CLI + RESEARCH_COMBO, 03f319d round 8 recorded.

## Files touched (most relevant)
- Round 12: `src/strategy/donchianEnsemble.ts` (`maxLegRisk`, CATASTROPHIC_ATR/_PERIOD shared with the engine), `src/strategy/weightRegistry.ts` (`donchianls2`, MAX_LEG_RISK, mode-aware `validateEngineStrategy`), `src/strategy/registry.ts` (`gcross1h`, `tsmom4h`), `src/strategy/popular.ts` / `tsmom.ts` (interval parameter), `src/backtest/catalog.ts` (`donchianls2`), `src/cli/combo.ts` (`name@interval`, `--symbols`), `src/report/paperStats.ts` (A/GC/TS expectations), `docker-compose.vps.yml` (BTC/ETH engines).
- `src/strategy/popular.ts` — the 11 public strategies (registry names st4h, st1d, macd, sqzlb, ichi, maxmin, volbo, night, turtle, gcross, rsi2); `src/core/indicators.ts` adds supertrend, macd, linreg, highestHigh/lowestLow.
- `src/strategy/relativeValue.ts` — dollar-neutral alt/BTC revert/trend (catalog names ethbtcmr, altbtcmr, altbtctrend).
- `src/cli/backtest.ts` — `--brief` two-line summary per strategy (use for screening many strategies in one run).
- `src/strategy/trendBreakout.ts` — new param `maxAtrPct` (0 = off).
- `src/strategy/registry.ts` — `trendlv` entry (A with maxAtrPct 0.03); presets compose via lastIndexOf("+").
- `src/strategy/exitOverlays.ts` — presets be, lock, trail, timestop, tp1, tp12, tp23, tp2, tpold, tpoldnb, tp1nb, step, steptight; lockTiers accepts a custom table.
- `src/backtest/engine.ts` — partial TPs, `maxSameDirection`, `reentryCooldownBars`, per-trade `bars`/`mfeR`/`maeR`.
- `src/backtest/analysis.ts` + `--analyze` in `src/cli/backtest.ts` — loss attribution.
- `src/backtest/combine.ts`, `src/cli/combo.ts` (`npm run combo -- --legs "a:0.5,b:0.5"`) — portfolio blending, daily rebalanced.
- `docker-compose.vps.yml` — research service env: RESEARCH, RESEARCH_STRATEGIES (`none` skips), RESEARCH_ARGS, RESEARCH_COMBO (space-separated portfolios of comma-separated name:weight).
- `src/cli/engine.ts` — live engine refuses strategies with takeProfit (unused now; TPs rejected).
- `src/engine/engine.ts` (trades strategies) and `src/engine/weightsEngine.ts` (weight strategies such as G-LS: daily rebalance, catastrophic stops); `src/cli/engine.ts` picks one by STRATEGY.

## Current state
- 2026-11-29 00:23 UTC: DEPLOYED IMAGE_TAG=b13c6b9bcaa7ffa83a1d3a03888eaff782718cb9 (report only: 'market brief' section = next trigger per engine/symbol from the latest NO_SIGNAL text + 24h liquidations; new report env REPORT_LIQ_DB=*dburl). No trading-logic change. All 9 services healthy, migrate ok, engines ticking (A 2.8 s). First brief: A BTC short below 57021 (-3.9%), ETH short below 1600 (-2.8%); GC gap -1.68%/-2.23%; TS -0.78/-1.00; liquidations 24h BTC longs 21.7M / shorts 3.4M, ETH 9.1M / 2.4M USDT.
- 2026-11-28 08:45 UTC daily review: all 9 services Up 5 days (healthy), no restarts, no open positions, kill switch off, no warn/error lines since 03:50. One new event: A BALANCE_ERROR 'fetch failed' at 00:42:37 (transient network error to demo-fapi; engine.ts:88-97 still reconciles positions and only skips entries for that tick; 00:42 is not a candle-close minute, the 00:00 decision had already run, so nothing was missed; not repeated). No fix needed. A 5038.59 (+0.77%), GC/TS 575. BTC 59803 / ETH 1657, 4.3% / 3.0% above the 20-bar low; GC gap -1.36%/-1.79%; TS momentum -0.78/-1.00. Collector 17127 stored, 0 reconnects.
- 2026-11-27 08:45 UTC daily review: all 9 services Up 4 days (healthy), no restarts, no open positions, kill switch off, no warn/error lines, no new error events. A 5038.59 (+0.77%), GC/TS 575. Price recovered: BTC 61630 / ETH 1734 at the 20-bar HIGH (0.3% away) but A's 4h trend is still down (EMA50 61361 vs EMA200 68935), so no long; GC gap narrowed to -1.29%/-1.43% (golden cross possible within days if price holds); TS momentum -0.11 (rising). Collector 14543 stored, 0 reconnects. Nothing to fix.
- 2026-11-26 22:05 UTC review after the owner re-signed Hostinger: all 9 services Up 4 days (healthy), no restarts, IMAGE_TAG 8d4c689; no open positions, kill switch off, no warn/error lines in any engine, no new error events since 22.11. Live log confirms the replay: 3 weak breaks rejected on 25.11 (BTC x2 04:00/12:00, ETH x1 04:00), report tag 'weak break 3'. A 5038.59 (+0.77%), GC/TS 575. Decisions 26.11: BTC 60697 / ETH 1704 ~5.6% above the 20-bar low (57256.5 / 1608), ATR 1.9-2.2%; GC gap -1.8% (narrowing); TS momentum -0.33. Collector 13550 stored, 0 reconnects.
- 2026-11-25/26 daily reviews NOT RUN: Hostinger connector refused (owner must sign in again in claude.ai connectors). Offline replay of A on mainnet 4h archive candles (data.binance.vision): first weak breaks rejected by the 0.25 ATR rule - BTC 25.11 04:00 close 58710.8 vs 20-bar low 58746.1 (break 0.03 ATR), 12:00 58314 vs 58427 (0.09 ATR); ETH 04:00 1640.35 vs 1647.51 (0.18 ATR). Price then rallied (BTC 60430, ETH 1692 at 25.11 20:00 close): a short without the margin would be about -0.7R open. Live engine state unverified until the connector is back.
- 2026-11-24 08:45 UTC daily review: all 9 services Up 44 h (healthy), no restarts, IMAGE_TAG 8d4c689. No open positions, no trades in 24 h, kill switch off, no warn/error lines. A 5038.59 (+0.77%), GC/TS 575. A: 4h trend down, BTC 60399 / ETH 1697 ~9% above the 20-bar low (55126.70 / 1536.10 leaves the window after the 12:00 candle); ETH funding -0.0044% = 'short side crowded' (below its 540-bar 10th percentile; filter working as designed, no break anyway). GC EMA gap -2.65% (narrowing from -3.8%), TS momentum -0.78. Collector: ~60 forceOrder/h, 0 reconnects. Nothing to fix.
- 2026-11-23 08:45 UTC daily review: all 9 services Up 20 h (healthy), no restarts, IMAGE_TAG 8d4c689. No open positions, no trades in 24 h, kill switch off, no warn/error lines in any engine. A equity 5038.59 (+0.77%), GC/TS 575. A no entry: 4h trend down, BTC 61431 / ETH 1721.7 are ~10% above their 20-bar lows (short needs a close 0.25 ATR below the low); no weak break rejected yet. GC EMA gap -3.8%, TS momentum -0.56. Liquidation collector: +~30-60 forceOrder/h stored, 0 reconnects. Nothing to fix.
- 2026-11-22 12:26 UTC: DEPLOYED IMAGE_TAG=8d4c6898937a4d5e8fdf4383ea0245ba95c71c6a (A's decision detail adds 'break X ATR'; report line 'decisions without an order' adds taken + category counts). No trading-logic change. All healthy.
- 2026-11-22 12:17 UTC: DEPLOYED IMAGE_TAG=bb7213b5373bde27343d6a5a128c783308384f5d. A runs trendlvfcd+timestop+befee (decisive-break margin 0.25 ATR, round 24; owner's decision) on mainnet market data. Healthy; report shows the new label/expectations (PF 1.85, DD 12.3%). Weak breaks rejected by the margin appear in the decision log as 'BLOCKED: weak break (...)'; report them to the owner with the first decisions (next A decision 16:00 UTC).
- 2026-11-22 11:40 UTC: DEPLOYED IMAGE_TAG=55588270a0f975d4725e1cb4cd6a5bd171d9f202 with env A_MARKET_DATA_BASE_URL=https://fapi.binance.com: A decides on mainnet candles/funding, trades on demo. Verified at the 12:00 decision: BTC 20-bar low 55126.70 (mainnet; demo showed 50000), ATR 2.43% ok (demo said 3.0%+ blocked), funding 0.0055%; ETH low 1536.10, ATR 2.76%. No signal (no breakout). Ticks 2.4-4.3 s.
- 2026-11-22 11:29 UTC: DEPLOYED IMAGE_TAG=59d4faee46bce1e87e17055df68c5adaf8dfe75b (report only: 'decisions without an order' section lists distinct no-order reasons from the signals table, numbers normalised; src/report/decisions.ts). No strategy change. Owner doc 'Neden emir oluşmadı: karar günlüğü' (Claude Docs) summarises them. Open question to owner: let A decide on mainnet candles while ordering on demo (demo BTC wick to 50000 distorts A's BTC low/ATR until ~24.11).
- 2026-11-22 08:45 UTC daily review: all services up since the 22:28 deploy, no restarts, no open positions. A's funding filter works on Binance demo (no FUNDING_UNAVAILABLE; decisions log e.g. 'funding 0.0066% (ok)'). A no entries: BTC ATR 3.02-3.15% (volatility block), ETH no new 20-bar low. GC: two transient 'fetch failed' SYMBOL_ERRORs (07:12, 07:47; public market-data request from the VPS, next tick fine). Liquidation collector: 1008 stored overnight, 0 reconnects.
- 2026-11-21 22:28 UTC: DEPLOYED IMAGE_TAG=96755d5feaa6653dae22743494f7c1d7a3c48daf. A runs trendlvfc+timestop+befee (funding crowding filter, round 21; owner's decision). All containers healthy; report shows the new A label/expectations. The funding fetch runs only when a new 4h candle closes (first at 2026-11-22 00:00 UTC): check that no FUNDING_UNAVAILABLE event appears (demo-fapi /fapi/v1/fundingRate untested from the session); if it does, the filter is simply off and A trades as trendlv+timestop+befee.
- 2026-11-21 22:04 UTC: DEPLOYED IMAGE_TAG=715eb462b2ad5edb47f422a6a43f729d0cef4211. A runs trendlv+timestop+befee (stop to entry + 0.3% at MFE 1R; owner's decision, PROGRESS 2026-11-21); REPAIR env removed. All containers healthy, report shows the new A label and expectations. A had no open position at the switch. The Hostinger connector had dropped and needed the owner to sign in again (the daily report task depends on it).
- 2026-11-21 08:45 UTC daily review: all services up 24 h, no restarts, IMAGE_TAG unchanged (223f4b8). A demo: BTC short closed +~1.3R via TRAIL_THROUGH_PRICE after a demo-only BTC wick to 50000; ETH short open (entry 1652.16, stop 1686.1). Demo omits avgPrice in order responses (fallback works). Env still has REPAIR=apply (harmless, drop at next deploy).
- 2026-11-20 08:17 UTC: A's incident row REPAIRED from Binance demo trade history (new one-shot service `repair`, src/cli/repairTrades.ts; read-only on Binance; only rows with missing prices whose entry and exit fills add up exactly to the position quantity): BTCUSDT SHORT entry 61975, exit 61989.2, fees 1.19, net PnL -1.53 USDT (matches equity 5000 -> 4998.47); a POSITION_REPAIRED event was written. IMAGE_TAG=223f4b8e2f368baeafe23e16b30b790c1780dd2b. Env still has REPAIR=apply (idempotent: 0 candidates now); drop it at the next deploy. The stored stop (1955) of that row stays as recorded (it was the bad computed stop).
- 2026-11-20 07:24 UTC: LIQUIDATION COLLECTOR FIXED. Cause: Binance USD-M websocket routing — the legacy route wss://fstream.binance.com/stream connects but delivers NOTHING (even btcusdt@markPrice@1s: 0 messages in 6 min); the /market route wss://fstream.binance.com/market/stream works (first minute: 59 mark-price, 6 BTC + 4 ETH forceOrder, 10 stored). Deployed IMAGE_TAG=ceb949ce3831d025fbc31521c27cca8f35dc64e8 with env LIQ_WS_BASE=wss://fstream.binance.com/market (the code default is /market from the next commit; the env line can stay). LIQ_CONTROL=1 stays on as a liveness signal. If Binance moves routes again, change LIQ_WS_BASE only. Data since 2026-11-20 07:24 UTC (nothing usable before).
- 2026-11-20 00:00 UTC INCIDENT (A, testnet): first trade, BTC short on a valid signal (close below the 20-bar low). Binance demo returned the MARKET fill with avgPrice 0; the engine used entry 0 and stop 0 + stopDistance = 1955, Binance rejected the stop (-2021), protectOrClose closed at market (designed safety), recorded @ 0. Real loss ~1.5 USDT (equity 5000 -> 4998.47). The closed row in trader_a_testnet has entry/exit 0 and realizedPnl 0 (wrong; true PnL ~ -1.5). Fixed (commits 7191c7a + review fix): binance re-queries the order / prices from that order's trades; engine falls back to the exchange position entry for the stop (FILL_PRICE_MISSING event) and never borrows another order's price for an exit (unknown instead). Stop API mode seen: algo (/fapi/v1/algoOrder answered, -2021 only because of the bad price). Follow-ups deployed 07:09 UTC (IMAGE_TAG=419ed3130c316a1502cba9ebca1d473c9259e21f): invalid mark price rejected (paper fills), weights engine protects positions without a balance, and a 'market order filled without a price' log line with the raw Binance fields (to prove whether the demo or our mapping returns 0). Liquidation collector: connected but received 0 messages in 9 h — suspect the stream URL/route; developers.binance.com not reachable from the session; next step: add a control stream (btcusdt@markPrice@1s) to tell a dead route from quiet markets.
- 2026-11-19 21:38 UTC: IMAGE_TAG=04e9c878389892891211b0173cec399b26095cd0. New service `liquidations` (src/cli/liquidations.ts): Binance USD-M !forceOrder for BTCUSDT/ETHUSDT into the main db table `liquidations` (research data for the cascade test; lower bound, max one event per symbol per second); reconnect watchdog after a stuck first connect. Known: Binance DEMO (demo-fapi) timeouts for engine A (16:40 klines 408 -1007; 21:26-21:30 account/positionRisk/time timeouts, one startup failure, container restarted and recovered) — testnet endpoint flakiness, handled by retry; watch if it repeats.
- 2026-11-19 ~15:00 UTC, end of this session's work. Research rounds 13-18 recorded in PROGRESS.md (taker flow, open interest, GC trail / be2 / wide exits, daily-ATR trail, EMA exit, TP at 5R, intrabar 15m entries): only be2 adopted (GC). Owner confirmed: keep deciding on closed candles, parameters frozen. Open items for the owner: healthchecks.io URLs (A_/GC_/TS_HEALTHCHECK_URL), confirm the dashboard opens, optional dashboard password. Daily report scheduled task fires 08:43 UTC into this session until 2026-12-19. Planned later (owner): (1) test the TS long+short variant (tsmom allowShort=1, pre-registered, BTC/ETH 4h); (2) new-listing drift: short newly listed Binance USD-M perps in their first weeks (pre-registered rule, listing dates from the data.binance.vision archive, small-account capacity edge); ideas held for later: perp premium-index extremes, liquidation-cascade reversals (needs own data collection). After the paper post-mortems. Next: watch for A's first testnet trade and verify the order lifecycle + BINANCE_STOP_API mode; post-mortems at each engine's 30th trade (re-check be2 for GC on paper data).
- 2026-11-19 13:39 UTC: IMAGE_TAG=c3e567892ef8056b655e86bf9be173bd5747ebb2. New since 11:54: (1) stop backstop (reconcile closes at market if the mark price is through the stop on two checks >= 1 tick and <= 5 min apart; Binance priceProtect can suppress STOP_MARKET in a crash); (2) decision log: every closed candle without an entry is stored in `signals` with gate NO_SIGNAL (detail = explain()); (3) OPERATIONS DASHBOARD: service `dashboard`, https://srv1955523.hstgr.cloud (traefik + Let's Encrypt, firewall 22/80/443 open; DASHBOARD_HOST overrides), also 127.0.0.1:8090; NO LOGIN for now (owner, 2026-11-19: empty DASHBOARD_PASSWORD = open, read-only, noindex; set DASHBOARD_PASSWORD >= 12 chars in hPanel to require HTTP Basic user `admin`); (4) healthchecks.io ping per engine: env A_HEALTHCHECK_URL / GC_HEALTHCHECK_URL / TS_HEALTHCHECK_URL (https ping URLs; not set yet: the owner creates the checks); (5) the `research` service and the universe anchor were removed from the VPS compose (8192-char limit; research runs in sessions on data.binance.vision). Unverified from the cloud session: the dashboard URL (session DNS cannot resolve the host) — ask the owner to confirm it opens.
- 2026-11-19 09:36 UTC: ENGINE A ON BINANCE DEMO (testnet). Env now: MODE=testnet, IMAGE_TAG=30aae262633f716a1fc11e2895688af8eb69f9a3 (11:54 UTC: GC runs gcross1h+be2; earlier 10:33 a5fa011 adds `no signal` diagnostics: every closed candle without an entry logs `{"msg":"no signal",symbol,candle,why}` per engine), A_DB=trader_a_testnet (new compose var; paper A history stays in trader_a), BINANCE_API_KEY/SECRET (one demo account, user's), TELEGRAM_BOT_TOKEN + numeric TELEGRAM_CHAT_ID. GC and TS stay paper (no extra demo accounts: Binance demo has one account per login). Demo balance read: 5000 USDT (A risks 1% of 5000, not of 1150). Telegram: no `[telegram 4xx]` fallback lines since the numeric chat id. Compose (branch claude/handoff-continuation-4dg4ec, not yet on main): `A_DB`, and an opt-in `release` service (RELEASE_BOT=<bot> deletes that bot's engine_accounts row; used once to move A's key from trader_a to trader_a_testnet; leave RELEASE_BOT unset). Lessons: a hPanel env save redeploys by itself; don't fire vps_docker_stop while a compose_up is still `started` (check vps_actions_list); the first testnet start on trader_a tripped the kill switch (paper peak 1150 vs demo equity 0 before the user funded the demo wallet). Next: wait for A's first testnet trade (4h closes) and verify the order lifecycle + which BINANCE_STOP_API mode works; record it in PROGRESS.md.
- 2026-11-19 08:32 UTC: ROUND 12 DEPLOYED (commit dc641bd, CI green, after /e2e-code-review REQUEST_CHANGES → fixed). Paper engines now trade BTC+ETH only, on NEW databases (old phase-1 history kept in trader / trader_st / trader_gls):
  - service `engine` = A, `trendlv+timestop` 4h, db trader_a, paper 1150 USDT, risk 1%, kill switch 30%, API 127.0.0.1:8081
  - service `engine-st` = GC, `gcross1h+be2` (EMA50/200 on 1h; stop to entry at 2R since round 17), db trader_gc, paper 575 USDT, risk 1%, kill switch 50%, API 8082
  - service `engine-gls` = TS, `tsmom4h` (long only), db trader_ts, paper 575 USDT, risk 1%, kill switch 25%, API 8083
  Service names were kept on purpose (Hostinger cannot remove renamed services' old containers). Env prefixes for testnet/live keys: A none, GC_, TS_.
- Why this portfolio (PROGRESS.md round 12): BTC/ETH data from data.binance.vision 2020-01 → 2026-11-18 (fapi.binance.com is geo-blocked from cloud sessions; environment `dailybot` allows data.binance.vision). 15m: nothing works; 1h: only golden cross; 4h: A-LV+timestop best (every year positive, Sharpe 1.15); 1d: G-LS strong but far above the 2% rule. Portfolio 0.5 A + 0.25 GC + 0.25 TS: CAGR 20.3%, Sharpe 1.18, max DD 15.2%, every year positive; from 2025 CAGR 19.7%. No parameters were tuned (published/pre-registered settings).
- 2% rule for G-LS (user: "if you say 2 percent is good, do it"): done. `maxLegRisk` caps |w| x catastrophic stop (4 x ATR14, max 50%) at 2%; `donchianls2`; outside paper an uncapped weight strategy refuses to start (`validateEngineStrategy`, mode required). On 20 coins it costs little (Sharpe 0.93 → 0.89); on BTC/ETH it kills G-LS, so G-LS is not in the live plan. Known limit: the exchange stop is not re-placed between resizes (band 0.02).
- Live plan: 2,000 EUR (~2,300 USDT assumed) split 1150/575/575 USDT, three Binance sub-accounts (one per engine). BTCUSDT minimum notional 100 USDT can make TS skip BTC entries in very volatile weeks.
- Tests: 287, all pass with local Postgres. Typecheck clean.
- Deploy / secrets: a new session gets every secret FROM THE SERVER, nothing is stored in the repo: call Hostinger `vps_docker_get` {virtualMachineId 1955523, projectName "dailybot"}; it returns `content` (current compose) and `environment` (POSTGRES_PASSWORD, API_TOKEN, MODE, RESEARCH, REPORT, and later the Telegram/Binance keys once the user adds them in hPanel). To redeploy: `vps_docker_create` {virtualMachineId 1955523, project_name "dailybot", content = docker-compose.vps.yml without comment lines (must stay <= 8192 chars, now ~7.0k), environment = the `environment` string from vps_docker_get, changing only non-secret flags (e.g. REPORT=1, RESEARCH=1)}. `environment` replaces the whole set, so always start from vps_docker_get, never from memory. Never print, commit or echo the values. Image-only update (same compose/env): `vps_docker_update` {virtualMachineId, projectName}.
- Local research: `python3 -I bv_download.py <dir>` pattern (data.binance.vision monthly+daily zips → repo CSV format); `npx tsx src/cli/backtest.ts --strategy X --interval 4h --symbols BTCUSDT,ETHUSDT --dir <dir> --brief`; `npx tsx src/cli/combo.ts --legs "trendlv+timestop:0.5,gcross1h:0.25,tsmom4h:0.25" --symbols BTCUSDT,ETHUSDT --dir <dir>` (legs may be `name@1h`). Data lives in the session scratchpad (gone in a new container; re-download takes ~2 minutes).
- Local Postgres for tests: `su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/tmp/te-pg/data -o '-p 55432 -k /var/tmp/te-pg -c listen_addresses=localhost' -l /var/tmp/te-pg/log start"`, then `TEST_DATABASE_URL=postgres://trader@localhost:55432/trader npm test`.
- Gotchas: safety check false-positives on `$$` in heredocs (write scripts to the scratchpad); Google Docs blocked; printing the secrets file is blocked by the auto-mode classifier (ask the user or use the hPanel env).
- Fails: nothing known.

## Next steps (ordered)
1. Watch the three BTC/ETH paper engines daily for the first week (logs: `[A]`, `[GC]`, `[TS]` prefixes; report: redeploy with REPORT=1, read `report-1`). First trades depend on signals: A and TS on 4h closes, GC on 1h EMA50/200 crosses.
2. Paper period 2-3 months, parameters FROZEN; post-mortem at each engine's 30th trade; stop rule: drawdown beyond the backtest max or flagged deviations.
3. Telegram: user will send TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID → hPanel env + deploy `environment`.
4. Testnet: user will send keys, one Binance sub-account per engine (A: BINANCE_*, GC: GC_BINANCE_*, TS: TS_BINANCE_*; plus *_MODE=testnet, *_BINANCE_BASE_URL). Via hPanel env or request_credential, never chat. Check the order lifecycle (`BINANCE_STOP_API` auto|algo|legacy).
5. Live with 2,000 EUR split 50/25/25 if paper holds up.
6. Optional: dashboard; more coins once capital grows (min notional); before any live G-LS, re-place stops when the cap changes.

## Session setup (for the new session, check first)
- Repo `aliercankonus/DailyBot` (the old name `dailytradingbot` redirects). Work on `main`; CI builds `ghcr.io/aliercankonus/dailybot:main` on every push (~1 minute), then deploy.
- Cloud environment **dailybot** (allows data.binance.vision for backtest data). The Default environment cannot download candles. fapi.binance.com answers "restricted location" from cloud sessions; only the VPS can talk to the Binance API.
- **Hostinger connector** must be connected (deploy, logs, secrets). Check with `vps_docker_list` {virtualMachineId 1955523}. If it is missing, tell the user to connect it in claude.ai connector settings; nothing on the VPS can be changed without it.
- GitHub MCP tools for CI status (`actions_list` list_workflow_runs, owner aliercankonus, repo DailyBot, branch main).
- First commands: read `handoff.md`, `PROGRESS.md` (round 12 and Deployment), `CLAUDE.md`; `vps_docker_list` (all containers healthy?); `vps_docker_logs` {projectName "dailybot"} (look for `[A]`, `[GC]`, `[TS]` lines and errors).
- Local tests: `npm ci`, then start the local Postgres (command in Current state; if `/var/tmp/te-pg` does not exist in a fresh container, `npm test` without TEST_DATABASE_URL still runs everything except the 6 Postgres tests).
- Reply to the user in Turkish, short and plain.

## What to expect (normal behaviour, not bugs)
- Engines tick every 60 s (log line `tick`, A ~1 s, GC ~2 s, TS ~1 s). Healthchecks fail only if no tick succeeds for 5 minutes.
- Trades are rare: backtest averages per engine are A ~5.8, GC ~6.2, TS ~3.2 closed trades per 30 days (BTC+ETH together). Days without any trade are normal. A and TS act only on 4h closes (00, 04, 08, 12, 16, 20 UTC), GC on 1h closes when EMA50 crosses EMA200.
- TS is long only: no shorts from TS is correct. A and GC trade both sides.
- Losing streaks are normal: win rates are 25-33%; the edge comes from few big winners (avg win 2-5R). Ten losses in a row happen in the backtest.
- `ORDER_TOO_SMALL` / `BELOW_MIN_NOTIONAL` on BTCUSDT for TS (575 USDT slice) in volatile weeks is expected (Binance BTC minimum 100 USDT notional).
- The first report after a deploy shows equity 0.00 when it runs before the engines' first tick (empty new database). Run it again later.
- Old phase-1 databases (trader, trader_st, trader_gls) are no longer written; they are kept only as history.

## Monitoring checklist (daily in the first week, then weekly)
1. `vps_docker_list`: all `dailybot` containers running/healthy; migrate, report and research `Exited (0)` is normal.
2. `vps_docker_logs`: no repeated `level":"error"`, no `kill switch`, no `protectOrClose` failures, every open position has a stop.
3. Report: redeploy with REPORT=1 (environment from `vps_docker_get`), read `report-1`: equity, max DD, trades, win rate, PF, avg R per engine vs backtest, `CHECK:` deviation lines, `POST-MORTEM` notice.
4. Stop and investigate (and tell the user) when: an engine's drawdown exceeds its backtest max (A 18.9%, GC 25.7% with be2, TS 14.6%), a `CHECK:` line appears, the kill switch is on, or an engine is unhealthy for more than 10 minutes. Never "fix" by changing parameters: they are frozen; find the bug or record the deviation.
5. At each engine's 30th closed trade: post-mortem in PROGRESS.md (paper vs backtest; one versioned change at a time, validated on later data only).

## When the user sends the keys (runbooks)
Keys never go through chat. The user puts them in hPanel → VPS → Docker manager → project `dailybot` → environment variables. If they paste a key in chat anyway: do not repeat it, tell them to revoke it and create a new one.
- **Telegram**: variables `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (one chat for all engines; messages are prefixed `[A]`/`[GC]`/`[TS]`). Then `vps_docker_get` (check both names are present, do not print values) → `vps_docker_create` with that environment and the current compose → check logs for a sent "Engine started" message and ask the user to confirm it arrived.
- **Binance testnet** (one sub-account and key pair per engine; the registry refuses a reused key):
  1. Variables: A `BINANCE_API_KEY`, `BINANCE_API_SECRET`, `MODE=testnet`; GC `GC_BINANCE_API_KEY`, `GC_BINANCE_API_SECRET`, `GC_MODE=testnet`; TS `TS_BINANCE_API_KEY`, `TS_BINANCE_API_SECRET`, `TS_MODE=testnet`. Base URL defaults to https://demo-fapi.binance.com for testnet (override with `BINANCE_BASE_URL` / `GC_BINANCE_BASE_URL` / `TS_BINANCE_BASE_URL` only if Binance moved it).
  2. Pin the image: `IMAGE_TAG=<full git sha of the tested commit>` (CI pushes sha tags) instead of `main`.
  3. Note: plain MODE is also read by migrate and the APIs; after the deploy check they still start (they hold no keys).
  4. Deploy, then verify on testnet: engine registers its key fingerprint (engine_accounts), reads balance, places an entry with the deterministic client id, places the exchange-side stop (find which `BINANCE_STOP_API` works: auto → algo or legacy; record it in PROGRESS.md), moves/cancels the stop, closes the position; restart the engine with an open position and confirm it reconciles from the exchange (the exchange is the source of truth); force a failed stop and confirm protectOrClose closes at market.
  5. Run testnet for at least 1-2 weeks; compare fills/fees/slippage with the paper assumptions (0.05% + 0.05%).
- **Live** (only after paper 2-3 months AND testnet pass, and only when the user says go): real sub-accounts, `*_MODE=live`, `CONFIRM_LIVE=I_UNDERSTAND_REAL_MONEY` (and `GC_CONFIRM_LIVE`, `TS_CONFIRM_LIVE`), slices 50/25/25 of the funded amount (ask the user the real USDT amount; `*_PAPER_START_BALANCE` is ignored live). Keep risk 1% per engine slice; do not raise MAX_LEVERAGE (3) or the 2%/5x limits in src/config.ts. Run `/e2e-code-review` (security reviewer) on everything since the last review before switching.

## Go-live criteria (proposed to the user, not yet agreed)
- Paper: at least 60 days and at least 30 closed trades in total; no engine beyond its backtest max drawdown; portfolio PF > 1.1; no unexplained `CHECK:` deviations; zero positions without a stop.
- Testnet: full order lifecycle verified per engine (entry, stop placed, stop moved, exit, restart reconciliation, failed-stop fallback); stop API mode recorded.
- User confirms capital and accepts that a 15-20% drawdown of the account (≈300-400 EUR on 2,000) is within normal backtest behaviour.

## Do not
- Do not tune parameters on 2020-2026 data or re-run "best of" searches to replace the live set during the paper period (selection bias; paper is the only clean test).
- Do not rename the compose services (Hostinger leaves orphan containers) and do not `vps_docker_delete` (deletes the database volume).
- Do not send `environment` from memory or with missing keys (it replaces everything; always start from `vps_docker_get`).
- Do not commit secrets, `.env`, `data/`, or edit `.claude/` by hand.
- Do not add gates beyond the 8-gate cap in src/risk/gates.ts; no symbol/side special cases.

## Suggested skills for the next agent
- `/e2e-code-review` before merging anything under src/engine, src/exchange or src/risk (security reviewer mandatory); `/delegate` for larger builds (dashboard, report); `/context-handoff` at ~75% context.

## Open questions for user
- Telegram bot token and chat id (user said they will send them soon; via hPanel env).
- Binance testnet keys, one sub-account per engine (A, GC, TS) (user said soon; via hPanel env).
- Real USDT amount at funding time (paper slices assume 2,000 EUR ≈ 2,300 USDT → 1150/575/575).
- Agree the go-live criteria above.

## Probes
- What is running on the VPS? (Three BTC/ETH paper engines: A trendlv+timestop 4h 1150 USDT, GC gcross1h 575 USDT, TS tsmom4h 575 USDT; services engine/engine-st/engine-gls; databases trader_a/gc/ts; APIs 8081-8083.)
- Backtest of the chosen portfolio? (0.5 A + 0.25 GC + 0.25 TS on BTC/ETH 2020-01 → 2026-11: CAGR 20.3%, Sharpe 1.18, max DD 15.2%, every year positive; from 2025 CAGR 19.7%.)
- Best per timeframe on BTC/ETH? (15m none; 1h golden cross; 4h A-LV+timestop (best) and tsmom; 1d G-LS but too much risk per leg.)
- How is the 2% rule applied to G-LS? (maxLegRisk caps each leg's catastrophic-stop loss at 2%; uncapped weight strategies refuse to start outside paper; G-LS is not in the BTC/ETH plan.)
- Where are the deploy secrets? (On the server: `vps_docker_get` returns them in `environment`; never in the repo or chat.)
- Why are TP1/TP2 and stepped stops not used? (Given-back profit is −37R vs +364R from big winners; every early-profit exit lowered OOS PF, rounds 4-7.)
- Can parameters be tuned now? (No, frozen until the paper post-mortems.)

## Daily review 2026-11-29 08:44 UTC
- All 9 services healthy, Up 8h since the b13c6b9 deploy (no restarts). Kill switch off on all three. No action running.
- A: 3 closed trades, equity 5038.59 (+0.77%), DD 1.6%, no open position. GC/TS: 0 trades, 575.00 each. Portfolio 6188.59 (+0.63%).
- A triggers now close: BTC short below 58535 (-1.4%), ETH short below 1626 (-1.3%); the 20-bar lows rose to 58750 / 1632.88 as older lows rolled out.
- Liquidations collector fine (forceOrder 140/125 per hour-window, stored 265). 24h: BTC longs 26.0M / shorts 3.6M, ETH 8.9M / 2.5M.
- Issue: BALANCE_ERROR "fetch failed" 03:14 (second in 2 days). Cause: network-level fetch error to the Binance demo; GETs retry only on 429/5xx, not on network errors. Impact none: reconcile still runs in the same tick, and onCandle is keyed on lastProcessed, so a skipped tick is processed one minute later. No fix needed; revisit if it starts to cluster near candle closes.
- Research (no engine change): rounds 36-37 TimesFM all FAIL (see PROGRESS.md).

## Daily review 2026-11-30 08:44 UTC — NOT RUN (Hostinger connector refused, owner must sign in again)
- Could not read containers, logs or the report. fapi.binance.com now answers 451 (restricted location) from this container; data.binance.vision still works.
- From the public 4h archives up to 29.11 20:00: BTC low 58200 (08:00 bar) and ETH low 1601.72 pierced A's triggers (58535 / 1626) intrabar, but every 4h close stayed above them (lowest closes 59071.6 / 1637.41). A decides on closes, so no A entry was expected through 29.11. GC/TS long conditions far away. Live state unverified.
- Update 09:54 UTC after the owner re-signed in: report run. All 9 services were Up 34h healthy, kill switch off x3, no trades in 24h, equity unchanged (A 5038.59, GC/TS 575.00). A triggers moved away as the 20-bar lows fell to the 29.11 wicks: BTC short below 57947 (-2.9%), ETH below 1593 (-4.2%). GC gap -1.25% / -1.84%, TS momentum -0.33. Liquidations 24h flipped: BTC shorts 39.4M vs longs 15.7M (squeeze up on 29.11).
- Fix: 4 "fetch failed" errors in 3 days (BALANCE_ERROR x3, SYMBOL_ERROR x1). GETs now retry up to 2x on network-level failures (500/1000 ms); POST/DELETE and timeouts unchanged. Test added; security review: no findings. Commit 6b3a6b5, CI green.
- Deploy 2026-11-30 10:06 UTC: IMAGE_TAG b13c6b9 -> 6b3a6b541fb7955f61659cc1de78872cb8cf68f7 (environment otherwise unchanged). All 9 services healthy 3 min later, engines ticking (testnet/paper), collector connected, report identical.

## Execution-safety release 2026-11-30 (external review follow-up)
- Commits 0880b2c, 1fadc3b, c87910b (main = c87910b, CI image+test green). Deploy 10:30 UTC: IMAGE_TAG 6b3a6b5 -> c87910b4d216e1b51a9fe783b3318e8043f67a0b, env unchanged except the new DASHBOARD_PASSWORD (32-char random, stored only in the Hostinger project environment; never in the repo, chat reports or logs).
- Pre-deploy: no open positions in A/GC/TS, kill switch off x3, no pending entry, no errors since the 10:06 deploy; next runs GC 11:00, A 12:00. Post-deploy (10:33): all 9 services healthy on c87910b, engines ticking, dashboard started without the "open without login" warning, collector connected. External HTTPS check of the dashboard not possible from this container (proxy refuses the host): owner to confirm the browser asks for a login.
- Rollback: vps_docker_get -> vps_docker_create with the same content and environment, IMAGE_TAG=6b3a6b541fb7955f61659cc1de78872cb8cf68f7, and DASHBOARD_PASSWORD may stay (the old image ignores nothing; it simply uses it). Code: git revert c87910b 1fadc3b 0880b2c.
- Gate count is now 8 of 8 (EXECUTION_UNSAFE added). A new gate now requires removing one.

## Remaining-risk release 2026-11-30 10:46 UTC
- Commits 6285164, 43f7f81, 9e5ef65, f0701d2 (main = f0701d2, CI green). IMAGE_TAG c87910b -> f0701d283607b6c193bc30ba18437be8a59b816c, environment unchanged.
- #5 tick health: heartbeat/HEALTHCHECK_URL only for healthy ticks; Telegram after 5 bad ticks and on recovery. B04: market closes book entry+exit commissions. B01: paper funding per settlement (wallet only). Client ids now t<BOT_NAME>- (tA-, tGC-, tTS-); legacy te- stops are removed on flat symbols and adopted for own positions. Fill.reused: only reused/ambiguous fills are re-checked. Weight strategies refused outside paper.
- Post-deploy 10:50: all 9 services healthy on f0701d2, engines logging healthy ticks, no positions open (A/GC/TS), report unchanged.
- Rollback: same procedure with IMAGE_TAG=c87910b4d216e1b51a9fe783b3318e8043f67a0b (or 6b3a6b5 for the state before both releases).
- Still open (owner decision): gate count 8/8.

## Phase 4-6 release (second external review) 2026-11-30 11:06 UTC
- Commits 77a9621, c1fb0e0, 21fc316 (main = 21fc316, CI green). IMAGE_TAG f0701d2 -> 21fc3165e8019b32c9178a7779b4fc6effa6fa54, env unchanged.
- Verified against f0701d2 before fixing: F01-F05 valid; F06 fees already fixed, funding missing; 60 s gap remained only for reused fills; halt in memory only.
- Fixes: close-before-insert (F01); every engine DB call bounded 5 s + non-blocking events + bounded engine pool (F02); exchange-first reconcile, protection of positions verified earlier in the process when PostgreSQL is down, unverified positions never touched (F03); same-tick exposure check after entry (F04); PRESENT/ABSENT/UNKNOWN stop lookups (F05); provisional S0 stop for unseen reused fills; TickResult status + liveness file /tmp/engine-alive vs readiness /tmp/engine-heartbeat; net PnL = gross - fees + funding (Binance income FUNDING_FEE, 7-day windows); paper funding at settlement mark with income log; EXECUTION_UNSAFE outside the strategy-gate cap (CLAUDE.md).
- Restart with an unstored halt: exposure re-derived from the exchange on the first tick (tested); halt itself is not durable when PostgreSQL is down.
- Pre-deploy: no positions (A/GC/TS), kill switch off, GC 11:00 no signal; deployed 11:06; post-deploy all 9 healthy, engines log status=healthy.
- Rollback: IMAGE_TAG=f0701d283607b6c193bc30ba18437be8a59b816c (previous), same procedure.
- Next: backtest/paper/live parity (not started), dashboard external login check (owner).

## Parity release 2026-11-30 11:36 UTC
- main = 4974c05 (CI green). IMAGE_TAG 21fc316 -> 4974c05b85096342d6e34d237fc1d6f1c589e3fb, env unchanged. No positions open before; all 9 services healthy 3 min after.
- Live entry now matches the backtest: strategy stop kept, size at expected fill (close +/- SLIPPAGE, CLI passes cfg.SLIPPAGE), fill beyond stop closed (FILLED_THROUGH_STOP), risk above 1.25x plan reduced (RISK_ABOVE_PLAN) with the stop resized first.
- Rollback: IMAGE_TAG=21fc3165e8019b32c9178a7779b4fc6effa6fa54.

## P3 tracker release 2026-11-30 23:11 UTC
- main = 57b458f (CI green). IMAGE_TAG 4974c05 -> 57b458f8f22f4548b43154c941e891403d9fd7cd, env unchanged. No positions before; all services up, engines status=healthy after.
- Report now ends with "P3 fonlama sıralaması ileri takip": both versions, live API data (12 settlements with API markPrice, 0 fallback, no missing bars at 23:12). Week of 2026-11-30 labelled GEÇMİŞ SİMÜLASYON; first basket AVAX/ADA/BNB long, ETH/LINK/BTC short.
- 2026-12-07: first report after 00:00 UTC stores bot_state 'p3Forward' in DB `trader` (line "kaydedildi"); later reports must print "doğrulandı". Check this in the 12-07 daily report.
- Research: research/lib is the reproducible code (README); round 42 rerun + corrections in PROGRESS.md.
- Rollback: IMAGE_TAG=4974c05b85096342d6e34d237fc1d6f1c589e3fb.

## Daily report 2026-12-01 08:45 UTC
- TAMAM. All services up 10 h on 57b458f, engines 0 warn/error lines, no positions, kill switch off. A +0.77% (3 trades), GC/TS flat (no signal). Portfolio 6188.59 (+0.63%).
- Last 24 h: A BALANCE_ERROR 11-30 13:56 (testnet /fapi/v2/account timeout 10 s) and SYMBOL_ERROR 11-30 09:25 (fetch failed): single transient testnet failures, next ticks healthy; no action.
- P3 (simulation week 11-30): +0.50% net, 24 settlements all with API markPrice, no gaps. Forward start check scheduled 12-07 09:15 UTC.

## Decision-coverage release 2026-12-01 21:36 UTC
- main = f279a80 (CI green; f0b37c2 deployed 21:29 first). IMAGE_TAG 57b458f -> f279a809bdc641b682da250d1cef67d652b558f2, env unchanged. No positions before; all services healthy after.
- Report: "decision log <SYM>: n/n closed candles evaluated (+k while in a position)". 21:36: A BTC 71/71 (+3), ETH 69/69 (+5), GC 296/296 x2, TS 74/74 x2, none missing. Any "MISSING" line in a daily report = an engine skipped a candle: investigate.
- Rollback: IMAGE_TAG=57b458f8f22f4548b43154c941e891403d9fd7cd.
- 2026-12-01 21:44 UTC: IMAGE_TAG -> b1c6e85ba3f2fc3283710f26b55a39c899e8abab (report wording only). MISSING lines now list error events in the gap window; summed equity labelled "testnet and paper mixed". All services healthy, no positions. Rollback: f279a809bdc641b682da250d1cef67d652b558f2.
- 2026-12-01 21:50 UTC: IMAGE_TAG -> 1d2be45151bb802528666b7e4466332d6744a929; compose report service gains REPORT_MODE_A/GC/TS (= MODE / GC_MODE / TS_MODE). Headers now read "A (testnet)", "GC (paper)", "TS (paper)". Verified in the 21:51 report; all services healthy, no positions. Rollback: b1c6e85ba3f2fc3283710f26b55a39c899e8abab with the previous compose (without the three REPORT_MODE lines; harmless to keep).
- 2026-12-01 22:10 UTC: IMAGE_TAG -> 31321bab1cce462fb4b36a08c51fc684728cdb93 (9430ac2 deployed 22:06 first). Compose report service adds REPORT_STRATEGY_A/GC/TS + REPORT_SYMBOLS. Engine writes gate IN_POSITION rows (fire-and-forget) for candles skipped while a position is open. Report: fixed-calendar decision coverage since max(engine start, 2026-11-19 13:39 UTC); 22:11 run: A 71/71 (+3 inferred) and 69/69 (+5 inferred), GC 297/297 x2, TS 74/74 x2, none missing; sum label "paper and testnet mixed". All services healthy, no positions. Rollback: 1d2be45151bb802528666b7e4466332d6744a929 (the extra env lines are harmless).
- 2026-12-01 22:17 UTC: IMAGE_TAG -> 6ede9e82e7fc0e140ebd5dce1ca474020bd308e4. Migrate applied the IN_POSITION de-duplication + partial unique index on all 5 databases ("schema applied" x5, no error). 22:18 report: A 71/71 (+3 inferred) / 69/69 (+5 inferred), GC 297/297 x2, TS 74/74 x2, none missing. Positions-table inference now only before 2026-12-01 22:08 UTC. All services healthy, no positions. Rollback: 31321bab1cce462fb4b36a08c51fc684728cdb93 (the index is harmless for it).
- 2026-12-01 22:38 UTC: IMAGE_TAG -> 78a19c79b20a1a45d7658f9ce42431cb795e99e4 (external review f37a80f, P1 #1-#3: EXIT/REDUCE obligations in bot_state `obligation:<symbol>`, phase-ordered backtest, close-stamped equity). No positions before; all services healthy after, engines status=healthy, report: none missing. If a daily report shows "exit (...) pending" or "risk ... above planned": an obligation is open (entries blocked until done). Rollback: 6ede9e82e7fc0e140ebd5dce1ca474020bd308e4. Open: review P2 items (paper stop timing/mark price, closed-candle snapshot, paper wallet atomicity, single PnL path, DB-outage backstop, funding policy, P3 frozen weekly decisions + availability time, research capital model) and P3-level items.
- 2026-12-01 22:51 UTC: IMAGE_TAG -> 13fb713d13e33c0b5d78ca01f996db841d297b49 (review of 78a19c7 + security review of 6238360). Migrate added positions.planned_risk on all 5 databases ("schema applied" x5, no error). Engines healthy; 22:52 report: no positions, kill switch off, decision log none missing. Reduction target now on the position row (survives failed writes/restarts); a new candle's decision first, deferral bounded to 5 min; per-size client ids for reductions/resized stops. Rollback: 78a19c79b20a1a45d7658f9ce42431cb795e99e4 (the extra column is harmless for it). Next: P2 #1 closed-candle snapshot + #2 paper stop timing / mark price.

## Daily report 2026-12-02 08:46 UTC
- TAMAM. Image 13fb713 since 12-01 22:51; engines ~300 ticks each since the last log rotation, 0 non-healthy; no positions, kill switch off; decision log none missing (A 74/74 + 72/72, GC 307/307 x2, TS 77/77 x2). A +0.77% (3 trades), GC/TS flat. No new error events in the last 24 h. Liquidations collector: forceOrder flowing (534 stored per ~5 min window stats). P3 simulation week +1.23%.
- 2026-12-02 09:07 UTC: IMAGE_TAG -> 518d8343e480c60cba3be45c34a6d5de3376b317 (closed candles: exchange time read before klines; paper stops on mark-price klines with validity windows kept after cancel, mark gaps recorded never filled, timestamped instant trigger, reduce-only contract-price fallback). No positions before; all services healthy after, engines status=healthy, 09:07 report none missing. Paper state gains optional fields (ambiguous, markFallbacks = mark gaps, cancelledStops). Rollback: 13fb713d13e33c0b5d78ca01f996db841d297b49.
- 2026-12-02 09:30 UTC: IMAGE_TAG -> 17bf3438a1dff7168ed55f638bb5bd6a2c3680bd (paper account persisted atomically per call). Healthy, no positions. Rollback: 518d8343e480c60cba3be45c34a6d5de3376b317.
- 2026-12-02 09:42 UTC: IMAGE_TAG -> 5f1ed3825b19a42eb2aceb669435d2282d05f328 (owner review of 17bf343: versioned compare-and-set writes of bot_state `paperState` via casState, no save while a paper call runs, empty-store recovery; e2e restart test after a partial close). Existing paperState rows have no `version` (= 0): the first write sets version 1. No positions before; 09:45 all services healthy, engines status=healthy, migrate ok, report none missing. Rollback: 17bf3438a1dff7168ed55f638bb5bd6a2c3680bd (it ignores the version field). Next: item 2, one PnL computation from persisted fills; real-money mode stays off.
- 2026-12-02 10:09 UTC: IMAGE_TAG -> 9d53654d6fc90ec295be23da645465d82ad6ee2f (item 2: one PnL computation from persisted fills, src/engine/pnl.ts; pending-PnL sweep; paper reads refuse stale snapshots). New event kinds: PNL_PENDING (row closed, PnL not yet computable), PNL_BOOKED (booked later). A closed row with realized PnL empty for more than a few ticks = check its fills. No positions before; 10:12 all services healthy on the new image, migrate/report/repair exited 0. Rollback: 5f1ed3825b19a42eb2aceb669435d2282d05f328.
- 2026-12-02 11:07 UTC: IMAGE_TAG -> 7aad4e5d90c3ce542f9ac29cd3b43b2927ec774f (owner review 9d53654: fills attributed to positions by client id, entry_quantity verified, ambiguous = pending; report/dashboard show pending PnL separately). Migrate adds positions.entry_quantity. New event PNL_AMBIGUOUS. No positions before; 11:10 healthy: migrate "schema applied" x5, engines status=healthy, report: no positions, no pending PnL, none missing. Rollback: 9d53654d6fc90ec295be23da645465d82ad6ee2f (the extra column is harmless).
- 2026-12-02 21:46 UTC: IMAGE_TAG -> 3c08e2816810308d56e91b15d250b4493817c4cb (owner review 7aad4e5: legacy entry quantity from the exchange entry order; next-position bound only replaced by that position's own id; algo stop actualOrderId mapping; security review fixes). No positions before. 21:49 healthy: migrate "schema applied" x5, engines status=healthy, report: no positions, no pending PnL, none missing. Rollback: 7aad4e5d90c3ce542f9ac29cd3b43b2927ec774f.
- 2026-12-02 22:13 UTC: IMAGE_TAG -> 4c4cf5d (validation round); 22:20 UTC -> e1aea50cd54c695257b8fad6f3ffb34991d7f429 (MarketDataSplit forwards getOrder/describeStop). No positions. 22:22 healthy; PNL_AUDIT on A: 3 rows recomputed from Binance fills = wallet change exactly; 2 old booked rows off by -0.914 and -0.109 (owner to decide on correction). Rollback: 3c08e2816810308d56e91b15d250b4493817c4cb.
- 2026-12-02 22:31 UTC: IMAGE_TAG -> a989d87b0668757442c28f5c3c0b0401d00cafca (audited PnL corrections, table pnl_corrections). No positions before. 22:32 corrections written for 4ddd4386 (-0.9139) and 2fef8ffd (-0.1091); redeployed same tag 22:37 to re-run the report: PNL_CORRECTED 2 (idempotent), PNL_AUDIT diff 0 x3, "accounting ... matches", two "PnL correction" lines, all services healthy. Rollback: e1aea50cd54c695257b8fad6f3ffb34991d7f429 (ignores the table; stats would show booked values again). NEXT: at A's first new stop close compare PNL_FILLS evidence (algoId, actualOrderId, clientAlgoId, fills, commission, fundingRows) with the Binance algo record; only then final PnL approval.
- 2026-12-02 22:52 UTC: IMAGE_TAG -> 0496ae9506854ff6c8c208c9fd55e6a62a29a2cf (wallet reconciliation WALLET_RECON, correction hashes, trade evidence in the report). Migrate added pnl_corrections.source_hash/record_hash and backfilled the 2 approved rows (report: both valid). No positions before; all services healthy. Rollback: a989d87b0668757442c28f5c3c0b0401d00cafca (ignores the new columns). New events: WALLET_RECON (warn = unexplained wallet movement or not comparable), WALLET_RECON_FAILED/SKIPPED, PNL_CORRECTION_STALE (a correction's booked row or record changed: owner decides). Daily report: look for "wallet reconciliation ... residual" and, after A's next close, the "trade ... chain verified" / "CHECK:" lines with the raw fills and funding.
- 2026-12-02 ~23:50 UTC: owner: NO DEPLOY until the owner decides. Branch claude/handoff-continuation-4dg4ec is ahead of main with ac644e0 + follow-up (strict chain before booking, row-by-row ledger match, correction lifecycle). Live stays 0496ae9. To deploy after approval: push the branch to main, wait for CI, vps_docker_create with IMAGE_TAG = that commit (rollback 0496ae9506854ff6c8c208c9fd55e6a62a29a2cf).
- 2026-12-03 (owner, still NO DEPLOY; live stays 0496ae9, real money off): (1) Binance tradeId verification: not possible without touching live: there is no read-only exec on the VPS (Hostinger API has no docker exec), container logs carry no income tradeIds, developers.binance.com is not reachable from the session. The branch's report verifies it from data ALREADY stored: the 0496ae9 WALLET_RECON event keeps the 12 income rows with tradeId, PNL_AUDIT/PNL_FILLS keep the fills with userTrades id (559339549, 559339554, 559611649, 559842879, 353656160, 354056981). First report after an approved deploy prints "ledger vs booked fills: n/6 fills matched by trade id"; if the ids were different it says NOT MATCHED (never a false match). (2) BNB commission per asset: TradeFill.commissionAmount (native), positionPnl.feesOther {BNB: x} outside the USDT net (USDT net final when the BNB amount is known; pending only if it is missing or also counted in USDT); evidence checks per-asset totals; Binance getBalance returns per-asset wallets (USDT wallet = USDT asset balance); WALLET_RECON reconciles each other asset in its own units between daily snapshots (bot_state walletAssets); the first day with BNB says "no starting balance" (NOT MATCHED) until the next day.
- 2026-12-03 security review ab11979 fixed: the per-asset start snapshot moves on only after a clean interval and after the event is written (an unexplained BNB movement stays visible every day until explained; this also heals a row that fell between two snapshot times); BNB held -> the cumulative USDT residual is flagged "not conclusive" (first snapshot = equity may include BNB value; owner decides a new USDT anchor if BNB is ever used); a per-asset list without USDT means USDT 0, never the all-asset total.
- 2026-12-03 re-review f29bcbb fixed: no permanent NOT MATCHED while BNB is held. The USDT start is the first equity snapshot only while provably USDT-only (bot_state walletUsdtStart recorded once at the first recon with per-asset balances: no other asset held then and no other-asset income before it); otherwise the recorded USDT-asset balance is the start. Event field usdtStart says which. Per-asset history before the first snapshot cannot be checked (shown by the interval start in the report line).
- 2026-12-03 re-review f7bbdd9 fixed: walletUsdtStart is recorded only while no position is open (no trade straddles the start; no funding/commission in the clock-vs-balance gap). Remaining known limit: a manual transfer landing in the few ms between the clock read and the balance read at that one moment would show as a permanent residual (visible, never a false match).
- 2026-12-03 final review 907385f: also not recorded if a position closed in the same tick (closed since balance read - 60 s). No false-MATCH path found in any round. Known, visible limits: an account that is never flat at a daily recon keeps the equity start (USDT NOT MATCHED while BNB is held); a manual transfer in the ms gap at that one moment. Branch tested: 559 passed, 3 expected fail, typecheck clean. NOT deployed; owner decides.

## Daily report 2026-12-03 08:46 UTC
- DİKKAT-free (TAMAM). All services healthy on 0496ae9 (up 10 h), no VPS action running, kill switch off, decision logs none missing.
- A (testnet) opened two shorts at 08:00 on the 04:00 candle: BTCUSDT 0.0201 @ 56094.1 stop 58499.5 (risk ~48 USDT ~1%), ETHUSDT 0.641 @ 1576.24 stop 1651.42 (~48 USDT ~1%). BTC fell ~5.5% / ETH ~5.2% in that candle (24 h long liquidations BTC 97.7M, ETH 85.7M). Demo again returned avgPrice 0 on the market fills ("market order filled without a price"): handled by the fill fallback (entries carry real prices, stops placed). These are the first new A closes since the evidence chain: when they close, compare PNL_FILLS (algoId, actualOrderId, clientAlgoId, fills, commission, funding) with Binance.
- A equity 5039.32 (+0.79%), 3 closed trades, PF 2.68; GC/TS flat (no golden cross; momentum -1.00). Liquidations collector flowing. No errors in the last 24 h.
- 2026-12-03 OWNER DECISION after the daily report: no deploy; 0496ae9 keeps running; do not touch A's open BTC/ETH shorts or their stops; BNB/tradeId work stays on the branch; wait for the closing evidence. GC/TS are not to be changed because they do not trade. Note: BTC and ETH risks are correlated (same move): total planned risk ~96 USDT = ~1.9% of 5039, treat as one market risk. Next report must show: open positions, realized PnL vs Binance, commission per asset, full stop chain, reconciliation MATCH, PnL final or pending with a reason.
- What 0496ae9 can prove at the close (vs the branch): its report prints the trade evidence (algo stop record, actualOrderId, exit fills with client/trade ids, commission + asset, funding rows, net) with its older chain check, and the daily WALLET_RECON (residual, trade net vs booked). NOT on 0496ae9: row-by-row ledger match by tradeId, strict chain before booking, per-asset BNB accounting (a BNB fee keeps the trade pending there). The raw rows are stored, so the branch's checks can be run over the same data later.
- 2026-12-03 ~10:00 OWNER FINAL: no deploy, no merge to main, 0496ae9 keeps running, no intervention on open positions, keep the raw Binance records of the first new close, validate the branch separately against that real data; focus on proving correctness, no new features. Reports: label 0496ae9's result "CHAIN VERIFIED (0496ae9 check)" or "CHECK" (never as the branch's strict check); A's BTC+ETH shown as one correlated risk group (~48 + ~48 = ~96 USDT ~1.9%); old-vs-branch table at the close (algo stop, exit fill, tradeId row match, BNB, PnL gate, deleted-correction protection). The daily scheduled task's stored prompt was updated with this hold (it used to allow merge + deploy for fixes).

## First new A close 2026-12-03 16:00 UTC (ETHUSDT short c6df704e) — raw evidence (0496ae9 report 16:13)
- Exit reason TRAIL_STOP_CROSSED (event TRAIL_THROUGH_PRICE: the recomputed trail at the 16:00 candle was already crossed, engine closed at market). NOT an exchange stop trigger: the algo stop was never triggered (actualOrderId none); the algo-stop -> actualOrderId link is therefore still untested (BTC short still open, stop 55584.9 below entry 56094.1).
- trade c6df704e ETHUSDT SHORT (TRAIL_STOP_CROSSED): entry qty 0.641 [row] | realized -19.80049 - fees 0.81621606 + funding -0.08656655 = net -20.70327261 | pnl-fills-v2
- stop: algoId 1000000312938719 clientAlgoId tA-ETHUSDT-mx79la80-Smx79la80 status NEW actualOrderId none (not triggered)
- fill 2026-12-03T08:00:10.999Z tradeId 358680564 orderId 16886821308 clientId tA-ETHUSDT-mx710n40-E SELL 0.641 @ 1576.24 realized 0 commission 0.40414793 USDT
- fill 2026-12-03T16:00:24.311Z tradeId 358827807 orderId 16887065878 clientId tA-ETHUSDT-mx79la80-Xmx7qr2v1 BUY 0.641 @ 1607.13 realized -19.80049 commission 0.41206813 USDT
- funding 2026-12-03T16:00:00Z tranId 1809012595871009800 -0.08656655
- 0496ae9: "chain verified: entry/exit order ids -> fills -> position, quantities, commissions and funding add up to the net" = CHAIN VERIFIED (0496ae9 check).
- Branch offline check (same data through the branch's evidenceChecks, requireTradeIds): 0 issues. realized = (1576.24 - 1607.13) x 0.641 = -19.80049 exactly; net = realized - fees + funding exactly. Commission USDT only (no BNB).
- Pending: wallet reconciliation with this trade (next daily WALLET_RECON ~22:53 UTC; the row-by-row tradeId match exists only on the branch). Stop status "NEW" in the evidence was read right after the cancel; the next ticks cancel any of our stops on a flat symbol every minute and no CANCEL_STOP_FAILED event exists.
- 16:00 tick "degraded" once (market fill without a price fallback); next tick healthy.

## Daily report 2026-12-04 08:44 UTC
- TAMAM. All dailybot services healthy on 0496ae9 (up 34 h), no VPS action running except the report start, kill switch off on all engines, decision logs none missing, no warn/error lines in the engine A log since 03:47.
- A (testnet): equity 5125.46 (+2.51%), 4 closed trades, PF 1.41. Open: BTCUSDT SHORT 0.0201 @ 56094.1, stop 55584.9 (below entry: locks ~+10.2 USDT). Unrealized ~+107.9 (equity minus reconciled wallet), BTC ~50.7k (estimate). Correlated BTC+ETH group = BTC only: risk at stop 0 (gain locked), giveback to stop ~97.7 USDT = ~1.9% of equity, notional ~1020 USDT (~20%). Stop not moved since 12-03: chandelier = lowest low + 3 ATR, no new low, consistent.
- ETH close c6df704e now in WALLET_RECON (exchange income to 2026-12-03 22:53, 18 rows): wallet 5000 -> 5017.54 = realized 21.82 (41.62 - 19.80) + funding 0.03 - fees 4.31, residual 0.00. Booked 17.89 vs exchange 17.54: the 0.35 is the open BTC short (entry fee ~0.45, funding ~+0.11). Pending item "ETH in wallet reconciliation" closed.
- Stop line "status NEW" for ETH: recorded in PNL_FILLS before the cancel (see 2026-12-03 entry); no CANCEL_STOP_FAILED event. Still untested: algo stop -> actualOrderId (at the BTC close).
- New transient errors since yesterday: A SYMBOL_ERROR BTC klines timeout 12-03 09:00, GC SYMBOL_ERROR ETH klines timeout 12-03 12:15 (demo/public endpoint timeouts; next ticks fine, no missed decision). No action.
- No entries: A ETH ATR 3.35% > 3.00% (blocked), BTC in position; GC gap -5.79% / -2.81%; TS momentum -1.00 / -0.78. Backup: Gate 1 (bucket + env) still waiting for the owner.

- 2026-12-04 OWNER REVIEW of this report: ETH wallet reconciliation closed. Do not trigger or move the BTC stop to test it; wait for the natural close for the algo stop -> actualOrderId chain and the post-close reconciliation. No gate loosening. Backup: next step is the bucket + hPanel preparation (owner). ETH "NEW" stop: engine evidence is indirect (every flat tick GETs /fapi/v1/openAlgoOrders?symbol=ETHUSDT and cancels any tA- order; a failed cancel logs CANCEL_STOP_FAILED, none in 7 days). Direct proof = an open-orders read on Binance; owner can check the demo UI (Open orders -> conditional, ETHUSDT); no read-only CLI is deployed for it. "Giveback ~98" mixes equity at 08:43 with the wallet at 12-03 22:53 (funding since then, tenths of a USDT); re-read both from the same report at the next check.

- 2026-12-04 OWNER CONFIRMED in the Binance demo UI: no open ETHUSDT order (conditional included). The ETH "NEW" stop record is closed: the stop was cancelled after the close. Still open: BTC algo stop -> actualOrderId at the natural close, then post-close reconciliation.

## P0 DB backup (2026-12-03, branch only, NOT deployed)
- Owner approved branch work ("Evet, branch'te başla") and external storage. No deploy, no merge, no project creation without approval.
- Code: src/backup/{crypto,s3,run,restore}.ts, src/cli/backup.ts.
  - New `backup` service in docker-compose.vps.yml: stripped size 8123/8192. Other services resolve identically (`docker compose config` diff).
  - Dockerfile adds postgresql16-client.
  - docker-compose.restore-test.yml is the isolated restore project.
  - Details, RPO/RTO and the Change Impact Report are in docs/BACKUP.md.
- Verified locally:
  - 12 backup tests and the full suite (571) pass with Postgres 16;
  - CLI --once / --health / --restore work end to end against a fake S3;
  - restore into the live server is refused.
- Security review: 7 minor findings, all fixed.
- NOT verified:
  - the image build (no Docker daemon, Alpine index blocked);
  - a real provider upload;
  - the VPS restore test.
  - The exit criterion "restore test passed" is therefore still OPEN.
- Owner to do (values never in chat):
  - bucket with versioning or object lock plus a lifecycle rule (35 d);
  - a read+write key without delete;
  - `openssl rand -base64 32` stored off-VPS;
  - hPanel env BACKUP_S3_URL and BACKUP_KEY.
- Then, each step with approval: deploy, then create the restore-test project, then read `RESTORE TEST PASSED`, then record the RTO.
- 2026-12-03 owner review follow-up (same branch, still not deployed):
  - Restore checks added: schema/FK/index equality; critical-table content digests; valid indexes and constraints; sequences ahead of their keys; app smoke (today's schema.sql + PgRepo reads in a rolled-back tx).
  - Per-DB startedAt/snapshotAt/finishedAt and snapshotSpreadMs. Documented: no cross-DB atomic snapshot.
  - Objects are write-once with no latest.json, so the bucket can use object lock; restore lists stamps. The lifecycle policy is stated exactly.
  - CI job `image-check` on claude/** builds the Dockerfile (no push) and runs backup + isolated restore inside the image.
  - Owner order: bucket/keys (owner) -> image check -> review -> deploy approval -> first backup -> restore-test project approval -> restore test + RTO. Each step is a separate approval.
- 2026-12-03 22:05 UTC CI on 57b15b2: test success (574 passed); image-check success.
  - Image build OK: postgresql16-client 16.16-r0 installed; pg_dump and pg_restore are 16.16.
  - Inside the image (read-only root, /data volume): migrate, then BACKUP OK (3 DBs, snapshotSpreadMs 386), then RESTORE TEST PASSED (rtoSeconds 1, all checks), and a restore into the live server is refused.
  - Image not pushed, nothing deployed.
  - Fixes on the way: a pg_restore newer than the target is refused up front; the CI test job is pinned to ubuntu-24.04 for the pg 16 client.
- 2026-12-03 review fixes 1–4 + doc 6 (owner approved code/test/CI only; no merge, no push to the registry, no deploy):
  1. Content digest: per-row md5, two 64-bit halves summed. Order-independent, plain aggregate.
     - Backend private memory: 1.0/1.3 MB on 75/150 MB of row text; the old string_agg used 146/290 MB.
     - It gives the same equal/different verdict as the old method on 10 cases (test/backupDigest.test.ts).
  2. Retention table: without object lock, non-current versions are kept 35 days; 1 day only with a lock.
  3. backup_runs table (schema.sql, idempotent) holds every run.
     - The daily report section "database backup" shows a CHECK for a failed run, a stale backup (>26 h) or no run, and a WARNING for a spread >60 s.
  4. Invalid or missing BACKUP_KEY / BACKUP_S3_URL / BACKUP_AT is a controlled state: no restart loop, fixed reasons, recorded.
  6. Scope doc: postgres db, roles/globals, --no-owner, roles on a new server; the manual-migrate behaviour is documented (finding 9).
  - Security review of the fixes: 5 minor findings, all fixed: BACKUP_AT validated; status-write timeouts; report reads the last run and the last success separately; stored errors redacted; digest claim reworded.
  - Local: 588 tests pass. CLI end to end with a second, empty cluster: BACKUP OK, then RESTORE TEST PASSED, and the backup_runs row is written.
- 2026-12-03 22:33 UTC CI on 91ad9bb: test success (588 passed; the memory test is skipped in CI because the db backend's /proc is not readable, so it was measured locally); image-check success (pg 16.16; BACKUP OK; RESTORE TEST PASSED inside the image; a restore into the live server is refused). Nothing pushed to the registry, nothing deployed.
- 2026-12-03 final pass (owner request A/B/C):
  - A: digest edge-case tests added: NULL vs '' vs 'NULL'; commas, quotes and newlines inside values; 1/2/3 duplicate rows; empty table 0:0:0; signed bit(64) cast and exact numeric sum.
  - B: tests added: unreachable DB gives BACKUP FAILED plus "backup status not recorded" (no password in the output, bounded time); recordRun bounded by its timeouts; last success kept behind 11 failed retries.
  - C: final security review of the whole feature found no blocker or major.
    - Info 3/4 applied: the logged failure is also redacted, and whitespace is collapsed.
    - Info 1 (docker actions pinned by tag, same as the existing image job) and info 2 (= finding 7, later hardening) were left as they are.
  - Local: 591 tests pass. The memory test runs locally only (it needs the db backend's /proc); re-run it after any change to the digest: `TEST_DATABASE_URL=... npx vitest run test/backupDigest.test.ts`.

### Final security review of the backup feature (2026-12-03, on 1304e38 minus the info 3/4 fix)
Verdict: no blocker, no major. Reviewer read the source only.
- Last five fixes confirmed:
  - BACKUP_AT validated as a controlled state with fixed reasons;
  - recordRun bounded by connect/query/statement timeouts, and a failed write never turns a failure into success;
  - the latest run and the latest success are read separately;
  - redact() on stored errors;
  - the digest is documented as accidental-difference detection only.
- Whole feature:
  - no secret (BACKUP_KEY, the S3 secret, the DB password) in logs, backup_runs, the report, argv or stack traces;
  - no false-success path (dump, decrypt round trip, upload, HEAD size and the signed manifest written last all gate success);
  - restore into the live DB refused by host `db`, by the DATABASE_URL host:port and by the empty-server check;
  - schema.sql idempotent; backup_runs standalone, read by nothing in the engine;
  - compose: trading services unchanged;
  - CI: contents read only, image-check push:false with no secrets, the publishing job still main-only;
  - digest edge cases (NULL vs '', boundaries, duplicates, signed cast + numeric sum) handled.
- Info notes:
  1. Docker actions pinned by tag, not SHA (same as the existing image job). Tech debt.
  2. Restore target only checked for "no other databases", not that the target db itself is empty. Tech debt (= review finding 7).
  3. The logged failure is not redacted. Applied in 1304e38.
  4. Newlines in the stored error. Applied in 1304e38.

### Technical debt (owner 2026-12-03: kept out of P0, do not lose)
- TD-1: pin docker/setup-buildx-action and docker/build-push-action to commit SHAs in .github/workflows/ci.yml (image and image-check jobs).
- TD-2: restore hardening: also refuse a target whose own database holds tables (e.g. `to_regclass('public.engine_accounts')`), so a single-database live server cannot pass the empty-server check.
- TD-3 (from review finding 8): least-privilege role for the backup service instead of the superuser `trader` (e.g. pg_read_all_data plus INSERT on backup_runs).
- TD-4 (from review finding 9): a manual migrate during a backup can queue engine queries behind its lock; documented in docs/BACKUP.md; revisit (e.g. lock_timeout in migrate).
- TD-5 (from review finding 5): size the restore-test PostgreSQL (RAM tmpfs, 512 MB) and the bkwork disk from the first real backup's sizes.
- 2026-12-03 22:38 UTC CI on 1304e38: test success (591 passed); image-check success (pg 16.16; BACKUP OK; RESTORE TEST PASSED inside the image; a restore into the live server is refused). Code review of the backup branch is complete pending the owner's acceptance. Next is a separate decision: bucket setup by the owner, then a deploy approval.
- 2026-12-03 owner: branch review ACCEPTED at 24697af (code, tests, image, security review). This is NOT a deploy approval; P0 stays open. No more backup code changes are planned.
  - Gate 1 (owner): bucket, versioning or object lock, 35-day retention, a no-delete key, BACKUP_KEY stored off-VPS, hPanel env.
  - Gate 2 (separate approvals): deploy, then the first VPS backup and manifest check, then the restore-test project, then the real restore with integrity and smoke checks and the RTO.
  - TD-1..TD-5 tracked above.
