# Handoff — DailyBot: Stage 0 rollout of the confirm + accounting code (main 87adfcc) — updated 2026-12-14 ~11:00 UTC

GOAL (verbatim, owner, Turkish):
- "Bir sonraki karar noktamız R0 kapanış raporu."
- Current order (owner, 2026-12-07): "R0 → Final-candle correctness → Accounting / reconciliation"; then mini Trade Intelligence → Post-Crash research → forward paper.
- "Şu aşamada yeni platform tasarımı yapmak yerine mevcut güvenilirlik işlerini tamamlamak daha değerli."
- "onemli bilgileri her zaman güncellememiz lazim"

CONSTRAINTS (verbatim / binding):
- "Hayır commüt ve push yasak degil, deploy yasak. Bu sekilde kaydet" — commit/push to the working branch allowed; deploy, main merge, VPS/container change, strategy activation, risk-limit change, real money each need separate explicit approval (CLAUDE.md → Authority is the single source).
- "R0'ın çalıştırılması finality kanıtı değildir." / "R0 sonucu başarılı olsa bile bu, canlı sisteme deploy onayı değildir."
- "3 ATR’yi değiştirmemek kadar, yeterli veri oluşana kadar tekrar tekrar optimize etmemek de önemli."
- The 72 doc commits of 2026-12-07 evening (authorization/'Wave' design) were removed on 2026-12-08 (history 6a9e261..7196825); do not recreate them; no Wave documents.
- Platform design FROZEN until Stage 0 closes: no new architecture sections, fixes only. Do not re-record a decision the existing docs already cover.
- Reuse first (CLAUDE.md): check repo/PROGRESS (incl. failed research), installed skills, public repos before building anything.
- Secrets: never print/commit Binance keys, Telegram token, POSTGRES_PASSWORD, API_TOKEN, DASHBOARD_PASSWORD, B2/backup keys. Do not read the dailybot project env (`vps_docker_get`) without explicit approval for that action. Only SELECT SQL. Do not touch positions/stops, kill switch, funds, `.env`, `data/`, `.claude/`.
- Reply in Turkish, short and plain. Working branch `claude/final-candle-confirm` (was claude/handoff-continuation-4dg4ec). No model IDs in commits. Trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` + `Claude-Session: https://claude.ai/code/session_01RG8CDuBMqgAZoTr52bLSbw`.
- Owner granted `mcp__hostinger__execute` (read-only VPS checks are fine; mutations still need per-action approval).

## Current state (2026-12-14 ~18:00 UTC) — read this first
- Authority: CLAUDE.md (owner keeps only main-merge approval; deploys/VPS ops via vps-ops are delegated and reported; real money, risk limits, strategy activation, secrets stay owner decisions).
- Live: A (testnet) engine/api/liquidations on 57591eb; GC (paper) on 5f10001; TS (paper) engine-gls/api-gls on 3398364 since ts-deploy 08:04 UTC (run 49240667746). VPS ops runner OPS_VERSION 8. Live compose = TS compose (sha 8908fca9...); gc-deploy/gc-rollback are closed while it is live.
- Next: 2026-12-15 08:10 UTC trig_01VZ9EfMwByT1mn5yturjdvj (fires into this session): read-only gc-precheck/gc-health/account-summary, then a-deploy if clean. Rollback order: a-rollback, then ts-rollback.
- After a-deploy: read engine-1 logs (PNL_AUDIT, 30-day window = all 5 A closes) and run `python3 -I research/accounting/compare_audit.py LOGS.json` for the old-vs-new accounting report. Expected: BTC 5ed7b81c pending (STOP_LINK_UNPROVEN), stays booked +179.19.
- Stage 0 exit criteria: OWNER APPROVED 2026-12-14 (PROGRESS.md Decisions). Clock starts at the A deploy; earliest close ~2026-01-05.
- Stage 1 (multi-agent platform) is a SEPARATE project (owner 2026-12-14; docs/PLAN.md updated on branch only): repo aliercankonus/agent-platform (private), own session "Stage 1 kick-off: multi-agent platform" (session_01RG8CDvmNkzZykELRjmxti5). Its records live there. State there: ADR-0002 (one implementer + independent review lane; poc-24 closed; total POC spend ~$2.08), MVP W0-W4 merged (main 129d275 at last check), W5-W8 projects-panel phase 1 in progress (approval record, STATUS.md on a `status` branch, owner-added workflow, owner GitHub comment `ONAY <id> <sha>` proven distinguishable via performed_via_github_app = null; never give agents a PAT). This session only reviews its deliveries on request (read-only clone at /home/user/agent-platform). Never touch DailyBot from there until Stage 0 closes.
- agent-benchmark: Stage A owner items closed (licence not pursued; PEM cleaned, proven by bot-import 49294112854; sealed repo isolated by the light option: App "Only select repositories" = DailyBot, agent-benchmark-work, agent-platform; sealed private; direct read 403). Stage A acceptance still NOT approved (AWS paths, token permissions). Bot import schedule never fired; owner presses Run workflow. approved/ gate is rule-based (known limit recorded in stage-a). Bot App now has Workflows write.
- Anthropic Console: workspace agent-benchmark-poc, $5 limit, auto-reload off; owner deletes key poc-pilot and secret POC_ANTHROPIC_API_KEY.
- DailyBot repo private: deferred by owner (blockers in PROGRESS: raw.githubusercontent downloads in the runner, Actions minutes, GHCR visibility).
- Reports: daily health (trig_01S2vyQGz7pPKynViepE5Qua) and weekly (trig_01XXHYoXRET4SLR6NJnkfMkr) start 2026-12-20; the old daily (trig_016FQnLwQnk84hdKuFD3HW8j) ends 2026-12-19.

