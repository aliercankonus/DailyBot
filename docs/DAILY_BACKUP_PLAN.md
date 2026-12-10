# Daily backup plan (owner request 2026-12-10)

Status: PLAN. **Owner decisions 2026-12-10: option B, BACKUP_AT 02:17 UTC, monthly restore test with a separate approval each time.** Nothing below runs without the owner's separate approval. The first backup
(20261210T090615Z) is written, locked (compliance to 2027-01-14) and proven restorable
(PROGRESS.md 2026-12-10). This plan makes it daily.

## 1. Options

| | A. Live compose `backup` service | B. Separate `dailybot-backup` project (recommended) | C. Host cron of `backup-once.sh` |
|---|---|---|---|
| What changes | the whole live compose is replaced by main's (GC_IMAGE_TAG, dashboard login, migrate) and the `backup` profile is enabled | a new one-service project joins the existing `dailybot_default` network | a root crontab line |
| Live `dailybot` containers | recreated on Update (a deploy) | untouched (same ids) | untouched |
| Code | `backup.js` long-running, tested in CI | the same | the tested one-shot script |
| Monitoring | container health (unhealthy after 26 h without success) + `backup_runs` in the daily report | container health, visible in `vps_docker_list` in the daily report | only log files in /root (the agent cannot read them) |
| Failure handling | retries in 1 h; work dir swept, no plaintext left | the same | each failure keeps a volume with a possible plaintext partial dump |
| Coupling | tied to the GC paper deploy decisions (D-1/D-3) | none | none |

A is a deploy of everything at once. C has no monitoring and can pile up plaintext volumes.
**B** runs the same tested, long-running code with health monitoring and does not touch the live
project. It is the recommendation.

## 2. Option B in detail

- New file on main: `docker-compose.backup.yml`, `name: dailybot-backup`, one service:
  - image `ghcr.io/aliercankonus/dailybot:a5f43a5…@sha256:5b826f9a…` (the restore-proven image, digest-pinned);
  - `command: node dist/cli/backup.js` (one backup at start, then daily at `BACKUP_AT`, default 02:17 UTC);
  - network `dailybot_default` as **external** (it reaches `db`; it cannot create or change anything in the `dailybot` project);
  - its own volume for the work dir and the success mark; `read_only`, `tmpfs /tmp`, `cap_drop ALL`, `no-new-privileges`, `mem_limit 256m`, `restart: unless-stopped`;
  - healthcheck `backup.js --health` (unhealthy after 26 h without a successful backup);
  - `env_file` on the host, mode 600: `DATABASE_URL` (taken with `docker inspect` from `engine-st`, as `backup-once.sh` does) plus `BACKUP_S3_URL`, `BACKUP_KEY` from `/root/dailybot-backup.env`. No secret in the compose file or in model context.
- Tests before merge (pattern: `test/restoreTestCompose.test.ts`): only one service; no published port; network external and exactly `dailybot_default`; image digest-pinned; no `restart: always`; no volume of the live project (`pgdata`, `bkwork`); secrets only via `env_file`.
- Not affected: the live compose, GC_IMAGE_TAG, the dashboard, migrate. `backup_runs` does not exist on the live schema, so each run logs `backup status not recorded` (expected; health uses the success mark in the volume).
- Later, when the GC paper compose is deployed: it must keep its own `backup` service under the profile (off), so two schedulers never run. Recorded in docs/GC_PAPER_DEPLOYMENT_PLAN.md at that time.

- Security review 2026-12-10 (db0a8fb): no critical/major. Fixed: service renamed `db-backup` (the live file's `backup` would give an ambiguous DNS name; never enable the live `backup` profile while this project runs), `/tmp` capped at 64 MB. Accepted: the container can reach the live services on the shared network (it listens on nothing; live APIs keep their own auth). Recommended, separate approval: a dedicated read-only DB role for `backup.env` instead of `trader` (CONNECT + SELECT; it then logs `backup status not recorded`, health still works via the volume mark).

## 3. B2 lifecycle (owner, Backblaze UI, before enabling)

Without a rule every daily backup stays forever (small, but unbounded). Bucket → Lifecycle Settings → custom rule (docs/BACKUP.md table, option A):
- file name prefix `dailybot/`;
- `daysFromUploadingToHiding: 36`;
- `daysFromHidingToDeleting: 1`.

The compliance lock (35 days) keeps every file undeletable until its date; the rule only cleans up after. About 35 daily backups are always kept.

## 4. Steps [each with owner approval]

1. [agent, branch] `docker-compose.backup.yml` + tests + security review; CI green. **[APPROVAL] merge.**
2. [owner, Backblaze UI] lifecycle rule (section 3).
3. **[APPROVAL] operation**: [owner, VPS terminal] download the file from main and check its sha256; write the env file (mode 600) with one command that reads the URL via `docker inspect` (no value on screen); `docker ps -a` before; `docker compose -f docker-compose.backup.yml up -d`; `docker ps -a` after (the 13 `dailybot` containers unchanged).
4. [owner] the first run starts immediately: log line `BACKUP OK`, container `healthy`; in B2 the new stamp's objects carry the compliance lock.
5. [agent] the daily report checks the `dailybot-backup` container health every day; unhealthy or missing = DİKKAT.
6. Restore test monthly (same isolated procedure as 2026-12-10). **[APPROVAL] each time**, or one standing approval for this exact read-only procedure if the owner prefers.

## 5. Rollback

`docker compose -f docker-compose.backup.yml down` stops only the backup project. Backups already in B2 stay (locked). Nothing in the live project changes.

## 6. Open points for the owner

- Decided 2026-12-10 (see Status).

## 7. Heartbeat (owner decision 2026-12-10)

Automatic health monitoring without any access to the VPS: after each run the backup service pings
`BACKUP_PING_URL` (success) or `BACKUP_PING_URL/fail` (failure or bad configuration). The external
monitor (healthchecks.io free plan; open source, can be self-hosted later) alerts the owner by
Telegram/e-mail when the success ping is missing for 1 day + 2 h grace, or on a fail ping; it also
alerts when the VPS is down. The ping URL is a secret: the owner adds it to
/root/dailybot-backup.env; it never reaches the agent. Rejected: daily `vps-ops status` from the
report (needs a daily approval or an unapproved read key, which PLAN.md forbids before Stage 0
closes); backup status in the dashboard API (schema change + production deploy); B2 listing by the
agent (B2 key in agent context).
Steps: [APPROVAL] merge the ping code -> new image -> pin it in docker-compose.backup.yml and the
runner -> [APPROVAL] merge -> [APPROVAL] reinstall the runner -> owner creates the check and adds
the URL -> [APPROVAL] `vps-ops backup-update` -> first ping visible in healthchecks.io.
