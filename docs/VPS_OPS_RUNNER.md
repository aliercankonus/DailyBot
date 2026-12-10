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
        (operation = status | backup-logs | backup-start)
            | waits for the OWNER's approval (environment vps-ops, required reviewer, branch main only)
            | only then gets secret VPS_OPS_SSH_KEY; no checkout, permissions {}
            v
VPS sshd -> user dailybot-ops (no docker group, no shell access: key is restrict + forced command)
         -> /usr/local/sbin/dailybot-ops-gate   exact match of the three words, else DENIED (exit 64)
         -> sudo -n /usr/local/sbin/dailybot-ops <word>   (sudoers allows only these three argv)
         -> root runner: default-deny, flock, audit line in /var/log/dailybot-ops.log, output redacted
```
- `status`: dailybot containers (name, image, status) and the backup container health.
- `backup-logs`: backup container health and its last 40 log lines, redacted.
- `backup-start`: compose file from main ce17cf8 (downloaded if absent; sha256 must equal
  143e7ed1…3903, else stop and keep the file); `backup.env` built once (DATABASE_URL from
  `docker inspect dailybot-engine-st-1`, BACKUP_S3_URL and BACKUP_KEY from
  /root/dailybot-backup.env), mode 600, checked by key name, count, length and character class
  only (values with `$ ' " \ space backtick` are refused because compose would change them);
  production snapshot (name, id, image, state, StartedAt, RestartCount of every `dailybot-*`
  container except the backup project) before, after `up -d`, and after the first run; any
  difference = STOP. Waits up to 15 min for the first result line; `BACKUP OK` = success.
  Already present = report, start nothing.
- Changing an operation = a new reviewed runner, a new install with the owner's approval
  (install.sh pins each file's sha256; the runner pins the compose sha256).

## Threat model
| Threat | Control |
|---|---|
| Agent runs arbitrary commands | Key can only run the gate; gate + sudoers + runner each allow only three words (test checks the four lists agree). |
| Injection via the operation text | Exact `case` match, no eval, no arguments; tests deny `;`, `&&`, newline, `$()`, backticks, spaces. |
| Key edited to drop `restrict` | Home, `.ssh` and `authorized_keys` are root-owned. |
| Secrets in output | Runner never prints values; every line through `redact()` (URL credentials, `*KEY/SECRET/PASSWORD/TOKEN/_URL=`); tests check no secret in output, calls or audit. |
| Branch/fork code gets the key | `workflow_dispatch` only; environment limited to `main`; no checkout. |
| Man in the middle | Pinned host key (`StrictHostKeyChecking=yes`, known_hosts from the owner's install output). |
| Production disturbed | Snapshot compare before/after/after-first-run; STOP on any change. |
| **Agent approves its own run** | **Open, process control only.** This session's GitHub token acts as the owner (admin). It could call the pending-deployments API or edit the environment. The agent must never do so (CLAUDE.md authority rule). To make it technical, the owner would narrow the Claude GitHub App/connector permissions (no Administration/Deployments write) or approve only runs the owner starts in the GitHub app. |
| Leaked SSH key | It can only run the three operations, each idempotent; revoke = delete one line in authorized_keys. |

## Setup [each step with owner approval]
1. [agent] this branch: files + tests + security review; CI green. **[APPROVAL] merge to main.**
2. **[APPROVAL] install** [owner, VPS terminal as root]:
   `curl -fsSL -o /root/ops-install.sh https://raw.githubusercontent.com/aliercankonus/DailyBot/<main-sha>/deploy/ops/install.sh && sha256sum /root/ops-install.sh`
   (hash given by the agent), then `bash /root/ops-install.sh <main-sha>`. Expect `RESULT: INSTALL OK`,
   the deny test, the sudo-scope test, and the printed sshd settings and known_hosts line.
3. [owner, GitHub app/web] Settings → Environments → New `vps-ops`: Required reviewers = owner;
   Deployment branches = `main` only; secret `VPS_OPS_SSH_KEY` = output of `cat /root/dailybot-ops-key`,
   then on the VPS `shred -u /root/dailybot-ops-key`; variables `VPS_OPS_HOST` = VPS IP,
   `VPS_OPS_KNOWN_HOSTS` = the printed line.
4. [agent → owner approves in GitHub] run `status` first (proves the channel, read only).
5. **[APPROVAL] operation** `backup-start` (the daily backup start already approved 2026-12-10, now
   through this channel); the owner approves the run in GitHub; the agent reads the job log.

## Rollback / uninstall (owner, VPS terminal)
`rm -f /etc/sudoers.d/dailybot-ops /usr/local/sbin/dailybot-ops /usr/local/sbin/dailybot-ops-gate && userdel -r dailybot-ops`
(and delete the GitHub environment). The backup project itself is stopped separately with
`cd /root/dailybot-backup && docker compose -f docker-compose.backup.yml down`.