## Latest (2026-12-10 ~21:40 UTC; older history)
- 2026-12-12 15:05 UTC ISOLATED RESTORE TEST PASSED (system-run under the owner decision "Restore testini sen yap"; main 553cc08 merged with owner approval; ops-update run 48981562426 OPS_VERSION 6 -> 7; restore-test run 48989230178). Runs 48983221587, 48983706441, 48984217951 (14:04-14:20) could not connect (12 ssh timeouts from GitHub runners; nothing ran on the VPS; VPS, containers, firewall and HTTPS were fine); the 15:05 run connected. Real backup stamp 20261212T021700Z (daily backup of 02:17), `RESTORE TEST PASSED`, exit 0, rtoSeconds 7; all 7 databases restored with mismatches=0 (trader, trader_a, trader_a_testnet, trader_gc, trader_gls, trader_st, trader_ts) after every CLI check (checksums, signature, pg_restore --exit-on-error, row counts, columns, constraints, indexes, critical-table digests, sequences, application smoke test). Isolation evidence: pinned compose db755a4c..., image 5f10001, restore project removed (containers, volume, network), env file deleted; 16 production containers unchanged; live database list identical before/after, no restore_* in the live server.
- 2026-12-12 OWNER approved the main merge of 9f522e6 only (backup test): main 649b92c (test/backup.test.ts only; merge-tree suite 993 + 3 expected fail, typecheck clean; main CI test + image green). OWNER: Stage A isolation test PASS accepted, Stage A overall acceptance and merge NOT approved (AWS alternative paths, token permissions, sealed repo isolation, vocabulary licence still NOT PROVEN). OWNER: "Restore testini sen yap" (isolated, no production DB connection, real backup, integrity + app/db checks, report). Done on the branch (NOT merged): `restore-test` vps-ops operation, OPS_VERSION 7 (runner sha256 d41be3f5...): pinned docker-compose.restore-test.yml (db755a4c..., the owner-passed 2026-12-10 file), image 5f10001, secrets only on the VPS (mode-600 env file always deleted), project always removed, resolved-config isolation check, production containers and live database list compared before/after, refuses backup window/hourly close/left-over/restore_* in live. Security review: no critical/major; RT-01..04 fixed (cleanup by label, start window 03-39 and not 01:25-03:00, timeouts, no secret lengths). Suite 1018 + 3 expected fail, typecheck clean. Next: [APPROVAL] main merge, then ops-update and restore-test runs (delegated), report.
- 2026-12-12 backup.test.ts flake fixed (test-only): backup stamps have second resolution and the fake bucket refuses overwrites like object lock, so two backups in the same second failed with 403 ObjectLocked (seen 4/15 full-file runs). Each PG-suite backup now passes `now` from a clock at least 1 s after the previous one; the lock test seeds its own backup so it also passes alone (`-t`). 30/30 file runs pass; full suite with Postgres 993 + 3 expected fail; typecheck clean. Production code unchanged. Stage A isolated re-run (strict session, agent-benchmark 0c643f6 on stage-a): RESULT PASS, all 18 hosts unreachable inside the namespace incl. api.anthropic.com, two mockllm runs identical; acceptance is the owner's decision.
- 2026-12-12 03:21 gc-health on 5f10001 (run 48924566097, no approval needed under the delegation): VERDICT OK; engine-st healthy restarts 0 (251 min); 8 candles CONFIRMED (BTC 4, ETH 4 = every hourly close), delay p50 50 s / p95 51 s / max 51 s (was 89 / 121 s on a211a67); 8 decisions, last 03:00:51Z; no CANDLE_* warnings; kill switch off, 0 open, 0 without stop. Finding closed.
- 2026-12-11 22:40 GC delay fix on branch (candle-aligned ticks +32/+50 s; see PROGRESS Decisions). Waiting: owner merge approval, then deploy approval. agent-benchmark stage-a: actions pinned to SHAs (48a3971), THIRD_PARTY MIT notice (b350ff5), licence + AWS provenance reports (f8649ff). Main 1044b52 CI green.
- 2026-12-11 22:25 gc-health run 48887135300 (owner-approved) SUCCESS: engine-st a211a67 healthy restarts 0, 1480 min; CONFIRMED 50 (BTC 25, ETH 25 = every hourly candle), delay p50 89 s / p95 121 s / max 123 s; decisions 50, last 22:01:35Z; CANDLE_REVISED 3 (info, expected class); VERDICT ATTENTION (p95 > 120 s). GC api killSwitch off, open 0, withoutStopOrder 0 (api mode=testnet is display only, see 12-10 baseline). No rollback criterion hit (plan section 11). Likely cause of the delay: TICK_SECONDS 60, so the two reads of the 30/15 rule land on consecutive ticks (~60-120 s); plan's 30-45 s expectation assumed faster reads. To investigate (technical); R4 backtest at +120 s: GC OOS 0.421R vs 0.434R base. Last BACKUP OK not in gc-health (backup-logs is a separate op); backup container healthy.
- 2026-12-11 22:15 GC +24 h: system health OK via Hostinger read (a211a67 engine-st/api-st/dashboard Up 24 h healthy, 0 restarts; A/TS 57591eb Up 5 d; backup Up 27 h healthy; no engine warn/error in last ~5 h). gc-health run 48881669122 (owner-approved) FAILED before reaching the VPS: one ssh timeout and NO retry, because OpenSSH ends stderr lines with CRLF and the retry regex's `$` never matched. Fix on branch (tr -d '\r' in vps-ops.yml and vps-read.yml, stub ssh now emits CRLF; old code fails 4 tests). Needs owner MERGE approval (workflow change). gc-health re-dispatched as run 48887135300, awaiting owner GitHub approval; CANDLE_* / p50-p95 / positions part of the report still open. Install (OPS_VERSION 3 -> 5) still pending owner approval.
- 2026-12-11 08:45 daily report TAMAM: all containers healthy (GC on a211a67), no errors, no entries; A BTC close 0.07 ATR above its 20-bar low (short setup near; ATR 2.91% under the gate). Dashboard numbers unavailable (login).
- 2026-12-11 owner decided the 5 multi-agent platform inputs (PROGRESS Decisions; research README). Research only; Stage 1 not started.
- gc-health ~23:00 UTC: VERDICT OK (22:00 close confirmed for BTC and ETH, delay ~103 s, 2 decisions, kill switch off, 0 positions). +24 h check scheduled 2026-12-11 21:40 UTC; watch p95 delay vs 120 s.
- gc-health merged to main a0ccae1 (owner approved); INSTALLED 21:55 UTC via ops-update run 48656593289 (owner-approved; OPS_VERSION 2 -> 3, all post-checks OK, previous files in /root/dailybot-ops-prev/20261210T215512Z). Next: run gc-health at +2 h / +24 h after 21:38 and report in Turkish.
- GC PAPER DEPLOYED 21:38 UTC via vps-ops gc-deploy (a211a67; A/TS unchanged on 57591eb). Owner rule now: the agent executes all operations/deploys through the vps-ops channel; the owner only approves (message + GitHub run approval). Channel updates via `ops-update` (OPS_VERSION must increase), no more terminal installs. Rollback: gc-rollback. Next: read-only GC health op for candle_confirmations (+2 h/+24 h), weekly GC paper report; TS only after >=4 weeks and >=20 GC trades.
- gc-precheck (read-only vps-ops op) on branch, reviewed, tested; waiting: merge approval, reinstall approval, then the owner approves the gc-precheck run in GitHub (baseline for the GC deploy).
- 2026-12-10 late: backup + heartbeat + vps-ops (with connect retry) DONE and on main (a211a67). Now: GC paper deploy final checklist in docs/GC_PAPER_DEPLOYMENT_PLAN.md §15 (proposed GC_IMAGE_TAG = a211a67, compose sha256 5d63acee…). Waiting for the owner: P3 IMAGE_TAG, P6 DASHBOARD_PASSWORD ≥16, P7 traefik version (document only, never pin/change), P8 Hostinger connector re-auth; then agent read-only baseline; then [APPROVAL] deploy (owner pastes in hPanel). Never enable the in-compose `backup` profile. Daily report trigger: disable after 2026-12-19.
- 2026-12-10 12:53: daily backup RUNNING (dailybot-backup project, healthy, first run BACKUP OK stamp 20261210T125340Z, production unchanged). Started via vps-ops backup-start, approved by the owner in GitHub. Next: owner checks B2 lock on the new stamp; daily report watches backup health.
- 2026-12-10: VPS ops channel MERGED (main 0d01a43, CI green), install.sh sha256 4c8bafdc…aaea4. Waiting: owner install approval, then GitHub environment vps-ops setup, then status / backup-start runs (each approved in GitHub).
- 2026-12-10: VPS ops channel on branch (5c26824, CI green, security review fixed). Waiting: owner decision on S1 (process-only approval), then merge approval, install approval, GitHub environment setup, then status and backup-start runs.
- 2026-12-10: daily backup MERGED (main ce17cf8, CI green), compose sha256 143e7ed1…3903. Not started. Next: owner B2 lifecycle rule, then separate operation approval to start dailybot-backup on the VPS.
- 2026-12-10: isolated restore PASSED (7 dbs, 0 mismatches, RTO 8 s), production unchanged, restore project removed. First backup proven restorable. Next decision (owner): automatic daily backup = compose change/deploy, separate approval.
- 2026-12-10 09:06: first backup WRITTEN (stamp 20261210T090615Z, 7 dbs, exit 0, production unchanged). Not proven restorable. Next: owner checks retention on all 8 B2 objects; isolated restore needs approval.
- 2026-12-10 08:27: preflight OK on the VPS (real password, exit 0, 9 containers unchanged). Waiting for the owner's approval of the first backup.
- 2026-12-09: --preflight-only MERGED (main 38e064b, CI green), script sha256 bcce28a9…efabb9. B2 + env file done by the owner. Waiting for the owner's approval of the read-only preflight; then first backup and restore each need their own approval.
- 2026-12-09: image pin MERGED (main 738d86b, CI green); script sha256 4ba6577b…690d = main; digest verified against ghcr. Next: owner B2 + Object Lock; preflight / first backup / restore each need approval.
- 2026-12-09: backup fixes MERGED (main a5f43a5, CI green, image digest sha256:5b826f9a…). backup-once.sh pinned to it, sha256 4ba6577b…690d. Waiting for B2 + Object Lock; preflight, first backup and restore each need their own owner approval. No VPS action.
- 2026-12-09: owner's 3 backup checks done (b6b10fd script+tests; c613be4 withDb fix found by the CI e2e + review fixes). Fixes NOT in 8eff1df: needs owner merge approval, then set backup-once.sh IMAGE to the new main sha. Then wait for B2 + secrets + operation approval. Do NOT run anything on the VPS; restore needs separate approval. No restorable backup yet.
- 2026-12-09: B-1 (a) approved; one-shot backup runbook = docker run of 8eff1df (BACKUP_RESTORE_TEST_PLAN §3). Waiting for owner B2 setup + run.
- 2026-12-09: GC compose + login MERGED (main 8eff1df, CI green, image sha256:ba42372…). Candidate GC_IMAGE_TAG = 8eff1df60862a3c53c853a077b2a16ca9a39e446. Not deployed. Rule: push only after a separately checked green local suite (Postgres must be running: `service postgresql start`).
- 2026-12-09 08:43 daily report: TAMAM, no new closes, recon residual 0; VPS traefik is `traefik:latest` (GC plan P7).
- 2026-12-09: final review fixes 1e6f039, CI green (traefik e2e passed). Branch ready for owner merge approval; NOT merged, no VPS action.
- 2026-12-09: dashboard/traefik e2e in CI green on 379e143 (real traefik, old image never routed); restore-test compose fixed + isolation test; docs/BACKUP_RESTORE_TEST_PLAN.md. Final security review running. NOT merged; no VPS action.
- 2026-12-09: D4 MERGED (main 5fb4356, CI green, image sha256:0531356d…). Branch: GC_IMAGE_TAG compose + dashboard login + 401 healthcheck, security-reviewed, NOT merged. Waiting for owner merge approval. No VPS/compose/Hostinger action; IMAGE_TAG on the VPS still 57591eb (owner to verify).
- 2026-12-09: D4 fixed + security follow-ups (835745a, c52c7f3) on branch; GC paper plan in docs/GC_PAPER_DEPLOYMENT_PLAN.md. Waiting for owner: D4 main merge approval, decisions D-1/D-2/D-3, dashboard check (P5). No deploy, no VPS/compose/Hostinger action.
- D3 fix merged: main 724978d, CI green, image :main/:724978d = sha256:9b2c09b4...a72. :main is NEW code now; VPS compose still defaults to :main: NO Update/recreate. Live 57591eb. Next: GC paper plan (plan only; D4 before deploy).
- Main CI on 3ad2a45: image build FAILED (D3). Fix ready on the branch (82a332d + 91cb1c3, branch CI green). Waiting for the owner's approval to merge the fix to main. GC paper plan only after main CI is green.
- MERGED to main: 3ad2a451dbb0991503ef1e290af8299d429bd129 (owner approval). Main tests: 676 passed + 3 expected fail, typecheck clean. NOT deployed; live on 57591eb. Next: GC paper deployment evaluation (separate approval). D4 must be fixed before any deploy that includes the backup service.
- D1 closed in the repo (b4a4b5d, IMAGE_TAG required). Live containers verified on :57591ebd... (read-only). Merge prepared, NOT done; waiting for the owner's final merge approval. Plan: merge --no-ff into main, typecheck and tests on main, record the merge SHA. Post-merge CI pushes ghcr :main/:sha (not a deploy). r0-export and r0-probe untouched.
- NOT merged: the owner asked to review the 169 earlier commits first; done (PROGRESS top entry). Manager APPROVE; waiting for the renewed merge approval and the D1 decision (IMAGE_TAG pin check / fail-closed default).
- Controlled revision T1/T2/T3/S1 done (+ SEC-S1-01). See the PROGRESS.md top entry. Next: the owner's merge decision. NO merge, NO deploy.
- Final e2e review done (PROGRESS.md top Decisions entry). Verdict approve-with-conditions: fix T1 + T3 (+ T2, S1 recommended) after owner approval, then merge recommendation. NO merge, NO deploy. r0-export on VPS is persistent (container 5f72eb8c359d, exited); do not delete/change without owner approval.

