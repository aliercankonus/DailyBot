# GC paper deployment plan (draft for owner approval)

Status: **PLAN ONLY, 2026-12-09; final checklist refreshed 2026-12-10 (section 15).** Nothing in this document has been done on the VPS. Every step
marked [OWNER] or [APPROVAL] needs the owner's separate explicit approval (CLAUDE.md → Authority).
Order stays GC → TS → A. TS and A are out of scope until GC paper results have been evaluated.

**Owner decisions 2026-12-09:** D4 merge APPROVED (done: main 5fb4356). D-1 per-service
`GC_IMAGE_TAG` APPROVED (design). D-2 backup NOT started in the first GC deploy (APPROVED). D-3 the
owner pastes the compose into hPanel (APPROVED). Dashboard: no open external access; **login is
restored** (not localhost-only, not risk acceptance). Still NOT approved: any VPS Update, compose
change on the VPS, or deploy.

## 0. Preconditions (all must be true before step 3)

| # | Precondition | State today |
|---|---|---|
| P1 | D4 (backup work-directory lock) merged to main | **DONE**: merge 5fb43563c3e55c63e980fec052be19e270c206ca; main tests 684 passed + 3 expected fail; main CI test + image green; image `:5fb4356…` = sha256:0531356dd56a61b044b8a9e0311e26cb8138c033834fa0bfd9348ccc1cf2617b. |
| P2 | Main CI green (test + image) on the commit to deploy, image published as `:<sha>` | The GC image must also contain the dashboard login, so `GC_IMAGE_TAG` = the main merge commit of 2702ccb (compose + login), after its CI is green. Needs a separate merge approval. |
| P3 | Owner has confirmed in hPanel that the project env has `IMAGE_TAG=57591ebd940b0f2bd24e06b3abda80963b2af68b` | Not verified (agent may not read the env). |
| P4 | Owner decisions D-1, D-2, D-3 below are made | **DONE** (2026-12-09) |
| P5 | Dashboard login restored and tested | Done on branch (2702ccb), security review pending; not merged |
| P6 | `DASHBOARD_PASSWORD` in the hPanel env is ≥ 16 random characters | Owner check (it was left in the env on 12-06; length unknown to the agent) |
| P7 | VPS traefik: the `traefik` project runs `traefik:latest` (unpinned; seen read-only 2026-12-09). The SEC-DASH-01 guard relies on its docker provider skipping unhealthy containers (default in v2/v3; CI proves it on v3.1.2). Owner checks the running version in hPanel; pinning traefik is a separate VPS change (approval) | Open |

## 1. Current image and rollback point

- All services run `ghcr.io/aliercankonus/dailybot:57591ebd940b0f2bd24e06b3abda80963b2af68b`.
- **Rollback point: `57591ebd940b0f2bd24e06b3abda80963b2af68b`** (previous: `0496ae9506854ff6c8c208c9fd55e6a62a29a2cf`).
- Database rollback is not needed: the only schema change since 57591eb is
  `CREATE TABLE IF NOT EXISTS candle_confirmations`, `CREATE TABLE IF NOT EXISTS backup_runs` and one
  index. The old code ignores them. The new `candleConfirm:*` / `candleAuditStats:*` rows in
  `trader_gc.bot_state` are ignored by the old code too.

## 2. The shared IMAGE_TAG problem → decision D-1

`IMAGE_TAG` is project-wide. Deploying the new image with it moves **A, TS, the APIs, repair,
report and liquidations too**. That breaks the GC → TS → A order.

| Option | What changes | Pro | Con |
|---|---|---|---|
| **(a) per-service GC tag (recommended)** | Compose: `engine-st`, `api-st` and `migrate` use `${GC_IMAGE_TAG:?…}`; everything else keeps `${IMAGE_TAG:?…}` = 57591eb | Only GC moves; A and TS keep running untouched; rollback = point GC_IMAGE_TAG back | Small compose change (needs a test, like `composeImageTag.test.ts`); two tags to keep track of |
| (b) whole-project upgrade | `IMAGE_TAG=<new sha>` | No compose change beyond D1 | A (testnet) and TS get final-candle confirmation at the same time; violates the agreed order |

