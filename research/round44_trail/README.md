# Round 44 — A trailing-ATR study (RESEARCH ONLY — NO PARAMETER CHANGE — NO DEPLOY)

Pre-registered in PROGRESS.md (commit fe6af98) before running. A live strategy `trendlvfcd+timestop+befee`, BTC+ETH 4h,
data.binance.vision to 2026-11-01 (the funding archive is published per complete month; the pre-registration said
2026-12-01, the canonical research end is used instead), real funding, default costs and sizing. Only `trailAtr` varies.

Reproduce:
```
python3 -I research/lib/fetch_data.py --out DATA --end 2026-11-01
npx tsx research/round44_trail/trail.mts --data DATA --end 2026-11-01 --out results.json
```
Trail 3 reproduces the recorded A baseline (IS PF 2.13 E 0.480R DD 11.2%; OOS PF 1.59 E 0.345R).
Capture = sum R / sum MFE R; giveback = (MFE - R) / MFE, median over trades with MFE >= 1R.
