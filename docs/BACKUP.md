# Database backup and restore (plan P0)

Status: on branch `claude/handoff-continuation-4dg4ec`, **not deployed** (owner hold 2026-12-03). Live stays 0496ae9.

P0 is closed only when all of these hold (owner 2026-12-03):
- a real backup was taken on the VPS and uploaded off-host;
- versioning or object lock and retention were checked in the bucket;
- decryption and checksums passed;
- every database was restored into a separate server;
- the integrity checks and the application smoke test passed;
- the restore time was recorded;
- this procedure is documented.

**Until then the backup is proven locally, not as disaster recovery.**

## What it does

The `backup` service (docker-compose.vps.yml) runs once at start and then every day at `BACKUP_AT` (UTC, default 02:17).
It backs up every connectable database on the server (trader, trader_a, trader_a_testnet, trader_gc, trader_ts, dash_*, …).
New databases are included automatically. It skips `postgres` and `restore_*`.
A database name that could not be restored fails the backup at once, not at restore time.

For each database, one after another:

1. `REPEATABLE READ READ ONLY` transaction: export a snapshot and record `snapshotAt`.
   In that snapshot it records:
   - the row count of every table;
   - the schema: every column with its type and NOT NULL, every constraint (PK, FK, unique, check) with its definition, every index with its definition;
   - a content digest of the critical engine tables (positions, events, bot_state, engine_accounts, pnl_corrections, equity, signals).
     - Each row's text, in fixed formats, is hashed to its own md5 (32 hex characters).
     - The two 64-bit halves of those row hashes are summed as exact numbers; the result is `rows:sumHigh:sumLow`.
     - It detects accidental differences: added, removed, duplicated or changed rows. It is not a defence against deliberate forgery (a sum of md5 values can be balanced on purpose); the dump checksums and the signed manifest are that defence.
     - The sum does not depend on row order and runs as a plain aggregate (no sort, no buffered text), so the server's memory does not grow with the table.
     - Measured: about 1.0 MB of private memory on a table with 75 MB of row text, 1.3 MB on 150 MB. The earlier sorted `string_agg` used 146 MB and 290 MB on the same tables.
     - On the same data it gives the same equal/different verdict as the earlier method in every tested case: changed value, NULL↔'', jsonb, 1 µs time change, deleted/added/duplicated row, swapped rows, empty table (`test/backupDigest.test.ts`).
2. `pg_dump -Fc --snapshot` dumps **that same snapshot**, so the facts and the dump describe the same instant while the engines keep writing.
3. `pg_restore --list` checks that the dump is readable.
4. AES-256-GCM encryption follows, then a decrypt pass checks that the encrypted file gives back exactly the dumped bytes (sha256).
5. Upload with Content-MD5, then `HEAD` checks the size.
6. Record `startedAt`, `snapshotAt` and `finishedAt`, and log the result. A failure logs the database and the ones already done.

Last, it writes the manifest `<stamp>/manifest.json`, which lists every database with its checksums, sizes, facts and times.
- It is signed with HMAC derived from the backup key.
- It is written only after every database succeeded, so a manifest means a complete set.

**Objects are written once and never overwritten.** There is no "latest" pointer; the restore lists the stamps. So the bucket can use object lock.

### Consistency across databases (stated explicitly)

Each database is **consistent in itself**: one snapshot covers both its facts and its dump.

The databases are dumped one after another, so **there is no single atomic instant across databases**.
The manifest and the `BACKUP OK` log carry each database's `snapshotAt` and `snapshotSpreadMs`, the gap between the first and the last snapshot.
Locally the gap was 0.3–0.5 s for 4 databases; in the CI image check it was 386 ms.

**Warning threshold (owner 2026-12-03): 60 s.**
- Above it the run logs `BACKUP WARNING` and the daily report shows the warning.
- The backup is **not** failed because of it.
- The actual gap is always reported.

Why this is acceptable:
- Every engine has its own database, and no foreign key or query crosses databases.
- The registry (`trader.engine_accounts`) changes only when an engine registers.
- After a restore, the engine reconciles with Binance, the source of truth, at start.

A cross-database atomic snapshot would need `pg_basebackup` / WAL archiving. That is a larger change and is not part of P0.

## Restore test: what is checked

`node dist/cli/backup.js --restore`, with `RESTORE_DATABASE_URL` set to an isolated, empty PostgreSQL.

1. **Find and verify the backup.**
   - Pick the newest complete stamp (incomplete runs have no manifest), or `BACKUP_STAMP`.
   - Check the signature.
   - Without an explicit stamp, the manifest must be at most 26 h old and list at least one database.