`migrate` on the new image is safe for the old services because the schema diff is additive only
(section 1). The engines wait for `migrate` (`x-mig`).

## 3. New compose configuration

The repo compose (`docker-compose.vps.yml` on main) differs from the VPS compose in:
1. **D1:** `image: …:${IMAGE_TAG:?IMAGE_TAG must be set to a commit sha (no :main fallback)}`. The VPS
   still has `${IMAGE_TAG:-main}`: a Hostinger "Update" with `IMAGE_TAG` unset today would silently
   move every engine to `:main` (724978d). **No Update/recreate before this compose is in place.**
2. A new `backup` service (and `bkwork` volume) → decision D-2.
3. With option (a): the `GC_IMAGE_TAG` lines (to be written and tested on the branch after approval).

**Decision D-2: backup service.** It exists only in the new image (not in 57591eb). Unconfigured
(`BACKUP_S3_URL`/`BACKUP_KEY` empty) it is unhealthy and writes a failed `backup_runs` row every 6 h.
- (recommended) Leave it **out of this deploy** (compose profile `backup`, not started) until the B2
  secrets are entered by the owner in hPanel and the restore-test gate (docs/BACKUP.md, Q3/Q4) has passed.
- or: the owner enters the B2 secrets in hPanel, and it starts with GC_IMAGE_TAG. D4 is then required (P1).

## 4. IMAGE_TAG pinning

- Every tag is a full 40-char commit sha. Never `main`, never `latest`.
- The new compose fails closed when a tag is missing or empty (D1 test).
- Target values: `IMAGE_TAG=57591ebd940b0f2bd24e06b3abda80963b2af68b`, `GC_IMAGE_TAG=<D4 merge commit sha>`.
- After deploy, the agent checks with the read-only `vps_docker_list` that each container runs the
  expected digest/tag (no env read).

## 5. Deploy method (secret-safe) → decision D-3

The agent never sends a compose with secret values (CLAUDE.md Authority; no `vps_docker_create`
with env).
- (recommended) **[OWNER]** The owner pastes the new compose and sets `GC_IMAGE_TAG` in hPanel Docker
  Manager, then presses Update. The agent watches with read-only tools only.
- or **[APPROVAL]** The owner updates compose and env in hPanel; the agent runs `vps_docker_update` after
  a separate approval. It is a pull + recreate of the whole project. With option (a), A and TS are
  recreated on the same 57591eb image (a restart, no code change). Open positions are re-adopted at startup
  (reconcile + protectOrClose).

## 6. D4 backup conflict risk

