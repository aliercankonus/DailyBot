# research/lib — shared, reproducible research code

All paths are parameters; nothing reads a scratch directory. A fresh environment reproduces round 42 with:

```
python3 -I research/lib/fetch_data.py --out DATA --end 2026-11-01
npx tsx research/lib/engines.mts --data DATA --cost 1 --out E1.json
npx tsx research/lib/engines.mts --data DATA --cost 2 --out E2.json
python3 -I research/round42/r42.py --data DATA --engines1x E1.json --engines2x E2.json --end 2026-11-01 --out results.json
```

- `fetch_data.py`: 4h klines (10 coins), 1h klines (BTC/ETH), funding settlements and 1h mark-price klines from
  data.binance.vision, cut at `--end` (exclusive).
- `engines.mts`: A / GC / TS on BTC+ETH with the repo backtest engine. `--cost 2` doubles fee and slippage.
- `common.py`: data loading, the P3 rule (with optional per-position stop and the hold-to-Monday counterfactual
  for every stop), metrics and the 2020-24 / 2025-26 halves.

End date 2026-11-01: data.binance.vision publishes funding only per complete month, so the last funding month is
October 2026. Rounds 38-42 before this rewrite ran prices into November with no November funding (P3 flat that
month); the canonical end is now 2026-11-01 for every input.

Settlement mark: the archive has no API markPrice. The 1h mark-kline open at the settlement hour is used
("kline1h"), the 4h price where none exists ("candle"); both counts are written to results.json.
