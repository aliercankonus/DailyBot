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
   - a content digest (md5 of every row, fixed order and text format) of the critical engine tables: positions, events, bot_state, engine_accounts, pnl_corrections, equity, signals.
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
Locally the gap was 0.3–0.5 s for 4 databases.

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
| RTO | measured by the restore test (`rtoSeconds`) | locally 4 small DBs ≈ 1 s plus download; **the VPS figure is recorded here after the first VPS restore test** |

What 24 h of loss means:
- Positions and stops live on Binance, and the engine reconciles at start.
- The data at risk is the bot's own history: trades, events and the equity curve. Binance can backfill part of it (repairTrades).

## Storage (owner setup; values never go into chat or git)

Any S3-compatible provider works; the code uses only PUT, GET, HEAD and LIST.
Recommended: **Backblaze B2** or **Cloudflare R2**. AWS S3 also works.
Check in the provider's panel that the chosen one offers the protection in step 2.

1. **Private bucket** outside Hostinger, used only for these backups.
2. **Protection against overwrite and delete**: **object lock** (B2, AWS S3; R2 calls it "bucket lock rules") with a default retention of **35 days**. Versioning alone is the minimum where object lock is missing.
   - The backup never overwrites, so a lock does not interfere with it.
   - Some providers allow object lock only when the bucket is created.
3. **Lifecycle, stated exactly**:
   - Current objects are removed **36 days after upload**. For B2: `daysFromUploadingToHiding: 36`, `daysFromHidingToDeleting: 1`. For R2 or S3: expire after 36 days.
   - Non-current versions only arise if something tried to overwrite or hide an object. They are removed **1 day after they become non-current**, but never before their 35-day lock expires.
   - So about 35 daily backups are always kept, and nothing older than about 37 days remains.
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
  - The critical-table digests read those tables fully once a day. They are small; `liquidations` is compared by count only.
- **Risk**:
  - The image grows by about 10 MB.
  - A wrong package name fails CI, which is visible and happens before any deploy.
  - Until it is configured, the `backup` container is `unhealthy` (intended).
- **Measurable benefit**: today the only copy is the VPS disk, plus Hostinger's weekly whole-VM backup, which restores the whole VM and loses up to 7 days.
  - After the change: RPO ≤ 24 h, off-host, encrypted, immutable for 35 days, proven by a restore test with integrity and application checks.
- **Rollback**: remove the `backup` service, or leave `BACKUP_*` unset. Nothing else depends on it.