Without D4, a manual `--once`/`--restore` in the backup container during the daily dump could sweep
the running backup's files. D4 adds a PostgreSQL advisory lock per work directory, taken before the
sweep. It is released when its holder dies. Tests: 7 lock tests, 7 of 7 mutations killed, security review with
4 minor findings fixed (c52c7f3). The remaining limits are in docs/BACKUP.md ("One run per work directory").
D4 matters only if the backup service runs. **D4 still goes to main first (owner rule: "D4 kapanmadan
deployment istemiyorum").**

## 7. GC health checks (agent, read-only, after deploy)

Containers (`vps_docker_list`): `engine-st`, `api-st`, `migrate` (exited 0) on GC_IMAGE_TAG; all
others unchanged on 57591eb and healthy. The engine healthcheck goes unhealthy after 5 min without a successful tick.

API `127.0.0.1:8082` (on the VPS, read-only): `GET /health`, `/status`, `/positions`, `/events`, `/signals`.

SQL (SELECT only, `trader_gc`):
```sql
-- first-hour / first-day checks
SELECT kind, level, count(*) FROM events WHERE created_at > :deploy_ms GROUP BY 1, 2 ORDER BY 3 DESC;
SELECT status, count(*), percentile_disc(0.5) WITHIN GROUP (ORDER BY confirm_delay_ms) AS p50_ms,
       percentile_disc(0.95) WITHIN GROUP (ORDER BY confirm_delay_ms) AS p95_ms, max(confirm_delay_ms)
  FROM candle_confirmations WHERE first_observed_at > :deploy_ms GROUP BY status;
SELECT key, value FROM bot_state WHERE key LIKE 'candleAuditStats:%';
```

| Check | Expected | When |
|---|---|---|
| migrate exit 0, engine-st healthy | yes | +5 min |
| one `candle_confirmations` row per symbol per closed 1h candle | yes | +2 h |
| `CONFIRMED` share | ≥ 95 % of candles | daily |
| confirm delay p50 / p95 | ~30–45 s / < 120 s | daily |
| `CANDLE_UNCONFIRMED` | rare, never on two candles in a row per symbol | daily |
| `CANDLE_REVISED` | logged with both payloads; decision taken on the revised candle | each occurrence |
| `CANDLE_REVISED_AFTER_CONFIRM`, `CANDLE_STATE_INVALID`, `CANDLE_AUDIT_FAILED` | 0 | daily |
| `CANDLE_READ_INVALID` | only isolated (exchange hiccup) | daily |
| `DATA_STALE` | 0 | daily |

## 8. Final-candle confirmation delay

The 30/15 rule (≥30 s after close, ≥15 s between the two identical reads) is unchanged. R4 backtest,
GC OOS expectancy: 0.434R base, 0.395R at +60 s, 0.421R at +120 s (PF 1.54 / 1.46 / 1.51). Paper must
show the real delay distribution. A p95 above 120 s is a finding to investigate. It is not an automatic rollback.

## 9. Dashboard exposure (owner: login restored)

The dashboard is public through traefik (`DASHBOARD_HOST`, Let's Encrypt) and has had no login since the
12-06 deploy. Owner decision 2026-12-09: open external access is not accepted; HTTP Basic auth is
restored (2702ccb, reverse of the removal commit fce67e7). `DASHBOARD_PASSWORD` must be ≥ 16
characters, otherwise only the dashboard container exits (fail closed, nothing else stops). Every
route except `/health` needs the login; 10 failed attempts lock the IP; no write endpoints. The
dashboard therefore runs `GC_IMAGE_TAG` (57591eb has no login code), and **`GC_IMAGE_TAG` must be
the login commit or later**. Guard (security review SEC-DASH-01): the dashboard healthcheck passes
only when `/` answers 401. An image without the login answers 200 and becomes unhealthy, and traefik
does not route to unhealthy containers. After Update, `curl -I https://<DASHBOARD_HOST>/` must return 401. The old 127.0.0.1:8090 port stays for an SSH tunnel.

## 10. Kill switch and stop protection

- Unchanged: protectOrClose, the REDUCE/EXIT obligations and the kill switch run in phase 1 of every tick, and they
  **never wait** for the candle confirmation (review S1, tests in `candleConfirmEngine.test.ts`).
- Checks: every open GC position has a stop (`/positions` + no `STOP_MISSING`, `STOP_FAILED`,
  `STOP_PLACEMENT_FAILED`, `PROTECTION_UNKNOWN`); `KILL_SWITCH_ON` = 0 unexpected.
- Before deploy the agent records `GET /status` (kill switch state, open positions) as the baseline. The kill switch
  is not toggled by the agent.

## 11. Rollback criteria (any one → owner is told at once; rollback = GC_IMAGE_TAG back to 57591eb)

1. engine-st unhealthy > 15 min, or crash loop.
2. A GC position without a stop, or any `STOP_PLACEMENT_FAILED` / `PROTECTION_UNKNOWN` that does not clear on the next tick.
3. Unexpected `KILL_SWITCH_ON`.
4. `CANDLE_REVISED_AFTER_CONFIRM`, `CANDLE_STATE_INVALID` or `CANDLE_AUDIT_FAILED` > 0.
5. No strategy decision for > 3 consecutive closed candles on a symbol (`UNCONFIRMED`/`INVALID` streak).
6. A, TS or any other service changes image or becomes unhealthy because of the deploy.
7. Duplicate entry (two non-reduce orders for one signal).

The rollback itself is a VPS action and needs owner approval (or the owner does it in hPanel).

## 12. Evaluation and issue #1 (PF fragility 1.48 → 1.33)

- R3: a ±0.04 % close shift moved GC's full-period PF from 1.48 to 1.33. GC is sensitive to
  the exact close. Issue #1 stays open. No GC parameter change (3 ATR frozen).
- Paper record, weekly: trades, win rate, PF, E(R), max DD, against the backtest
  (OOS PF 1.54, E 0.434R, win rate 30.5 %, ~164 trades / 2 years ≈ 1.6 per week).
- Signal comparison: for every closed candle, the paper decision against a backtest on the same
  candles, so a mismatch is attributed to timing and not to luck.
- **Minimum before TS/A:** (superseded for the TS/A rollout by the owner decision of 2026-12-14, see PROGRESS.md; it remains the GC strategy-evaluation minimum) owner review after ≥ 4 weeks AND ≥ 20 closed GC trades (whichever is later),
  with zero rollback criteria hit. PF from 20 trades is noise. The review checks process health and
  backtest agreement, not profitability.

## 13. hPanel change list and checklists (D-3: the owner pastes, the agent prepares and watches)

**File to paste:** `docker-compose.vps.yml` from main at the approved merge commit (never from a branch).

**Env changes in hPanel (owner; values never sent to the agent):**
| Variable | Value |
|---|---|
| `IMAGE_TAG` | unchanged: `57591ebd940b0f2bd24e06b3abda80963b2af68b` (verify) |
| `GC_IMAGE_TAG` | new: the approved main merge sha (40 chars) |
| `DASHBOARD_PASSWORD` | must exist, ≥ 16 random characters (verify) |
| `BACKUP_S3_URL`, `BACKUP_KEY` | not needed yet (backup not started) |

**What changes, resolved per service** (`docker compose config`, 57591eb compose → new compose):
| Service | Change |
|---|---|
| migrate | image 57591eb → GC_IMAGE_TAG (one-shot; additive schema) |
| engine-st (GC) | image 57591eb → GC_IMAGE_TAG |
| api-st (GC) | image 57591eb → GC_IMAGE_TAG |
| dashboard | image → GC_IMAGE_TAG; gets DASHBOARD_USER/DASHBOARD_PASSWORD (login) |
| engine (A), engine-gls (TS), api, api-gls, liquidations, repair, report, release, db | **unchanged** config and image |
| backup | defined under profile `backup`, **not created** |

Note: the 57591eb compose is assumed to be the one in hPanel (deployed 2026-12-06). If hPanel shows a
different file, stop and tell the agent. An Update may restart unchanged services; that is a restart on
the same 57591eb image, and positions are re-adopted at startup.

**Before Update (owner + agent):**
1. [agent] `vps_docker_list`: record every container's image and status (all 57591eb, healthy).
2. [agent] `GET /status` on A, GC and TS (8081/8082/8083): kill switch state, open positions, last tick; GC `/positions` stops.
3. [agent] SELECT baseline in `trader_gc`: open positions, last event id, `bot_state` keys.
4. [owner] hPanel: `IMAGE_TAG` = 57591eb…, `GC_IMAGE_TAG` set, `DASHBOARD_PASSWORD` ≥ 16 chars.
5. [owner] Make sure no 1h close is less than ~5 minutes away (GC acts on the close).

**After Update:**
1. [agent] `vps_docker_list`: migrate exited 0; engine-st, api-st, dashboard on GC_IMAGE_TAG and healthy; every other container on 57591eb; no `backup` container.
2. [agent] GC `/health`, `/status`: kill switch as before, positions as before, each with a stop.
3. [agent] Dashboard container healthy (its healthcheck needs `/` = 401); `curl -I https://<DASHBOARD_HOST>/` = 401, `/health` = 200 (owner checks the login works in a browser).
4. [agent] A and TS `/status`: unchanged, ticking.
5. [agent] +2 h: `candle_confirmations` rows for both symbols; section 7 checks. +24 h report.
6. Any rollback criterion (section 11) → tell the owner; rollback = `GC_IMAGE_TAG=57591ebd940b0f2bd24e06b3abda80963b2af68b` in hPanel + Update (the old image has no login: the dashboard would be open again, so roll back the dashboard only together with a decision).

## 14. Step order (each [APPROVAL] separate)

1. ~~[APPROVAL] Merge D4 to main → CI green → image published~~ DONE (5fb4356).
2. ~~Owner decisions D-1, D-2, D-3~~ DONE. Compose + dashboard login on the branch (2702ccb), tested, under security review → [APPROVAL] merge → CI → image = GC_IMAGE_TAG.
3. Backup/restore and B2 preparation (D-2): B2 keys in hPanel, a real backup, an isolated restore test, restore integrity verified; only then the `backup` profile is enabled ([APPROVAL]).
4. [OWNER] hPanel check (P3, P6). The agent records the baseline (section 13).
5. [APPROVAL] Final GC paper deployment approval → the owner pastes and Updates (D-3).
5. Agent: health checks at +5 min, +2 h, +24 h. Report in Turkish.
6. Weekly GC paper report → owner review → only then a TS plan.

## 15. Final checklist (refreshed 2026-12-10; nothing done on the VPS)

What changed since sections 0-14 were written:
- Step 2 is DONE: compose (GC_IMAGE_TAG) + dashboard login merged as 8eff1df (owner-approved 2026-12-09).
- Step 3 (backup) is DONE differently: the daily backup runs as the **separate** compose project
  `dailybot-backup` (since 2026-12-10, heartbeat live). The `backup` service under profile `backup` in
  `docker-compose.vps.yml` must **never** be enabled (it would be a second, unmonitored backup).

**Proposed `GC_IMAGE_TAG` = `a211a6788f75cca272ccfddf47210d239b3208e2`** (current main).
- Main CI on it: test success, image success. ghcr `:a211a67…` = `:main` = sha256:edd4032f5f72fc3161726fcc20f582eafa97e3bad9ebf08a3fd26e938ab22543.
- Code diff against 8eff1df: only `src/backup/*`, `src/cli/backup.ts` and one dependency (pg-connection-string); the GC engine, API and dashboard code is the same as 8eff1df.
- Schema diff against the live 57591eb: additive only (`candle_confirmations`, `backup_runs`, one index; all `IF NOT EXISTS`).
- Rollback stays `57591ebd940b0f2bd24e06b3abda80963b2af68b` (sha256:65c9a5c2ad9dc3af4a8a346327a65a0bf0bd41aff45fc76fd68c135dbe2f7f80); the dashboard would lose its login on rollback (section 13 item 6).

**File to paste:** `docker-compose.vps.yml` from main a211a67, sha256 `5d63acee7f7d6e5373439b6a1c5f2e2813314fe07ba74c001a73c11c51c57187` (unchanged since 8eff1df).

**Open preconditions (owner):**
| # | Check | Who |
|---|---|---|
| P3 | hPanel env `IMAGE_TAG` = `57591ebd940b0f2bd24e06b3abda80963b2af68b` | owner reads it in hPanel, says only yes/no |
| P6 | `DASHBOARD_PASSWORD` exists and is ≥ 16 random characters | owner (value never sent) |
| P7 | running traefik version (unpinned `traefik:latest`; not to be pinned or changed, owner rule) | owner reads it in hPanel; only documented |
| P8 (new) | agent read access for the baseline and the +5 min/+2 h/+24 h checks: the Hostinger connector needs to be signed in again (refused 2026-12-10) | owner |
| P9 (new) | time window: not 01:45-03:00 UTC (daily backup 02:17), and no 1h close within 5 minutes | owner + agent |

**New risk to watch (backup project on the shared network):** `dailybot-backup` is attached to the
external network `dailybot_default`. A normal pull + `up -d` keeps the network. If hPanel's Update tears
the project down (`down`), Docker cannot remove a network with an active endpoint, and the Update may
fail midway. Rule: if the Update reports a network error, stop and tell the agent; do not delete
the network or the backup container. After the Update, `dailybot-backup-db-backup-1` must still be
running and healthy (the vps-ops `status` op shows this, or the read-only container list), and the next
healthchecks.io ping must arrive.

**Order (each [APPROVAL] separate):**
1. [OWNER] P3, P6, P7, P8 answered.
2. [agent, read-only] baseline (section 13 "Before Update" items 1-3) plus backup container health.
3. [APPROVAL] final GC paper deploy approval (not real money; A and TS stay on 57591eb).
4. [OWNER] hPanel: paste the compose, add `GC_IMAGE_TAG`, Update (D-3).
5. [agent, read-only] section 13 "After Update" + backup container still healthy; +2 h and +24 h report in Turkish.
