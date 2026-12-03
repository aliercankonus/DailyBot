# Database backup and restore (plan P0)

Status: on branch `claude/handoff-continuation-4dg4ec`, **not deployed** (owner hold 2026-12-03).
Exit criterion (owner): a backup counts only after a successful restore test.

## What it does

The `backup` service (docker-compose.vps.yml) runs once at start and then every day at `BACKUP_AT` (UTC, default 02:17).
It backs up every connectable database on the server (trader, trader_a, trader_a_testnet, trader_gc, trader_ts, dash_*, …).
New databases are included automatically.

For each database:

1. A `REPEATABLE READ READ ONLY` transaction exports a snapshot and counts every table's rows in it.
2. `pg_dump -Fc --snapshot` dumps that same snapshot, so the counts and the dump describe the same instant while the engines keep writing.
3. `pg_restore --list` checks that the dump is readable.
4. AES-256-GCM encryption follows, then a decrypt pass checks that the encrypted file gives back exactly the dumped bytes (sha256).
5. Upload to S3-compatible storage, then `HEAD` checks that the object landed with the right size.

After all databases, a manifest is uploaded: `<stamp>/manifest.json`, plus a copy as `latest.json`.
- It holds the sha256 of the plain and encrypted files, their sizes, the row counts per table and the server version.
- It is signed with HMAC from the backup key, so a modified manifest is refused.
- It is written last, so a manifest exists only for a complete set.

Health: the container is `unhealthy` after 26 h without a successful backup.
- It shows as unhealthy until it is configured.
- It does not crash-loop.

A failed run is retried after 1 h. Log lines: `BACKUP OK`, `BACKUP FAILED`, `BACKUP NOT CONFIGURED`.

Secrets:
- `BACKUP_S3_URL` and `BACKUP_KEY` are never logged.
- Database credentials reach `pg_dump` / `pg_restore` through `PG*` environment variables, never through arguments.
- S3 errors show only the HTTP status and the provider's error code.

## RPO / RTO

| | Target | Basis |
|---|---|---|
| RPO (data that can be lost) | ≤ 24 h | daily backup; retry every hour on failure; alarm (unhealthy) at 26 h |
| RTO (time to restore) | measured by the restore test (`seconds` in the result) | local test of 4 DBs: about 1 s plus download time; record the first VPS figure here |

What 24 h of loss means:
- Positions and stops live on Binance, which is the source of truth.
- The engine reconciles with the exchange at start.
- The data at risk is the bot's own history: trades, events and the equity curve. Binance can backfill part of it (repairTrades).

## Owner setup (once; the values never go into chat or git)

1. **Bucket**: a private bucket in a provider outside Hostinger, e.g. Backblaze B2 (S3 API), Cloudflare R2 or AWS S3.
2. **Key**: an application key for that bucket only, with **read + write and no delete**.
   - A stolen VPS key then cannot erase the backups.
3. **Versioning + retention (required)**: turn on bucket versioning, or object lock with a retention period. Then add a lifecycle rule. Suggested: keep 35 days.
   - A key without delete can still *overwrite* objects. Without versioning, someone who takes over the VPS (which holds both keys) could replace every backup.
   - With versioning, the old versions stay recoverable from the provider's panel.
   - A key without delete cannot prune, so retention belongs to the bucket.
4. **Encryption key**: `openssl rand -base64 32`.
   - Store it in a password manager **outside the VPS**. Without it no backup can be restored.
   - Losing the VPS must not lose the key.
5. In hPanel → VPS → Docker Manager → dailybot → Environment, add:
   - `BACKUP_S3_URL=https://<keyId>:<secret>@<s3 endpoint host>/<bucket>?region=<region>&prefix=dailybot`
     - URL-encode the key id and the secret if they contain `/`, `+` or `@`.
     - Example host for B2: `s3.eu-central-003.backblazeb2.com`.
   - `BACKUP_KEY=<the base64 key>`
   - optional `BACKUP_AT=02:17`

## Restore test (exit criterion)

The test runs in a **separate Docker project** (`docker-compose.restore-test.yml`) with its own empty PostgreSQL in RAM.
It never touches the live `db` service or its volume.

The restore code also refuses a target that could be the live server:
- the hosts `db` and `db.*`;
- the host and port in `DATABASE_URL`;
- any server holding databases other than the maintenance db and `restore_*`.

