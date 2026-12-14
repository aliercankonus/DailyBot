# VPS operations runner (restricted channel)

Status: branch only, not installed. Owner decision 2026-12-10: build this channel first, then start
the daily backup through it (instead of the owner pasting commands, and instead of the agent using
the Hostinger MCP root shell). Rules: `CLAUDE.md` → Authority; design frame:
`docs/AI_ENGINEERING_PLATFORM.md` → Controlled Infrastructure Operations (this is the first
DailyBot adapter, cut down to the operations needed now).

## Why
The Hostinger MCP tool is an unrestricted root shell. CLAUDE.md forbids giving agents that. The
secrets the backup needs already live on the VPS; the problem is not moving them but limiting what
the agent's channel can do.

## Reuse check (2026-12-10)
Searched: repo/PROGRESS (nothing existing), installed skills (none for this), public patterns.
Chosen: OpenSSH `command=` forced command + `restrict` (standard, no new dependency), sudoers with
fixed arguments, GitHub Actions environment with a required reviewer (built in). Rejected for now:
1Password `op run` (good secret storage, but does not remove the root shell; paid; secrets are
already on the VPS), `sshdo`/`ssh-forcecommand` (extra code for three fixed words), a self-hosted
runner (the repository is public; GitHub warns against self-hosted runners on public repos).
Sources: GitHub "Deployments and environments" docs; OpenSSH authorized_keys `command=`/`restrict`.

## Design
```
agent --gh api workflow_dispatch--> GitHub Actions job "vps-ops"
        (operation = status | backup-logs | backup-start | backup-update | gc-precheck | compose-diff
                     | gc-deploy | gc-rollback | ts-deploy | ts-rollback | a-deploy | a-rollback | ops-update | gc-health | account-summary | restore-test)
            | waits for the OWNER's approval (environment vps-ops, required reviewer, branch main only)
            | only then gets secret VPS_OPS_SSH_KEY; no checkout, permissions {}
            v
VPS sshd -> user dailybot-ops (no docker group, no shell access: key is restrict + forced command)
         -> /usr/local/sbin/dailybot-ops-gate   exact match of the allowed words, else DENIED (exit 64)
         -> sudo -n /usr/local/sbin/dailybot-ops <word>   (sudoers allows only these fixed argv)
         -> root runner: default-deny, flock, audit line in /var/log/dailybot-ops.log, output redacted
```
- Job logs are PUBLIC (public repository): output is limited to names, states, counts, the
  `level msg` of log lines and the backup stamp; no images, sizes, rows or error bodies. Every
  line is redacted by pattern and by the literal secret values (review S2/S6).
- `status`: dailybot containers (name, status) and the backup container health.
- `backup-logs`: backup container health and `level msg` of its last 40 log lines.
- `backup-start`: compose file fetched from `main` (if absent) and accepted only with the pinned
  sha256 (since 2026-12-10: 9552d07a…0aead, heartbeat image 46267e0; first start used ce17cf8
  143e7ed1…3903), else stop and keep the file; `backup.env` built (DATABASE_URL from
  `docker inspect dailybot-engine-st-1`, BACKUP_S3_URL and BACKUP_KEY from
  /root/dailybot-backup.env), mode 600, checked by key name, count, length and character class
  only (values with `$ ' " \ space backtick` are refused because compose would change them);
  `backup.env` is built into a temp file and moved into place only after it passes (a bad build
  is not kept); production snapshot (name, id, image, state, StartedAt, RestartCount of every `dailybot-*`
  container except the backup project) before, after `up -d`, and after the first run; any
  difference = STOP. Waits up to 15 min for the first result line; `BACKUP OK` = success.
  Already present = report, start nothing (use `backup-update`).
- `backup-update` (added 2026-12-10 for the heartbeat): the project must exist. Downloads the
  pinned compose file if the local one differs (old one kept as `docker-compose.backup.yml.prev`),
  rebuilds `backup.env` (now also the optional `BACKUP_PING_URL` from /root/dailybot-backup.env,
  https only), `up -d` recreates only the backup container, same production snapshot checks, waits
  for the first result and reports whether a heartbeat ping failed. No automatic rollback:
  `.prev` (compose only, no secrets) is for manual recovery.