2. **Refuse an unsafe target.** It refuses:
   - the hosts `db` and `db.*`;
   - the host and port in `DATABASE_URL`;
   - a server holding any database other than its maintenance db and `restore_*`.

   An existing `restore_<db>` is never overwritten.
3. **For each database:**
   - encrypted sha256, then decrypted sha256 (the GCM tag rejects a wrong key or any change);
   - `pg_restore --exit-on-error` into `restore_<db>`;
   - row count of every table equals the manifest;
   - columns/types/nullability, constraints (PK, FK, unique, check) and indexes equal the manifest;
   - critical table contents equal the manifest (digest), so a changed row with an unchanged count is caught;
   - every index is valid and every constraint validated;
   - every owned sequence is at or above the max of its column (new inserts cannot collide with restored keys).
4. **Application smoke test.**
   - Engine databases: inside one transaction that is rolled back, apply **today's** `schema.sql`, the same migration the engine runs. Then call PgRepo's read paths: open positions, closed positions, PnL corrections, equity, bot state.
   - Other databases: read every table.
5. **Result.**
   - `RESTORE TEST PASSED` (exit 0) or `RESTORE TEST FAILED` (exit 1).
   - Per database: rows, seconds, the smoke-test result and every problem.
   - Overall: `rtoSeconds` and `snapshotSpreadMs`.

Test coverage: the automated tests damage a restored copy and assert that each of these is reported even though the row counts are equal:
- a dropped FK;
- a dropped index;
- a sequence set back;
- one changed position row.

## RPO / RTO

| | Target | Basis |
|---|---|---|
| RPO | ≤ 24 h | daily backup; a failed run is retried after 1 h; the container is unhealthy at 26 h without success |
| RTO | measured by the restore test (`rtoSeconds`) | locally 4 small DBs ≈ 1 s plus download; VPS: 8 s (owner run 2026-12-10, 7 DBs), 7 s (`restore-test` op 2026-12-12, stamp 20261212T021700Z, 7 DBs) |

What 24 h of loss means:
- Positions and stops live on Binance, and the engine reconciles at start.
- The data at risk is the bot's own history: trades, events and the equity curve. Binance can backfill part of it (repairTrades).

## Storage (owner setup; values never go into chat or git)

Any S3-compatible provider works; the code uses only PUT, GET, HEAD and LIST.
Recommended: **Backblaze B2** or **Cloudflare R2**. AWS S3 also works.
Check in the provider's panel that the chosen one offers the protection in step 2.

1. **Private bucket** outside Hostinger, used only for these backups.
2. **Protection against overwrite and delete**, in order of preference:
   - **A. Object lock** with a default retention of **35 days**. Offered by B2 and AWS S3; R2's equivalent is listed as "bucket lock rules", but the name is unverified, so check it in the panel. The backup never overwrites, so a lock does not interfere with it. Some providers allow object lock only when the bucket is created.
   - **B. Versioning without object lock** (minimum). An overwrite or hide then keeps the old data as a non-current version, which must itself be **kept 35 days** (see the table).
3. **Lifecycle, stated exactly.** The rule for non-current versions depends on step 2. **Do not combine B with a 1-day rule**: an attacker's overwrite would erase the real backup a day later.

   | | Current objects | Non-current versions (only after an overwrite or hide) |
   |---|---|---|
   | A. object lock 35 d | removed 36 days after upload (B2: `daysFromUploadingToHiding: 36`; S3/R2: expire after 36 days) | removed 1 day after becoming non-current (B2: `daysFromHidingToDeleting: 1`), never before the 35-day lock expires |
   | B. versioning only | removed 36 days after upload (B2: `daysFromUploadingToHiding: 36`) | **kept 35 days** after becoming non-current (B2: `daysFromHidingToDeleting: 35`; S3: `NoncurrentDays: 35`) |

   - Either way, about 35 daily backups are always kept and recoverable.
   - Nothing remains longer than about 37 days (A) or about 71 days (B).
   - Before the first restore test, read back the bucket's lock and lifecycle settings in the panel, and record what was found in PROGRESS.md.
4. **Access key**: limited to this bucket, with **read + write + list and no delete**. A stolen VPS key then cannot erase the backups, and the lock stops overwrites.
5. **Encryption key**: `openssl rand -base64 32`.
   - **Without it no backup can be restored.**
   - Keep two copies outside the VPS: a password manager, plus an offline copy (paper or USB) in a separate place.
   - The restore test proves the stored copy is the right key: take it from the password manager, not from the VPS.
   - Rotation: a new key applies to new backups only, so keep the old key until its last backup expires (36 days).