The target URL comes from `RESTORE_DATABASE_URL`, never from arguments.

1. It downloads `latest.json` (or `BACKUP_STAMP=<stamp>`) and checks the signature.
   - Without a stamp the manifest must be at most 26 h old and list at least one database.
   - So a re-uploaded old latest.json cannot pass as current.
2. For each database it downloads the encrypted dump and checks the sha256 of the encrypted bytes.
3. It decrypts the dump and checks the plain sha256.
4. It restores into a new `restore_<db>` database. It never overwrites one that already exists.
5. It compares every table's row count with the manifest.
6. It logs `RESTORE TEST PASSED` (exit 0) or `RESTORE TEST FAILED` with the mismatching tables (exit 1), and the duration (RTO).

The project needs `BACKUP_S3_URL`, `BACKUP_KEY` and `IMAGE_TAG` in its environment.
Creating that project on the VPS is a separate step that needs approval.

Disaster restore uses the same command against a new, empty server:
- `RESTORE_DATABASE_URL=postgres://… node dist/cli/backup.js --restore`
- then rename `restore_<db>` to `<db>`, with the engines stopped.

## Verification so far (local, 2026-12-03)

Automated tests in `test/backup.test.ts`, 12 tests:
- encryption round trip;
- a wrong key and a modified byte are refused;
- SigV4 matches the published AWS "GET Object" example;
- URL parsing;
- the password is never in arguments;
- the S3 client against a fake that checks signatures (a wrong secret is refused and not echoed);
- full dump → S3 → restore on PostgreSQL 16 with equal row counts and an exact `sum(qty)`;
- a restore never overwrites;
- the target guards hold (`db.`, `DB.<network>`, the DATABASE_URL server, a non-empty server);
- a stale or empty manifest is refused;
- leftover work directories are swept;
- a modified dump, a forged manifest and a wrong key are all refused.

CLI run against the local server:
- `--health`: 1 before the first backup, 0 after it;
- `--once` backed up 4 databases;
- `--restore` reported `RESTORE TEST PASSED` with 0 mismatches;
- a restore aimed at the live server was refused.

Security review (2026-12-03): 7 minor findings, no blockers. All are fixed:
- isolation guard;
- manifest freshness and non-empty check;
- stale plaintext sweep at start;
- name validation at backup time;
- stream errors and the 1 MB manifest cap;
- target URL moved from argv to env;
- versioning documented as required.

**Not yet verified:**
- The image build. No Docker daemon is available in the session, and the Alpine package index is unreachable from it.
  - `postgresql16-client` must install in `node:22-alpine`. CI builds the image before any deploy and will fail visibly if it does not.
  - pg 16 is pinned on purpose: a pg 17 `pg_restore` writes `SET transaction_timeout`, which a 16 server rejects.
- A real provider upload, and the restore test on the VPS. Both need the owner's bucket and an approved deploy.
- The size of the live databases. Dumps are written to the `bkwork` volume (disk, not RAM). The restore-test PostgreSQL uses RAM (512 MB).

## Change Impact Report

- **Change**: new `backup` service, `src/backup/*`, `src/cli/backup.ts`, the `postgresql16-client` package in the image, and `docker-compose.restore-test.yml`.
  - Compose compaction: one `depends_on` anchor and shorter `:?` messages.
  - `docker compose config` resolves the other services identically.
  - The stripped size is 8123 of 8192.
- **Trading impact**: none. No change to strategy, risk, gates, exchange or engine code. The engines do not depend on the backup service.
- **DB impact**: read-only transactions. `pg_dump` takes ACCESS SHARE locks only, which block only DDL (migrate runs before the engines anyway).
  - A daily run of a few seconds at 02:17 UTC, outside the 4h candle closes (00:00 and 04:00).
- **Risk**:
  - The image grows by about 10 MB.
  - If the package name is wrong, the image build fails in CI (visible, before any deploy).
  - Until it is configured, the `backup` container is `unhealthy` (intended, so it is not forgotten).
- **Measurable benefit**: today the only copy of the data is the VPS disk, plus Hostinger's weekly whole-VM backup, which restores the whole VM and loses up to 7 days.
  - After the change: RPO ≤ 24 h, off-host and encrypted, with a restore test proving it.
- **Rollback**: remove the `backup` service, or leave `BACKUP_*` unset. Nothing else depends on it.
