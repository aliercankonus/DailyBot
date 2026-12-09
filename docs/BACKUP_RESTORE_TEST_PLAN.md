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

## 2. Where the backup values live for now [OWNER]

**Not in hPanel yet:** saving the project env in hPanel can lead to an Update, and an Update is not
approved. For steps 3–4 the values sit in a root-only file on the VPS (`/root/dailybot-backup.env`,
mode 600, step 3a). They move into the hPanel env together with the approved compose deploy
(GC plan), before the automatic service is enabled (step 7).

## 3. First real backup, as a one-shot (decision B-1: option (a) APPROVED by the owner, 2026-12-09)

**Correction 2026-12-09:** the earlier command (`docker compose --profile backup run backup`) only
works once the new compose is in hPanel. That is a deploy, and it is not approved. The live compose
is still the 57591eb version, which has no backup service. The one-shot therefore uses `docker run`
with the merged image. It needs no compose change, no hPanel Update, no migrate and no restart.

What the run does to production: it opens connections to the live `db` and takes **read-only**
snapshots (`REPEATABLE READ READ ONLY` + `pg_dump --snapshot`) plus a session advisory lock. It
writes nothing to the live database. The one exception is the status row in `backup_runs`; that
table does not exist yet on the 57591eb schema, so the run logs `backup status not recorded` and
still succeeds (the error is caught). It uploads encrypted dumps to B2, nothing else.

**3.0 Before the run (mandatory):**
- [agent, read-only] `vps_docker_list` snapshot: the 13 dailybot containers' ids, status, up time, image (9 running healthy, 4 exited one-shots), plus the last engine ticks in the logs.
- [OWNER] B2 panel: private bucket; Object Lock **enabled** with default retention 35 days (**owner decision 2026-12-09: compliance mode**; governance can be lifted by an account with bypass rights, compliance by nobody until the date; storage of each object is paid for the 35 days either way); the application key's capabilities are list/read/write files and **no deleteFiles**; two independent off-VPS copies of `BACKUP_KEY` exist.
- Timing: not at minutes :58–:05 of an hour (GC acts at each 1h close, A/TS at 4h closes), not near 02:17 UTC.

**[OWNER] VPS terminal, as root, after the owner's operation approval.** The steps are one tested
script, `deploy/backup-once.sh` (owner review 2026-12-09: pipefail and an explicit exit code, the
live URL without re-encoding, cleanup split by outcome):
```sh
# a) the two backup values in a root-only file (BACKUP_S3_URL=..., BACKUP_KEY=... ; docs/BACKUP.md Storage)
install -m 600 /dev/null /root/dailybot-backup.env && nano /root/dailybot-backup.env
# b) the script, from the reviewed commit (or pasted with nano), checked against the sha256 the agent reports
sha256sum /root/backup-once.sh
# c) run it
bash /root/backup-once.sh; echo "exit=$?"
```
What the script does, in order. Every check that fails stops it before any container runs (exit 2):
1. `/root/dailybot-backup.env` exists, is mode 600 and has both lines; the `dailybot_default` network exists.
2. **Database URL:** taken with `docker inspect` from the running `dailybot-engine-st-1` (its
   `REGISTRY_DATABASE_URL`). That is exactly the string production connects with today, so the
   password is not re-encoded or re-parsed from `.env`. It is written to a mode-600 file and removed on exit (trap).
3. **Preflight, read-only:** one container connects with node-postgres and runs `pg_dump --schema-only` to
   `/dev/null` through `pgEnv`, the same two code paths the backup uses. This is the check with the real production
   password, on the VPS, before anything else. On failure: exit 1, no volume, no backup.
4. **Backup:** `backup.js --once` with a new work volume `dailybot-backup-once-<time>`. The exit code is taken with
   `pipefail` (tee cannot hide it) and written to the log.
5. **Cleanup by outcome:**
   - exit 0 **and** a `BACKUP OK` line: the volume is removed;
   - anything else (including `BACKUP OK` with a non-zero exit): the volume and the log are **kept** for inspection,
     and the script prints both names. The volume can hold an unencrypted partial dump: remove it after inspection.
   - The database-URL file is removed in every case.
6. Nothing secret is printed or put on a command line: values travel only in `--env-file` files.

**Tests of the script** (the same file the owner runs):
- `test/backupOnce.test.ts`: a stubbed `docker` covers success, backup failure, `BACKUP OK` with a non-zero exit,
  exit 0 without `BACKUP OK`, preflight failure and four bad inputs. No secret appears in argv or the log.
  7 deliberate breakages of the script (pipefail, trap, exit-code check, cleanup, umask, mode check) are all caught.
- CI image-check `test/e2e/backup-once-ci.sh`: the real script, the image built from the commit, a real
  PostgreSQL and a fake S3. The URL is written raw, as compose does, for a **read-only role**
  (`pg_read_all_data`), with the password `Pa@ss:w0rd+=&!~*$x pct%zz`. It covers success (status row not
  recorded, because the role cannot write), backup failure (evidence kept) and a wrong password (preflight stops it).
