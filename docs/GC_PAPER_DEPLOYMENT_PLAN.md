# GC paper deployment plan (draft for owner approval)

Status: **PLAN ONLY, 2026-12-09.** Nothing in this document has been done on the VPS. Every step
marked [OWNER] or [APPROVAL] needs the owner's separate explicit approval (CLAUDE.md → Authority).
Order stays GC → TS → A. TS and A are out of scope until GC paper results have been evaluated.

## 0. Preconditions (all must be true before step 3)

| # | Precondition | State today |
|---|---|---|
| P1 | D4 (backup work-directory lock) merged to main | Fixed on branch `claude/final-candle-confirm` (835745a + c52c7f3), security-reviewed, **not merged**. Needs a main-merge approval. |
| P2 | Main CI green (test + image) on the commit to deploy, image published as `:<sha>` | Green for 724978d. Must be re-checked for the D4 merge commit. |
| P3 | Owner has confirmed in hPanel that the project env has `IMAGE_TAG=57591ebd940b0f2bd24e06b3abda80963b2af68b` | Not verified (agent may not read the env). |
| P4 | Owner decisions D-1, D-2, D-3 below are made | Open |
| P5 | Dashboard external exposure checked (section 9) | Open |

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

## 9. Dashboard exposure

The dashboard is public through traefik (`DASHBOARD_HOST`, Let's Encrypt) and has had no login since the
12-06 deploy. This deploy does not change it, but it must be **checked before deploy** (P5). Options for the owner:
restore the login, bind it to 127.0.0.1 only, or accept and record the risk.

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
- **Minimum before TS/A:** owner review after ≥ 4 weeks AND ≥ 20 closed GC trades (whichever is later),
  with zero rollback criteria hit. PF from 20 trades is noise. The review checks process health and
  backtest agreement, not profitability.

## 13. Step order (each [APPROVAL] separate)

1. [APPROVAL] Merge D4 to main → CI green → image `:<sha>` published (P1, P2).
2. Owner decisions D-1, D-2, D-3, P5. The agent writes and tests the compose change on the branch → [APPROVAL] merge.
3. [OWNER] Verify `IMAGE_TAG` in hPanel (P3). The agent records the baseline (`/status`, `vps_docker_list`).
4. [OWNER]/[APPROVAL] Deploy per D-3.
5. Agent: health checks at +5 min, +2 h, +24 h. Report in Turkish.
6. Weekly GC paper report → owner review → only then a TS plan.
