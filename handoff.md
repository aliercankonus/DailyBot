# Handoff — DailyBot: R0 running, final-candle fix next — updated 2026-12-07 ~14:30 UTC

GOAL (verbatim, owner, Turkish):
- "Bir sonraki karar noktamız R0 kapanış raporu."
- Current order (owner, 2026-12-07): "R0 → Final-candle correctness → Accounting / reconciliation"; then mini Trade Intelligence → Post-Crash research → forward paper.
- "Şu aşamada yeni platform tasarımı yapmak yerine mevcut güvenilirlik işlerini tamamlamak daha değerli."
- "onemli bilgileri her zaman güncellememiz lazim"

CONSTRAINTS (verbatim / binding):
- "Hayır commüt ve push yasak degil, deploy yasak. Bu sekilde kaydet" — commit/push to the working branch allowed; deploy, main merge, VPS/container change, strategy activation, risk-limit change, real money each need separate explicit approval (CLAUDE.md → Authority is the single source).
- "R0'ın çalıştırılması finality kanıtı değildir." / "R0 sonucu başarılı olsa bile bu, canlı sisteme deploy onayı değildir."
- "3 ATR’yi değiştirmemek kadar, yeterli veri oluşana kadar tekrar tekrar optimize etmemek de önemli."
- 30 design docs added during the freeze are PARKED / NOT REVIEWED (`docs/architecture/PARKED.md`); do not cite them, do not add Wave documents.
- Platform design FROZEN until Stage 0 closes: no new architecture sections, fixes only. Do not re-record a decision the existing docs already cover.
- Reuse first (CLAUDE.md): check repo/PROGRESS (incl. failed research), installed skills, public repos before building anything.
- Secrets: never print/commit Binance keys, Telegram token, POSTGRES_PASSWORD, API_TOKEN, DASHBOARD_PASSWORD, B2/backup keys. Do not read the dailybot project env (`vps_docker_get`) without explicit approval for that action. Only SELECT SQL. Do not touch positions/stops, kill switch, funds, `.env`, `data/`, `.claude/`.
- Reply in Turkish, short and plain. Branch `claude/handoff-continuation-4dg4ec` only. No model IDs in commits. Trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` + `Claude-Session: https://claude.ai/code/session_01RG8CDuBMqgAZoTr52bLSbw`.
- Owner granted `mcp__hostinger__execute` (read-only VPS checks are fine; mutations still need per-action approval).

## Decisions today (details: PROGRESS.md "Decisions" top entries 2026-12-07; do not duplicate here)
- Docs alignment: CLAUDE.md Authority + Records table (single sources); PLAN Stage 2 = preserve and extend; Risk Engine veto is not a ninth gate.
- Infrastructure: provider-neutral core, only the Hostinger adapter now; secret-safe deploy (image tag only, secrets stay on VPS, reject instead of full-compose fallback); first adapter ops = list, status, logs, backup status, deploy-by-tag, restart. Known gap: today's manual deploy sends full compose + env.
- Post-Crash Reversal Capture research queued with acceptance criteria (4h-close MFE basis, ATR gate reported only, four prior failures to differ from, 2025-26 not independent OOS, no-rescue rule, pass ≠ live authority).
- Shared Research & Learning + DailyBot Trade Intelligence: design only (platform doc §18-19); exclusion reporting required; mini TI (review template + failed-research registry) after accounting.
- Token/cost policy recorded (initial budgets are uncalibrated hypotheses; stop-or-ask on budget; reuse existing telemetry first).
- Reuse-first rule added to CLAUDE.md.

