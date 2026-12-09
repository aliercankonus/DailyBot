#!/usr/bin/env bash
# CI (image-check): run deploy/backup-once.sh for real with the image built from this commit, the
# job's PostgreSQL and a fake S3 (owner 2026-12-09, before the first VPS backup). The source
# container carries the database URL exactly as compose writes it (password raw, with characters
# that need care in URLs), for a READ-ONLY role. Cases: success (volume removed, nothing secret in
# the log), backup failure (volume and log kept), preflight failure (no backup, no volume).
set -euo pipefail
cd "$(dirname "$0")/../.."
W=$(mktemp -d)
PW='Pa@ss:w0rd+=&!~*$x pct%zz' # raw-safe for compose URLs; "%zz" once broke the pg_dump path
KEY=$(openssl rand -base64 32)
PG="docker run --rm -i --network host -e PGPASSWORD=trader dailybot:ci psql -h localhost -U trader -d trader -v ON_ERROR_STOP=1"
fail() { echo "FAIL: $*"; cat "$W"/backup-once-*.log 2>/dev/null | tail -30; exit 1; }
vols() { docker volume ls -q | grep -c '^dailybot-backup-once-' || true; }

PORT=9001 node test/fixtures/fake-s3.mjs &
for i in $(seq 30); do (exec 3<>/dev/tcp/127.0.0.1/9001) 2>/dev/null && break; sleep 1; done

echo "DROP ROLE IF EXISTS bk_ro; CREATE ROLE bk_ro LOGIN PASSWORD :'pw'; GRANT pg_read_all_data TO bk_ro;" | $PG -v pw="$PW" >/dev/null
printf 'REGISTRY_DATABASE_URL=postgres://bk_ro:%s@localhost:5432/trader\n' "$PW" >"$W/src.env"
printf 'REGISTRY_DATABASE_URL=postgres://bk_ro:wrong-password@localhost:5432/trader\n' >"$W/bad.env"
docker run -d --name bk-src --env-file "$W/src.env" dailybot:ci sleep 900 >/dev/null
docker run -d --name bk-bad --env-file "$W/bad.env" dailybot:ci sleep 900 >/dev/null
( umask 077; printf 'BACKUP_S3_URL=http://AK:SK@127.0.0.1:9001/bucket?prefix=once\nBACKUP_KEY=%s\n' "$KEY" >"$W/dailybot-backup.env" )
export BK_DIR=$W IMAGE=dailybot:ci NET=host

echo "== 0. --preflight-only (real password, no backup)"
SRC=bk-src bash deploy/backup-once.sh --preflight-only || fail "preflight-only exited $?"
L=$(ls -t "$W"/backup-once-*.log | head -1)
grep -q '^PREFLIGHT OK (user bk_ro)' "$L" || fail "no preflight ok"
grep -q '^RESULT: PREFLIGHT OK; --preflight-only' "$L" || fail "no preflight-only result"
grep -q 'BACKUP' "$L" && fail "preflight-only started a backup"
[ "$(vols)" = 0 ] || fail "preflight-only created a volume"
[ ! -e "$W/dailybot-db.env" ] || fail "database URL file left"
sleep 1 # new stamp
echo "ok: preflight-only (no backup, no volume)"

echo "== 1. success"
SRC=bk-src bash deploy/backup-once.sh || fail "backup-once exited $?"
L=$(ls -t "$W"/backup-once-*.log | head -1)
grep -q '^PREFLIGHT OK (user bk_ro)' "$L" || fail "no preflight ok"
grep -q '"msg":"BACKUP OK"' "$L" || fail "no BACKUP OK"
grep -q 'backup status not recorded' "$L" || fail "read-only role should not be able to record the status row"
grep -q '^RESULT: BACKUP OK' "$L" || fail "no RESULT line"
[ "$(vols)" = 0 ] || fail "work volume left after success"
[ ! -e "$W/dailybot-db.env" ] || fail "database URL file left"
grep -qF -- "$KEY" "$L" && fail "backup key in the log"
grep -qF 'w0rd' "$L" && fail "password in the log"
echo "ok: success case (read-only role, special-character password, volume removed, no secret logged)"

echo "== 2. backup failure keeps the evidence"
( umask 077; printf 'BACKUP_S3_URL=http://AK:SK@127.0.0.1:9001/bucket?prefix=once\nBACKUP_KEY=too-short\n' >"$W/dailybot-backup.env" )
sleep 1 # new stamp
if SRC=bk-src bash deploy/backup-once.sh; then fail "a failing backup returned 0"; fi
L=$(ls -t "$W"/backup-once-*.log | head -1)
grep -q '^RESULT: BACKUP FAILED' "$L" || fail "no failure result"
[ "$(vols)" = 1 ] || fail "work volume not kept after a failure"
[ ! -e "$W/dailybot-db.env" ] || fail "database URL file left after a failure"
docker volume rm "$(docker volume ls -q | grep '^dailybot-backup-once-')" >/dev/null
echo "ok: failure case (exit non-zero, volume and log kept, URL file removed)"

echo "== 3. preflight failure starts no backup"
( umask 077; printf 'BACKUP_S3_URL=http://AK:SK@127.0.0.1:9001/bucket?prefix=once\nBACKUP_KEY=%s\n' "$KEY" >"$W/dailybot-backup.env" )
sleep 1
if SRC=bk-bad bash deploy/backup-once.sh; then fail "a wrong password returned 0"; fi
L=$(ls -t "$W"/backup-once-*.log | head -1)
grep -q '^RESULT: PREFLIGHT FAILED' "$L" || fail "no preflight failure"
grep -q 'backup --once' "$L" && fail "backup started after a failed preflight"
[ "$(vols)" = 0 ] || fail "a volume was created after a failed preflight"
grep -qF 'wrong-password' "$L" && fail "password in the log"
echo "ok: preflight failure (no backup, no volume, no secret logged)"

docker rm -f bk-src bk-bad >/dev/null
echo "ALL BACKUP-ONCE CHECKS PASSED"