- The production snapshot covers `dailybot-*`, `traefik-*` and `r0-*` containers.
- `gc-deploy` (added 2026-12-10; owner: "tüm deployment işlemlerini sen halledeceksin"): the GC paper
  deploy of docs/GC_PAPER_DEPLOYMENT_PLAN.md section 15 without hPanel. Accepts only the reviewed live
  state (live compose sha256 bdf76727… = repo 57591eb + the two dashboard login lines, IMAGE_TAG =
  57591eb, GC_IMAGE_TAG unset), outside minutes 55-02 of each hour and outside 01:45-03:00 UTC, with a
  working GC api. Downloads the main a211a67 compose (sha256 5d63acee…), validates it with the live env
  (`config -q`), keeps copies of the live compose and .env in /root/dailybot-deploy-backup/<stamp>
  (`latest` link), pulls, re-checks that .env and compose did not change meanwhile, and only then
  switches the files (GC_IMAGE_TAG appended to .env), runs `up -d --no-deps migrate`, waits for exit 0,
  then `up -d --no-deps engine-st api-st dashboard` (never the whole project, never dependencies),
  waits for the three healthy, checks they run the target image and that every
  other container (A, TS, APIs, one-shots, db, backup, traefik, r0) is identical. Any failure after the
  switch prints "run gc-rollback"; it does not roll back by itself (owner decision per run).
  **One pinned step (OPS_VERSION 6, 2026-12-11):** run again on the a211a67 state, gc-deploy moves GC
  ONE step forward to `NEXT_TAG` = main 5f10001 (candle-aligned ticks). The compose file is the same
  in both commits, so only the `GC_IMAGE_TAG` line of .env changes (exactly one such line required;
  the rebuilt file must differ in exactly that line). Same time windows, GC api check, `config -q`,
  pull, live-file re-check, four services only, other containers identical, target image check. The
  live .env is kept in /root/dailybot-deploy-backup/tag-<stamp>-XXXXXX; the `latest` link (gc-rollback's
  copy of the pre-GC files) is not touched. Run on the 5f10001 state it reports ALREADY DEPLOYED.
  Note (review SEC-03, accepted): gc-deploy is therefore not a no-op on the a211a67 state any more; an
  approved gc-deploy run there performs the step. The run's first lines name the step. Note: hPanel's Update must not be pressed afterwards unless the
  owner has checked what hPanel would deploy.
- `gc-rollback` moves ONE step back: on the 5f10001 state it puts `GC_IMAGE_TAG` back to a211a67 (no
  time window, no pull; same checks otherwise). If that step fails after the .env switch, .env already says a211a67:
  a second gc-rollback then continues to 57591eb (the output says so). On the a211a67 state, as before: only when the live compose is the gc-deploy target and a kept copy exists; restores
  the kept compose, removes only the GC_IMAGE_TAG line from .env (later owner edits stay; the rebuilt file is checked: non-empty, line count, IMAGE_TAG present) and
  recreates the same four services on 57591eb (the dashboard has no login again).