## Current state (2026-12-07 ~14:10 UTC)
- R0: run `20261206T195454Z-a0b5205a`, container r0-probe-r0-1 up ~19 h, no errors, network traffic still growing; START manifest sha256 `dad198de07b2056b6e52f777ded066689881c7fd2df95aeeb9342a242ff8d7ec`; ends ~2026-12-08 20:05 UTC, then the container runs `analyze --out r0-run-20261206` itself. Output on host `/docker/r0-probe/data/r0-run-20261206`.
- VPS 1955523, project `dailybot` on image 57591eb (rollback `IMAGE_TAG=0496ae9506854ff6c8c208c9fd55e6a62a29a2cf`). Branch engine/accounting/backup work NOT deployed.
- A (testnet): equity 5197.08 (start 5000, +3.9%), dayStart 5213.06, peak 5338.37, DD 2.6%, 5 closed trades, no open position. Last decisions: no signal (price ~14% above 20-bar low 40797; ATR 4.2% > 3% gate; funding gate blocked short at 08:00). GC/TS paper 575 each, no trades (no EMA cross; TS momentum -0.56 < 0.6). Kill switch off.
- Wallet reconciliation 2026-12-07 22:56 UTC MATCHED (residual 0.0000, covers the BTC close). Offline strict check on the BTC evidence passes arithmetic; stop link not provable (test/tradeEvidenceBtc1207.test.ts). Stop-link open point (stop row NEW / actualOrderId none although the exit fill carries the stop's clientAlgoId) belongs to the accounting package.
- Reminder trigger `trig_016gWA5qaXF3mcJyuT8tcQBo` fires into this session at 2026-12-08T20:20Z for the R0 report.
- Dashboard https://srv1955523.hstgr.cloud open without login; data at `/api/overview` (host is on the session allowlist). fapi.binance.com returns 451 from the cloud session; research data via `python3 -I research/lib/fetch_data.py --out DIR --end 2026-11-01`.

## Next steps (ordered)
1. After 2026-12-08 20:05 UTC: `vps_docker_logs` project `r0-probe`. Report (Turkish): COMPLETED line (manifest_sha256 / raw_sha256), manifest sha == start `dad198de…`, `METHOD: PRODUCTION`, `INTEGRITY: PASS`, kline change delay after close, 30/15 two-read rule. If logs are truncated, ask before any new container. State FINALITY NOT PROVEN, not a deploy approval. Record in PROGRESS.md. Removing the r0-probe project afterwards is a VPS change (approval).
2. Final-candle fix design against Revision 13 (`docs/research/2026-12-gc-signal-check/FINAL_CANDLE_FIX_PLAN.md`): no decision on a forming candle, no rewrite of a provisional signal, no duplicate decision after restart, same semantics backtest/live, defined late-candle behaviour, replay test before deploy. Code/tests/security review/backtest; deploy only with approval.
3. Accounting package (branch ac644e0..19c1fc2): old vs new comparison + read-only Binance recon, stop-link check, owner review.
4. Mini Trade Intelligence, then Post-Crash research, then forward paper (PROGRESS.md "Current Execution Queue" 4-6).
Independent of steps 1–4: external backup/restore can proceed when the owner provides bucket/keys. The real VPS restore still requires a separately approved procedure and explicit owner approval; it does not change the ordered execution sequence.

## Artifacts
- PROGRESS.md: "Decisions" (top) and "Current Execution Queue" are current.
- R0: `docs/research/2026-12-gc-signal-check/scripts/r0/r0_probe.py` (v9.1, sha256 8900b26b14efa3cbea279279ca4b946d80813774eea372a9605a18915015885a), runbook `R0_VPS_RUNBOOK.md`, compose `scripts/r0/r0-probe.compose.yml`.
- Round 44: `research/round44_trail/` (3 ATR frozen).
- Platform design: `docs/AI_ENGINEERING_PLATFORM.md` (frozen), `docs/PLAN.md`.

## Suggested skills
- `/e2e-code-review` before any merge (security reviewer for src/engine, src/exchange, src/risk); `verification-before-completion` before claiming results; `/context-handoff` before the next switch.

## Open questions for user
- None pending.

## Probes
- R0 start manifest sha and end? (dad198de…8d7ec; ~2026-12-08 20:05 UTC)
- Live image and rollback? (57591eb; IMAGE_TAG=0496ae9506854ff6c8c208c9fd55e6a62a29a2cf)
- May you deploy the final-candle fix after a passing R0? (No; code/test/review/backtest and explicit approval)
- May you add a new platform architecture section now? (No; design frozen until Stage 0 closes)
- Where do the BTC short numbers come from? (Evidence block below; +179.19 net, chain verified, stop-link open point)

## Post-Stage-0 architecture review list (not decisions; evaluate when the design freeze lifts)
- Role-based + risk-adaptive model routing: escalation ladder, provider-neutral model profiles, own-task benchmark set (DailyBot is TypeScript), manager judged by outcomes. Cautions: financial code rarely suits an economy model by default; passing tests alone must not justify the cheap model; risk class can force the strong model up front. Existing basis: platform doc §5.8, §11.5, §14.
- AEM as single entry point: (1) single entry, not single source: owner can read original Reviewer/Security/Risk reports directly; (2) AEM coordinates, holds no approval authority; (3) Project Lead is a logical role (project context + task state), not a standing agent; (4) side-effect modes (incident, operations, deploy, production change) never start from auto-classification; explicit owner approval. Single entry simplifies UX; it does not centralise or remove independent audit and dissent channels. Existing basis: §4, §14.1, §16, §18, CLAUDE.md Authority.

## Evidence: A BTCUSDT SHORT 5ed7b81c (report 2026-12-07 12:31 UTC, image 57591eb = 0496ae9 engine code)
Label: CHAIN VERIFIED (0496ae9 check). Open point: the stop line shows status NEW / actualOrderId none although the exit fill carries the stop's clientAlgoId (Smxc9mrk0); the old check does not prove the algo-stop -> actualOrderId link (the branch's strict check would). Trade-level wallet match pending the 22:55 UTC reconciliation.
```
trade 5ed7b81c BTCUSDT SHORT (EXCHANGE_CLOSE): entry qty 0.0201 [row] | realized 179.21763 - fees 0.83030607 + funding 0.80020033 = net 179.18752426 | pnl-fills-v2
stop: algoId 1000000318403791 clientAlgoId tA-BTCUSDT-mx79la80-Smxc9mrk0 status NEW actualOrderId none (not triggered)
fill 2026-12-03T08:00:07.295Z tradeId 564122720 orderId 28706200715 clientId tA-BTCUSDT-mx710n40-E SELL 0.0201 @ 56094.1 realized 0 commission 0.45099656 USDT
fill 2026-12-07T03:00:47.065Z tradeId 566247398 orderId 28714302572 clientId tA-BTCUSDT-mx79la80-Smxc9mrk0 BUY 0.0201 @ 47177.8 realized 179.21763 commission 0.37930951 USDT
funding 2026-12-03T16:00:00Z tranId 1809012594948260400 0.10519575
funding 2026-12-04T00:00:00Z tranId 1810220548963781600 0.06621942
funding 2026-12-04T08:00:00Z tranId 1811428508389949400 0.10172686
funding 2026-12-04T16:00:00Z tranId 1812636467774178800 0.10286046
funding 2026-12-05T00:00:00Z tranId 1813844427284236500 0.09137599
funding 2026-12-05T08:00:00Z tranId 1815052387004006700 0.08194534
funding 2026-12-05T16:00:00Z tranId 1816260347310983000 0.08495541
funding 2026-12-06T00:00:00Z tranId 1817468306737153500 0.08659326
funding 2026-12-06T08:00:00Z tranId 1818676265743893200 0.0883001
funding 2026-12-06T16:00:00Z tranId 1819884224792576300 -0.10225051
funding 2026-12-07T00:00:00Z tranId 1821092185099554000 0.09327825
chain verified: entry/exit order ids -> fills -> position, quantities, commissions and funding add up to the net
trade c6df704e ETHUSDT SHORT (TRAIL_STOP_CROSSED): entry qty 0.641 [row] | realized -19.80049 - fees 0.81621606 + funding -0.08656655 = net -20.70327261 | pnl-fills-v2
```
- P3 forward start recorded 2026-12-07T12:31:17Z, first basket verified: long ADA/AVAX/BNB, short BTC/LINK/ETH (fix 2026-12-07 00:00 UTC); week of 2026-11-30 +2.38% [historical simulation]; since start -0.79%; fallback marks 0, no missing candles/settlements.
