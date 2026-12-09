# B2 backup and isolated restore test plan (draft for owner approval)

Status: **PLAN ONLY, 2026-12-09.** Nothing here has been done. Every [OWNER] step is done by the owner
(secret values never reach the agent). Every [APPROVAL] step needs its own explicit approval.
Owner rule D-2 (2026-12-09): the automatic backup service stays off until the B2 keys are in hPanel,
a real backup has been taken, an isolated restore test has passed and restore integrity is verified.
How the backup works: docs/BACKUP.md (single source; this plan only orders the steps and the evidence).

## 0. Preconditions

| # | Precondition | State |
|---|---|---|
| B0 | D4 (work-directory lock) on main | DONE (5fb4356) |
| B1 | GC compose + dashboard login merged to main; its image published (`GC_IMAGE_TAG`) | Branch, waiting for merge approval |
| B2 | GC paper deploy done or not: **independent**. The backup only needs an image with the backup code, which is any sha from 5fb4356 on. | — |
| B3 | No migrate by hand around the backup (docs/BACKUP.md "Known behaviour") | rule |

## 1. Bucket and keys [OWNER]

Follow docs/BACKUP.md → Storage:
1. A private Backblaze B2 bucket, used only for these backups.
2. Object lock with 35-day retention (option A), or versioning that keeps old versions 35 days (option B). Lifecycle exactly as in the table there.
3. An application key limited to this bucket: read + write + list, **no delete**.
4. Encryption key `openssl rand -base64 32`. Keep two copies outside the VPS (a password manager and an offline copy).
5. Read back the lock, lifecycle and key capabilities in the B2 panel. Tell the agent **what was found**, never the values. The agent records it in PROGRESS.md.

## 2. Env in hPanel [OWNER]

In `dailybot` → Environment, add `BACKUP_S3_URL` and `BACKUP_KEY`. Nothing starts from this alone: the `backup` service is under the `backup` profile.

## 3. First real backup, as a one-shot [APPROVAL] → decision B-1

A single run, without starting the daily service. Options:

| Option | How | Notes |
|---|---|---|
| **(a) recommended** | [OWNER] VPS terminal (hPanel browser terminal or SSH), in the dailybot project folder: `docker compose -p dailybot --profile backup run --rm backup node dist/cli/backup.js --once` | One container, exits after the run, removed. No other service is recreated. The agent has no SSH (CLAUDE.md). |
| (b) | Add a `backup-once` service (profile `backup-once`, `--once`, `restart: "no"`) and set `COMPOSE_PROFILES=backup-once` in hPanel for one Update | Needs a compose change. Unverified whether hPanel passes `COMPOSE_PROFILES` to compose. An Update can touch other services. |

**Evidence (agent, read-only):**
- The run's log ends with `BACKUP OK` (the owner pastes the last lines; they contain no secrets: the code never echoes the URL or the key).
- `SELECT * FROM backup_runs ORDER BY id DESC LIMIT 3` in `trader`: `ok` = true, `stamp`, `databases`, `bytes`, `snapshot_spread_ms`, no `error`.
- Every database listed (trader, trader_a, trader_a_testnet, trader_gc, trader_ts, …).
- During the run the engines keep ticking: no gap in the engine heartbeat, healthy containers, no `DATA_STALE`.

## 4. Isolated restore test [APPROVAL]

[OWNER] A separate hPanel Docker project `dailybot-restore-test` from `docker-compose.restore-test.yml` (main), with:
- `IMAGE_TAG` = the same sha as the backup image;
- `BACKUP_S3_URL`;
- `BACKUP_KEY` **taken from the password-manager copy, not from the VPS**. This proves that the stored key is the right one.

Result: the `restore` service log ends with `RESTORE TEST PASSED` (exit 0), plus per-database rows/seconds/smoke test and `rtoSeconds`. Then the owner deletes the project. Its database is in RAM (tmpfs) and its work volume belongs to that project.

## 5. Restore integrity: what PASSED means

The restore checks, per database (docs/BACKUP.md → Restore test):
- manifest HMAC signature;
- sha256 of the encrypted and the decrypted dump (the GCM tag rejects a wrong key or any change);
- `pg_restore --exit-on-error`;
- every table's row count equals the manifest;
- columns, types, constraints and indexes equal the manifest;
- a content digest of the critical engine tables (positions, events, bot_state, engine_accounts, pnl_corrections, equity, signals);
- indexes valid, constraints validated, sequences at or above the max key;
- an app smoke test: today's `schema.sql` applied in a rolled-back transaction, then the PgRepo read paths.

The automated tests prove that a dropped FK, a dropped index, a sequence set back and one changed position row are each reported, even with equal row counts.

The agent records the following in PROGRESS.md: stamp, databases, rows, `rtoSeconds`, `snapshotSpreadMs`, PASS/FAIL. The RTO row in docs/BACKUP.md is also filled in.

## 6. Proof that production is not touched (owner item 5)

**Automated, before any VPS step:**
- `test/restoreTestCompose.test.ts` checks the restore-test project:
  - it has only `restoredb` + `restore`;
  - no external network or volume, no published port, no `network_mode`;
  - no `DATABASE_URL`;
  - the restore target is `restoredb`, whose data is on tmpfs;
  - the image tag is required (`:main` fallback removed, 2026-12-09).
  - A separate project has its own network, so the live host `db` does not resolve inside it.
- The code refuses unsafe targets (`assertIsolatedTarget`, `assertEmptyServer`, `test/backup.test.ts`): it refuses host `db`, the host:port of `DATABASE_URL` and any server holding a non-restore database. It never overwrites an existing `restore_*`.
- CI image-check: inside the real image, a restore into the live server is refused.

**Runtime, on the VPS (agent, read-only, before and after step 4):**

| Check | Expected |
|---|---|
| `vps_docker_list` for `dailybot`: container ids, created time, status, image | identical before/after (nothing recreated or restarted) |
| live `SELECT datname FROM pg_database` | identical; no `restore_*` in the live server |
| live `pg_stat_activity` during the test | no session from the restore project (only the dailybot services' clients) |
| GC/A/TS `/status` | kill switch, open positions and stops unchanged; ticks continue |
| `bkwork` volume | not mounted by the restore project (its own `work`) |

## 7. Enabling the automatic backup [APPROVAL] (only after 3–6 pass)

A compose change on main removes `profiles: [backup]`, or hPanel sets `COMPOSE_PROFILES=backup` if that turns out to work. The owner pastes it and runs Update. Checks:
- the service is healthy;
- the first scheduled run (02:17 UTC) is recorded in `backup_runs`;
- the daily report section "database backup" shows no CHECK line.

A restore test then repeats monthly. That is a separate decision.

## 8. If something fails

- **Backup fails:** a run without a manifest is never restorable (the manifest is written last), so nothing half-made is used. The engines are unaffected. Fix the cause, then repeat step 3.
- **Restore test fails:** the backup is not trusted. The automatic service stays off, the cause is reported, and no live data was touched (section 6).
- **Wrong key:** the restore stops at the first decrypt with "wrong key or modified". Check the password-manager copy.

## 9. Order

1. [APPROVAL] Merge the GC compose + login change (B1).
2. [OWNER] Steps 1–2.
3. [APPROVAL] Step 3 (decision B-1), then the agent's evidence.
4. [APPROVAL] Step 4, then the agent's runtime checks (section 6) and the integrity record (section 5).
5. [APPROVAL] Step 7.
