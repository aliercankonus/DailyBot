# A live strategy: backtest trade and decision exports (2026-12-04)

Strategy `trendlvfcd+timestop+befee` exactly as deployed (no parameter change), BTCUSDT + ETHUSDT, 4h,
data.binance.vision candles to 2026-11-01, historical funding, taker 0.05%/side + slippage 0.05%/fill,
risk 1%/trade, max 3 open, combined run from 2020-01 (373 trades; split IS < 2025-01-01 <= OOS).
Reproduces round 24 (IS 262 trades PF 2.13 | OOS 111 trades PF 1.59).

## A_trades_2020-2026.csv (one row per trade)
- `period`: IS or OOS. `exitReason` from the engine: STOP (exchange-style stop), SIGNAL (time stop), END (data end).
- `exitClass` (derived, approximate): initial_stop (r <= -0.85), breakeven_fee (MFE >= 1R and -0.3 < r < 0.5),
  trail_stop (other stop exits), time_stop, end.
- `fees`, `funding`: costs in USDT (positive funding = paid). `netPnl = grossPnl - fees - funding`. `r` = net PnL / initial risk.
- `mfeR` / `maeR`: best / worst excursion in R from candle highs/lows. `bars`: 4h candles held.
- Regime at the signal candle (report only, never used by the strategy): `emaGapPct` = EMA50/EMA200 - 1 (%),
  `atrPct` = ATR14 / close (%), `adx14`, `effRatio20` = Kaufman efficiency ratio over 20 candles.

## A_decisions_OOS_2025-2026.csv (one row per closed 4h candle per symbol, from 2025-01-01)
- `decision`: ENTRY_LONG / ENTRY_SHORT (the strategy would signal; also counted while a position is already
  open, so more than the trades), BLOCKED (a filter text says BLOCKED), NO_SIGNAL.
- `detail`: the same explanation text the live engine logs (trend, 20-bar range, break in ATR, ATR cap,
  funding filter, decisive-break margin).

Analysis only. Nothing here changes the strategy.