6. **hPanel → VPS → Docker Manager → dailybot → Environment**:
   - `BACKUP_S3_URL=https://<keyId>:<secret>@<s3 endpoint host>/<bucket>?region=<region>&prefix=dailybot`
     - URL-encode the key id and the secret if they contain `/`, `+` or `@`.
     - Example host for B2: `s3.eu-central-003.backblazeb2.com`.
   - `BACKUP_KEY=<the base64 key>`
   - optional `BACKUP_AT=02:17`

## Scope: what is and is not in the backup

**In scope:**
- every connectable database except `postgres` and `restore_*`: schema, data, sequences, indexes and constraints of each.

**Out of scope:**
- **The `postgres` database.**
  - It is the server's maintenance database.
  - The live server is created with `POSTGRES_DB=trader`, so the application never writes to `postgres`. The assumption is that it holds nothing.
  - If anything is ever stored there, it is lost on restore: move it into an application database.
- **Roles and other cluster-wide ("global") objects**: roles and their passwords, role memberships, tablespaces, cluster settings. `pg_dump` dumps one database and never includes them; `pg_dumpall --globals-only` would, but it is not used.
  - The live server has one role, `trader`, created by the postgres image from `POSTGRES_USER` / `POSTGRES_PASSWORD`.
- **Ownership and grants.**
  - Dumps are taken and restored with `--no-owner --no-privileges`.
  - The restored objects belong to the role that runs the restore. No ALTER OWNER or GRANT from the old server is replayed.

**Roles on a new server:**
- Start `postgres:16` with `POSTGRES_USER=trader`, `POSTGRES_PASSWORD=<new password>` and `POSTGRES_DB=trader`. This creates the only role the application uses.
- Run the restore as that role, so every restored object belongs to `trader`.
- Set `POSTGRES_PASSWORD` in hPanel to the new password, so every service connects with it.
- No other role or grant is needed: all services connect as `trader`.

## Health and alerting

- Every run, successful or not, is recorded in `backup_runs` in the main database. That includes a missing or invalid configuration, which is recorded every 6 h.
- The daily report (`paperReport`, section "database backup") prints:
  - the last success: time, age, stamp, size and snapshot gap;
  - a **CHECK** line when the last run failed (with its reason), when no backup succeeded within 26 h (`BACKUP STALE`), or when no run is recorded at all;
  - a **WARNING** line for a snapshot gap above 60 s.
- The container healthcheck is unhealthy after 26 h without success, and while the configuration is missing or invalid.
- A missing or invalid `BACKUP_KEY` or `BACKUP_S3_URL` is a controlled state, not a crash or restart loop.
  - The service stays up, logs `BACKUP NOT CONFIGURED` or `BACKUP MISCONFIGURED` with a fixed reason, and never echoes either value.

## Known behaviour: a manual migrate during a backup

- `pg_dump` holds ACCESS SHARE locks on every table of the database it is dumping, for the length of that dump.
- `migrate` runs `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, which needs an ACCESS EXCLUSIVE lock even when the column exists.
- If someone runs migrate by hand **during** a backup, migrate waits for the dump. Engine queries on that table then queue behind migrate's lock request until the dump of that database ends (seconds today).
- **A deploy is not affected.** The backup container starts only after migrate has completed (`depends_on`), and the daily run is at 02:17 UTC.
- Rule until this is revisited: do not run migrate by hand around 02:17 UTC, or right after the backup container starts.

## Procedures

**Restore test on the VPS** (separate approval, after the backup service is deployed and has run once):
- Use a separate Docker project from `docker-compose.restore-test.yml`. It has its own empty PostgreSQL in RAM (512 MB) and never touches the live `db` service or its volume.
- Environment: `BACKUP_S3_URL`, `BACKUP_KEY` (from the off-VPS copy) and `IMAGE_TAG`.
- Read the `restore` service log and record `rtoSeconds` and the result in PROGRESS.md.

**Disaster restore** onto a new server:
1. Start an empty PostgreSQL 16.
2. Run `RESTORE_DATABASE_URL=postgres://… node dist/cli/backup.js --restore` (add `BACKUP_STAMP=` for an older backup).
3. Check `RESTORE TEST PASSED`.
4. With the engines stopped, rename each `restore_<db>` to `<db>`.
5. Run migrate, start the engines, and check the reconciliation events.

