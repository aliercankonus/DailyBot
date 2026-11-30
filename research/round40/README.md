# Round 40 — diversifiers for A/GC/TS

Rules and results: PROGRESS.md, round 40. `r40.py` imports `r39lib.py` (round 39 loaders, engine returns,
the frozen funding-ranking candidate). Data paths point at the session scratchpad (not in the repo).
Implementation fix made before reading the decision: P2 resizes its legs every Monday so the notional
stays 0.8 x capital as pre-registered (the first run let it drift with price: +262% in 2020-24, invalid).