- `test/backupDbUrl.test.ts` (PostgreSQL): 15 passwords with `@ : + = & ! $ ; space ' " \ % # / ? [] {}` and
  Unicode. node-postgres, pg_dump and the per-database URLs never disagree, and a percent-encoded URL always
  works. **Found and fixed:** a raw `%` not followed by two hex digits let node-postgres connect while pg_dump
  failed. `pgEnv` now uses node-postgres's own parser (`pg-connection-string`, the same version, now a pinned
  direct dependency). CI then found a second case: `withDb` re-serialized the URL and changed a raw password holding
  `%zz` together with `: = space`; it now replaces only the path (`test/backupWithDb.test.ts`). Both fixes are
  in main **a5f43a5** (owner merge approval 2026-12-09, main CI green). **Image for the backup:**
  `ghcr.io/aliercankonus/dailybot:a5f43a502944460ef007c35f92f36c75a7751df6@sha256:5b826f9a96fea8e9252f7c97af915cbfd9bea52d9503b6f358ff53747d30b8fc`
  (pinned by digest in the script). **Do not use 8eff1df for the backup:** it lacks both fixes.

**Read-only database user (recommended, separate approval):** the backup only needs to read. A
dedicated role (`CREATE ROLE ... LOGIN; GRANT pg_read_all_data`) would take the write privilege away from the
backup. The CI run proves that such a role works. Creating it on the live server is a production change, so
the first run uses the existing `trader` URL.

**What "BACKUP OK" proves (code: src/backup/run.ts `backupLocked`; any failed check throws, nothing later runs and no manifest is written):**
| Check | How |
|---|---|
| pg_dump succeeded | client tools run through `run()`, which rejects on a non-zero exit code |
| dump is readable | `pg_restore --list` on the dump (exit code checked) |
| encryption correct | AES-256-GCM, then a full decrypt pass must give back the dump's sha256 |
| upload intact | the PUT is signed with the file's SHA-256 (`x-amz-content-sha256`) and sends `Content-MD5`; the server refuses a body that does not match; HTTP 200 required |
| object landed | `HEAD` size must equal the encrypted size |
| set complete | the HMAC-signed `manifest.json` is written last, only after every database passed |
| plaintext gone | the plain dump is deleted right after encryption; the run directory is removed in `finally`, also on failure; step e removes the volume (covers a killed run) |

The full read-back of the remote objects (download, sha256, decrypt, restore, compare) is the restore test, step 4. Until it passes, the backup counts as written but not proven restorable.

**Evidence:**
- `exit=0`, and the log `/root/backup-once-<time>.log` ends with `RESULT: BACKUP OK`, after a `BACKUP OK` JSON line. That JSON holds the stamp, database names, bytes, rows and times, never a secret: the code never echoes the URL or the key, and errors are redacted. The owner pastes that line and any `error`/`warn` lines. `backup status not recorded` is expected (see above).
- Every database is listed (trader, trader_a, trader_a_testnet, trader_gc, trader_ts, dash_*, …).
- [agent, read-only] before/after: `vps_docker_list` shows the dailybot containers unchanged (same ids, up times, images, healthy). The engines keep ticking (logs). No `DATA_STALE`.
- [OWNER] in the B2 panel: objects under `<prefix>/<stamp>/` (one `.dump.enc` per database and `manifest.json`).
- [OWNER] **Retention on the uploaded objects, not only on the bucket** (owner, 2026-12-09). The backup code does not set or read retention: it relies on the bucket default, so this is checked by hand. For **every** object of the stamp (each `.dump.enc` and `manifest.json`): File Info shows Object Lock **on**, the expected mode, and a retain-until date about 35 days after the upload time. One object without retention = the backup is not protected: report it, do not delete anything, and fix the bucket default before the next run. Record the mode and dates in the evidence.
- [OWNER, optional, recommended] negative check on one object: in the B2 panel try "Delete" on that file version. Expected: refused while retention runs. In governance mode an account with bypass rights can still delete, so the refusal proves the lock only for the backup key (it has no deleteFiles anyway); compliance mode refuses everyone, including the owner, until the date.
- [agent, read-only] the 3.0 snapshot again: same container ids, up times growing, nothing restarted, recreated or stopped.

Option (b) (a `backup-once` compose service with `COMPOSE_PROFILES`) is dropped: it needs a compose change on the VPS.

## 4. Isolated restore test [APPROVAL]

[OWNER] A separate hPanel Docker project `dailybot-restore-test` from `docker-compose.restore-test.yml` (main), with:
- `IMAGE_TAG` = the same sha as the backup image (a5f43a502944460ef007c35f92f36c75a7751df6);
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
3. Step 3: method approved (B-1 (a), 2026-12-09). The owner runs it after steps 1–2; then the agent's evidence.
4. [APPROVAL] Step 4, then the agent's runtime checks (section 6) and the integrity record (section 5).
5. [APPROVAL] Step 7.
