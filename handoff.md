# Handoff — DailyBot: R0 run in progress, final-candle fix next — 2026-12-07

GOAL (verbatim, owner's latest messages, Turkish):
- "Önce küçük v9.1 sınıflandırma düzeltmesi, ardından 48 saatlik salt okunur ölçüm."
- "Tamam onay veriyorum" (48 h R0 VPS run, given 2026-12-06)
- "Bir sonraki karar noktamız R0 kapanış raporu."
- Owner's order (2026-12-06): "1 Dashboard erişim ve güvenlik kontrolü — Şimdi; 2 R0 ölçümünün tamamlanması — 8 Aralık; 3 Final-candle düzeltmesi — R0 sonrası; 4 Muhasebe düzeltmeleri — İnceleme sonrası; 5 Şifreli backup ve gerçek restore — Anahtarlar sonrası; 6 GC shadow — Ayrı onayla; 7 G-LS strateji kararı — Mevcut sonuçlar değerlendirildikten sonra; 8 Gerçek para — Şimdilik kapalı"
- "Simdi yeni sessiona gecmemiz lazım, gereken promptu hazırla oradan devam edelim"

CONSTRAINTS (verbatim):
- "Hayır commüt ve push yasak degil, deploy yasak. Bu sekilde kaydet" (standing rule 2026-12-06: commit/push to the working branch allowed; DEPLOY, main merge, VPS/container change, real-money mode each need separate explicit approval)
- "R0'ın çalıştırılması finality kanıtı değildir."
- "R0 sonucu başarılı olsa bile bu, canlı sisteme deploy onayı değildir. Kod, test, güvenlik incelemesi ve backtest aşamaları ayrıca tamamlanmalı."
- "3 ATR’yi değiştirmemek kadar, yeterli veri oluşana kadar tekrar tekrar optimize etmemek de önemli."
- Plus CLAUDE.md (risk limits, 8-gate cap, no `.env`/keys/`data/`/`.claude/` edits, backtest before strategy changes). Reply in Turkish, short and plain. Branch: `claude/handoff-continuation-4dg4ec` only. No model IDs in commits. Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` + `Claude-Session: https://claude.ai/code/session_01RG8CDuBMqgAZoTr52bLSbw`.
- Never print/commit secrets (Binance keys, Telegram token, POSTGRES_PASSWORD, API_TOKEN, DASHBOARD_PASSWORD, B2/backup keys). Do not read the dailybot project env (`vps_docker_get`) unless the owner explicitly allows it for that action (allowed once on 2026-12-06 for the dashboard deploy). Only SELECT SQL. Do not touch open positions/stops, kill switch, funds.

## Decisions and rulings (details in PROGRESS.md "Decisions", top entries dated 2026-12-06)
- R0 probe v9.1 accepted by owner; 48 h run approved and started.
- Dashboard login removed (owner decision) and DEPLOYED: image `ghcr.io/aliercankonus/dailybot:57591ebd940b0f2bd24e06b3abda80963b2af68b` (main = 0496ae9 + dashboard-only change). Branch engine/accounting/backup work NOT deployed. Rollback: `IMAGE_TAG=0496ae9506854ff6c8c208c9fd55e6a62a29a2cf` (env otherwise identical).
- Round 44 (trailing ATR 2/2.5/3/3.5/4): CLOSED, A `trailAtr` 3 FROZEN; revisit only with a new hypothesis or independent data.
- Final-candle fix acceptance criteria = Revision 13 in `docs/research/2026-12-gc-signal-check/FINAL_CANDLE_FIX_PLAN.md`.
- Accounting fixes (BNB commission, per-asset wallet recon, strict order-fill chain) to be treated as ONE package: old vs new compare + read-only Binance recon, review before deploy.
- G-LS: no engine work now; design doc only after current forward results.

## Artifacts
- PROGRESS.md (Decisions top entries 2026-12-06; Next section)
- R0: `docs/research/2026-12-gc-signal-check/scripts/r0/r0_probe.py` (v9.1, sha256 8900b26b14efa3cbea279279ca4b946d80813774eea372a9605a18915015885a), runbook `docs/research/2026-12-gc-signal-check/R0_VPS_RUNBOOK.md`, compose `.../scripts/r0/r0-probe.compose.yml`, plan `.../FINAL_CANDLE_FIX_PLAN.md` (rev 1–13)
- Round 44: `research/round44_trail/` (README, trail.mts, results.json)
- Commits: dashboard deploy 57591eb (main); branch HEAD after this handoff (see `git log`), recent: 698a555 (round 44), e8a2ccb (round 44 closed)

## Current state (2026-12-07 ~08:30 UTC)
- VPS 1955523: project `dailybot` all healthy on 57591eb; project `r0-probe` running (container r0-probe-r0-1, python:3.13-slim, output on host `/docker/r0-probe/data/r0-run-20261206`).
- R0 run id `20261206T195454Z-a0b5205a`, script sha check OK, 48 planned closes, START manifest sha256 `dad198de07b2056b6e52f777ded066689881c7fd2df95aeeb9342a242ff8d7ec`. Ends ~2026-12-08 20:05 UTC. The container then runs `analyze --out r0-run-20261206` itself and prints "run-finished" / "analyze-finished" in its logs.
- A scheduled reminder fires into the OLD session at 2026-12-08T20:20Z (trigger `trig_016gWA5qaXF3mcJyuT8tcQBo`). In a new session, do the check yourself (or delete/ignore that trigger).
- A (testnet): BTC short closed 2026-12-07 03:00 UTC by the exchange stop @ 47177.8, net +179.19 USDT. Equity ~5197 (+3.9% since start 5000). No open positions. GC/TS paper: 575 each, no trades yet.
- Dashboard https://srv1955523.hstgr.cloud is open without login; read-only data at `/api/overview` (session network allowlist includes that host). Engine APIs only on 127.0.0.1:8081-8083.
- Network from the cloud session: fapi.binance.com returns HTTP 451; data.binance.vision works (research data: `python3 -I research/lib/fetch_data.py --out DIR --end 2026-11-01`).
- VPS tools: Hostinger MCP (`vps_docker_list`, `vps_docker_logs`, `vps_docker_containers`, `vps_actions_list` are read-only). `vps_docker_create` needs the owner's explicit approval for that action.

## Daily routine note (2026-12-07)
- 2026-12-07 FIRST NEW CLOSE on the deployed image (57591eb = 0496ae9 engine code): A BTCUSDT SHORT 5ed7b81c-da30-4ec1-ac48-33eabdf2d0f0, entry 2026-12-03 08:00 0.0201 @ 56094.1 (initial stop 58499.40, risk 48.35), last trailed stop 47187.9, closed 2026-12-07 03:00:47 UTC by the exchange stop (EXCHANGE_CLOSE) @ 47177.8; net 179.1875 USDT from 2 fills (PNL_FILLS), fees 0.8303 USDT; ~+3.7R. Gross 0.0201 x 8916.3 = 179.22, minus fees, plus funding received as short. Trade-evidence chain (algoId/actualOrderId/tradeIds) NOT captured: engine log lines of 03:00 rolled out of the last-300 window and re-running the report container (vps_docker_start) was refused by the session permission system; wallet reconciliation including this trade runs ~22:55 UTC. Result PENDING for the chain check.
- Daily report trigger trig_016FQnLwQnk84hdKuFD3HW8j still says 'live stays 0496ae9'; live is 57591eb since the owner-approved dashboard deploy (engine code unchanged). Its step 4 (vps_docker_start for the report) is refused by the permission system in this session.

- 2026-12-07 09:15 P3 check (trig_01MELgCyDR2twbpyJLQu637t) NOT DONE: report-1 last ran 2026-12-06 20:33 UTC (before the 2026-12-07 00:00 forward start), so the first forward basket is not recorded yet; re-running the report (vps_docker_start dailybot) is refused by this session's permission system. Needs the owner to allow it (or run the report) to record the 12-07 basket.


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

## Post-Stage-0 architecture review list (not decisions; evaluate when the design freeze lifts)
- Role-based + risk-adaptive model routing: escalation ladder, provider-neutral model profiles, own-task benchmark set (DailyBot is TypeScript), manager judged by outcomes. Cautions: financial code rarely suits an economy model by default; passing tests alone must not justify the cheap model; risk class can force the strong model up front. Existing basis: platform doc §5.8, §11.5, §14.
- AEM as single entry point: (1) single entry, not single source: owner can read original Reviewer/Security/Risk reports directly; (2) AEM coordinates, holds no approval authority; (3) Project Lead is a logical role (project context + task state), not a standing agent; (4) side-effect modes (incident, operations, deploy, production change) never start from auto-classification; explicit owner approval. Single entry simplifies UX; it does not centralise or remove independent audit and dissent channels. Existing basis: §4, §14.1, §16, §18, CLAUDE.md Authority.

## Next steps (ordered)
1. After 2026-12-08 20:05 UTC: `vps_docker_logs` for project `r0-probe`. Report (Turkish): COMPLETED line (manifest_sha256 / raw_sha256), manifest sha == start `dad198de…`, `METHOD: PRODUCTION`, `INTEGRITY: PASS`, kline change delay after close, 30/15 two-read rule results. If logs are truncated (last 300 lines), ask before any new container to read the files. State: FINALITY NOT PROVEN; not a deploy approval. Record result in PROGRESS.md.
2. Then design the engine final-candle fix against Revision 13 criteria (no decision on a forming candle, no rewriting a provisional signal, no duplicate decision after restart, same semantics in backtest and live, defined late-candle behaviour, replay test before deploy). Code/tests/security review/backtest; deploy only with approval.
3. Accounting package (branch commits ac644e0..19c1fc2): old vs new comparison + read-only Binance recon, owner review.
4. Backup P0 (branch f7c1175..1304e38): needs owner's bucket/keys, then deploy + real VPS restore test.
5. Persistent live MFE/giveback per position; report giveback split by win/break-even/loss and MFE ≥1R/2R/3R.

## Suggested skills for the next agent
- `/e2e-code-review` before any merge (security reviewer for src/engine, src/exchange, src/risk).
- `/delegate` for read-heavy work; `/context-handoff` again before the next switch.
- `verification-before-completion` before claiming results.

## Open questions for user
- None pending. (Owner may ask whether to remove the r0-probe project after the run; that is a VPS change needing approval.)

## Probes
- What is R0's start manifest sha256 and when does the run end? (dad198de…8d7ec; ~2026-12-08 20:05 UTC)
- Which image is live and how to roll back? (57591eb…; IMAGE_TAG=0496ae9506854ff6c8c208c9fd55e6a62a29a2cf)
- May you deploy the final-candle fix after a passing R0? (No; separate code/test/review/backtest and explicit approval)
- What happened to the BTC short? (Closed by exchange stop 2026-12-07 03:00 UTC @ 47177.8, +179.19 USDT)