## One run per work directory (review D4, 2026-12-09)

A backup or restore takes an exclusive lock on its work directory before it touches it: a PostgreSQL
session advisory lock (class 727101, key = hash of the directory path) on the live server, or on the
isolated target for a restore without `DATABASE_URL`. Only then are leftovers of killed runs swept. A
second run on the same directory (for example a manual `--once` or `--restore` inside the backup
container while the daily backup is mid-dump) fails at once with "work-directory lock held" and leaves
the first run's files alone; the daily service retries in an hour. The server drops the lock when the
holder's connection or process dies, so a crash never leaves a stale lock.

Limits (security review of D4, all minor):
- The lock lives on one PostgreSQL server and is keyed on the path string. A restore that shares the
  backup's volume must keep `DATABASE_URL` set (as `docker exec backup ... --restore` does) and use the
  same mount path (`/data`). The restore-test project has its own volume, so it is not affected.
- If the live server is unreachable during a restore, the lock is taken on the restore target instead
  (no backup can run against a dead live server). The disaster restore on a new server does not set
  `DATABASE_URL` and locks on the target anyway.
- If the lock connection drops mid-run, the run logs "work-directory lock connection lost" and carries
  on. The worst case is that a second run sweeps the first one's files: the first run then fails
  (nothing half-made is uploaded, because the signed manifest is written last) and retries in an hour.

## Verification so far

Local tests, 2026-12-03, on PostgreSQL 16: `test/backup.test.ts` has 14 tests and the full suite passes (573 tests). They cover:
- encryption: round trip, wrong key, a modified byte;
- SigV4 against the AWS "GET Object" example;
- the S3 client against a fake that checks signatures, the payload hash and Content-MD5, and refuses overwrites like an object-locked bucket;
- paged LIST;
- engine and non-engine databases round-tripped with every check passing;
- the damage cases above detected;
- the target guards, the freshness check, the sweep of stale work directories, and a modified dump, forged manifest or wrong key refused.

CLI end to end against a fake S3 and a **second, empty PostgreSQL cluster**, with the real guards and no test switch:
- backup of 4 databases (`snapshotSpreadMs` 447);
- restore: `RESTORE TEST PASSED`, every engine smoke test passed, `rtoSeconds` 1;
- a second restore was refused (`already exists`);
- a restore aimed at the live server was refused.

The image build is checked by a new CI job, `image-check`, on `claude/**` branches. It builds the production Dockerfile **without pushing it**, then:
- checks that pg_dump and pg_restore are version 16;
- runs migrate, a backup and an isolated restore test inside the image (read-only root, `/data` volume, as in compose);
- checks that a restore into the live server is refused.

The result of that job is recorded in PROGRESS.md.

**Not yet verified:** a real provider upload, the bucket's lock and lifecycle, the restore test on the VPS, and the size of the live databases.

## Change Impact Report

- **Change**:
  - new `backup` service; `src/backup/*` and `src/cli/backup.ts`;
  - the `postgresql16-client` package in the image (pinned to 16: a pg 17 `pg_restore` writes `SET transaction_timeout`, which a 16 server rejects);
  - `docker-compose.restore-test.yml`;
  - the CI job `image-check`, plus the `claude/**` push trigger for tests and the check;
  - compose compaction: one `depends_on` anchor and shorter `:?` messages. `docker compose config` resolves the other services identically. The stripped size is 8123 of 8192.
- **Trading impact**: none. No change to strategy, risk, gates, exchange or engine code. The engines do not depend on the backup service.
- **DB impact**: read-only transactions. `pg_dump` takes ACCESS SHARE locks, which block only DDL (migrate runs before the engines).
  - A daily run of a few seconds at 02:17 UTC, away from the 4h closes (00:00, 04:00).
  - The critical-table digests read those tables fully once a day, in constant memory (see above). `liquidations` is compared by count only.
  - The backup writes one row per run into `backup_runs` (a new table in schema.sql, idempotent).
- **Risk**:
  - The image grows by about 10 MB.
  - A wrong package name fails CI, which is visible and happens before any deploy.
  - Until it is configured, the `backup` container is `unhealthy` (intended).
- **Measurable benefit**: today the only copy is the VPS disk, plus Hostinger's weekly whole-VM backup, which restores the whole VM and loses up to 7 days.
  - After the change: RPO ≤ 24 h, off-host, encrypted, immutable for 35 days, proven by a restore test with integrity and application checks.
- **Rollback**: remove the `backup` service, or leave `BACKUP_*` unset. Nothing else depends on it.
