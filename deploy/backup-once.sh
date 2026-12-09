#!/usr/bin/env bash
# One-shot first backup (docs/BACKUP_RESTORE_TEST_PLAN.md §3; owner decision B-1 (a), 2026-12-09).
# Run as root on the VPS, only with the owner's operation approval:  bash backup-once.sh
#   bash backup-once.sh --preflight-only   runs only the read-only preflight (separate owner approval) and stops.
#
# - Touches no compose service: nothing is created, recreated, restarted or stopped in the
#   dailybot project. It reads the live main-database URL from `docker inspect` of a running
#   service (the exact string production uses today, so no re-encoding of the password), then
#   runs containers of the merged, CI-tested image on the project network.
# - Preflight first (read-only): connect + `pg_dump --schema-only` to /dev/null through the same
#   two code paths the backup uses (node-postgres and pgEnv -> pg_dump). No volume, no upload.
# - Then `backup.js --once`. Its exit code is captured with pipefail (tee does not hide it).
# - Success (exit 0 AND a "BACKUP OK" line): the temporary work volume is removed.
#   Failure: the volume and the log are KEPT for inspection (the script prints both names).
#   The file holding the database URL is removed in every case (trap).
# - Prints no secret: values travel only in root-only env files (--env-file), never in argv.
set -u -o pipefail

# Image: main a5f43a5 (backup fixes merged 2026-12-09), pinned by digest so a re-pushed tag cannot change it.
IMAGE=${IMAGE:-ghcr.io/aliercankonus/dailybot:a5f43a502944460ef007c35f92f36c75a7751df6@sha256:5b826f9a96fea8e9252f7c97af915cbfd9bea52d9503b6f358ff53747d30b8fc}
NET=${NET:-dailybot_default}
SRC=${SRC:-dailybot-engine-st-1} # running GC engine: REGISTRY_DATABASE_URL = live main-database URL
DIR=${BK_DIR:-/root}
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
VOL=dailybot-backup-once-$STAMP
DBENV=$DIR/dailybot-db.env
BKENV=$DIR/dailybot-backup.env
LOG=$DIR/backup-once-$STAMP.log

umask 077
trap 'rm -f "$DBENV"' EXIT
say() { echo "$*" | tee -a "$LOG"; }
stop() { say "STOP: $*"; exit 2; }

say "== backup-once $STAMP image=$IMAGE network=$NET source=$SRC"
[ -s "$BKENV" ] || stop "$BKENV is missing or empty"
[ "$(stat -c %a "$BKENV")" = 600 ] || stop "$BKENV must be mode 600 (chmod 600 $BKENV)"
grep -q '^BACKUP_S3_URL=' "$BKENV" && grep -q '^BACKUP_KEY=' "$BKENV" || stop "$BKENV needs BACKUP_S3_URL= and BACKUP_KEY= lines"
docker network inspect "$NET" >/dev/null 2>&1 || stop "network $NET not found"
docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$SRC" 2>/dev/null \
  | sed -n 's/^REGISTRY_DATABASE_URL=/DATABASE_URL=/p' | head -n 1 >"$DBENV"
grep -q '^DATABASE_URL=postgres' "$DBENV" || stop "could not read the live database URL from container $SRC"

RUN=(docker run --rm --network "$NET" --read-only --tmpfs /tmp --memory 256m
  --cap-drop ALL --security-opt no-new-privileges:true --env-file "$DBENV")

# Read-only preflight through the backup's own code paths; errors are redacted, nothing secret is printed.
PREFLIGHT='(async () => {
  const { pgEnv, run } = await import("/app/dist/backup/run.js");
  const pg = (await import("pg")).default;
  const url = process.env.DATABASE_URL;
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  const u = (await c.query("SELECT current_user AS u")).rows[0].u;
  await c.end();
  await run("pg_dump", ["--schema-only", "--file=/dev/null"], pgEnv(url));
  console.log("PREFLIGHT OK (user " + u + ")");
})().catch((e) => {
  console.log("PREFLIGHT FAILED: " + String(e && e.message).replace(/:\/\/[^@\s]+@/g, "://***@").slice(0, 300));
  process.exit(1);
});'

say "== preflight (read-only: connect + schema-only dump to /dev/null)"
"${RUN[@]}" "$IMAGE" node -e "$PREFLIGHT" 2>&1 | tee -a "$LOG"
rc=$?
if [ "$rc" -ne 0 ] || ! grep -q '^PREFLIGHT OK' "$LOG"; then
  say "RESULT: PREFLIGHT FAILED (exit $rc); no backup was started, nothing to clean up; log $LOG"
  exit 1
fi

if [ "${1:-}" = "--preflight-only" ]; then
  say "RESULT: PREFLIGHT OK; --preflight-only: no backup was started, nothing to clean up; log $LOG"
  exit 0
fi

say "== backup --once (work volume $VOL)"
"${RUN[@]}" --env-file "$BKENV" -v "$VOL:/data" "$IMAGE" node dist/cli/backup.js --once 2>&1 | tee -a "$LOG"
rc=$?
say "backup exit code: $rc"
if [ "$rc" -eq 0 ] && grep -q '"msg":"BACKUP OK"' "$LOG"; then
  docker volume rm "$VOL" >/dev/null && say "temporary volume $VOL removed"
  say "RESULT: BACKUP OK (written, not yet proven restorable: restore test is the next step); log $LOG"
  exit 0
fi
say "RESULT: BACKUP FAILED (exit $rc); KEPT for inspection: volume $VOL and log $LOG"
say "The volume can hold an unencrypted partial dump: after inspection run  docker volume rm $VOL"
exit 1