## Decisions today (details: PROGRESS.md "Decisions" top entries 2026-12-07; do not duplicate here)
- Docs alignment: CLAUDE.md Authority + Records table (single sources); PLAN Stage 2 = preserve and extend; Risk Engine veto is not a ninth gate.
- Infrastructure: provider-neutral core, only the Hostinger adapter now; secret-safe deploy (image tag only, secrets stay on VPS, reject instead of full-compose fallback); first adapter ops = list, status, logs, backup status, deploy-by-tag, restart. Known gap: today's manual deploy sends full compose + env.
- Post-Crash Reversal Capture research queued with acceptance criteria (4h-close MFE basis, ATR gate reported only, four prior failures to differ from, 2025-26 not independent OOS, no-rescue rule, pass ≠ live authority).
- Shared Research & Learning + DailyBot Trade Intelligence: design only (platform doc §18-19); exclusion reporting required; mini TI (review template + failed-research registry) after accounting.
- Token/cost policy recorded (initial budgets are uncalibrated hypotheses; stop-or-ask on budget; reuse existing telemetry first).
- Reuse-first rule added to CLAUDE.md.

## Current state (2026-12-07 ~14:10 UTC)
- R0 CLOSED 2026-12-08 19:10 UTC (container exited 0). Manifest sha == start dad198de…; raw a5464870…; METHOD PRODUCTION; INTEGRITY INCOMPLETE (BTC/ETH 1h 12-08 06:00 no valid +600 s reference); last differing read median 3.4 s / max 6.4 s, none >= 10 s; two-read rule 0 differing pairs. FINALITY NOT PROVEN. Full numbers: PROGRESS.md Decisions 2026-12-08. Output `/docker/r0-probe/data/r0-run-20261206`; project r0-probe still exists (removal = VPS change, approval).
- VPS 1955523, project `dailybot` on image 57591eb (rollback `IMAGE_TAG=0496ae9506854ff6c8c208c9fd55e6a62a29a2cf`). Branch engine/accounting/backup work NOT deployed.
- A (testnet): equity 5197.08 (start 5000, +3.9%), dayStart 5213.06, peak 5338.37, DD 2.6%, 5 closed trades, no open position. Last decisions: no signal (price ~14% above 20-bar low 40797; ATR 4.2% > 3% gate; funding gate blocked short at 08:00). GC/TS paper 575 each, no trades (no EMA cross; TS momentum -0.56 < 0.6). Kill switch off.
- Wallet reconciliation 2026-12-07 22:56 UTC MATCHED (residual 0.0000, covers the BTC close). Offline strict check on the BTC evidence passes arithmetic; stop link not provable (test/tradeEvidenceBtc1207.test.ts). Stop-link open point (stop row NEW / actualOrderId none although the exit fill carries the stop's clientAlgoId) belongs to the accounting package.
- Dashboard https://srv1955523.hstgr.cloud open without login; data at `/api/overview` (host is on the session allowlist). fapi.binance.com returns 451 from the cloud session; research data via `python3 -I research/lib/fetch_data.py --out DIR --end 2026-11-01`.

## Next steps (ordered)
1. Final-candle fix: R1/R2 + R2b/R3/R4 + audit counters + A engine/backtest gap (closed) done on branch `claude/final-candle-confirm` (NOT merged, NOT deployed). R0 full replay DONE 2026-12-08: INTEGRITY PASS, REPLAY PASS (0 wrong confirmations, 9 fields, 118 candles), FINALITY NOT PROVEN, R0 integrity INCOMPLETE. Waiting for the owner: final security review + tests, then a separate merge approval; deploy later and separately (GC -> TS -> A paper). R0 files can be re-fetched from the persistent VPS project r0-export. bot_state integrity: issue #2 (not implemented).
   - r0-probe project (exited) still on the VPS: removal not done (owner said no VPS operation in this phase). Full R0 replay needs raw.jsonl from the owner (no read-only file access).
2. Final-candle fix design against Revision 13 (`docs/research/2026-12-gc-signal-check/FINAL_CANDLE_FIX_PLAN.md`): no decision on a forming candle, no rewrite of a provisional signal, no duplicate decision after restart, same semantics backtest/live, defined late-candle behaviour, replay test before deploy. Code/tests/security review/backtest; deploy only with approval.
3. Accounting package (branch ac644e0..19c1fc2): old vs new comparison + read-only Binance recon, stop-link check, owner review.
4. Mini Trade Intelligence, then Post-Crash research, then forward paper (PROGRESS.md "Current Execution Queue" 4-6).
5. Backup real restore when the owner provides bucket/keys.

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
