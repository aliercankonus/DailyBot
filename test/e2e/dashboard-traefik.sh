#!/usr/bin/env bash
# Dashboard behind a real traefik, with the real docker-compose.vps.yml (owner 2026-12-09, review
# SEC-DASH-01). Runs in CI (image-check) after the production image was built as dailybot:ci.
# Proves, through traefik's docker provider and the compose labels/healthcheck:
#   1. new image: healthy; every route but /health needs the login (GET and HEAD); the lockout after
#      10 failures is keyed on the REAL client IP traefik sees (a spoofed X-Forwarded-For does not
#      escape it, another client is not locked); a restart clears the in-memory lockout.
#   2. a password shorter than 16 characters: the dashboard refuses to start, is never served, and
#      the password is not logged.
#   3. the OLD login-less image (57591eb) with the same compose: the container itself serves the page
#      openly, but its healthcheck fails and traefik never routes a request to it (never 200).
set -euo pipefail
cd "$(dirname "$0")/../.."

OLD=57591ebd940b0f2bd24e06b3abda80963b2af68b
# Third-party images pinned by digest (final review SEC-FIN-01): traefik gets the docker socket.
TRAEFIK=traefik:v3.1.2@sha256:3f92eba47bd4bfda91d47b72d16fef2d7ae15db61a92b2057cf0cb389f8938f6
CURL=curlimages/curl:8.10.1@sha256:d9b4541e214bcd85196d6e92e2753ac6d0ea699f0af5741f8c6cccbfcf00ef4b
PW=$(openssl rand -hex 12) # 24 characters
[ -n "${GITHUB_ACTIONS:-}" ] && echo "::add-mask::$PW"
export POSTGRES_PASSWORD=ci API_TOKEN=ci DASHBOARD_HOST=dash.ci.test DASHBOARD_PASSWORD="$PW" IMAGE_TAG="$OLD"
C="docker compose -p dailybot -f docker-compose.vps.yml"
URL=https://dash.ci.test:8443
docker tag dailybot:ci ghcr.io/aliercankonus/dailybot:ci-new
# Pull the old image first, then drop the registry login before any third-party container runs (SEC-FIN-01).
docker pull -q "ghcr.io/aliercankonus/dailybot:$OLD"
docker logout ghcr.io >/dev/null 2>&1 || true

code() { curl -sk -o /dev/null -w '%{http_code}' --max-time 5 --resolve dash.ci.test:8443:127.0.0.1 "$@" || true; }
ctr() { $C ps -aq dashboard; }
health() { docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$(ctr)"; }
expect() { # expect <wanted> <got> <what>
  if [ "$2" != "$1" ]; then echo "FAIL: $3: got $2, wanted $1"; $C logs dashboard | tail -20; docker logs traefik 2>&1 | tail -20; exit 1; fi
  echo "ok: $3 ($2)"
}
wait_health() {
  local s=""
  for _ in $(seq 60); do s=$(health); [ "$s" = "$1" ] && { echo "ok: dashboard $1"; return 0; }; sleep 3; done
  expect "$1" "$s" "dashboard health"
}

echo "== 1. new image (login)"
export GC_IMAGE_TAG=ci-new
$C up -d dashboard
docker run -d --name traefik --network dailybot_default -p 8443:443 -v /var/run/docker.sock:/var/run/docker.sock:ro "$TRAEFIK" \
  --providers.docker=true --providers.docker.exposedbydefault=false --entrypoints.websecure.address=:443 --log.level=INFO
wait_health healthy
sleep 3 # traefik picks the healthy container up
expect 401 "$(code "$URL/")" "GET / without login"
expect 401 "$(code -I "$URL/")" "HEAD / without login"
expect 401 "$(code "$URL/api/overview")" "GET /api/overview without login"
expect 401 "$(code -u admin:wrong-password-123 "$URL/")" "wrong password"
expect 200 "$(code "$URL/health")" "GET /health"
expect 200 "$(code -u "admin:$PW" "$URL/")" "GET / with login"
expect 200 "$(code -u "admin:$PW" "$URL/api/overview")" "GET /api/overview with login"
for _ in $(seq 10); do code -u admin:wrong-password-123 "$URL/" >/dev/null; done
expect 429 "$(code -u "admin:$PW" "$URL/")" "locked out after 10 failures (correct password refused)"
expect 429 "$(code -u "admin:$PW" -H 'X-Forwarded-For: 203.0.113.9' "$URL/")" "spoofed X-Forwarded-For does not escape the lockout"
TIP=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' traefik)
B=$(docker run --rm --network dailybot_default "$CURL" -sk -o /dev/null -w '%{http_code}' -u "admin:$PW" --resolve "dash.ci.test:443:$TIP" https://dash.ci.test/)
expect 200 "$B" "another client IP is not locked (lockout keyed on the real client IP)"
$C restart dashboard
wait_health healthy
sleep 3
expect 200 "$(code -u "admin:$PW" "$URL/")" "restart clears the in-memory lockout"

echo "== 2. password shorter than 16 characters"
SHORT=tooShortPw1
DASHBOARD_PASSWORD=$SHORT $C up -d dashboard
for _ in $(seq 10); do
  got=$(code "$URL/"); [ "$got" = 200 ] && expect "not 200" 200 "short password: page must never be served"
  sleep 3
done
# The process itself must have exited (not merely enforced a login), SEC-FIN-03.
for _ in $(seq 20); do st=$(docker inspect -f '{{.State.Status}} {{.State.ExitCode}}' "$(ctr)"); [ "${st%% *}" != running ] && break; sleep 0.5; done
case "$st" in "exited 1"|"restarting 1"|"restarting "*) ;; *) expect "exited 1 / restarting" "$st" "short password: dashboard process";; esac
expect 1 "$(docker inspect -f '{{.State.ExitCode}}' "$(ctr)")" "short password: exit code"
[ "$(code -u "admin:$SHORT" "$URL/")" != 200 ] || expect "not 200" 200 "short password as credential"
$C logs --since 2m dashboard | grep -q "refusing to start without login" || expect "refusal logged" "no refusal" "short password"
if $C logs dashboard | grep -q "$SHORT"; then expect "not logged" "logged" "password value in the logs"; fi
echo "ok: short password refused, never served, value not logged"

echo "== 3. old login-less image $OLD"
export GC_IMAGE_TAG=$OLD
$C up -d dashboard
for _ in $(seq 40); do [ "$(health)" = starting ] && break; sleep 1; done
for _ in $(seq 20); do
  open=$(docker exec "$(ctr)" node -e "fetch('http://127.0.0.1:8080/').then(r=>console.log(r.status)).catch(()=>console.log(0))" || true)
  [ "$open" = 200 ] && break; sleep 2
done
expect 200 "$open" "old image serves / openly inside the container (it really is the login-less image)"
end=$((SECONDS + 150))
while [ $SECONDS -lt $end ]; do
  got=$(code "$URL/")
  [ "$got" = 200 ] && expect "never 200" 200 "traefik routed to the login-less image"
  [ "$(health)" = unhealthy ] && break
  sleep 3
done
expect unhealthy "$(health)" "old image healthcheck"
sleep 3
expect 404 "$(code "$URL/")" "traefik does not route to the unhealthy login-less dashboard"

echo "ALL DASHBOARD/TRAEFIK CHECKS PASSED"