- `ts-deploy`, `ts-rollback`, `a-deploy`, `a-rollback` (added 2026-12-13, OPS_VERSION 8; D-1 step 2 of
  docs/GC_PAPER_DEPLOYMENT_PLAN.md sections 2 and 15, same discipline as gc-deploy: each run approved by the
  owner, fail-closed, nothing changed on any STOP before the switch). Target image `APP_TAG` = main 3398364
  (CI-built). No migration: src/db is unchanged between 5f10001 and 3398364, `migrate` stays on
  GC_IMAGE_TAG and is never recreated by these ops. The compose has a third required tag
  `TS_IMAGE_TAG` (engine-gls, api-gls); IMAGE_TAG keeps A, liquidations, repair, report.
  - `ts-deploy` (TS paper first): accepts only live compose sha256 5d63acee… (GC state),
    IMAGE_TAG = 57591eb, GC_IMAGE_TAG = 5f10001 and no TS_IMAGE_TAG line; same time windows and a
    working TS api. Downloads docker-compose.vps.yml from ref `main` (the merge commit sha is unknown in
    advance) and accepts it ONLY with the pinned sha256 8908fca9… (a later change on main makes the run STOP; then
    the pin is bumped in a new runner version). Appends exactly one line `TS_IMAGE_TAG=<APP_TAG>` to .env (checked), validates
    with `config -q`, keeps the live compose and .env in /root/dailybot-deploy-backup/ts-<stamp> (`ts-latest`
    link; gc-rollback's `latest` copy is untouched), pulls only engine-gls and api-gls, re-checks that the
    live files did not change, switches, `up -d --no-deps engine-gls api-gls`, waits healthy, checks the
    image and that every other container (A, GC, dashboard, db, backup, traefik) is identical, prints the
    A/GC/TS api summaries before and after. Already deployed: RESULT: ALREADY DEPLOYED.
  - `ts-rollback`: only from the ts-deploy state, only while IMAGE_TAG is still 57591eb (run a-rollback
    first), with the kept compose copy matching the pinned GC compose sha. Restores that compose, removes
    only the TS_IMAGE_TAG line (later owner edits stay), recreates engine-gls and api-gls on 57591eb.
  - `a-deploy` (A testnet, only after TS): requires the new compose, TS_IMAGE_TAG = APP_TAG, IMAGE_TAG =
    57591eb, GC_IMAGE_TAG = 5f10001, a working A api, same time windows. Changes ONLY the IMAGE_TAG
    line (57591eb -> APP_TAG; gc tag-step pattern, rebuilt file differs in exactly that line), keeps a copy of
    .env in .../a-<stamp>-XXXXXX, pulls and recreates `engine`, `api` and `liquidations` (only if its container is
    running; a missing or stopped one is never started). `repair` and `report` are one-shot jobs (restart "no"): recreating
    them would run them, so they are never touched. Waits healthy, checks images and that GC, TS and
    all other containers are identical. Already on APP_TAG: ALREADY DEPLOYED.
  - `a-rollback`: IMAGE_TAG APP_TAG -> 57591eb (only that line), recreates engine and api WITHOUT a
    "running" precondition (a crash-looping new image must still roll back) and liquidations whenever its
    container runs APP_TAG; no time window, no pull. If .env is already 57591eb but containers still run
    APP_TAG (an interrupted run), it recreates them only ("containers only").
  - Interrupted runs (security review c573d0d): ts-deploy moves the compose before .env; ts-rollback restores
    each half (compose, TS_IMAGE_TAG line) only if still needed and recreates TS while its containers run
    APP_TAG, so a re-run of the rollback finishes any half-switched state.
  - Rollback order: **a-rollback, then ts-rollback** (ts-rollback refuses while IMAGE_TAG is moved). A failed
    step after the switch prints which rollback to run; nothing rolls back by itself.
  - gc-deploy and gc-rollback know only the GC compose: as soon as the live compose is the ts-deploy
    target or a TS_IMAGE_TAG line exists they STOP at the start ("gc ops are closed until a-rollback and
    ts-rollback", nothing changed). After ts-rollback the GC ops work again on the restored state
    (gc-rollback stays blocked while the TS tag is present). hPanel's Update must not be pressed in between.
  - The live compose after ts-deploy is the repo file of main: gc-precheck names it ("ts-deploy target") and
    prints TS_IMAGE_TAG.
- gc-deploy, gc-rollback and ops-update ignore SIGHUP/SIGPIPE and write their output through tee to
  /var/log/dailybot-ops-last.log, so a cancelled job or dropped SSH session cannot stop them half way
  (security review SEC-02); the log keeps the full result.
- `ops-update` (added 2026-12-10; replaces the owner's terminal reinstall): resolves the current
  `main` commit once, fetches install.sh, gate, runner and sudoers at that commit, accepts each file
  only with the sha256 pinned in that commit's install.sh, requires a higher `OPS_VERSION` in the new
  runner (no downgrade or replay of an older main), checks sudoers with `visudo`, runs the NEW gate's
  deny test before replacing anything, keeps the old files in /root/dailybot-ops-prev/<stamp>
  (mandatory), moves the new ones into place by rename, and puts the old files back if `visudo -c` or
  the sudo-scope test fails afterwards. It also syntax-checks the new runner and gate before installing, and after the switch checks that sudo still allows status, ops-update and gc-rollback and that the new runner starts (denies an unknown operation); restores are verified with cmp (re-review R2-01..04). Every change to the runner must raise OPS_VERSION (a test records the sha256 per version). User, key and authorized_keys are not touched. install.sh remains
  for the first install and for recovery.
- `gc-precheck` (added 2026-12-10, READ-ONLY; GC paper deploy precheck, docs/GC_PAPER_DEPLOYMENT_PLAN.md
  section 15): from /docker/dailybot/.env it prints `IMAGE_TAG` and `GC_IMAGE_TAG` only when the value is a
  40-hex commit sha (otherwise "set, not a commit sha"), and for `DASHBOARD_PASSWORD` only "missing",
  "shorter than 16" or "16 or more". It prints the live compose sha256 (labelled when it equals the repo
  file at 57591eb or at main a211a67), whether the old `:-main` fallback is present, container names,
  images and states, the traefik image and its version label, and the backup container health. For A,
  GC and TS it runs `docker exec <api container> node -e` with GET /status and /positions only
  (the container's own API_TOKEN never leaves the container) and prints mode, kill switch ON/off/unknown,
  the open position count and how many lack a stop order; an HTTP error prints "check failed". All
  secret-looking values of the project env are added to the literal redaction list. It changes nothing.
- `compose-diff` (added 2026-12-10, READ-ONLY): the live /docker/dailybot/docker-compose.yml against two
  reviewed repo versions (57591eb, deployed 2026-12-06; main a211a67, the GC target), each fetched at its
  commit and compared only when its sha256 matches the pinned value. Comments, blank lines and trailing
  spaces are ignored; it prints the number of differing lines and up to 80 of them per version. Values
  are printed only from an allow-list (security review: a deny-list of key names leaked block scalars,
  lowercase/digit keys and list items): a compose variable reference (`${VAR}`, `${VAR:?msg}`, or
  `${VAR:-default}` under a non-secret key), a number/boolean/mode word, a value that also appears in the
  public repo version, or a strict per-key pattern (image reference without userinfo, restart policy,
  durations, short numbers; re-review SEC-06/07). Everything else prints `<withheld>`;
  lines under a block scalar or an empty secret-looking key and lines that are not `key: value` or
  `- item` print `<line withheld>`. Every value of the project env is also redacted literally (quotes,
  `export` and CR stripped). Used before the GC deploy (the live file matched no repo
  version) and after it (hPanel may store the pasted file in another form). It changes nothing.
- `gc-health` (added 2026-12-10, OPS_VERSION 3, READ-ONLY): GC paper health since the engine-st container
  started (= the deploy). Prints the engine-st image/state/health/restarts, then runs SELECTs inside a
  `BEGIN READ ONLY` transaction in the api-st container (its own DATABASE_URL, never printed):
  candle_confirmations status counts with p50/p95/max confirm delay, per-symbol counts, signals count,
  event kind/level counts (no payloads or messages; strings sanitised), and a verdict. `ATTENTION` when
  any of CANDLE_REVISED_AFTER_CONFIRM, CANDLE_STATE_INVALID, CANDLE_AUDIT_FAILED, KILL_SWITCH_ON,
  STOP_PLACEMENT_FAILED, PROTECTION_UNKNOWN, STOP_MISSING, DATA_STALE appears, the CONFIRMED share is
  below 95 % (4+ rows) or p95 delay exceeds 120 s; watch kinds are listed but do not change the verdict.
  `NO DATA` when no candle was confirmed yet. BAD/WATCH kinds are counted in a separate query without a
  row limit (security review SEC-02). `CHECK FAILED` when the query fails or gives no output; then the
  job exits 1 and the audit says so (SEC-01). Then the GC API summary. Output goes through redact().
  Installed with `ops-update`. It changes nothing.
- `restore-test` (added 2026-12-12, OPS_VERSION 7; owner: "Restore testini sen yap", conditions: separate
  isolated environment, no production database connection, a real backup, integrity checks, application
  and database checks after the restore, a report). Restores the newest real backup (manifest at most 26 h
  old) with `node dist/cli/backup.js --restore` in the separate compose project `dailybot-restore-test`
  from the pinned `docker-compose.restore-test.yml` (main, sha256 db755a4c..., the file of the owner's
  passed test of 2026-12-10), image 5f10001. The project has its own tmpfs PostgreSQL, no DATABASE_URL,
  no external network or volume and no published port; the runner checks the resolved config too
  (exactly one database URL, the isolated restoredb; nothing published or external). BACKUP_S3_URL and
  BACKUP_KEY come from /root/dailybot-backup.env into a mode-600 env file that is deleted on every exit,
  and the project is always removed (`down -v`, retried, then by compose label; security review RT-01);
  docker calls have timeouts (RT-03). Refused (nothing started): a start from 01:25 to 03:00 UTC or
  outside minute 03-39, so the up to 15 min run ends before the backup window and the next hourly close
  (RT-02); a missing/duplicate/unsafe secret (lengths are not printed, RT-04); a left-over
  restore project, a live server it cannot list or that already holds restore_*. Before/after: the
  production container snapshot must be identical and the live database list (names only, `SELECT
  datname` in a read-only session over the db container's local socket) unchanged. Output: level/msg
  lines, per database `restored, mismatches=N` (no row counts, the job log is public), then
  `RESULT: RESTORE TEST PASSED (stamp, databases, rtoSeconds, exit 0)` or `RESULT: STOPPED`. The checks
  themselves are the CLI's (docs/BACKUP.md "Restore test"): checksums, signature, pg_restore
  --exit-on-error, row counts, columns, constraints, indexes, critical-table digests, sequences, and the
  application smoke test (today's schema.sql in a rolled-back transaction + PgRepo reads).
- `account-summary` (added 2026-12-11, OPS_VERSION 4, READ-ONLY, owner-approved 2026-12-11): the
  dashboard numbers without the dashboard password. Runs inside the dashboard container
  (`docker exec -w /app dailybot-dashboard-1`), reuses the dashboard's own `engineSnapshot()` with a pg
  pool opened with `default_transaction_read_only=on` (any write fails in Postgres) and a 20 s statement
  timeout, on its existing DASH_DB_A/GC/TS (never printed). No API call, so no kill-switch or order path.
  Per engine: kill switch, equity, estimated available (equity minus margin = qty x entry / leverage),
  PnL today and total, drawdown now and all-time max, closed trades, win rate, profit factor, open
  positions with stop distance and money risk (`NO STOP` if missing). Output is numbers and enum words,
  strings sanitised, then redact(). `RESULT: CHECK FAILED` (exit 1, audited) when an engine cannot be
  read or the container gives no output. It changes nothing.
- Changing an operation = a new reviewed runner, a new install with the owner's approval
  (install.sh pins each file's sha256; the runner pins the compose sha256).

- Workflow retry (2026-12-10): some GitHub runner IPs intermittently cannot reach the VPS (SSH
  connect timeout; hPanel firewall accepts 22 from any, ufw inactive). The job retries up to 4 times
  (waits 30/60/90 s) ONLY when ssh reports that the TCP connection failed, i.e. nothing reached the
  VPS. Host-key errors, dropped sessions and remote failures are never retried.

## Read-only channel (owner 2026-12-11)
Owner decision: "salt okunur işler onaysız çalışsın, değişiklik yapan işler onayımda kalsın". The
owner is involved only in decisions; routine read-only checks must not wait for a click.

- Workflow `.github/workflows/vps-read.yml`, environment `vps-ops-read` (NO required reviewer,
  deployment branch = `main` only), secret `VPS_READ_SSH_KEY` plus the same `VPS_OPS_HOST` and
  `VPS_OPS_KNOWN_HOSTS` values. Own concurrency group, so a read run never replaces a vps-ops run
  that waits for approval; the runner lock prevents overlap on the VPS (a read run that meets a
  running operation stops with "another operation is running", and the reverse: a changing run that
  meets a read run stops before doing anything; just start it again).
- Operations: `status`, `backup-logs`, `gc-health`, `account-summary`. All four change nothing (each
  has a "changes nothing" test). account-summary joined after owner option B (2026-12-11, OPS_VERSION
  5): its output is counts, states and percentages only (kill switch, PnL/drawdown %, win rate,
  profit factor, open and stopless position counts, open risk and margin as % of equity); no
  balance or amount, quantity, entry/stop price, symbol or side, because these job logs are public
  (review SEC-01). A test fails if such a field returns to its output. `gc-precheck` and `compose-diff` stay on vps-ops: they are
  read-only too but show configuration, so they keep the per-run approval.
- The limit is enforced ON THE VPS, not by the workflow: the read key is a separate key whose
  authorized_keys line is `restrict,command="/usr/local/sbin/dailybot-ops-gate-read"`, a SEPARATE
  gate file that accepts only the four words and denies everything else (tests). Post-merge review
  U1-01: the first version used an argument of the full gate (`dailybot-ops-gate read`); a rollback
  of the full gate to an older, argument-blind version (ops-update restores old files on failure)
  would then have given the read key every operation. With its own file the full gate is unchanged
  from c0c72c1, ops-update never touches the read gate, and a missing read gate means the read key
  runs nothing (fail-closed). A leaked read key, or a changed workflow, can therefore run only these four
  operations. Revoke: delete the `dailybot-ops-read` line in `/home/dailybot-ops/.ssh/authorized_keys`
  (root) and the GitHub environment.
- Output: the same redacted output as before (container states, log levels/messages, GC health
  verdicts and counts). This repository is public, so Actions job logs are publicly readable.
  Post-merge review: gc-health also prints mode, kill-switch on/off, the number of open positions
  and of positions without a stop order, the engine image tag and per-symbol activity counts. No
  prices, quantities or amounts. This matches what option B allows for account-summary (counts,
  states, percentages); recorded as accepted with the owner's B decision.
- The job runs only when started from `main` (`if: github.ref == 'refs/heads/main'`, review SEC-02),
  in addition to the environment's "main only" rule, which the owner sets in GitHub.
- Accepted risk (review SEC-03): read operations take the same runner lock as changing ones, so a
  read run (or a leaked read key used in a loop) can make a changing run stop with "another
  operation is running" until it ends (at most about 60 s per read run). Effect: a delay, never a
  state change; start the changing run again. Revisit if it ever gets in the way.
- Agent-approval risk (S1/S8) does not apply: there is nothing to approve, and the key cannot change
  anything.

Setup [owner approval: merge, then install]:
1. [agent] branch: gate read mode, install.sh (second key), vps-read.yml, tests, security review.
   **[APPROVAL] merge to main.**
2. **[APPROVAL] install** [owner, VPS terminal as root]: re-run install.sh at the new main commit as in
   Setup step 2 below. It keeps the existing full key (the key in authorized_keys wins, so the
   vps-ops secret stays valid), adds the read key and the read gate file, and runs the read gate
   deny tests. ops-update cannot do this step: it never touches authorized_keys or the read gate
   (review U1-03). Expect `read gate deny test OK` and `RESULT: INSTALL OK`.
3. [owner, GitHub web] Settings → Environments → New `vps-ops-read`: no required reviewers;
   Deployment branches = `main` only; secrets `VPS_READ_SSH_KEY` = output of
   `cat /root/dailybot-ops-read-key` (then `shred -u /root/dailybot-ops-read-key`), `VPS_OPS_HOST`
   and `VPS_OPS_KNOWN_HOSTS` = the values printed by install.sh.
4. [agent] dispatch `vps-read` with `status`; check the log; then the scheduled reports use it.

## Threat model
| Threat | Control |
|---|---|
| Agent runs arbitrary commands | Key can only run the gate; gate + sudoers + runner + workflow allow only the listed words (test checks the lists agree). |
| Injection via the operation text | Exact `case` match, no eval, no arguments; tests deny `;`, `&&`, newline, `$()`, backticks, spaces. |
| Key edited to drop `restrict` | Home, `.ssh` and `authorized_keys` are root-owned. |
| Secrets in output | Runner never prints values; every line through `redact()` (URL credentials, `*KEY/SECRET/PASSWORD/TOKEN/_URL=`); tests check no secret in output, calls or audit. |
| Branch/fork code gets the key | `workflow_dispatch` only; environment limited to `main`; no checkout. |
| Man in the middle | Pinned host key (`StrictHostKeyChecking=yes`, known_hosts from the owner's install output). |
| Production disturbed | Snapshot compare before/after/after-first-run; STOP on any change. |
| **Agent approves its own run** (review S1, major) | **Open: process control only.** This session's GitHub token acts as the owner with admin rights: it could approve its own pending deployment, change or remove the environment rules, or (with admin bypass on) skip the reviewer. The agent must never do any of these (CLAUDE.md authority rule; every run is visible in the Actions history with its approver). Blast radius if broken: the full-key operations only, and the restricted key could be exfiltrated by a workflow change. Making it technical needs an owner-side change: give the agent a separate GitHub identity or token with only actions:write + contents:read (no Administration/Deployments write), turn off "Allow administrators to bypass", and protect `main` with a ruleset. Until then: owner decision whether the process control is acceptable for these operations. |
| Malicious installer (review S5) | install.sh pins the four files it installs, but install.sh itself is checked against a hash the agent gives. The owner can compare with the file on GitHub (commit page) or read it (about 70 lines); an independent security review read it. |
| Root runner env overrides (review S3) | Paths and PATH are hard-coded; the test-only overrides work only with OPS_TEST=1, which `sudo` drops (env_reset, `!setenv`, `secure_path`). |
| Stale or planted key line (review S4) | install.sh always rewrites authorized_keys to exactly two restricted lines (full key, read key); refuses an existing user with another home/shell or in a privileged group. |
| Leaked SSH key | Full key: only the listed operations; read key: only the four read-only ones; revoke = delete one line in authorized_keys. |
| **Scope of S1 after 2026-12-10 (S8)** | With `gc-deploy`, `gc-rollback` and `ops-update` the owner's GitHub approval now guards production changes and root code: a main commit pushed with the agent's token plus an approved `ops-update` run installs new root code. The agent's token can technically push to main and approve runs; the control stays a process control (never approve own runs; main merges only after the owner's explicit approval; every run and approver is in the Actions history). Recommended owner-side hardening (makes it technical): a separate agent token without admin/deployment rights, admin bypass off, a ruleset protecting `main`. Owner decision required for the wider scope. |
| Deploy goes wrong | gc-deploy accepts one exact reviewed before-state and installs one exact reviewed target; copies are kept; only four services are touched; any change to another container = STOP; `gc-rollback` restores the copies. GC runs paper (no money). |

## Setup [each step with owner approval]
1. [agent] this branch: files + tests + security review; CI green. **[APPROVAL] merge to main.**
2. **[APPROVAL] install** [owner, VPS terminal as root]:
   `curl -fsSL -o /root/ops-install.sh https://raw.githubusercontent.com/aliercankonus/DailyBot/<main-sha>/deploy/ops/install.sh && sha256sum /root/ops-install.sh`
   (hash given by the agent), then `bash /root/ops-install.sh <main-sha>`. Expect `RESULT: INSTALL OK`,
   the deny test, the sudo-scope test, and the printed sshd settings and known_hosts line.
3. [owner, GitHub web] Settings → Environments → New `vps-ops`: Required reviewers = owner;
   untick "Allow administrators to bypass configured protection rules"; Deployment branches =
   `main` only; environment SECRETS (all three, so the IP is masked in the public log):
   `VPS_OPS_SSH_KEY` = output of `cat /root/dailybot-ops-key` (then on the VPS
   `shred -u /root/dailybot-ops-key`), `VPS_OPS_HOST` = VPS IP, `VPS_OPS_KNOWN_HOSTS` = the printed line.
4. [agent → owner approves in GitHub] run `status` first (proves the channel, read only).
5. **[APPROVAL] operation** `backup-start` (the daily backup start already approved 2026-12-10, now
   through this channel); the owner approves the run in GitHub; the agent reads the job log.

## Rollback / uninstall (owner, VPS terminal)
`rm -f /etc/sudoers.d/dailybot-ops /usr/local/sbin/dailybot-ops /usr/local/sbin/dailybot-ops-gate && userdel -r dailybot-ops`
(and delete the GitHub environment). The backup project itself is stopped separately with
`cd /root/dailybot-backup && docker compose -f docker-compose.backup.yml down`.
