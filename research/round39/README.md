# Round 39 — funding ranking as an idle-period complement (research revision)

Rules: PROGRESS.md, round 39 (pre-registered before the run). Results: `results.json` and PROGRESS.md.

Reproduce (data is not in the repo; paths point at the session scratchpad):
1. `tools/mark_dl.py` — 1h mark-price klines from data.binance.vision (BTC, ETH and the 8 alts).
2. `export_engines.mts` (`npx tsx`) — A/GC/TS backtests with the repo engine and real funding: trades and equity curves.
3. `r39.py` — candidate (always on / idle only), idle bars from the engines' real trades, portfolios, metrics.

Mark source per settlement: the archive has no API markPrice (count 0); the open of the 1h mark kline at the settlement hour is used (approximation), the candle open only where no mark kline exists (counted).
