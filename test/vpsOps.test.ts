// Restricted operations channel (docs/VPS_OPS_RUNNER.md): gate, root runner, installer, workflow.
// Proves: only three exact words pass the gate; the runner is default-deny; backup-start verifies
// the pinned compose sha256, builds/validates backup.env without printing values, refuses values
// compose would change, stops when production containers change, and reports the first-run result;
// the four allowlists agree; install.sh pins the reviewed file hashes; the workflow is manual-only,
// approval-gated, has no checkout and no permissions.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const OPS = join(ROOT, "deploy/ops");
const GATE = join(OPS, "dailybot-ops-gate");
const GATER = join(OPS, "dailybot-ops-gate-read");
const RUNNER = join(OPS, "dailybot-ops");
const INSTALL = join(OPS, "install.sh");
const WF = join(ROOT, ".github/workflows/vps-ops.yml");
const WFR = join(ROOT, ".github/workflows/vps-read.yml");
const COMPOSE = join(ROOT, "docker-compose.backup.yml");
const PW = "SECRETPW0rd";
const KEY = "SECRETKEYVALUE0123456789abcdefABCDEF0123456=";
const S3 = "https://KEYID123:SECRETS3VALUE@s3.us-east-005.backblazeb2.com/b?region=us-east-005&prefix=dailybot";
const READLIST = ["status", "backup-logs", "gc-health", "account-summary"]; // account-summary: option B output // read key: change nothing
const OPSLIST = ["status", "backup-logs", "backup-start", "backup-update", "gc-precheck", "compose-diff", "gc-deploy", "gc-rollback", "ts-deploy", "ts-rollback", "a-deploy", "a-rollback", "ops-update", "gc-health", "account-summary", "restore-test"];
const sha = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");

// ---- gate ------------------------------------------------------------------------------------
function gate(cmd: string | undefined, args: string[] = [], file = GATE) {
  const d = mkdtempSync(join(tmpdir(), "gate-"));
  const log = join(d, "calls");
  writeFileSync(join(d, "sudo"), `#!/bin/sh\necho "sudo $*" >> ${log}\n`);
  writeFileSync(join(d, "logger"), `#!/bin/sh\necho "logger $*" >> ${log}\n`);
  chmodSync(join(d, "sudo"), 0o755); chmodSync(join(d, "logger"), 0o755);
  const g = join(d, "gate");
  writeFileSync(g, readFileSync(file, "utf8").replaceAll("/usr/bin/sudo", join(d, "sudo")).replaceAll("/usr/bin/logger", join(d, "logger")));
  const env: Record<string, string> = { PATH: "/usr/bin:/bin" };
  if (cmd !== undefined) env.SSH_ORIGINAL_COMMAND = cmd;
  const r = spawnSync("sh", [g, ...args], { encoding: "utf8", env });
  return { status: r.status, out: r.stdout + r.stderr, calls: existsSync(log) ? readFileSync(log, "utf8") : "" };
}

// Hostile command texts (review QA-01): control characters, lookalikes, case, very long input.
const HOSTILE = ["status\t", "\tstatus", "status\r", "status\r\n", "statu\u0455", "gc\u2011health", "status\u200b",
  "\uff53\uff54\uff41\uff54\uff55\uff53", "Status", "status".repeat(10000), "a".repeat(120000), "status gc-deploy", "--", "-c id"];

describe("dailybot-ops-gate", () => {
  it.each(OPSLIST)("passes exactly '%s' to the root runner via sudo -n", (op) => {
    const r = gate(op);
    expect(r.status).toBe(0);
    expect(r.calls.trim()).toBe(`sudo -n /usr/local/sbin/dailybot-ops ${op}`);
  });
  it.each([undefined, "", "status ", " status", "status; id", "status && id", "status\nid", "$(id)", "`id`",
    "backup-start --force", "STATUS", "bash", "restart", "backup-logs | sh", "status #"])("denies %j without calling sudo", (cmd) => {
    const r = gate(cmd);
    expect(r.status).toBe(64);
    expect(r.out).toContain("DENIED");
    expect(r.calls).not.toContain("sudo");
    expect(r.calls).not.toMatch(/id|bash|restart/); // the denied text is not echoed into syslog
  });
  it.each(HOSTILE.map((h) => [h]))("denies hostile text %#", (cmd) => {
    const r = gate(cmd);
    expect(r.status).toBe(64);
    expect(r.calls).not.toContain("sudo");
  });
});

describe("dailybot-ops-gate-read (read key, separate file; review U1-01)", () => {
  const rg = (cmd: string | undefined, args: string[] = []) => gate(cmd, args, GATER);
  it.each(READLIST)("passes '%s' to the root runner", (op) => {
    const r = rg(op);
    expect(r.status).toBe(0);
    expect(r.calls.trim()).toBe(`sudo -n /usr/local/sbin/dailybot-ops ${op}`);
  });
  it.each(OPSLIST.filter((o) => !READLIST.includes(o)))("denies the changing or config-showing operation '%s'", (op) => {
    const r = rg(op);
    expect(r.status).toBe(64);
    expect(r.out).toContain("DENIED");
    expect(r.calls).not.toContain("sudo");
  });
  it.each([[undefined], [""], ["status; id"], ["status\nid"], ["gc-health "], ["$(id)"], ["`id`"], ["backup-logs | sh"],
    ...HOSTILE.map((h) => [h])])("denies %#", (cmd) => {
    const r = rg(cmd as string | undefined);
    expect(r.status).toBe(64);
    expect(r.calls).not.toContain("sudo");
    expect(r.calls).not.toMatch(/\bid\b|gc-deploy/); // the denied text is not echoed into syslog
  });
  it("ignores arguments: its allowlist is fixed whatever the forced command line says", () => {
    for (const args of [["full"], ["read", "x"], ["--", "gc-deploy"]]) {
      expect(rg("gc-deploy", args).calls).not.toContain("sudo");
      expect(rg("status", args).calls.trim()).toBe("sudo -n /usr/local/sbin/dailybot-ops status");
    }
  });
  it("the full gate is unchanged by the read channel (rollback of it cannot widen the read key)", () => {
    const code = (f: string) => readFileSync(f, "utf8").split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
    expect(code(GATE)).not.toMatch(/\$1|\$#|read/);
    expect(code(GATER)).not.toMatch(/\$1|\$#|\$@|\$\*|eval/);
  });
});

// ---- runner ----------------------------------------------------------------------------------
const STUB = `#!/usr/bin/env bash
echo "docker $*" >> "$S/calls"
started() { [ -f "$S/up" ]; }
case "$1" in
  ps)
    if [ "$2" = -aq ]; then echo aaa; echo bbb; echo ccc; echo eee; started && echo ddd; exit 0; fi
    if [[ "$*" == *'{{.Names}}\\t{{.Image}}'* ]]; then printf 'dailybot-engine-1\\tghcr.io/x:57591eb\\tUp 3 days (healthy)\\n'; exit 0; fi
    if [[ "$*" == *'{{.Names}}\\t'* ]]; then printf 'dailybot-engine-1\\tUp 3 days (healthy)\\ndailybot-postgres-1\\tUp 3 days\\n'; exit 0; fi
    printf 'dailybot-engine-1\\ndailybot-postgres-1\\nother-thing\\n'; { started || [ -n "$STUB_PRESENT" ]; } && echo dailybot-backup-db-backup-1; exit 0;;
  inspect)
    if [[ "$*" == *'.Config.Env'* ]]; then printf 'PATH=/usr/bin\\nREGISTRY_DATABASE_URL=%s\\nMODE=paper\\n' "$STUB_DBURL"; exit 0; fi
    if [[ "$*" == *'.State.Health'* ]]; then { started || [ -n "$STUB_PRESENT" ]; } && { echo "running health=healthy restarts=0"; exit 0; }; echo; echo "Error: No such object" >&2; exit 1; fi
    sfx=""; started && [ -n "$STUB_CHANGE" ] && sfx=1
    echo "/dailybot-engine-1 aaa ghcr.io/x:57591eb running 2026-12-07T00:00:00Z \${sfx:-0}"
    echo "/dailybot-postgres-1 bbb postgres:16 running 2026-12-07T00:00:00Z 0"
    echo "/other ccc nginx running 2026-12-07T00:00:00Z 0"
    tf=0; started && [ -n "$STUB_TRAEFIK_CHANGE" ] && tf=1
    echo "/traefik-traefik-1 eee traefik:latest running 2026-12-07T00:00:00Z $tf"
    started && echo "/dailybot-backup-db-backup-1 ddd ghcr.io/x:a5f43a5 running 2026-12-10T10:00:00Z 0"
    exit 0;;
  compose) [ -f "$S/dir/backup.env" ] && echo "envmode $(stat -c %a "$S/dir/backup.env")" >> "$S/calls"; touch "$S/up"; echo " Container dailybot-backup-db-backup-1  Started"; exit "\${STUB_UP_RC:-0}";;
  logs) printf '%b' "$STUB_LOGS"; exit 0;;
  exec) [ -n "$STUB_EXEC" ] && echo "$STUB_EXEC"; exit 0;;
esac
exit 0
`;
const CURL = `#!/usr/bin/env bash
echo "curl $*" >> "$S/calls"
while [ $# -gt 0 ]; do [ "$1" = -o ] && { cp "$STUB_COMPOSE_SRC" "$2"; }; shift; done
exit 0
`;
const OK_LOGS = '{"level":"info","msg":"backup env ok"}\\n{"level":"info","msg":"BACKUP OK","stamp":"20261210T101500Z","databases":[{"name":"trader","bytes":1}]}\\n';

function setupRunner(o: { compose?: "repo" | "bad" | "none"; secrets?: string | null; dburl?: string } = {}) {
  const s = mkdtempSync(join(tmpdir(), "ops-"));
  const bin = join(s, "bin"); mkdirSync(bin);
  writeFileSync(join(bin, "docker"), STUB); chmodSync(join(bin, "docker"), 0o755);
  writeFileSync(join(bin, "curl"), CURL); chmodSync(join(bin, "curl"), 0o755);
  const dir = join(s, "dir"); mkdirSync(dir);
  if ((o.compose ?? "repo") === "repo") copyFileSync(COMPOSE, join(dir, "docker-compose.backup.yml"));
  if (o.compose === "bad") writeFileSync(join(dir, "docker-compose.backup.yml"), "name: evil\n");
  const secrets = join(s, "dailybot-backup.env");
  if (o.secrets !== null) writeFileSync(secrets, o.secrets ?? `BACKUP_S3_URL=${S3}\nBACKUP_KEY=${KEY}\nOTHER=1\n`);
  return { s, bin, dir, secrets, dburl: o.dburl ?? `postgres://trader:${PW}@postgres:5432/trader` };
}

function run(t: ReturnType<typeof setupRunner>, args: string[], env: Record<string, string> = {}) {
  const r = spawnSync("bash", [RUNNER, ...args], {
    encoding: "utf8",
    env: { OPS_TEST: "1", OPS_PATH: `${t.bin}:/usr/bin:/bin`, OPS_DIR: t.dir, OPS_SECRETS: t.secrets, OPS_AUDIT: join(t.s, "audit"), OPS_LOCK: join(t.s, "lock"),
      OPS_WAIT_S: "20", OPS_PROJ: join(t.s, "proj"), OPS_BK: join(t.s, "bk"), OPS_CLOCK: "20 10", OPS_OLD_COMPOSE_SHA: "none", OPS_SBIN: join(t.s, "sbin"), OPS_SUDOD: join(t.s, "sudoers.d"), OPS_PREV: join(t.s, "prev"), OPS_LOGF: join(t.s, "last.log"), OPS_RT_DIR: join(t.s, "rt"), OPS_RT_WAIT_S: "10", S: t.s, STUB_DBURL: t.dburl, STUB_LOGS: OK_LOGS, STUB_COMPOSE_SRC: COMPOSE, ...env },
  });
  const calls = existsSync(join(t.s, "calls")) ? readFileSync(join(t.s, "calls"), "utf8") : "";
  const audit = existsSync(join(t.s, "audit")) ? readFileSync(join(t.s, "audit"), "utf8") : "";
  return { status: r.status, out: r.stdout + r.stderr, calls, audit };
}
const noSecret = (...texts: string[]) => { for (const x of texts) for (const v of [PW, "SECRETS3VALUE", "SECRETKEYVALUE"]) expect(x).not.toContain(v); };

describe("dailybot-ops runner", () => {
  it.each([[[]], [["restart"]], [["status", "x"]], [["status;id"]], [["status", "status"]], [["gc-health", "--force"]], [["status", ""]], [["STATUS"]], [["status\r"]]])("refuses %j and runs nothing", (args) => {
    const t = setupRunner();
    const r = run(t, args as string[]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/RESULT: STOPPED/);
    expect(r.calls).toBe("");
  });

  it("status lists only dailybot containers and the backup health", () => {
    const t = setupRunner();
    const r = run(t, ["status"]);
    expect(r.status).toBe(0);
    expect(r.out).toContain("dailybot-engine-1");
    expect(r.out).toContain("backup container:");
    expect(r.calls).not.toMatch(/compose|logs/);
    expect(r.audit).toMatch(/op=status ok/);
  });

  it("backup-logs prints only level and msg, redacted (patterns and literal values)", () => {
    const t = setupRunner();
    writeFileSync(join(t.dir, "backup.env"), `DATABASE_URL=${t.dburl}\nBACKUP_S3_URL=${S3}\nBACKUP_KEY=${KEY}\n`);
    const r = run(t, ["backup-logs"], { STUB_LOGS: `{"level":"error","msg":"connect postgres://trader:${PW}@db/trader failed","error":"x"}\\n{"level":"info","msg":"key ${KEY} and ${PW} raw","bytes":5}\\nBACKUP_S3_URL=${S3}\\nplain text ${PW}\\n` });
    expect(r.status).toBe(0);
    expect(r.out).toContain("error connect postgres://***@db/trader failed");
    expect(r.out).toContain("info key *** and *** raw");
    expect(r.out).toContain("(non-json line)");
    expect(r.out).not.toContain('"bytes"');
    noSecret(r.out);
  });

  it("status shows names and states only, no images", () => {
    const t = setupRunner();
    const r = run(t, ["status"]);
    expect(r.out).not.toContain("ghcr.io");
  });

  it("ignores OPS_* overrides unless OPS_TEST=1 (production paths stay fixed)", () => {
    expect(readFileSync(RUNNER, "utf8")).toMatch(/if \[ "\$\{OPS_TEST:-\}" = 1 \]; then\n  PATH=\$OPS_PATH/);
    expect(readFileSync(RUNNER, "utf8")).toMatch(/^#!\/bin\/bash\n/);
    expect(readFileSync(join(OPS, "sudoers.dailybot-ops"), "utf8")).toMatch(/Defaults!\/usr\/local\/sbin\/dailybot-ops env_reset, !setenv, secure_path=/);
  });

  it("backup-start: verifies sha, writes backup.env 600, production unchanged, first run OK, no secret printed", () => {
    const t = setupRunner();
    const r = run(t, ["backup-start"]);
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("compose sha256 OK");
    expect(r.out).toMatch(/backup.env: DATABASE_URL len=\d+ ok/);
    expect(r.out).toContain("production containers unchanged after start");
    expect(r.out).toContain("production containers unchanged after the first run");
    expect(r.out).toContain("RESULT: BACKUP STARTED, FIRST RUN OK (stamp 20261210T101500Z, databases 1)");
    expect(r.out).toContain("info BACKUP OK");
    expect(r.out).not.toMatch(/"bytes"|"rows"/); // public job log: no sizes or row counts
    expect(r.calls).toContain("docker compose -f docker-compose.backup.yml up -d");
    expect(r.calls).toContain("envmode 600");
    const env = readFileSync(join(t.dir, "backup.env"), "utf8");
    expect(env).toBe(`DATABASE_URL=${t.dburl}\nBACKUP_S3_URL=${S3}\nBACKUP_KEY=${KEY}\n`); // OTHER= not copied
    expect(statSync(join(t.dir, "backup.env")).mode & 0o777).toBe(0o600);
    noSecret(r.out, r.calls, r.audit);
  });

  it("backup-start downloads the compose file at the pinned commit when absent", () => {
    const t = setupRunner({ compose: "none" });
    const r = run(t, ["backup-start"]);
    expect(r.status, r.out).toBe(0);
    expect(r.calls).toContain("https://raw.githubusercontent.com/aliercankonus/DailyBot/main/docker-compose.backup.yml");
  });

  it("pins the same compose sha256 as the reviewed file on main", () => {
    expect(readFileSync(RUNNER, "utf8")).toContain(`COMPOSE_SHA=${sha(COMPOSE)}`);
  });

  it("refuses a compose file with another sha256 and starts nothing", () => {
    const t = setupRunner({ compose: "bad" });
    const r = run(t, ["backup-start"]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/compose sha256 mismatch/);
    expect(r.calls).not.toContain("compose");
    expect(readFileSync(join(t.dir, "docker-compose.backup.yml"), "utf8")).toBe("name: evil\n"); // kept for inspection
  });

  it.each([["$"], ["'"], ['"'], [" "], ["\\\\"], ["`"]])("refuses a database password containing %s and starts nothing", (ch) => {
    const t = setupRunner({ dburl: `postgres://trader:${PW}${ch.replace("\\\\", "\\")}x@postgres:5432/trader` });
    const r = run(t, ["backup-start"]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/DATABASE_URL has a character compose would change/);
    expect(r.calls).not.toContain("compose");
    noSecret(r.out);
  });

  it("refuses when a secret line is missing or the secrets file is absent", () => {
    let t = setupRunner({ secrets: `BACKUP_S3_URL=${S3}\n` });
    let r = run(t, ["backup-start"]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/BACKUP_KEY present 0 times/);
    expect(r.calls).not.toContain("compose");
    expect(existsSync(join(t.dir, "backup.env"))).toBe(false); // a bad build is not kept
    expect(existsSync(join(t.dir, "backup.env.tmp"))).toBe(false);
    t = setupRunner({ secrets: null });
    r = run(t, ["backup-start"]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/missing/);
  });

  it("does nothing when the backup container already exists", () => {
    const t = setupRunner();
    const r = run(t, ["backup-start"], { STUB_PRESENT: "1" });
    expect(r.status).toBe(0);
    expect(r.out).toMatch(/ALREADY PRESENT/);
    expect(r.calls).not.toContain("compose");
  });

  it("stops loudly when a production container changes after the start", () => {
    const t = setupRunner();
    const r = run(t, ["backup-start"], { STUB_CHANGE: "1" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/PRODUCTION CONTAINERS CHANGED/);
    expect(r.out).not.toContain("FIRST RUN OK");
  });

  it("reports a failed first run as a failure", () => {
    const t = setupRunner();
    const r = run(t, ["backup-start"], { STUB_LOGS: '{"level":"error","msg":"BACKUP FAILED","error":"x"}\\n' });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/first run did not succeed/);
  });

  it("reports a misconfigured first run as a failure", () => {
    const t = setupRunner();
    const r = run(t, ["backup-start"], { STUB_LOGS: '{"level":"error","msg":"BACKUP MISCONFIGURED: BACKUP_KEY"}\\n' });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/first run did not succeed/);
  });

  it("backup-logs masks the ping URL path even outside KEY=value form", () => {
    const t = setupRunner();
    writeFileSync(join(t.dir, "backup.env"), `DATABASE_URL=${t.dburl}\nBACKUP_S3_URL=${S3}\nBACKUP_KEY=${KEY}\nBACKUP_PING_URL=https://hc-ping.com/SECRETPINGUUID-1234\n`);
    const r = run(t, ["backup-logs"], { STUB_LOGS: '{"level":"error","msg":"bad line hc-ping.com/SECRETPINGUUID-1234 in env"}\\nraw SECRETPINGUUID-1234\\n' });
    expect(r.status).toBe(0);
    expect(r.out).not.toContain("SECRETPINGUUID");
  });

  it("health prints a single 'absent' line when the backup container does not exist", () => {
    const t = setupRunner();
    const r = run(t, ["status"]);
    expect(r.out).toContain("backup container: absent\n");
  });

  it("detects a change of a non-dailybot production container (traefik)", () => {
    const t = setupRunner();
    const r = run(t, ["backup-start"], { STUB_TRAEFIK_CHANGE: "1" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/PRODUCTION CONTAINERS CHANGED/);
  });

  it("backup-update refuses when the project is absent", () => {
    const t = setupRunner();
    const r = run(t, ["backup-update"]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/absent; use backup-start/);
    expect(r.calls).not.toContain("compose");
  });

  it("backup-update replaces an old compose file (kept as .prev), rebuilds backup.env with the ping URL, recreates", () => {
    const t = setupRunner({ compose: "bad", secrets: `BACKUP_S3_URL=${S3}\nBACKUP_KEY=${KEY}\nBACKUP_PING_URL=https://hc-ping.com/SECRETPINGUUID\n` });
    writeFileSync(join(t.dir, "backup.env"), "OLD=1\n");
    const r = run(t, ["backup-update"], { STUB_PRESENT: "1" });
    expect(r.status, r.out).toBe(0);
    expect(readFileSync(join(t.dir, "docker-compose.backup.yml.prev"), "utf8")).toBe("name: evil\n");
    expect(sha(join(t.dir, "docker-compose.backup.yml"))).toBe(sha(COMPOSE));
    expect(r.calls).toContain("raw.githubusercontent.com/aliercankonus/DailyBot/");
    expect(r.calls).toContain("docker compose -f docker-compose.backup.yml up -d");
    expect(readFileSync(join(t.dir, "backup.env"), "utf8")).toBe(`DATABASE_URL=${t.dburl}\nBACKUP_S3_URL=${S3}\nBACKUP_KEY=${KEY}\nBACKUP_PING_URL=https://hc-ping.com/SECRETPINGUUID\n`);
    expect(r.out).toMatch(/backup.env: BACKUP_PING_URL len=\d+ ok/);
    expect(r.out).toContain("heartbeat: configured, no ping error");
    expect(r.out).toContain("RESULT: BACKUP UPDATED, FIRST RUN OK");
    expect(r.out).not.toContain("SECRETPINGUUID");
    noSecret(r.out, r.calls, r.audit);
  });

  it("backup-update with the pinned compose already in place downloads nothing", () => {
    const t = setupRunner();
    const r = run(t, ["backup-update"], { STUB_PRESENT: "1" });
    expect(r.status, r.out).toBe(0);
    expect(r.calls).not.toContain("curl");
    expect(r.out).toContain("backup.env: BACKUP_PING_URL not set");
    expect(r.out).toContain("heartbeat: not configured");
  });

  it("refuses a non-https ping URL and a ping failure is reported", () => {
    let t = setupRunner({ secrets: `BACKUP_S3_URL=${S3}\nBACKUP_KEY=${KEY}\nBACKUP_PING_URL=http://hc-ping.com/x\n` });
    let r = run(t, ["backup-update"], { STUB_PRESENT: "1" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/BACKUP_PING_URL must start with https/);
    expect(r.calls).not.toContain("compose");
    t = setupRunner({ secrets: `BACKUP_S3_URL=${S3}\nBACKUP_KEY=${KEY}\nBACKUP_PING_URL=https://hc-ping.com/x\n` });
    r = run(t, ["backup-update"], { STUB_PRESENT: "1", STUB_LOGS: OK_LOGS + '{"level":"warn","msg":"BACKUP PING FAILED","kind":"success"}\\n' });
    expect(r.out).toContain("heartbeat: PING FAILED");
  });

  it("downloaded compose with a wrong sha changes nothing", () => {
    const t = setupRunner({ compose: "bad" });
    const r = run(t, ["backup-update"], { STUB_PRESENT: "1", STUB_COMPOSE_SRC: join(t.dir, "docker-compose.backup.yml") });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/downloaded compose sha256 mismatch/);
    expect(existsSync(join(t.dir, "docker-compose.backup.yml.prev"))).toBe(false);
    expect(r.calls).not.toContain("compose -f");
  });

  it("stops when compose up fails", () => {
    const t = setupRunner();
    const r = run(t, ["backup-start"], { STUB_UP_RC: "1" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/docker compose up failed/);
  });
});

// ---- gc-precheck (read-only) ------------------------------------------------------------------
describe("dailybot-ops gc-precheck", () => {
  const LIVE_SHA = "57591ebd940b0f2bd24e06b3abda80963b2af68b";
  const DPW = "DashPassw0rdLongEnough!";
  const TOK = "APITOKENVALUE123456";
  function proj(t: ReturnType<typeof setupRunner>, env: string | null, compose: string | null) {
    const p = join(t.s, "proj"); mkdirSync(p);
    if (env !== null) writeFileSync(join(p, ".env"), env);
    if (compose !== null) writeFileSync(join(p, "docker-compose.yml"), compose);
    return { OPS_PROJ: p };
  }
  const OLD_COMPOSE = readFileSync(join(ROOT, "test/fixtures/docker-compose.vps.57591eb.yml"), "utf8"); // = git show 57591eb:docker-compose.vps.yml (CI clones shallow)

  it("reports tags, password length class, compose version, containers and API summaries; never a secret; changes nothing", () => {
    const t = setupRunner();
    const e = proj(t, `POSTGRES_PASSWORD=${PW}\nAPI_TOKEN=${TOK}\nIMAGE_TAG=${LIVE_SHA}\nDASHBOARD_PASSWORD="${DPW}"\n`, OLD_COMPOSE);
    const r = run(t, ["gc-precheck"], { ...e, STUB_EXEC: "mode=paper killSwitch=off open=1 withoutStopOrder=0" });
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain(`IMAGE_TAG: ${LIVE_SHA}`);
    expect(r.out).toContain("GC_IMAGE_TAG: missing");
    expect(r.out).toContain("DASHBOARD_PASSWORD: set, 16 or more characters");
    expect(r.out).toContain("= repo compose at 57591eb");
    expect(r.out).toContain("old IMAGE_TAG ':-main' fallback PRESENT");
    expect(r.out).toContain("live compose: no GC_IMAGE_TAG");
    expect(r.out).toContain("dailybot-engine-1\tghcr.io/x:57591eb");
    expect(r.out).toContain("backup container:");
    for (const a of ["A", "GC", "TS"]) expect(r.out).toContain(`${a} api: mode=paper killSwitch=off open=1 withoutStopOrder=0`);
    expect(r.out).toMatch(/minutes to the next hourly close: \d+/);
    expect(r.calls).not.toMatch(/docker (compose|run|rm|stop|start|restart|pull|kill|network|volume)\b/);
    expect(r.calls).not.toContain("curl");
    expect(r.calls).not.toContain(TOK); expect(r.calls).not.toContain(DPW);
    for (const x of [r.out, r.audit]) for (const v of [PW, TOK, DPW]) expect(x).not.toContain(v);
    expect(r.audit).toMatch(/op=gc-precheck ok/);
  });

  it("flags a short password and a non-sha tag (last duplicate key wins, like compose) without showing either value", () => {
    const t = setupRunner();
    const e = proj(t, `IMAGE_TAG=${LIVE_SHA}\nIMAGE_TAG=main\nGC_IMAGE_TAG='a211a6788f75cca272ccfddf47210d239b3208e2'\nDASHBOARD_PASSWORD=short1\n`, "services: {}\n");
    const r = run(t, ["gc-precheck"], e);
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("IMAGE_TAG: set, not a 40-char commit sha (value not shown)");
    expect(r.out).toContain("GC_IMAGE_TAG: a211a6788f75cca272ccfddf47210d239b3208e2");
    expect(r.out).toContain("DASHBOARD_PASSWORD: set, SHORTER than 16 characters");
    expect(r.out).not.toContain("short1");
    expect(r.out).toContain("= no known repo version");
    expect(r.out).toMatch(/A api: unreachable/);
  });

  it("reports an absent project env and compose", () => {
    const t = setupRunner();
    const r = run(t, ["gc-precheck"], proj(t, null, null));
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("project env: absent");
    expect(r.out).toContain("live compose: absent");
  });

  it("recognises the GC target compose from main", () => {
    expect(readFileSync(RUNNER, "utf8")).toContain(`${sha(join(ROOT, "test/fixtures/docker-compose.vps.gc.yml"))}) k="= repo compose at main a211a67 (GC target)"`);
    expect(createHash("sha256").update(OLD_COMPOSE).digest("hex")).toBe("ca43e72afe7e522c047e0619f25bc60a083042b87fc6eca128a8ea61a5413682");
  });
});

// ---- gc-health (read-only) --------------------------------------------------------------------
describe("dailybot-ops gc-health", () => {
  const HSTUB = `#!/usr/bin/env bash
echo "docker $*" >> "$S/calls"
case "$1" in
  inspect)
    if [[ "$*" == *'{{.State.StartedAt}}'* ]]; then [ -n "$STUB_ABSENT" ] && exit 1; echo "\${STUB_START:-2026-12-10T21:38:30.123456789Z}"; exit 0; fi
    echo "ghcr.io/x:a211a67 running health=healthy restarts=0"; exit 0;;
  exec)
    if [[ "$*" == *SINCE_MS=* ]]; then [ -n "$STUB_DBFAIL" ] && exit 1; printf '%b' "\${STUB_DB:-candles CONFIRMED: 2 delay p50 35s p95 41s max 41s\\nVERDICT: OK\\n}"; exit 0; fi
    echo "mode=testnet killSwitch=off open=0 withoutStopOrder=0"; exit 0;;
esac
exit 0
`;
  function setup() {
    const t = setupRunner();
    writeFileSync(join(t.bin, "docker"), HSTUB); chmodSync(join(t.bin, "docker"), 0o755);
    return t;
  }

  it("reports container state, the since-start window, the DB verdict and the API summary; changes nothing", () => {
    const t = setup();
    const r = run(t, ["gc-health"], { STUB_DB: `candles CONFIRMED: 2 delay p50 35s p95 41s max 41s\\nVERDICT: OK\\npostgres://u:${PW}@db/x\\n` });
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("engine-st: ghcr.io/x:a211a67 running health=healthy restarts=0");
    expect(r.out).toMatch(/since engine-st start 2026-12-10T21:38:30\.123456789Z \(-?\d+ min\)/);
    expect(r.out).toContain("candles CONFIRMED: 2 delay p50 35s p95 41s max 41s");
    expect(r.out).toContain("VERDICT: OK");
    expect(r.out).toContain("GC api: mode=testnet killSwitch=off open=0 withoutStopOrder=0");
    expect(r.calls).toMatch(/docker exec -e SINCE_MS=1796938710000 dailybot-api-st-1 node -e/);
    expect(r.calls).toContain("BEGIN READ ONLY");
    expect(r.calls).not.toMatch(/docker (compose|run|rm|stop|start|restart|pull|kill|network|volume|cp)\b/);
    expect(r.calls).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE)\b/);
    noSecret(r.out, r.audit);
    expect(r.audit).toMatch(/op=gc-health ok/);
  });

  it.each([["no output", { STUB_DBFAIL: "1" }, "VERDICT: CHECK FAILED (no output from api-st)"], ["a query error", { STUB_DB: "VERDICT: CHECK FAILED (Error)\\n" }, "VERDICT: CHECK FAILED (Error)"]])(
    "fails the job (exit 1, audit) on %s", (_n, env, msg) => {
      const r = run(setup(), ["gc-health"], env as Record<string, string>);
      expect(r.status, r.out).toBe(1);
      expect(r.out).toContain(msg);
      expect(r.out).toContain("RESULT: CHECK FAILED");
      expect(r.audit).toMatch(/op=gc-health check failed/);
    });

  it.each(["ATTENTION (KILL_SWITCH_ON=1)", "NO DATA; no closed candle confirmed yet"])("reports VERDICT: %s with exit 0", (v) => {
    const r = run(setup(), ["gc-health"], { STUB_DB: `VERDICT: ${v}\\n` });
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain(`VERDICT: ${v}`);
  });

  it("counts BAD/WATCH kinds in an unbounded query, separate from the LIMITed display list", () => {
    expect(readFileSync(RUNNER, "utf8")).toContain("AND kind = ANY($2) GROUP BY 1\", [since, BAD.concat(WATCH)]");
  });

  it.each([["absent", { STUB_ABSENT: "1" }, /engine-st absent/], ["garbage start time", { STUB_START: "$(id)" }, /start time unreadable/]])(
    "stops when engine-st is %s", (_n, env, msg) => {
      const r = run(setup(), ["gc-health"], env as Record<string, string>);
      expect(r.status).toBe(1);
      expect(r.out).toMatch(msg);
      expect(r.calls).not.toContain("exec");
    });
});

// ---- restore-test (isolated project, real backup) -------------------------------------------
const RTCOMPOSE = join(ROOT, "docker-compose.restore-test.yml");
const RTSTUB = `#!/usr/bin/env bash
echo "docker $*" >> "$S/calls"
up() { [ -f "$S/rtup" ] && [ ! -f "$S/rtdown" ]; }
case "$1" in
  exec)
    [ -n "$STUB_LIVEDB_FAIL" ] && exit 1
    printf 'postgres\\ntemplate0\\ntemplate1\\ntrader\\ntrader_gc\\n'; [ -n "$STUB_LIVE_RESTORE" ] && echo restore_trader
    [ -n "$STUB_DB_ADD" ] && [ -f "$S/rtup" ] && echo trader_new; exit 0;;
  volume|network) [ "$2" = rm ] && { touch "$S/rtdown"; exit 0; }; { up || [ -n "$STUB_LEFT" ]; } && echo rtx; exit 0;;
  rm) touch "$S/rtdown"; exit 0;;
  ps)
    if [[ "$*" == *label=* ]]; then { up || [ -n "$STUB_LEFT" ]; } && echo rtc1; exit 0; fi
    echo aaa; echo bbb; exit 0;;
  inspect)
    if [ "$*" = "inspect -f {{.State.Status}} rtc1" ]; then [ -n "$STUB_RUNNING" ] && echo running || echo exited; exit 0; fi
    if [ "$*" = "inspect -f {{.State.ExitCode}} rtc1" ]; then echo "\${STUB_RC:-0}"; exit 0; fi
    sfx=0; [ -f "$S/rtup" ] && [ -n "$STUB_CHANGE" ] && sfx=1
    echo "/dailybot-engine-st-1 aaa ghcr.io/x:5f10001 running 2026-12-11T23:10:00Z $sfx"
    echo "/dailybot-db-1 bbb postgres:16-alpine running 2026-12-07T00:00:00Z 0"; exit 0;;
  compose)
    for a in "$@"; do
      case "$a" in
        up) e=$(sed -n 's/.*--env-file \\([^ ]*\\).*/\\1/p' <<<"$*"); echo "envmode $(stat -c %a "$e")" >> "$S/calls"; cp "$e" "$S/envseen"; touch "$S/rtup"; exit 0;;
        down) [ -n "$STUB_DOWN_FAIL" ] && exit 1; touch "$S/rtdown"; exit 0;;
        ps) echo rtc1; exit 0;;
        config) if [[ "$*" == *' -q'* ]]; then exit 0; fi; printf '%b' "\${STUB_CFG:-name: dailybot-restore-test\\nservices:\\n  restore:\\n    environment:\\n      BACKUP_KEY: x\\n      RESTORE_DATABASE_URL: postgres://restore:restore@restoredb:5432/restore\\n}"; exit 0;;
      esac
    done; exit 0;;
  logs) printf '%b' "$STUB_LOGS"; exit 0;;
esac
exit 0
`;
const RT_OK = '{"level":"info","msg":"restore start","stamp":"20261212T021700Z"}\\n{"level":"info","msg":"database restored","database":"trader","target":"restore_trader","rows":87092,"smoke":"engine: x=1","mismatches":0}\\n{"level":"info","msg":"database restored","database":"trader_gc","target":"restore_trader_gc","rows":3027,"smoke":"engine: x=1","mismatches":0}\\n{"level":"info","msg":"RESTORE TEST PASSED","stamp":"20261212T021700Z","rtoSeconds":8,"snapshotSpreadMs":8898,"databases":[{"name":"trader","target":"restore_trader","rows":87092},{"name":"trader_gc","target":"restore_trader_gc","rows":3027}]}\\n';

describe("dailybot-ops restore-test", () => {
  const setupRT = (o: { compose?: "bad"; secrets?: string } = {}) => {
    const t = setupRunner({ secrets: o.secrets });
    writeFileSync(join(t.bin, "docker"), RTSTUB);
    mkdirSync(join(t.s, "rt"));
    copyFileSync(RTCOMPOSE, join(t.s, "rt", "docker-compose.restore-test.yml"));
    if (o.compose === "bad") writeFileSync(join(t.s, "rt", "docker-compose.restore-test.yml"), "name: dailybot\n");
    return t;
  };
  const rt = (t: ReturnType<typeof setupRunner>, env: Record<string, string> = {}) =>
    run(t, ["restore-test"], { STUB_LOGS: RT_OK, STUB_COMPOSE_SRC: RTCOMPOSE, ...env });
  const cleaned = (t: ReturnType<typeof setupRunner>, r: ReturnType<typeof run>) => {
    expect(r.calls).toMatch(/docker compose -p dailybot-restore-test -f \S+ --env-file \S+ down -v --remove-orphans/);
    expect(existsSync(join(t.s, "rt", "restore.env"))).toBe(false);
  };
  const nothingStarted = (t: ReturnType<typeof setupRunner>, r: ReturnType<typeof run>) => {
    expect(r.status).toBe(1);
    expect(r.calls).not.toMatch(/ up /);
    expect(existsSync(join(t.s, "rt", "restore.env"))).toBe(false);
  };

  it("restores the newest backup in the isolated project, checks before/after, removes everything; no secret printed", () => {
    const t = setupRT();
    const r = rt(t);
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("live databases before: postgres template0 template1 trader trader_gc");
    expect(r.out).toContain("restore compose sha256 OK (db755a4c");
    expect(r.out).toContain("database trader: restored, mismatches=0");
    expect(r.out).toContain("database trader_gc: restored, mismatches=0");
    expect(r.out).toContain("production containers unchanged");
    expect(r.out).toContain("live databases unchanged, no restore_* in the live server");
    expect(r.out).toContain("RESULT: RESTORE TEST PASSED (stamp 20261212T021700Z, databases 2, rtoSeconds 8, exit 0)");
    expect(r.out).not.toMatch(/87092|3027/); // no row counts in the public job log
    expect(r.calls).toContain("envmode 600");
    expect(r.calls).toMatch(/docker exec -e PGOPTIONS=-c default_transaction_read_only=on dailybot-db-1 psql -U trader -d postgres -XAtc SELECT datname FROM pg_database ORDER BY 1/);
    expect(r.calls).not.toMatch(/docker compose -p dailybot /); // never the live project
    expect(readFileSync(join(t.s, "envseen"), "utf8")).toMatch(/^IMAGE_TAG=5f100012ed971e0918faa3b099ec64726d51346a\nBACKUP_S3_URL=.*\nBACKUP_KEY=.*\n$/);
    expect(r.audit).toMatch(/op=restore-test ok 20261212T021700Z/);
    cleaned(t, r);
    noSecret(r.out, readFileSync(join(t.s, "last.log"), "utf8"));
  });

  it("removes the project by label when compose down fails (no secret-holding container left behind)", () => {
    const t = setupRT();
    const r = rt(t, { STUB_DOWN_FAIL: "1" });
    expect(r.status, r.out).toBe(0);
    expect(r.calls.match(/ down -v --remove-orphans/g)!.length).toBeGreaterThanOrEqual(2);
    expect(r.calls).toMatch(/docker rm -f rtc1/);
    expect(existsSync(join(t.s, "rt", "restore.env"))).toBe(false);
    expect(r.out).toContain("RESULT: RESTORE TEST PASSED");
  }, 30_000);

  it("starts at the earliest allowed minute and prints no secret length", () => {
    const t = setupRT();
    const r = rt(t, { OPS_CLOCK: "01 24" });
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("restore env: BACKUP_KEY ok");
    expect(r.out).not.toMatch(/len=/);
  });

  it("downloads the pinned compose when absent and refuses a download with another sha256", () => {
    const t = setupRT();
    rmSync(join(t.s, "rt", "docker-compose.restore-test.yml"));
    expect(rt(t).status).toBe(0);
    const t2 = setupRT({ compose: "bad" });
    const r = rt(t2, { STUB_COMPOSE_SRC: COMPOSE });
    expect(r.out).toMatch(/downloaded restore compose sha256 mismatch/);
    nothingStarted(t2, r);
  });

  it.each([
    ["a FAILED result", { STUB_LOGS: '{"level":"error","msg":"RESTORE TEST FAILED","stamp":"20261212T021700Z"}\\n', STUB_RC: "1" }, /RESTORE TEST FAILED \(stamp 20261212T021700Z, exit 1/],
    ["no result line", { STUB_LOGS: '{"level":"error","msg":"boom"}\\n', STUB_RC: "1" }, /no result line \(exit 1/],
    ["a container that never exits", { STUB_RUNNING: "1", STUB_LOGS: "", OPS_RT_WAIT_S: "0" }, /no result line/],
    ["a PASSED line with a non-zero exit", { STUB_RC: "2" }, /PASSED line but exit code 2/],
    ["a production container change", { STUB_CHANGE: "1" }, /PRODUCTION CONTAINERS CHANGED/],
    ["a live database list change", { STUB_DB_ADD: "1" }, /LIVE DATABASE LIST CHANGED/],
  ])("stops on %s and still removes the project and the env file", (_n, env, msg) => {
    const t = setupRT();
    const r = rt(t, env as Record<string, string>);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(msg);
    expect(r.out).not.toContain("RESULT: RESTORE TEST PASSED");
    cleaned(t, r);
    noSecret(r.out);
  });

  it.each([
    ["the backup window", { OPS_CLOCK: "02 10" }, /daily backup window/],
    ["a start that could reach the backup window", { OPS_CLOCK: "01 25" }, /daily backup window/],
    ["an hourly close", { OPS_CLOCK: "10 57" }, /could reach an hourly close/],
    ["a start that could reach the next hourly close", { OPS_CLOCK: "10 40" }, /could reach an hourly close/],
    ["an unlistable live server", { STUB_LIVEDB_FAIL: "1" }, /cannot list the live databases/],
    ["restore_* in the live server", { STUB_LIVE_RESTORE: "1" }, /LIVE server holds restore_\* databases/],
    ["a left-over restore project", { STUB_LEFT: "1" }, /project is left over/],
    ["a resolved project with the live database URL", { STUB_CFG: "services:\\n  restore:\\n    environment:\\n      DATABASE_URL: postgres://trader:x@db:5432/trader\\n      RESTORE_DATABASE_URL: postgres://restore:restore@restoredb:5432/restore\\n" }, /exactly one database URL/],
    ["a resolved project with another restore target", { STUB_CFG: "services:\\n  restore:\\n    environment:\\n      RESTORE_DATABASE_URL: postgres://trader:x@db:5432/trader\\n" }, /exactly one database URL/],
    ["a published port", { STUB_CFG: "services:\\n  restore:\\n    environment:\\n      RESTORE_DATABASE_URL: postgres://restore:restore@restoredb:5432/restore\\n    ports:\\n      - published: 5432\\n" }, /publishes a port/],
  ])("refuses %s and starts nothing", (_n, env, msg) => {
    const t = setupRT();
    const r = rt(t, env as Record<string, string>);
    expect(r.out).toMatch(msg);
    nothingStarted(t, r);
    noSecret(r.out);
  });

  it.each([["missing key", `BACKUP_S3_URL=${S3}\n`], ["duplicate key", `BACKUP_S3_URL=${S3}\nBACKUP_KEY=${KEY}\nBACKUP_KEY=${KEY}\n`], ["a $ in the key", `BACKUP_S3_URL=${S3}\nBACKUP_KEY=ab$cdKEY\n`]])("refuses a secrets file with %s; values not shown", (_n, secrets) => {
    const t = setupRT({ secrets });
    const r = rt(t);
    expect(r.out).toMatch(/restore env: BACKUP_(KEY|S3_URL) .*values not shown|restore env: BACKUP_KEY must be present/);
    nothingStarted(t, r);
    noSecret(r.out);
    expect(r.out).not.toContain("ab$cd");
  });
});

// ---- account-summary (read-only) --------------------------------------------------------------
describe("dailybot-ops account-summary", () => {
  const ASTUB = `#!/usr/bin/env bash
echo "docker $*" >> "$S/calls"
case "$1" in
  inspect) [ -n "$STUB_DOWN" ] && { echo false; exit 0; }; echo true; exit 0;;
  exec) [ -n "$STUB_FAIL" ] && exit 1; printf '%b' "\${STUB_OUT:-A (testnet): killSwitch off\\\\n  equity 5197.00\\\\nRESULT: OK\\\\n}"; exit 0;;
esac
exit 0
`;
  function setup() {
    const t = setupRunner();
    writeFileSync(join(t.bin, "docker"), ASTUB); chmodSync(join(t.bin, "docker"), 0o755);
    return t;
  }

  it("prints the summary from the dashboard container, read-only, and changes nothing", () => {
    const r = run(setup(), ["account-summary"], { STUB_OUT: `A (testnet): killSwitch off\\n  equity 5197.00\\npostgres://u:${PW}@db/x\\nRESULT: OK\\n` });
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("equity 5197.00");
    expect(r.out).toContain("RESULT: OK");
    expect(r.out).not.toContain(PW);
    expect(r.calls).toMatch(/docker exec -w \/app dailybot-dashboard-1 node --input-type=module -e/);
    expect(r.calls).toContain("default_transaction_read_only=on");
    expect(r.calls).not.toMatch(/compose|docker (up|pull|restart|stop|rm)\b|kill-switch|POST|fetch\(/);
    expect(r.audit).toMatch(/op=account-summary ok/);
  });

  it.each([["exec fails", { STUB_FAIL: "1" }], ["an engine check fails", { STUB_OUT: "A: check failed (error)\\nRESULT: CHECK FAILED (1 engine(s))\\n" }]])(
    "exits 1 when %s", (_n, env) => {
      const r = run(setup(), ["account-summary"], env as Record<string, string>);
      expect(r.status).toBe(1);
      expect(r.out).toMatch(/RESULT: CHECK FAILED/);
      expect(r.audit).toMatch(/op=account-summary check failed/);
    });

  it("stops without exec when the dashboard container is not running", () => {
    const r = run(setup(), ["account-summary"], { STUB_DOWN: "1" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/dashboard container not running/);
    expect(r.calls).not.toContain("exec");
  });

  it("option B (owner 2026-12-11): the embedded script prints no amount, quantity, price, symbol or side", () => {
    const src = readFileSync(RUNNER, "utf8").split("account-summary)\n")[1].split(";;\n")[0];
    const logs = src.match(/console\.log\(`[^`]*`\)/g)!.join("\n");
    expect(logs).not.toMatch(/p\.(symbol|side|quantity|entryPrice|stop)\b|\bf\(e\.|\bf\(margin|\bf\(risk|f\(st\.netPnl|equity \$\{f/);
    expect(logs).not.toMatch(/\bqty\b|\bentry\b|\bstop \$\{f|est\. available/);
    expect(src).not.toMatch(/for \(const p of s\.open\)/); // no per-position lines
    for (const w of ["killSwitch", "PnL today", "drawdown now", "open positions", "without stop", "of equity"]) expect(logs).toContain(w);
  });

  it("the embedded script only reads: no INSERT/UPDATE/DELETE, no network, no env dump", () => {
    const src = readFileSync(RUNNER, "utf8").split("account-summary)\n")[1].split(";;\n")[0];
    expect(src).toContain("default_transaction_read_only=on");
    expect(src).not.toMatch(/INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|fetch\(|http|process\.env\)|JSON\.stringify\(process/i);
  });
});

// ---- compose-diff (read-only) -----------------------------------------------------------------
describe("dailybot-ops compose-diff", () => {
  const FIX = join(ROOT, "test/fixtures/docker-compose.vps.57591eb.yml");
  const TARGET = join(ROOT, "test/fixtures/docker-compose.vps.gc.yml"); // the a211a67 / 5f10001 file (GC_COMPOSE_SHA)
  function setup(live: string | null, serve57: string = FIX) {
    const t = setupRunner();
    const p = join(t.s, "proj"); mkdirSync(p);
    writeFileSync(join(p, ".env"), `API_TOKEN=ENVTOKENVALUE99\nDASHBOARD_PASSWORD=EnvDashPassword123\n`);
    if (live !== null) writeFileSync(join(p, "docker-compose.yml"), live);
    writeFileSync(join(t.bin, "curl"), `#!/usr/bin/env bash
echo "curl $*" >> "$S/calls"
out=""; url=""
while [ $# -gt 0 ]; do case "$1" in -o) out=$2; shift;; https://*) url=$1;; esac; shift; done
case "$url" in *57591eb*) cp "${serve57}" "$out";; *a211a67*) cp "${TARGET}" "$out";; *) exit 22;; esac
`);
    chmodSync(join(t.bin, "curl"), 0o755);
    return t;
  }
  const old = readFileSync(FIX, "utf8");

  it("reports a comment-only difference as 0 lines and shows real differences, masked and redacted", () => {
    const live = "# hPanel comment\n" + old.replace("services:\n", "services:  # trailing comment\n") +
      "  extra:\n    image: x\n    environment:\n      FOO_PASSWORD: literalsecretvalue\n      TOK: ENVTOKENVALUE99\n";
    const t = setup(live);
    const r = run(t, ["compose-diff"]);
    expect(r.status, r.out).toBe(0);
    expect(r.out).toMatch(/--- repo 57591eb \(<\) vs live \(>\): 5 differing lines/);
    expect(r.out).toContain(">   extra:");
    expect(r.out).toContain(">       FOO_PASSWORD: <withheld>");
    expect(r.out).toContain(">     image: x"); // known-safe key
    expect(r.out).toMatch(/--- repo a211a67 \(<\) vs live \(>\): [1-9]\d* differing lines/);
    for (const v of ["literalsecretvalue", "ENVTOKENVALUE99", "EnvDashPassword123"]) expect(r.out).not.toContain(v);
    expect(r.calls).toContain("raw.githubusercontent.com/aliercankonus/DailyBot/57591ebd940b0f2bd24e06b3abda80963b2af68b/docker-compose.vps.yml");
    expect(r.calls).not.toMatch(/docker (compose|run|rm|stop|start|restart|pull|exec)\b/);
    expect(r.audit).toMatch(/op=compose-diff ok/);
  });

  it("allow-list: canary secrets in any shape are withheld; references, ports and repo values are shown (review SEC-01..04)", () => {
    const live = old + [
      "  canary:",
      "    image: ghcr.io/aliercankonus/dailybot:${GC_IMAGE_TAG:?set}",
      "    environment:",
      "      KEY: |", "        - blockcanary1", "        blockcanary2: x",
      "      SECRET:", "        - nextlinecanary",
      "      api_key: lowercasecanary", "      PIN_PASSWORD: 98765432", "      NAME2: 12345678abcanaryx", "      KEY3: ${X:?msgcanary}", "      WEBHOOK: 4321987", "      PASSWORD_1: digitcanary", "      PLAIN: plaincanary",
      "      DB: postgres://u:urlcanary@db/x", "      QUOTED: \"quotedcanary\"",
      "      X_TOKEN: ${X_TOKEN:-defaultcanary}", "      MODE: ${GC_MODE:-paper}", "      API_TOKEN: ${API_TOKEN:?set API_TOKEN}",
      "      RETRIES: 5",
      "    command:", "      - listsinglecanary", "      - BINANCE_KEY=listcanary", "      - sh",
      "    ports:", "      - \"127.0.0.1:9999:8080\"",
      "  canary2:", "    image: user:pw@host/img", "    restart: restartcanary", "    restart: unless-stopped",
    ].join("\n") + "\n";
    const r = run(setup(live), ["compose-diff"]);
    expect(r.status, r.out).toBe(0);
    for (const c of ["98765432", "12345678abcanaryx", "msgcanary", "4321987", "restartcanary", "pw@host", "blockcanary", "nextlinecanary", "lowercasecanary", "digitcanary", "plaincanary", "urlcanary", "quotedcanary", "defaultcanary", "listsinglecanary", "listcanary"])
      expect(r.out, c).not.toContain(c);
    for (const shown of ["MODE: ${GC_MODE:-paper}", "API_TOKEN: ${API_TOKEN:", "RETRIES: 5", "restart: unless-stopped", '- "127.0.0.1:9999:8080"', "- sh", "image: ghcr.io/aliercankonus/dailybot:${GC_IMAGE_TAG:?set}"])
      expect(r.out, shown).toContain(shown);
    expect(r.out).toMatch(/- BINANCE_KEY=(<withheld>|\*\*\*)/);
  });

  it("redacts every project env value literally, also quoted, exported or with CR", () => {
    const t = setup(old + "  x:\n    image: envcanaryA\n    name: envcanaryB\n");
    writeFileSync(join(t.s, "proj", ".env"), `export SOMETHING="envcanaryA"\r\nOTHER='envcanaryB'\n`);
    const r = run(t, ["compose-diff"]);
    expect(r.out).not.toContain("envcanaryA"); expect(r.out).not.toContain("envcanaryB");
  });

  it("identical live file: 0 differing lines against 57591eb", () => {
    const r = run(setup(old), ["compose-diff"]);
    expect(r.out).toMatch(/repo 57591eb \(<\) vs live \(>\): 0 differing lines/);
  });

  it("does not compare against a downloaded file with the wrong sha256", () => {
    const r = run(setup(old, TARGET), ["compose-diff"]);
    expect(r.out).toContain("repo 57591eb: sha256 mismatch, not compared");
    expect(r.out).toMatch(/repo a211a67 \(<\) vs live/);
  });

  it("stops when the live compose is absent", () => {
    const r = run(setup(null), ["compose-diff"]);
    expect(r.status).toBe(1);
    expect(r.out).toContain("RESULT: STOPPED: live compose absent");
  });
});

// ---- gc-deploy / gc-rollback ------------------------------------------------------------------
describe("dailybot-ops gc-deploy and gc-rollback", () => {
  const OLD = "57591ebd940b0f2bd24e06b3abda80963b2af68b";
  const NEW = "a211a6788f75cca272ccfddf47210d239b3208e2";
  const FIX = join(ROOT, "test/fixtures/docker-compose.vps.57591eb.yml");
  const TARGET = join(ROOT, "test/fixtures/docker-compose.vps.gc.yml"); // the a211a67 / 5f10001 file (GC_COMPOSE_SHA)
  const TOK = "GCAPITOKEN12345";
  const ENV = `POSTGRES_PASSWORD=${PW}\nAPI_TOKEN=${TOK}\nIMAGE_TAG=${OLD}\nDASHBOARD_PASSWORD=LongDashboardPass99`; // no final newline
  const GCSTUB = `#!/usr/bin/env bash
echo "docker $*" >> "$S/calls"
up() { [ -f "$S/gcup" ]; }
tagfor() { if up; then cat "$S/gcup"; else echo ${OLD}; fi; }
case "$1" in
  ps) [ "$2" = -aq ] && printf 'a\\nb\\nc\\nd\\ne\\nf\\n'; exit 0;;
  inspect)
    if [[ "$*" == *'{{.Name}} {{.Id}}'* ]]; then
      g=old; up && g=new; r=0; up && [ -n "$STUB_A_CHANGE" ] && { [ "$STUB_A_CHANGE" = 1 ] || [ "$(cat "$S/gcup")" = "$STUB_A_CHANGE" ]; } && r=1
      echo "/dailybot-engine-1 a ghcr.io/aliercankonus/dailybot:${OLD} running T0 $r"
      echo "/dailybot-engine-st-1 b ghcr.io/aliercankonus/dailybot:$(tagfor) running T$g 0"
      echo "/dailybot-dashboard-1 c ghcr.io/aliercankonus/dailybot:$(tagfor) running T$g 0"
      b=0; up && [ -n "$STUB_BK_CHANGE" ] && b=1
      echo "/dailybot-backup-db-backup-1 d ghcr.io/x:46267e0 running T0 $b"
      echo "/traefik-traefik-1 e traefik:latest running T0 0"
      echo "/dailybot-migrate-1 f ghcr.io/aliercankonus/dailybot:$(tagfor) exited T$g 0"
      exit 0; fi
    if [[ "$*" == *'{{.State.Status}} {{.State.ExitCode}}'* ]]; then echo "exited \${STUB_MIG_RC:-0}"; exit 0; fi
    if [[ "$*" == *'{{.Config.Image}} {{.State.Status}}'* ]]; then echo "ghcr.io/aliercankonus/dailybot:$(tagfor) running exit=0 health=healthy"; exit 0; fi
    if [[ "$*" == *'{{if .State.Health}}{{.State.Health.Status}}{{else}}'* ]]; then echo "\${STUB_HEALTH:-healthy}"; exit 0; fi
    if [[ "$*" == *'{{.Config.Image}}'* ]]; then echo "ghcr.io/aliercankonus/dailybot:$(tagfor)"; exit 0; fi
    exit 0;;
  compose)
    [[ "$*" == *" config -q"* ]] && exit \${STUB_CFG_RC:-0}
    if [[ "$*" == *" pull "* ]]; then [ -n "$STUB_PULL_EDIT" ] && echo "EDITED=1" >> "$S/proj/.env"; exit \${STUB_PULL_RC:-0}; fi
    if [[ "$*" == *" up -d"* ]]; then [ -n "$STUB_UP_RC" ] && exit "$STUB_UP_RC"; if grep -q '^GC_IMAGE_TAG=' "$S/proj/.env"; then grep '^GC_IMAGE_TAG=' "$S/proj/.env" | cut -d= -f2 > "$S/gcup"; else rm -f "$S/gcup"; fi; echo " Container dailybot-engine-st-1  Recreated"; exit 0; fi
    exit 0;;
  exec) echo "\${STUB_EXEC:-mode=paper killSwitch=off open=0 withoutStopOrder=0}"; exit 0;;
esac
exit 0
`;
  function setup(o: { compose?: string } = {}) {
    const t = setupRunner();
    writeFileSync(join(t.bin, "docker"), GCSTUB); chmodSync(join(t.bin, "docker"), 0o755);
    writeFileSync(join(t.bin, "curl"), `#!/usr/bin/env bash
echo "curl $*" >> "$S/calls"
out=""; url=""
while [ $# -gt 0 ]; do case "$1" in -o) out=$2; shift;; https://*) url=$1;; esac; shift; done
case "$url" in *${NEW}/docker-compose.vps.yml) cp "${TARGET}" "$out";; *) exit 22;; esac
`);
    chmodSync(join(t.bin, "curl"), 0o755);
    const p = join(t.s, "proj"); mkdirSync(p);
    writeFileSync(join(p, ".env"), ENV);
    writeFileSync(join(p, "docker-compose.yml"), o.compose ?? readFileSync(FIX, "utf8"));
    return { t, p };
  }
  const go = (t: ReturnType<typeof setupRunner>, op: string, env: Record<string, string> = {}) =>
    run(t, [op], { OPS_OLD_COMPOSE_SHA: sha(FIX), OPS_WAIT_S: "20", ...env });
  const unchanged = (p: string) => {
    expect(readFileSync(join(p, ".env"), "utf8")).toBe(ENV);
    expect(readFileSync(join(p, "docker-compose.yml"), "utf8")).toBe(readFileSync(FIX, "utf8"));
  };

  it("deploys only the four GC services, keeps copies, adds GC_IMAGE_TAG once, prints no secret", () => {
    const { t, p } = setup();
    const r = go(t, "gc-deploy");
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("RESULT: GC DEPLOYED (a211a67); A, TS and all other containers unchanged");
    expect(sha(join(p, "docker-compose.yml"))).toBe(sha(TARGET));
    expect(readFileSync(join(p, ".env"), "utf8")).toBe(`${ENV}\nGC_IMAGE_TAG=${NEW}\n`);
    expect(readFileSync(join(t.s, "bk", "latest", ".env"), "utf8")).toBe(ENV);
    expect(readFileSync(join(t.s, "bk", "latest", "docker-compose.yml"), "utf8")).toBe(readFileSync(FIX, "utf8"));
    expect(statSync(join(t.s, "bk")).mode & 0o777).toBe(0o700);
    expect(r.calls).toContain("docker compose -p dailybot -f docker-compose.yml.new --env-file .env.new config -q");
    expect(r.calls).toContain("docker compose -p dailybot -f docker-compose.yml.new --env-file .env.new pull -q migrate engine-st api-st dashboard");
    expect(r.calls).toContain("docker compose -p dailybot up -d --no-deps migrate\n");
    expect(r.calls).toContain("docker compose -p dailybot up -d --no-deps engine-st api-st dashboard\n");
    expect(r.calls).not.toMatch(/up -d(?! --no-deps)/); // never the whole project, never dependencies
    expect(readFileSync(join(t.s, "last.log"), "utf8")).toContain("RESULT: GC DEPLOYED");
    expect(r.calls).not.toMatch(/docker (rm|stop|kill|restart|network|volume|system)\b|compose -p dailybot (down|rm|stop|restart)/);
    expect(r.calls).toContain(`raw.githubusercontent.com/aliercankonus/DailyBot/${NEW}/docker-compose.vps.yml`);
    for (const x of [r.out, r.audit]) for (const v of [PW, TOK, "LongDashboardPass99"]) expect(x).not.toContain(v);
    expect(r.audit).toMatch(/op=gc-deploy deployed a211a67/);
  });

  const STEP = "5f100012ed971e0918faa3b099ec64726d51346a";
  const fresh = (t: ReturnType<typeof setupRunner>) => writeFileSync(join(t.s, "calls"), "");
  it("second gc-deploy: one pinned step a211a67 -> 5f10001, only the GC_IMAGE_TAG line changes; third: nothing", () => {
    const { t, p } = setup();
    expect(go(t, "gc-deploy").status).toBe(0);
    const envBefore = readFileSync(join(p, ".env"), "utf8");
    const latest = readFileSync(join(t.s, "bk", "latest", ".env"), "utf8");
    fresh(t); const r = go(t, "gc-deploy");
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("RESULT: GC UPDATED a211a67 -> 5f10001; A, TS and all other containers unchanged");
    expect(readFileSync(join(p, ".env"), "utf8")).toBe(envBefore.replace(`GC_IMAGE_TAG=${NEW}`, `GC_IMAGE_TAG=${STEP}`));
    expect(sha(join(p, "docker-compose.yml"))).toBe(sha(TARGET));
    expect(readFileSync(join(t.s, "bk", "latest", ".env"), "utf8")).toBe(latest); // gc-rollback's copy untouched
    const kept = readdirSync(join(t.s, "bk")).filter((n) => n.startsWith("tag-"));
    expect(kept.length).toBe(1);
    expect(readFileSync(join(t.s, "bk", kept[0]!, ".env"), "utf8")).toBe(envBefore);
    const step = r.calls;
    expect(step).toContain("docker compose -p dailybot --env-file .env.new config -q");
    expect(step).toContain("docker compose -p dailybot --env-file .env.new pull -q migrate engine-st api-st dashboard");
    expect(step).not.toContain("raw.githubusercontent.com");
    expect(step).not.toMatch(/up -d(?! --no-deps)/);
    for (const x of [r.out, r.audit]) for (const v of [PW, TOK, "LongDashboardPass99"]) expect(x).not.toContain(v);
    expect(r.audit).toMatch(/op=gc-deploy tag step a211a67 -> 5f10001/);
    fresh(t); const r3 = go(t, "gc-deploy");
    expect(r3.status).toBe(0);
    expect(r3.out).toContain("RESULT: ALREADY DEPLOYED (GC_IMAGE_TAG is 5f10001)");
    expect(r3.calls).not.toContain(" up -d");
  });

  it("gc-rollback steps back one at a time: 5f10001 -> a211a67, then a211a67 -> 57591eb", () => {
    const { t, p } = setup();
    expect(go(t, "gc-deploy").status).toBe(0);
    const envA = readFileSync(join(p, ".env"), "utf8");
    expect(go(t, "gc-deploy").status).toBe(0);
    fresh(t); let r = go(t, "gc-rollback", { OPS_CLOCK: "20 58" }); // no time window for a step back
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("RESULT: GC STEPPED BACK 5f10001 -> a211a67");
    expect(readFileSync(join(p, ".env"), "utf8")).toBe(envA);
    expect(r.calls).not.toContain(" pull ");
    fresh(t); r = go(t, "gc-rollback");
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("RESULT: GC ROLLED BACK to 57591eb");
    expect(readFileSync(join(p, ".env"), "utf8")).toBe(`${ENV}\n`);
  });

  it.each([
    ["minute 57", { OPS_CLOCK: "20 57" }, /too close to an hourly close/],
    ["the backup window", { OPS_CLOCK: "02 10" }, /daily backup window/],
    ["a failed GC api check", { STUB_EXEC: "check failed: http 401" }, /GC api check failed before the update/],
    ["an invalid config", { STUB_CFG_RC: "1" }, /does not validate with the new GC_IMAGE_TAG/],
    ["a failed image pull", { STUB_PULL_RC: "1" }, /image pull failed; live files unchanged/],
    [".env edited during the pull", { STUB_PULL_EDIT: "1" }, /changed during the update; nothing switched/],
  ])("the step stops on %s before switching", (_n, env, msg) => {
    const { t, p } = setup();
    expect(go(t, "gc-deploy").status).toBe(0);
    const e = readFileSync(join(p, ".env"), "utf8");
    fresh(t); const r = go(t, "gc-deploy", env as Record<string, string>);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(msg as RegExp);
    if (!(env as Record<string, string>).STUB_PULL_EDIT) expect(readFileSync(join(p, ".env"), "utf8")).toBe(e);
    expect(readFileSync(join(p, ".env"), "utf8")).toContain(`GC_IMAGE_TAG=${NEW}`);
    expect(r.calls).not.toContain(" up -d");
  });

  it("a step that fails after the switch is recovered by gc-rollback; no .env.new is left; no secrets (review SEC-04)", () => {
    for (const env of [{ STUB_UP_RC: "1" }, { STUB_HEALTH: "starting", OPS_WAIT_S: "0" }]) {
      const { t, p } = setup();
      expect(go(t, "gc-deploy").status).toBe(0);
      const envA = readFileSync(join(p, ".env"), "utf8");
      let r = go(t, "gc-deploy", env);
      expect(r.status, r.out).toBe(1);
      expect(r.out).toMatch(/run gc-rollback \(one step back\)/);
      expect(existsSync(join(p, ".env.new"))).toBe(false);
      expect(readFileSync(join(p, ".env"), "utf8")).toContain(`GC_IMAGE_TAG=${STEP}`);
      r = go(t, "gc-rollback");
      expect(r.status, r.out).toBe(0);
      expect(r.out).toContain("RESULT: GC STEPPED BACK 5f10001 -> a211a67");
      expect(readFileSync(join(p, ".env"), "utf8")).toBe(envA);
      for (const x of [r.out, r.audit]) for (const v of [PW, TOK, "LongDashboardPass99"]) expect(x).not.toContain(v);
    }
  });

  it("a failed step back says that a re-run continues to 57591eb; a foreign compose is refused (review SEC-02/04)", () => {
    let { t, p } = setup();
    expect(go(t, "gc-deploy").status).toBe(0);
    expect(go(t, "gc-deploy").status).toBe(0);
    let r = go(t, "gc-rollback", { STUB_UP_RC: "1" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/a re-run of gc-rollback goes on to 57591eb/);
    expect(existsSync(join(p, ".env.new"))).toBe(false);
    ({ t, p } = setup());
    expect(go(t, "gc-deploy").status).toBe(0);
    expect(go(t, "gc-deploy").status).toBe(0);
    writeFileSync(join(p, "docker-compose.yml"), "services: {}\n");
    const e = readFileSync(join(p, ".env"), "utf8");
    r = go(t, "gc-rollback");
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/live compose is not the gc-deploy target/);
    expect(readFileSync(join(p, ".env"), "utf8")).toBe(e);
  });

  it("the step refuses a duplicated or unknown GC_IMAGE_TAG and reports other-container changes", () => {
    let { t, p } = setup();
    expect(go(t, "gc-deploy").status).toBe(0);
    writeFileSync(join(p, ".env"), readFileSync(join(p, ".env"), "utf8") + `GC_IMAGE_TAG=${NEW}\n`);
    fresh(t); let r = go(t, "gc-deploy");
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/expected exactly one line GC_IMAGE_TAG=a211a67/);
    ({ t, p } = setup());
    expect(go(t, "gc-deploy").status).toBe(0);
    writeFileSync(join(p, ".env"), readFileSync(join(p, ".env"), "utf8").replace(`GC_IMAGE_TAG=${NEW}`, `GC_IMAGE_TAG=${OLD}`));
    fresh(t); r = go(t, "gc-deploy");
    expect(r.status).toBe(1);
    expect(r.calls).not.toContain(" up -d --no-deps engine-st api-st dashboard\ndocker");
    fresh(t); r = go(t, "gc-rollback"); // unknown tag on the GC compose: the full rollback still recovers it (review SEC-01)
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("RESULT: GC ROLLED BACK to 57591eb");
    ({ t } = setup());
    expect(go(t, "gc-deploy").status).toBe(0);
    fresh(t); r = go(t, "gc-deploy", { STUB_A_CHANGE: STEP }); // A changes only once GC runs the step tag
    expect(r.status).toBe(1);
    expect(r.out).toContain("OTHER CONTAINERS CHANGED (see diff); run gc-rollback (one step back)");
  });

  it("rollback restores both kept files and recreates the same four services", () => {
    const { t, p } = setup();
    expect(go(t, "gc-deploy").status).toBe(0);
    const r = go(t, "gc-rollback");
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("RESULT: GC ROLLED BACK to 57591eb");
    expect(readFileSync(join(p, "docker-compose.yml"), "utf8")).toBe(readFileSync(FIX, "utf8"));
    expect(readFileSync(join(p, ".env"), "utf8")).toBe(`${ENV}\n`);
    expect(r.calls.split("\n").filter((l) => l === "docker compose -p dailybot up -d --no-deps engine-st api-st dashboard").length).toBe(2);
  });

  it("rollback keeps .env edits made after the deploy (only GC_IMAGE_TAG is removed)", () => {
    const { t, p } = setup();
    expect(go(t, "gc-deploy").status).toBe(0);
    writeFileSync(join(p, ".env"), readFileSync(join(p, ".env"), "utf8").replace(`API_TOKEN=${TOK}`, "API_TOKEN=ROTATEDTOKEN99"));
    const r = go(t, "gc-rollback");
    expect(r.status, r.out).toBe(0);
    const env = readFileSync(join(p, ".env"), "utf8");
    expect(env).toContain("API_TOKEN=ROTATEDTOKEN99");
    expect(env).not.toContain("GC_IMAGE_TAG");
  });

  it("stops before switching when .env changes during the deploy; stops after a failed up; ignores the backup project", () => {
    let { t, p } = setup();
    let r = go(t, "gc-deploy", { STUB_PULL_EDIT: "1" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/changed during the deploy; nothing switched/);
    expect(readFileSync(join(p, "docker-compose.yml"), "utf8")).toBe(readFileSync(FIX, "utf8"));
    ({ t } = setup());
    r = go(t, "gc-deploy", { STUB_UP_RC: "1" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/docker compose up failed .*run gc-rollback/);
    ({ t } = setup());
    r = go(t, "gc-deploy", { STUB_BK_CHANGE: "1" });
    expect(r.status, r.out).toBe(0);
  });

  it("finishes and logs the result even when the SSH session (stdout) goes away mid-run", () => {
    const { t, p } = setup();
    const env = { ...process.env, OPS_TEST: "1", OPS_PATH: `${t.bin}:/usr/bin:/bin`, OPS_DIR: t.dir, OPS_SECRETS: t.secrets, OPS_AUDIT: join(t.s, "audit"),
      OPS_LOCK: join(t.s, "lock"), OPS_WAIT_S: "20", OPS_PROJ: p, OPS_BK: join(t.s, "bk"), OPS_CLOCK: "20 10", OPS_OLD_COMPOSE_SHA: sha(FIX),
      OPS_SBIN: join(t.s, "sbin"), OPS_SUDOD: join(t.s, "sudoers.d"), OPS_PREV: join(t.s, "prev"), OPS_LOGF: join(t.s, "last.log"), S: t.s };
    const r = spawnSync("bash", ["-c", `bash "${RUNNER}" gc-deploy | head -c 1 >/dev/null`], { encoding: "utf8", env });
    expect(r.status).toBe(0);
    expect(readFileSync(join(t.s, "last.log"), "utf8")).toContain("RESULT: GC DEPLOYED");
    expect(sha(join(p, "docker-compose.yml"))).toBe(sha(TARGET));
  });

  it("rollback refuses without a kept copy or when the live compose is not the target", () => {
    const { t, p } = setup();
    const r = go(t, "gc-rollback");
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/no kept copy/);
    unchanged(p);
    expect(r.calls).not.toContain("compose");
  });

  it.each([
    ["an unknown live compose", { compose: "services: {}\n" }, {}, /not the reviewed pre-deploy file/],
    ["minute 57 (hourly close)", {}, { OPS_CLOCK: "20 57" }, /too close to an hourly close/],
    ["minute 01 (hourly close)", {}, { OPS_CLOCK: "21 01" }, /too close to an hourly close/],
    ["the backup window", {}, { OPS_CLOCK: "02 10" }, /daily backup window/],
    ["a failed GC api check", {}, { STUB_EXEC: "check failed: http 401" }, /GC api check failed/],
    ["an invalid target config", {}, { STUB_CFG_RC: "1" }, /does not validate/],
    ["a failed image pull", {}, { STUB_PULL_RC: "1" }, /image pull failed; live files unchanged/],
  ])("stops on %s and leaves the live files unchanged", (_n, o, env, msg) => {
    const { t, p } = setup(o as { compose?: string });
    const r = go(t, "gc-deploy", env as Record<string, string>);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(msg as RegExp);
    if (!(o as { compose?: string }).compose) unchanged(p);
    expect(r.calls).not.toContain(" up -d");
  });

  it("stops when IMAGE_TAG is not 57591eb", () => {
    const { t, p } = setup();
    writeFileSync(join(p, ".env"), ENV.replace(OLD, NEW));
    const r = go(t, "gc-deploy");
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/IMAGE_TAG is not the reviewed/);
    expect(r.calls).not.toContain("compose");
  });

  it("stops loudly when another container changes, and when GC does not get healthy", () => {
    let { t } = setup();
    let r = go(t, "gc-deploy", { STUB_A_CHANGE: "1" });
    expect(r.status).toBe(1);
    expect(r.out).toContain("OTHER CONTAINERS CHANGED (see diff); run gc-rollback");
    ({ t } = setup());
    r = go(t, "gc-deploy", { STUB_HEALTH: "starting", OPS_WAIT_S: "0" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/GC services not healthy within 0s; run gc-rollback/);
    ({ t } = setup());
    r = go(t, "gc-deploy", { STUB_MIG_RC: "3" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/migrate: exited 3/);
  });

  it("pins the live and target compose hashes it accepts", () => {
    const src = readFileSync(RUNNER, "utf8");
    expect(src).toContain(`GC_COMPOSE_SHA=${sha(TARGET)}`);
    expect(src).toContain("NEXT_TAG=5f100012ed971e0918faa3b099ec64726d51346a");
    expect(src).toContain("OLD_COMPOSE_SHA=bdf76727f7a75ea338c710ffda42aad1d95db11872533088ce114f98459c4037");
    expect(src).toContain(`GC_TAG=${NEW}`);
  });
});

// ---- ts-deploy / ts-rollback / a-deploy / a-rollback ------------------------------------------
describe("dailybot-ops ts-deploy, ts-rollback, a-deploy, a-rollback", () => {
  const OLD = "57591ebd940b0f2bd24e06b3abda80963b2af68b";
  const GCT = "5f100012ed971e0918faa3b099ec64726d51346a";
  const APP = "33983642d5e1f2558e1ef5747d92185df38449fe";
  const GCFILE = join(ROOT, "test/fixtures/docker-compose.vps.gc.yml");
  const MAIN = join(ROOT, "docker-compose.vps.yml");
  const TOK = "TSAPITOKEN12345";
  const ENV = `POSTGRES_PASSWORD=${PW}\nAPI_TOKEN=${TOK}\nIMAGE_TAG=${OLD}\nGC_IMAGE_TAG=${GCT}\nDASHBOARD_PASSWORD=LongDashboardPass99`; // no final newline
  const TSENV = `${ENV}\nTS_IMAGE_TAG=${APP}\n`;
  const SECRETS = [PW, TOK, "LongDashboardPass99"];
  // Stateful docker stub: `up -d --no-deps <svc>...` records the tag each service now runs (from .env); a changed
  // start time or restart count makes a container differ in the snapshot.
  const STUB = `#!/usr/bin/env bash
echo "docker $*" >> "$S/calls"
SV="engine api liquidations engine-gls api-gls engine-st api-st dashboard migrate"
tagof() { if [ -f "$S/st.$1" ]; then cat "$S/st.$1"; else case "$1" in engine-st|api-st|dashboard|migrate) echo ${GCT};; *) echo ${OLD};; esac; fi; }
last="\${@: -1}"; svc="\${last#dailybot-}"; svc="\${svc%-1}"
case "$1" in
  ps) [ "$2" = -aq ] && printf 'a\\nb\\n'; exit 0;;
  inspect)
    if [[ "$*" == *'{{.Name}} {{.Id}}'* ]]; then
      for s in $SV; do
        [ "$s" = liquidations ] && [ -n "$STUB_NO_LIQ" ] && continue
        r=0; [ -f "$S/chg.$s" ] && r=1
        st=running; [ "$s" = migrate ] && st=exited; [ "$s" = liquidations ] && [ -n "$STUB_LIQ_STATE" ] && st=$STUB_LIQ_STATE
        t=T0; [ -f "$S/st.$s" ] && t=T$(cat "$S/st.$s")
        echo "/dailybot-$s-1 id-$s ghcr.io/aliercankonus/dailybot:$(tagof $s) $st $t $r"
      done
      echo "/dailybot-backup-db-backup-1 d ghcr.io/x:46267e0 running T0 0"
      echo "/traefik-traefik-1 e traefik:latest running T0 0"
      exit 0; fi
    if [[ "$*" == *"{{.Config.Image}} {{.State.Status}}"* ]]; then echo "ghcr.io/aliercankonus/dailybot:$(tagof $svc) running health=healthy"; exit 0; fi
    if [[ "$*" == *'{{if .State.Health}}'* ]]; then echo "\${STUB_HEALTH:-healthy}"; exit 0; fi
    if [[ "$*" == *"{{.Config.Image}}"* ]]; then echo "ghcr.io/aliercankonus/dailybot:$(tagof $svc)"; exit 0; fi
    if [[ "$*" == *"{{.State.Status}}"* ]]; then
      if [ "$svc" = liquidations ]; then [ -n "$STUB_NO_LIQ" ] && exit 1; echo "\${STUB_LIQ_STATE:-running}"; exit 0; fi
      if [ "$svc" = engine ] && [ -n "$STUB_ENGINE_STATE" ]; then echo "$STUB_ENGINE_STATE"; exit 0; fi
      echo running; exit 0; fi
    exit 0;;
  compose)
    [[ "$*" == *" config -q"* ]] && exit \${STUB_CFG_RC:-0}
    if [[ "$*" == *" pull "* ]]; then [ -n "$STUB_PULL_EDIT" ] && echo "EDITED=1" >> "$S/proj/.env"; exit \${STUB_PULL_RC:-0}; fi
    if [[ "$*" == *" up -d"* ]]; then
      [ -n "$STUB_UP_RC" ] && exit "$STUB_UP_RC"
      it=$(grep '^IMAGE_TAG=' "$S/proj/.env" | tail -n 1 | cut -d= -f2); tt=$(grep '^TS_IMAGE_TAG=' "$S/proj/.env" | tail -n 1 | cut -d= -f2)
      for a in "\${@:7}"; do case "$a" in engine-gls|api-gls) echo "\${tt:-$it}" > "$S/st.$a";; *) echo "$it" > "$S/st.$a";; esac; done
      [ -n "$STUB_OTHER_CHANGE" ] && touch "$S/chg.$STUB_OTHER_CHANGE"
      echo " Container recreated"; exit 0; fi
    exit 0;;
  exec) if [ -n "$STUB_EXEC_FAIL" ] && [ "$2" = "$STUB_EXEC_FAIL" ]; then echo "check failed: http 401"; exit 0; fi
        echo "mode=paper killSwitch=off open=0 withoutStopOrder=0"; exit 0;;
esac
exit 0
`;
  function setup(o: { compose?: string; env?: string } = {}) {
    const t = setupRunner();
    writeFileSync(join(t.bin, "docker"), STUB); chmodSync(join(t.bin, "docker"), 0o755);
    writeFileSync(join(t.bin, "curl"), `#!/usr/bin/env bash
echo "curl $*" >> "$S/calls"
out=""; url=""
while [ $# -gt 0 ]; do case "$1" in -o) out=$2; shift;; https://*) url=$1;; esac; shift; done
case "$url" in */main/docker-compose.vps.yml) cp "${MAIN}" "$out";; *) exit 22;; esac
`);
    chmodSync(join(t.bin, "curl"), 0o755);
    const p = join(t.s, "proj"); mkdirSync(p);
    writeFileSync(join(p, ".env"), o.env ?? ENV);
    writeFileSync(join(p, "docker-compose.yml"), o.compose ?? readFileSync(GCFILE, "utf8"));
    return { t, p };
  }
  const go = (t: ReturnType<typeof setupRunner>, op: string, env: Record<string, string> = {}) => run(t, [op], { OPS_WAIT_S: "20", ...env });
  const fresh = (t: ReturnType<typeof setupRunner>) => writeFileSync(join(t.s, "calls"), "");
  const rd = (p: string, f: string) => readFileSync(join(p, f), "utf8");
  const noSecrets = (r: { out: string; audit: string }) => { for (const x of [r.out, r.audit]) for (const v of SECRETS) expect(x).not.toContain(v); };
  const ups = (calls: string) => calls.split("\n").filter((l) => / up -d/.test(l));
  const deployTs = () => { const s = setup(); const r = go(s.t, "ts-deploy"); expect(r.status, r.out).toBe(0); fresh(s.t); return s; };
  const deployA = () => { const s = deployTs(); const r = go(s.t, "a-deploy"); expect(r.status, r.out).toBe(0); fresh(s.t); return s; };

  it("ts-deploy: recreates only engine-gls and api-gls, adds exactly one .env line, keeps copies, prints no secret", () => {
    const { t, p } = setup();
    const r = go(t, "ts-deploy");
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("RESULT: TS DEPLOYED (3398364); A, GC and all other containers unchanged");
    expect(sha(join(p, "docker-compose.yml"))).toBe(sha(MAIN));
    expect(rd(p, ".env")).toBe(TSENV);
    expect(existsSync(join(p, ".env.new")) || existsSync(join(p, "docker-compose.yml.new"))).toBe(false);
    const kept = readdirSync(join(t.s, "bk")).filter((n) => n.startsWith("ts-") && n !== "ts-latest");
    expect(kept.length).toBe(1);
    expect(readFileSync(join(t.s, "bk", kept[0]!, ".env"), "utf8")).toBe(ENV);
    expect(readFileSync(join(t.s, "bk", kept[0]!, "docker-compose.yml"), "utf8")).toBe(readFileSync(GCFILE, "utf8"));
    expect(readFileSync(join(t.s, "bk", "ts-latest", ".env"), "utf8")).toBe(ENV);
    expect(statSync(join(t.s, "bk")).mode & 0o777).toBe(0o700);
    expect(r.calls).toContain("raw.githubusercontent.com/aliercankonus/DailyBot/main/docker-compose.vps.yml");
    expect(r.calls).toContain("docker compose -p dailybot -f docker-compose.yml.new --env-file .env.new config -q");
    expect(r.calls).toContain("docker compose -p dailybot -f docker-compose.yml.new --env-file .env.new pull -q engine-gls api-gls\n");
    expect(ups(r.calls)).toEqual(["docker compose -p dailybot up -d --no-deps engine-gls api-gls"]);
    expect(r.calls).not.toMatch(/docker (rm|stop|kill|restart|network|volume|system)\b|compose -p dailybot (down|rm|stop|restart)/);
    expect(r.out).toMatch(/before: TS api: mode=paper/);
    expect(r.out).toMatch(/after: TS api: mode=paper/);
    expect(readFileSync(join(t.s, "last.log"), "utf8")).toContain("RESULT: TS DEPLOYED");
    expect(r.audit).toMatch(/op=ts-deploy ts deployed 3398364/);
    noSecrets(r);
  });

  it("ts-deploy is idempotent: the second run changes nothing", () => {
    const { t, p } = setup();
    expect(go(t, "ts-deploy").status).toBe(0);
    fresh(t); const r = go(t, "ts-deploy");
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("RESULT: ALREADY DEPLOYED (TS_IMAGE_TAG is 3398364); nothing changed");
    expect(r.calls).not.toContain(" up -d");
    expect(r.calls).not.toContain("curl");
    expect(rd(p, ".env")).toBe(TSENV);
  });

  it.each([
    ["an unknown live compose", { compose: "services: {}\n" }, {}, /not the reviewed pre-deploy file/],
    ["a wrong IMAGE_TAG", { env: ENV.replace(OLD, APP) }, {}, /IMAGE_TAG is not the reviewed 57591eb/],
    ["a duplicated IMAGE_TAG", { env: `${ENV}\nIMAGE_TAG=${OLD}\n` }, {}, /IMAGE_TAG is not the reviewed 57591eb/],
    ["a wrong GC_IMAGE_TAG", { env: ENV.replace(GCT, OLD) }, {}, /GC_IMAGE_TAG is not the reviewed 5f10001/],
    ["an existing TS_IMAGE_TAG", { env: `${ENV}\nTS_IMAGE_TAG=${OLD}\n` }, {}, /TS_IMAGE_TAG is already set/],
    ["minute 57 (hourly close)", {}, { OPS_CLOCK: "20 57" }, /too close to an hourly close/],
    ["minute 01 (hourly close)", {}, { OPS_CLOCK: "21 01" }, /too close to an hourly close/],
    ["the backup window", {}, { OPS_CLOCK: "02 10" }, /daily backup window/],
    ["a failed TS api check", {}, { STUB_EXEC_FAIL: "dailybot-api-gls-1" }, /TS api check failed before the deploy/],
    ["an invalid target config", {}, { STUB_CFG_RC: "1" }, /does not validate/],
    ["a failed image pull", {}, { STUB_PULL_RC: "1" }, /image pull failed; live files unchanged/],
  ])("ts-deploy stops on %s and leaves the live files unchanged", (_n, o, env, msg) => {
    const { t, p } = setup(o as { compose?: string; env?: string });
    const r = go(t, "ts-deploy", env as Record<string, string>);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(msg as RegExp);
    expect(rd(p, ".env")).toBe((o as { env?: string }).env ?? ENV);
    expect(rd(p, "docker-compose.yml")).toBe((o as { compose?: string }).compose ?? readFileSync(GCFILE, "utf8"));
    expect(r.calls).not.toContain(" up -d");
    noSecrets(r);
  });

  it("ts-deploy refuses a downloaded compose with another sha256 (the ref is main, the pin is the sha256)", () => {
    const { t, p } = setup();
    writeFileSync(join(t.bin, "curl"), `#!/usr/bin/env bash\nout=""; while [ $# -gt 0 ]; do case "$1" in -o) out=$2; shift;; esac; shift; done\necho "services: {}" > "$out"\n`);
    const r = go(t, "ts-deploy");
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/target compose sha256 mismatch; nothing changed/);
    expect(rd(p, ".env")).toBe(ENV);
    expect(r.calls).not.toContain(" up -d");
  });

  it("ts-deploy stops before switching when .env changes during the pull; after the switch it reports other-container changes and unhealthy services", () => {
    let { t, p } = setup();
    let r = go(t, "ts-deploy", { STUB_PULL_EDIT: "1" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/changed during the deploy; nothing switched/);
    expect(rd(p, "docker-compose.yml")).toBe(readFileSync(GCFILE, "utf8"));
    for (const [env, msg] of [
      [{ STUB_OTHER_CHANGE: "engine" }, "OTHER CONTAINERS CHANGED (see diff); run ts-rollback"],
      [{ STUB_OTHER_CHANGE: "engine-st" }, "OTHER CONTAINERS CHANGED (see diff); run ts-rollback"],
      [{ STUB_HEALTH: "starting", OPS_WAIT_S: "0" }, "services not healthy within 0s; run ts-rollback"],
      [{ STUB_UP_RC: "1" }, "docker compose up failed (output above); run ts-rollback"],
    ] as const) {
      ({ t, p } = setup());
      r = go(t, "ts-deploy", env);
      expect(r.status, r.out).toBe(1);
      expect(r.out).toContain(msg);
      expect(existsSync(join(p, ".env.new"))).toBe(false);
      noSecrets(r);
    }
  });

  it("ts-rollback restores the kept compose, removes only the TS_IMAGE_TAG line (owner edits stay), recreates the same two services", () => {
    const { t, p } = deployTs();
    writeFileSync(join(p, ".env"), rd(p, ".env").replace(`API_TOKEN=${TOK}`, "API_TOKEN=ROTATEDTOKEN99"));
    const r = go(t, "ts-rollback");
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("RESULT: TS ROLLED BACK to 57591eb (GC compose live again); A, GC and all other containers unchanged");
    expect(rd(p, "docker-compose.yml")).toBe(readFileSync(GCFILE, "utf8"));
    expect(rd(p, ".env")).toBe(`${ENV.replace(TOK, "ROTATEDTOKEN99")}\n`);
    expect(ups(r.calls)).toEqual(["docker compose -p dailybot up -d --no-deps engine-gls api-gls"]);
    expect(r.calls).not.toContain(" pull ");
    expect(r.audit).toMatch(/op=ts-rollback ts rolled back/);
    for (const v of [PW, "LongDashboardPass99"]) expect(r.out).not.toContain(v);
    fresh(t); const again = go(t, "ts-rollback");
    expect(again.status).toBe(0);
    expect(again.out).toContain("RESULT: ALREADY ROLLED BACK");
    expect(again.calls).not.toContain(" up -d");
  });

  it("ts-rollback refuses a missing or tampered kept copy and a foreign compose", () => {
    let { t, p } = deployTs();
    rmSync(join(t.s, "bk", "ts-latest"), { force: true });
    let r = go(t, "ts-rollback");
    expect(r.status).toBe(1); expect(r.out).toMatch(/no kept compose copy/); expect(rd(p, ".env")).toBe(TSENV);
    ({ t, p } = deployTs());
    writeFileSync(join(t.s, "bk", "ts-latest", "docker-compose.yml"), "services: {}\n");
    r = go(t, "ts-rollback");
    expect(r.status).toBe(1); expect(r.out).toMatch(/kept compose copy has an unexpected sha256/); expect(r.calls).not.toContain(" up -d");
    ({ t, p } = deployTs());
    writeFileSync(join(p, "docker-compose.yml"), "services: {}\n");
    r = go(t, "ts-rollback");
    expect(r.status).toBe(1); expect(r.out).toMatch(/live compose is neither the ts-deploy target nor the GC compose/);
  });

  it("review c573d0d #3/#4: ts-rollback finishes an interrupted run (compose moved, .env not; or files restored, containers not)", () => {
    let { t, p } = deployTs();
    writeFileSync(join(p, ".env"), ENV); // ts-deploy stopped after moving the compose, before the .env
    let r = go(t, "ts-rollback");
    expect(r.status, r.out).toBe(0);
    expect(rd(p, "docker-compose.yml")).toBe(readFileSync(GCFILE, "utf8"));
    expect(rd(p, ".env")).toBe(ENV);
    ({ t, p } = deployTs());
    writeFileSync(join(p, ".env"), `${ENV}\n`); writeFileSync(join(p, "docker-compose.yml"), readFileSync(GCFILE, "utf8")); // files back, containers still new
    r = go(t, "ts-rollback");
    expect(r.status, r.out).toBe(0);
    expect(r.out).not.toContain("ALREADY ROLLED BACK");
    expect(ups(r.calls)).toEqual(["docker compose -p dailybot up -d --no-deps engine-gls api-gls"]);
    expect(r.out).toContain("RESULT: TS ROLLED BACK");
  });

  it("a-deploy refuses before ts-deploy and with TS on another tag; nothing is changed", () => {
    let { t, p } = setup();
    let r = go(t, "a-deploy");
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/run ts-deploy first/);
    expect(rd(p, ".env")).toBe(ENV);
    expect(r.calls).not.toContain("compose");
    ({ t, p } = deployTs());
    writeFileSync(join(p, ".env"), TSENV.replace(`TS_IMAGE_TAG=${APP}`, `TS_IMAGE_TAG=${OLD}`));
    r = go(t, "a-deploy");
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/TS is not on 3398364: run ts-deploy first/);
    expect(r.calls).not.toContain(" up -d");
  });

  it("a-deploy changes only the IMAGE_TAG line and recreates engine, api, liquidations; repair/report never", () => {
    const { t, p } = deployTs();
    const r = go(t, "a-deploy");
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("RESULT: A DEPLOYED (3398364); GC, TS and all other containers unchanged");
    expect(rd(p, ".env")).toBe(TSENV.replace(`IMAGE_TAG=${OLD}\nGC`, `IMAGE_TAG=${APP}\nGC`));
    expect(sha(join(p, "docker-compose.yml"))).toBe(sha(MAIN));
    expect(r.calls).toContain("docker compose -p dailybot --env-file .env.new pull -q engine api liquidations\n");
    expect(ups(r.calls)).toEqual(["docker compose -p dailybot up -d --no-deps engine api liquidations"]);
    expect(r.calls).not.toMatch(/repair|report|migrate|engine-st|engine-gls|dashboard.*up/);
    expect(readdirSync(join(t.s, "bk")).some((n) => n.startsWith("a-"))).toBe(true);
    expect(r.out).toMatch(/before: A api: mode=paper/);
    expect(r.out).toMatch(/after: A api: mode=paper/);
    expect(r.audit).toMatch(/op=a-deploy a deployed 3398364/);
    noSecrets(r);
    fresh(t); const again = go(t, "a-deploy");
    expect(again.status).toBe(0);
    expect(again.out).toContain("RESULT: ALREADY DEPLOYED (IMAGE_TAG is 3398364)");
    expect(again.calls).not.toContain(" up -d");
  });

  it("a-deploy never starts liquidations when it has no container or is not running", () => {
    for (const env of [{ STUB_NO_LIQ: "1" }, { STUB_LIQ_STATE: "exited" }]) {
      const { t } = deployTs();
      const r = go(t, "a-deploy", env);
      expect(r.status, r.out).toBe(0);
      expect(ups(r.calls)).toEqual(["docker compose -p dailybot up -d --no-deps engine api"]);
      expect(r.calls).not.toMatch(/pull -q engine api liquidations/);
    }
  });

  it.each([
    ["minute 57 (hourly close)", { OPS_CLOCK: "20 57" }, /too close to an hourly close/],
    ["the backup window", { OPS_CLOCK: "01 50" }, /daily backup window/],
    ["a failed A api check", { STUB_EXEC_FAIL: "dailybot-api-1" }, /A api check failed before the deploy/],
    ["an invalid config", { STUB_CFG_RC: "1" }, /does not validate with the new IMAGE_TAG/],
    ["a failed image pull", { STUB_PULL_RC: "1" }, /image pull failed; live files unchanged/],
    [".env edited during the pull", { STUB_PULL_EDIT: "1" }, /changed during the deploy; nothing switched/],
  ])("a-deploy stops on %s before switching", (_n, env, msg) => {
    const { t, p } = deployTs();
    const e = rd(p, ".env");
    const r = go(t, "a-deploy", env as Record<string, string>);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(msg as RegExp);
    if (!(env as Record<string, string>).STUB_PULL_EDIT) expect(rd(p, ".env")).toBe(e);
    expect(rd(p, ".env")).toContain(`IMAGE_TAG=${OLD}\n`);
    expect(r.calls).not.toContain(" up -d");
  });

  it("a-deploy reports a failed up, unhealthy services and changed other containers (GC, TS) and points to a-rollback", () => {
    for (const [env, msg] of [
      [{ STUB_OTHER_CHANGE: "engine-gls" }, "OTHER CONTAINERS CHANGED (see diff); run a-rollback"],
      [{ STUB_OTHER_CHANGE: "engine-st" }, "OTHER CONTAINERS CHANGED (see diff); run a-rollback"],
      [{ STUB_HEALTH: "starting", OPS_WAIT_S: "0" }, "services not healthy within 0s; run a-rollback"],
      [{ STUB_UP_RC: "1" }, "docker compose up failed (output above); run a-rollback"],
    ] as const) {
      const { t, p } = deployTs();
      const r = go(t, "a-deploy", env);
      expect(r.status, r.out).toBe(1);
      expect(r.out).toContain(msg);
      expect(existsSync(join(p, ".env.new"))).toBe(false);
      noSecrets(r);
    }
  });

  it("a-rollback puts IMAGE_TAG back to 57591eb (only that line) and recreates the same set; second run is a no-op", () => {
    const { t, p } = deployA();
    writeFileSync(join(p, ".env"), rd(p, ".env").replace(`API_TOKEN=${TOK}`, "API_TOKEN=ROTATEDTOKEN99"));
    const r = go(t, "a-rollback", { OPS_CLOCK: "20 58" }); // no time window for a rollback
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("RESULT: A ROLLED BACK to 57591eb; GC, TS and all other containers unchanged");
    expect(rd(p, ".env")).toBe(TSENV.replace(TOK, "ROTATEDTOKEN99"));
    expect(ups(r.calls)).toEqual(["docker compose -p dailybot up -d --no-deps engine api liquidations"]);
    expect(r.calls).not.toContain(" pull ");
    noSecrets(r);
    fresh(t); const again = go(t, "a-rollback");
    expect(again.status).toBe(0);
    expect(again.out).toContain("RESULT: ALREADY ROLLED BACK");
    expect(again.calls).not.toContain(" up -d");
  });

  it("review c573d0d #1/#2: a-rollback works with a crash-looping engine and takes liquidations back even when it is not running", () => {
    const { t, p } = deployA();
    const r = go(t, "a-rollback", { STUB_ENGINE_STATE: "restarting", STUB_LIQ_STATE: "exited" });
    expect(r.status, r.out).toBe(0);
    expect(ups(r.calls)).toEqual(["docker compose -p dailybot up -d --no-deps engine api liquidations"]);
    expect(rd(p, ".env")).toBe(TSENV);
  });

  it("review c573d0d #3: a-rollback with .env already on 57591eb but containers on the new tag recreates them (containers only)", () => {
    const { t, p } = deployA();
    writeFileSync(join(p, ".env"), TSENV);
    const r = go(t, "a-rollback");
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("containers only");
    expect(ups(r.calls)).toEqual(["docker compose -p dailybot up -d --no-deps engine api liquidations"]);
    fresh(t); expect(go(t, "a-rollback").out).toContain("RESULT: ALREADY ROLLED BACK");
  });

  it("review 2be1883: stale .new files are never moved; containers-only a-rollback recreates only services on the new tag; a-deploy is not ALREADY DEPLOYED while containers lag", () => {
    let { t, p } = deployTs();
    writeFileSync(join(p, ".env"), ENV); writeFileSync(join(p, ".env.new"), TSENV); // killed ts-deploy left .env.new
    let r = go(t, "ts-rollback");
    expect(r.status, r.out).toBe(0);
    expect(rd(p, ".env")).toBe(ENV);
    expect(r.out).not.toContain("TS_IMAGE_TAG removed");
    ({ t, p } = deployA());
    writeFileSync(join(p, ".env"), TSENV);
    writeFileSync(join(t.s, "st.engine"), `${OLD}\n`); writeFileSync(join(t.s, "st.liquidations"), `${OLD}\n`); // only api still new
    r = go(t, "a-rollback");
    expect(r.status, r.out).toBe(0);
    expect(ups(r.calls)).toEqual(["docker compose -p dailybot up -d --no-deps api"]);
    ({ t, p } = deployA());
    writeFileSync(join(t.s, "st.engine"), `${OLD}\n`); // .env on the new tag, engine not
    r = go(t, "a-deploy");
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/run a-rollback, then a-deploy/);
  });

  it("rollback order: ts-rollback is refused while A is on the new tag; a-rollback then ts-rollback restores the pre-deploy files", () => {
    const { t, p } = deployA();
    let r = go(t, "ts-rollback");
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/run a-rollback first/);
    expect(r.calls).not.toContain(" up -d");
    expect(go(t, "a-rollback").status).toBe(0);
    r = go(t, "ts-rollback");
    expect(r.status, r.out).toBe(0);
    expect(rd(p, ".env")).toBe(`${ENV}\n`);
    expect(rd(p, "docker-compose.yml")).toBe(readFileSync(GCFILE, "utf8"));
    // the GC ops work again on the restored state
    r = go(t, "gc-deploy");
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("RESULT: ALREADY DEPLOYED (GC_IMAGE_TAG is 5f10001)");
  });

  it.each([["ts-deploy state", false], ["a-deploy state", true]])("gc-deploy and gc-rollback fail closed in the %s (nothing changed)", (_n, withA) => {
    const { t, p } = withA ? deployA() : deployTs();
    const env = rd(p, ".env"), compose = rd(p, "docker-compose.yml");
    for (const op of ["gc-deploy", "gc-rollback"]) {
      fresh(t);
      const r = go(t, op);
      expect(r.status, op).toBe(1);
      expect(r.out).toMatch(/ts-deploy state is in place .*gc ops are closed until a-rollback and ts-rollback; nothing changed/);
      expect(r.calls).not.toContain("compose");
      expect(rd(p, ".env")).toBe(env);
      expect(rd(p, "docker-compose.yml")).toBe(compose);
    }
  });

  it("pins the compose sha256 (fetched from main), the target tag and the old tags", () => {
    const src = readFileSync(RUNNER, "utf8");
    expect(src).toContain(`TS_COMPOSE_SHA=${sha(MAIN)}`);
    expect(src).toContain("TS_COMPOSE_REF=main");
    expect(src).toContain(`APP_TAG=${APP}`);
    expect(src).toContain(`OLD_TAG=${OLD}`);
    expect(src).toContain(`NEXT_TAG=${GCT}`);
    expect(src).toContain(`GC_COMPOSE_SHA=${sha(GCFILE)}`);
    expect(src).toContain(`${sha(MAIN)}) k="= repo compose with TS_IMAGE_TAG (ts-deploy target)"`);
  });

  it("the TS and A ops never recreate migrate, the dashboard, GC or one-shot jobs, and never run the whole project", () => {
    const src = readFileSync(RUNNER, "utf8").split("ts-deploy|ts-rollback|a-deploy|a-rollback)\n")[1].split("\ngc-health)")[0].split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
    expect(src).not.toMatch(/up -d(?! --no-deps)|\bdc (down|rm|stop|restart|kill)\b|docker (rm|stop|kill|restart)\b/);
    expect(src).not.toMatch(/\b(migrate|engine-st|api-st|dashboard)\b[^\n]*(up -d|pull)/);
  });
});

// ---- ops-update (self-update from main) --------------------------------------------------------
describe("dailybot-ops ops-update", () => {
  const C = "0123456789abcdef0123456789abcdef01234567";
  // The served commit carries a runner with a higher OPS_VERSION and an install.sh pinning exactly the
  // served files (what tests on main enforce). `edit` changes a served file AFTER pinning (tamper);
  // `pinned` changes it BEFORE pinning (a consistent but bad commit).
  function setup(o: { tamper?: string; shaResp?: string; version?: number; pinned?: Record<string, (x: string) => string> } = {}) {
    const t = setupRunner();
    const sb = join(t.s, "sbin"); const sd = join(t.s, "sudoers.d"); mkdirSync(sb); mkdirSync(sd);
    writeFileSync(join(sb, "dailybot-ops-gate"), "old gate\n"); writeFileSync(join(sb, "dailybot-ops"), "old runner\n");
    writeFileSync(join(sd, "dailybot-ops"), "old sudoers\n");
    const srv = join(t.s, "srv"); mkdirSync(srv);
    const files: Record<string, string> = {};
    for (const f of ["dailybot-ops-gate", "dailybot-ops", "sudoers.dailybot-ops"]) files[f] = readFileSync(join(OPS, f), "utf8");
    files["dailybot-ops"] = files["dailybot-ops"].replace(/^OPS_VERSION=\d+/m, `OPS_VERSION=${o.version ?? 9}`);
    for (const [f, fn] of Object.entries(o.pinned ?? {})) files[f] = fn(files[f]);
    const h = (x: string) => createHash("sha256").update(x).digest("hex");
    for (const [f, x] of Object.entries(files)) writeFileSync(join(srv, f), x);
    writeFileSync(join(srv, "install.sh"), readFileSync(INSTALL, "utf8")
      .replace(/^SHA_GATE=.*/m, `SHA_GATE=${h(files["dailybot-ops-gate"])}`)
      .replace(/^SHA_RUNNER=.*/m, `SHA_RUNNER=${h(files["dailybot-ops"])}`)
      .replace(/^SHA_SUDOERS=.*/m, `SHA_SUDOERS=${h(files["sudoers.dailybot-ops"])}`));
    if (o.tamper) writeFileSync(join(srv, o.tamper), readFileSync(join(srv, o.tamper), "utf8") + "\n# planted\n");
    writeFileSync(join(t.bin, "curl"), `#!/usr/bin/env bash
echo "curl $*" >> "$S/calls"
out=""; url=""
while [ $# -gt 0 ]; do case "$1" in -o) out=$2; shift;; https://*) url=$1;; esac; shift; done
case "$url" in
  https://api.github.com/repos/aliercankonus/DailyBot/commits/main) echo "${o.shaResp ?? C}";;
  https://raw.githubusercontent.com/aliercankonus/DailyBot/${C}/deploy/ops/*) cp "${srv}/\${url##*/}" "$out";;
  *) exit 22;;
esac
`);
    writeFileSync(join(t.bin, "visudo"), `#!/usr/bin/env bash\necho "visudo $*" >> "$S/calls"\n[ "$1" = -c ] && [ -n "$STUB_VISUDO_C_RC" ] && grep -q "${"$"}{STUB_VISUDO_BAD:-zz}" "$OPS_SUDOD/dailybot-ops" && exit "$STUB_VISUDO_C_RC"\nexit \${STUB_VISUDO_RC:-0}\n`);
    writeFileSync(join(t.bin, "sudo"), `#!/usr/bin/env bash\necho "sudo $*" >> "$S/calls"\nif [ "$1" = -u ]; then shift 2; exec "$@"; fi\n[ -n "$STUB_SUDO_OPEN" ] && [ "$*" = "-n /bin/true" ] && exit 0\n[ "$*" = "-n -l" ] && { cat "$OPS_SUDOD/dailybot-ops"; exit 0; }\nexit 1\n`);
    for (const f of ["curl", "visudo", "sudo"]) chmodSync(join(t.bin, f), 0o755);
    return { t, sb, sd };
  }

  it("installs the three files of the resolved main commit, keeps the old ones, self-tests; then reports current", () => {
    const { t, sb, sd } = setup();
    const r = run(t, ["ops-update"]);
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain(`RESULT: OPS UPDATED to main ${C}, OPS_VERSION 8 -> 9`);
    expect(r.out).toContain("new gate deny test OK"); expect(r.out).toContain("sudo scope OK");
    expect(readFileSync(join(sb, "dailybot-ops"), "utf8")).toBe(readFileSync(join(t.s, "srv", "dailybot-ops"), "utf8"));
    expect(readFileSync(join(sb, "dailybot-ops-gate"), "utf8")).toBe(readFileSync(GATE, "utf8"));
    expect(readFileSync(join(sd, "dailybot-ops"), "utf8")).toBe(readFileSync(join(OPS, "sudoers.dailybot-ops"), "utf8"));
    expect(statSync(join(sd, "dailybot-ops")).mode & 0o777).toBe(0o440);
    expect(r.calls).toMatch(/visudo -cf .*sudoers.dailybot-ops/); expect(r.calls).toContain("visudo -c\n");
    const prev = join(t.s, "prev");
    const d = spawnSync("ls", [prev], { encoding: "utf8" }).stdout.trim();
    expect(readFileSync(join(prev, d, "dailybot-ops"), "utf8")).toBe("old runner\n");
    expect(r.audit).toMatch(new RegExp(`op=ops-update updated ${C}`));
    const r2 = run(t, ["ops-update"]);
    expect(r2.out).toContain("RESULT: ALREADY CURRENT");
  });

  it.each(["dailybot-ops", "dailybot-ops-gate", "sudoers.dailybot-ops"])("refuses a %s that does not match the pin in install.sh; nothing changed", (f) => {
    const { t, sb, sd } = setup({ tamper: f });
    const r = run(t, ["ops-update"]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/does not match its pin; nothing changed/);
    expect(readFileSync(join(sb, "dailybot-ops"), "utf8")).toBe("old runner\n");
    expect(readFileSync(join(sd, "dailybot-ops"), "utf8")).toBe("old sudoers\n");
  });

  it("refuses a non-sha main response and a sudoers that does not parse", () => {
    let { t, sb } = setup({ shaResp: "main; rm -rf /" });
    let r = run(t, ["ops-update"]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/did not resolve to a commit sha/);
    expect(readFileSync(join(sb, "dailybot-ops"), "utf8")).toBe("old runner\n");
    ({ t, sb } = setup());
    r = run(t, ["ops-update"], { STUB_VISUDO_RC: "1" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/new sudoers does not parse; nothing changed/);
    expect(readFileSync(join(sb, "dailybot-ops"), "utf8")).toBe("old runner\n");
  });

  it("refuses a runner whose OPS_VERSION is not higher (no downgrade/replay); nothing changed", () => {
    const { t, sb } = setup({ version: 8 });
    const r = run(t, ["ops-update"]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/OPS_VERSION 8, not above the installed 8; nothing changed/);
    expect(readFileSync(join(sb, "dailybot-ops"), "utf8")).toBe("old runner\n");
  });

  it("refuses a pinned gate that fails the deny test before anything is replaced", () => {
    const { t, sb } = setup({ pinned: { "dailybot-ops-gate": () => "#!/bin/sh\necho allowed\n" } });
    const r = run(t, ["ops-update"]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/new gate failed its deny test; nothing changed/);
    expect(readFileSync(join(sb, "dailybot-ops-gate"), "utf8")).toBe("old gate\n");
  });

  it("refuses a pinned runner with a syntax error before anything is replaced", () => {
    const { t, sb } = setup({ pinned: { "dailybot-ops": (x) => x + "\nif then fi\n" } });
    const r = run(t, ["ops-update"]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/syntax error; nothing changed/);
    expect(readFileSync(join(sb, "dailybot-ops"), "utf8")).toBe("old runner\n");
  });

  it("puts the old files back when the new sudoers drops ops-update or the new runner does not start", () => {
    let { t, sb, sd } = setup({ pinned: { "sudoers.dailybot-ops": (x) => x.replace(", /usr/local/sbin/dailybot-ops ops-update", "") } });
    let r = run(t, ["ops-update"]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/new sudoers does not allow 'ops-update'; old files restored/);
    expect(r.out).toContain("(verified)");
    expect(readFileSync(join(sd, "dailybot-ops"), "utf8")).toBe("old sudoers\n");
    ({ t, sb, sd } = setup({ pinned: { "dailybot-ops": (x) => x.replace(/^OP=\$\{1:-\}$/m, "exit 3") } }));
    r = run(t, ["ops-update"]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/new runner does not start correctly; old files restored/);
    expect(readFileSync(join(sb, "dailybot-ops"), "utf8")).toBe("old runner\n");
  });

  it("puts the old files back when the sudo scope test or visudo -c fails after the switch", () => {
    let { t, sb, sd } = setup();
    let r = run(t, ["ops-update"], { STUB_SUDO_OPEN: "1" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/sudo scope test failed after the switch; old files restored/);
    expect(readFileSync(join(sb, "dailybot-ops"), "utf8")).toBe("old runner\n");
    expect(readFileSync(join(sb, "dailybot-ops-gate"), "utf8")).toBe("old gate\n");
    expect(readFileSync(join(sd, "dailybot-ops"), "utf8")).toBe("old sudoers\n");
    ({ t, sb, sd } = setup());
    r = run(t, ["ops-update"], { STUB_VISUDO_C_RC: "1", STUB_VISUDO_BAD: "NOPASSWD" });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/sudo config check failed after the switch; old files restored/);
    expect(readFileSync(join(sb, "dailybot-ops"), "utf8")).toBe("old runner\n");
    expect(readFileSync(join(sd, "dailybot-ops"), "utf8")).toBe("old sudoers\n");
  });

  it("each runner content has its own OPS_VERSION (a change without a version bump fails here)", () => {
    // When the runner changes: raise OPS_VERSION in deploy/ops/dailybot-ops and add its sha256 here.
    const VERSIONS: Record<number, string> = { 2: "e06f6c9e82b1bfb8f5db80d620e2252dd4ffa6467ba676897c5066a6273e082a", 3: "a57c5eda79e7e8235ec6781f70bda880ea06943b9757cd57de6a927f267999fc", 4: "9e08908090e42d799b708c2a94820f2387e1578af9ba75082a25a92e1360ec7f", 5: "ebf7ebe12389a86ec787d337591499de0952bb494f9007542c0c2773451a68ce", 6: "d39e427f2882a308d08372ea59d682064d171227a501150a3a0c56dd1b505442", 7: "d41be3f5f9ed0b31d4aad201dab46d9fa4cfec0292e55f972d7982fa73322479", 8: "a4e1948f27f555841b5b6d7acddebb8ec58f98eb4d389d5fc63b18cec7402771" };
    const v = Number(readFileSync(RUNNER, "utf8").match(/^OPS_VERSION=(\d+)/m)![1]);
    expect(VERSIONS[v], `OPS_VERSION ${v} not recorded`).toBe(sha(RUNNER));
    expect(v).toBe(Math.max(...Object.keys(VERSIONS).map(Number)));
  });

  it("uses only the pinned GitHub hosts and https", () => {
    const src = readFileSync(RUNNER, "utf8").split("ops-update)\n")[1].split(";;\n")[0];
    expect(src).toContain("https://api.github.com/repos/aliercankonus/DailyBot/commits/main");
    expect(src).toContain("https://raw.githubusercontent.com/aliercankonus/DailyBot/$c/deploy/ops/$f");
    expect(src).not.toMatch(/http:\/\/|eval|bash -c|source /);
  });
});

// ---- allowlists, installer, workflow ---------------------------------------------------------
describe("allowlists and installer", () => {
  const words = (s: string) => s.match(/status|backup-logs|backup-start|backup-update|gc-precheck|compose-diff|gc-deploy|gc-rollback|ts-deploy|ts-rollback|a-deploy|a-rollback|ops-update|gc-health|account-summary|restore-test/g)!.filter((v, i, a) => a.indexOf(v) === i).sort();
  it("gate, sudoers, runner and workflow allow exactly the same sixteen operations", () => {
    const want = [...OPSLIST].sort();
    expect(words(readFileSync(GATE, "utf8").split("case")[1].split(")")[0])).toEqual(want);
    expect(words(readFileSync(join(OPS, "sudoers.dailybot-ops"), "utf8").split("NOPASSWD:")[1])).toEqual(want);
    expect(words(readFileSync(RUNNER, "utf8").match(/case "\$OP" in ([^)]*)\)/)![1])).toEqual(want);
    expect(words(readFileSync(WF, "utf8").match(/options: \[([^\]]*)\]/)![1])).toEqual(want);
    // read channel: gate read mode and the vps-read workflow list exactly the read-only operations
    const r = [...READLIST].sort();
    expect(words(readFileSync(GATER, "utf8").split("\ncase")[1].split(")")[0])).toEqual(r);
    // review QA-06: read ops are a subset of the sudoers rule; install.sh writes exactly the documented forced commands
    for (const op of READLIST) expect(readFileSync(join(OPS, "sudoers.dailybot-ops"), "utf8")).toMatch(new RegExp(`/usr/local/sbin/dailybot-ops ${op}(,|\\n)`));
    const inst = readFileSync(INSTALL, "utf8");
    expect(inst).toContain(`printf 'restrict,command="/usr/local/sbin/dailybot-ops-gate" %s dailybot-ops-github\\n'`);
    expect(inst).toContain(`printf 'restrict,command="/usr/local/sbin/dailybot-ops-gate-read" %s dailybot-ops-read\\n'`);
    expect(words(readFileSync(WFR, "utf8").match(/options: \[([^\]]*)\]/)![1])).toEqual(r);
    expect(words(readFileSync(WFR, "utf8").match(/case "\$OP" in ([^)]*)\)/)![1])).toEqual(r);
    const sudoers = readFileSync(join(OPS, "sudoers.dailybot-ops"), "utf8");
    expect(sudoers).not.toMatch(/ALL\s*$|\*|!authenticate/m);
  });

  it("install.sh pins the sha256 of the four files it installs", () => {
    const s = readFileSync(INSTALL, "utf8");
    expect(s).toContain(`SHA_GATE=${sha(GATE)}`);
    expect(s).toContain(`SHA_RUNNER=${sha(RUNNER)}`);
    expect(s).toContain(`SHA_SUDOERS=${sha(join(OPS, "sudoers.dailybot-ops"))}`);
    expect(s).toContain(`SHA_GATE_READ=${sha(GATER)}`);
    expect(s).toMatch(/^check dailybot-ops-gate-read "\$SHA_GATE_READ"$/m);
    expect(s).toContain('restrict,command="/usr/local/sbin/dailybot-ops-gate"');
    expect(s).toContain('restrict,command="/usr/local/sbin/dailybot-ops-gate-read"');
    expect(s).not.toContain("dailybot-ops-gate read"); // the read key never depends on an argument of the full gate
    expect(s).not.toMatch(/if \[ ! -s .*authorized_keys/); // always rewritten to exactly the two restricted lines
    expect(s.match(/printf 'restrict,command=/g)?.length).toBe(2); // full + read, nothing else
    expect(s).toContain("read gate deny test OK");
    expect(s).toMatch(/-e root -e docker -e sudo -e wheel -e adm -e disk -e lxd -e shadow/);
    expect(s).not.toMatch(/usermod|-G docker|ufw|iptables|sshd_config|systemctl/);
  });

  // The authorized_keys block of install.sh, run on its own with a stub ssh-keygen.
  function keysBlock() {
    const d = mkdtempSync(join(tmpdir(), "ak-"));
    const bin = join(d, "bin"); mkdirSync(bin);
    // stub: -f <path> writes <path> and <path>.pub with a unique fake key; -y -f <path> prints the .pub stored next to it
    writeFileSync(join(bin, "ssh-keygen"), `#!/usr/bin/env bash
y=; while [ $# -gt 0 ]; do [ "$1" = -y ] && y=1; [ "$1" = -f ] && f=$2; shift; done
if [ -n "$y" ]; then cat "$f.derived" 2>/dev/null || exit 1; exit 0; fi
[ -e "$f" ] && { echo "would prompt to overwrite" >&2; exit 1; }
n=$(date +%s%N | sha256sum | cut -c1-43); echo PRIVATE > "$f"; echo "ssh-ed25519 AAAA\${n}= c" > "$f.pub"
`);
    chmodSync(join(bin, "ssh-keygen"), 0o755);
    const s = readFileSync(INSTALL, "utf8");
    const blk = s.slice(s.indexOf('AK="/home/$U/.ssh/authorized_keys"'), s.indexOf('chown root:root "/home/$U/.ssh/authorized_keys"'))
      .replace('AK="/home/$U/.ssh/authorized_keys"', `AK=${d}/ak`).replace("RKEY=/root/dailybot-ops-read-key", `RKEY=${d}/rk`);
    writeFileSync(join(d, "blk.sh"), `set -euo pipefail\nKEY=${d}/k\n${blk}`);
    const run = () => spawnSync("bash", [join(d, "blk.sh")], { encoding: "utf8", env: { PATH: `${bin}:/usr/bin:/bin` } });
    const ak = () => readFileSync(join(d, "ak"), "utf8");
    return { d, bin, run, ak };
  }
  const FULL = 'restrict,command="/usr/local/sbin/dailybot-ops-gate" ssh-ed25519 AAAAexistingFULL= dailybot-ops-github';
  const READRE = /^restrict,command="\/usr\/local\/sbin\/dailybot-ops-gate-read" ssh-ed25519 AAAA[0-9a-zA-Z]+= dailybot-ops-read$/;

  it("install.sh keys: keeps the existing full key, adds one read key, re-run keeps both, nothing else survives", () => {
    const k = keysBlock();
    // existing install: one full line (private key already shredded, no .pub) plus a planted line
    writeFileSync(join(k.d, "ak"), `${FULL}\nssh-ed25519 AAAAplanted= evil\n`);
    expect(k.run().status).toBe(0);
    const lines = k.ak().trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(FULL);
    expect(lines[1]).toMatch(READRE);
    expect(existsSync(join(k.d, "k"))).toBe(false); // no new full key
    expect(existsSync(join(k.d, "rk"))).toBe(true);
    // re-run after the read private key was shredded (and its .pub lost): both lines unchanged
    const before = k.ak();
    spawnSync("rm", ["-f", join(k.d, "rk"), join(k.d, "rk.pub")]);
    expect(k.run().status).toBe(0);
    expect(k.ak()).toBe(before);
    // a key that cannot be created stops the installer before authorized_keys is written
    writeFileSync(join(k.bin, "ssh-keygen"), "#!/bin/sh\nexit 1\n");
    writeFileSync(join(k.d, "ak"), "");
    const r = k.run();
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("STOP: a key could not be read or created");
    expect(k.ak()).toBe("");
  });

  it("install.sh keys: the key in authorized_keys wins over a stale .pub (review U1-04); weakened or duplicate lines are rewritten", () => {
    const k = keysBlock();
    writeFileSync(join(k.d, "k.pub"), "ssh-ed25519 AAAAstaleOLD= old\n"); // leftover from an older key
    writeFileSync(join(k.d, "ak"), [
      'command="/bin/sh" ssh-ed25519 AAAAexistingFULL= dailybot-ops-github', // options weakened
      'restrict,command="/usr/local/sbin/dailybot-ops-gate read" ssh-ed25519 AAAAr1= dailybot-ops-read', // old read format
      'no-pty ssh-ed25519 AAAAr2= dailybot-ops-read', // duplicate, weakened
    ].join("\n") + "\n");
    expect(k.run().status).toBe(0);
    expect(k.ak()).toBe(`${FULL}\nrestrict,command="/usr/local/sbin/dailybot-ops-gate-read" ssh-ed25519 AAAAr1= dailybot-ops-read\n`);
  });

  it("install.sh keys: an existing private read key without .pub is reused, never overwritten", () => {
    const k = keysBlock();
    writeFileSync(join(k.d, "ak"), `${FULL}\n`);
    writeFileSync(join(k.d, "rk"), "PRIVATE\n");
    writeFileSync(join(k.d, "rk.derived"), "ssh-ed25519 AAAAderivedREAD= x\n");
    expect(k.run().status).toBe(0);
    expect(k.ak().trim().split("\n")[1]).toBe('restrict,command="/usr/local/sbin/dailybot-ops-gate-read" ssh-ed25519 AAAAderivedREAD= dailybot-ops-read');
    expect(readFileSync(join(k.d, "rk"), "utf8")).toBe("PRIVATE\n");
  });

  it.each([
    ["the same key for both", `${FULL}\nrestrict ssh-ed25519 AAAAexistingFULL= dailybot-ops-read\n`, "STOP: full and read key are the same"],
    ["a non-ed25519 read key", `${FULL}\nssh-rsa AAAArsa= dailybot-ops-read\n`, null],
  ])("install.sh keys: %s is refused or replaced, never installed", (_n, seed, stop) => {
    const k = keysBlock();
    writeFileSync(join(k.d, "ak"), seed);
    const r = k.run();
    if (stop) { expect(r.status).toBe(1); expect(r.stdout).toContain(stop); expect(k.ak()).toBe(seed); }
    else { expect(r.status).toBe(0); expect(k.ak()).not.toContain("ssh-rsa"); expect(k.ak().trim().split("\n")[1]).toMatch(READRE); }
  });

  it("install.sh self-test stops when the read gate lets a changing or injected operation through (review QA-08)", () => {
    const s = readFileSync(INSTALL, "utf8");
    const blk = s.slice(s.indexOf("for c in gc-deploy"), s.indexOf('echo "read gate deny test OK"'));
    for (const allow of ["gc-deploy", "status; id"]) {
      const d = mkdtempSync(join(tmpdir(), "st-"));
      const g = join(d, "gate-read");
      writeFileSync(g, `#!/bin/sh
[ "$SSH_ORIGINAL_COMMAND" = "${allow}" ] && { echo ran; exit 0; }
echo DENIED; exit 64
`);
      chmodSync(g, 0o755);
      writeFileSync(join(d, "sudo"), `#!/bin/sh
shift 2; exec "$@"
`); chmodSync(join(d, "sudo"), 0o755); // sudo -u U <cmd...>
      const script = `set -euo pipefail
U=x
${blk.replaceAll("/usr/local/sbin/dailybot-ops-gate-read", g)}echo PASSED
`;
      const r = spawnSync("bash", ["-c", script], { encoding: "utf8", env: { PATH: `${d}:/usr/bin:/bin` } });
      expect(r.status, allow).toBe(1);
      expect(r.stdout).toContain("STOP: read gate did not deny a changing or injected operation");
      expect(r.stdout).not.toContain("PASSED");
    }
  });

  it("install.sh refuses a missing or malformed commit before changing anything", () => {
    for (const a of [[], ["main"], ["abc123"]]) {
      const r = spawnSync("bash", [INSTALL, ...a], { encoding: "utf8" });
      expect(r.status).toBe(1);
      expect(r.stdout + r.stderr).toMatch(/usage|run as root/);
    }
  });

  it.each([[WF, "vps-ops", "VPS_OPS_SSH_KEY"], [WFR, "vps-ops-read", "VPS_READ_SSH_KEY"]])("workflow %s: manual only, own environment, no permissions, no checkout, strict host key", (f, env, key) => {
    const w = readFileSync(f, "utf8");
    const code = w.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
    expect(code).toMatch(/^on:\n  workflow_dispatch:/m);
    expect(code).not.toMatch(/pull_request|push:|schedule:|workflow_run|repository_dispatch/);
    expect(code).toMatch(/^permissions: \{\}$/m);
    expect(code).toMatch(new RegExp(`environment: ${env}\n`));
    expect(code).toContain(`secrets.${key}`);
    expect(code).not.toMatch(new RegExp(`secrets\\.(?!${key}|VPS_OPS_HOST|VPS_OPS_KNOWN_HOSTS)`));
    expect(code).not.toMatch(/uses:/);
    expect(code).toContain("StrictHostKeyChecking=yes");
    expect(code).not.toMatch(/StrictHostKeyChecking=(no|accept-new)/);
    expect(code).toContain('"dailybot-ops@$HOST" "$OP"');
    expect(code).toContain("secrets.VPS_OPS_HOST");
    expect(code).toContain("secrets.VPS_OPS_KNOWN_HOSTS");
    expect(code).not.toContain("vars.");
    expect(code).not.toMatch(/\$\{\{[^}]*\}\}[^\n]*\brun:|run: \|[^]*\$\{\{/); // no expression inside the shell script
  });
  it("the read workflow runs only from main (review SEC-02)", () => {
    const w = readFileSync(WFR, "utf8");
    expect(w).toMatch(/\n    if: github\.ref == 'refs\/heads\/main'\n    environment: vps-ops-read\n/);
  });
  it("the read workflow has its own concurrency group (never replaces a vps-ops run waiting for approval)", () => {
    expect(readFileSync(WFR, "utf8")).toMatch(/concurrency:\n  group: vps-read\n/);
    expect(readFileSync(WF, "utf8")).toMatch(/concurrency:\n  group: vps-ops\n/);
  });
});

// ---- workflow script, executed with a stub ssh -------------------------------------------------
describe.each([[WF], [WFR]])("workflow script %s: retries only failed connections", (WFILE) => {
  const script = () => {
    const w = readFileSync(WFILE, "utf8");
    const body = w.split("        run: |\n")[1];
    return body.split("\n").map((l) => l.replace(/^ {10}/, "")).join("\n");
  };
  function runWf(sshPlan: string[], op = "status", extra: Record<string, string> = {}) {
    const d = mkdtempSync(join(tmpdir(), "wf-"));
    const bin = join(d, "bin"); mkdirSync(bin);
    // Each ssh call takes the next line of the plan: "ok", "timeout", "refused", "hostkey", "remote1".
    // Real OpenSSH ends its stderr messages with CRLF (seen on run 48881669122: one timeout, no retry);
    // "timeout"/"refused" reproduce that, "timeoutlf" is the plain-LF form.
    writeFileSync(join(d, "plan"), sshPlan.join("\n") + "\n");
    writeFileSync(join(bin, "ssh"), `#!/usr/bin/env bash
echo "ssh \${@: -1}" >> "${d}/calls"
step=$(head -n 1 "${d}/plan"); sed -i 1d "${d}/plan"
case "$step" in
  ok) echo "RESULT: fine"; exit 0;;
  timeout) printf 'ssh: connect to host 203.0.113.9 port 22: Connection timed out\\r\\n' >&2; exit 255;;
  refused) printf 'ssh: connect to host 203.0.113.9 port 22: Connection refused\\r\\n' >&2; exit 255;;
  timeoutlf) echo "ssh: connect to host 203.0.113.9 port 22: Connection timed out" >&2; exit 255;;
  hostkey) echo "Host key verification failed." >&2; exit 255;;
  dropped) echo "Connection to 203.0.113.9 closed by remote host." >&2; exit 255;;
  remote1) echo "RESULT: STOPPED: x"; exit 1;;
esac
exit 9
`);
    writeFileSync(join(bin, "sleep"), `#!/bin/sh\necho "sleep $1" >> "${d}/calls"\n`);
    chmodSync(join(bin, "ssh"), 0o755); chmodSync(join(bin, "sleep"), 0o755);
    const r = spawnSync("bash", ["-e", "-c", script()], { encoding: "utf8",
      env: { PATH: `${bin}:/usr/bin:/bin`, OP: op, SSH_KEY: "k", KNOWN_HOSTS: "h", HOST: "203.0.113.9", ...extra } });
    const calls = existsSync(join(d, "calls")) ? readFileSync(join(d, "calls"), "utf8") : "";
    return { status: r.status, out: r.stdout + r.stderr, ssh: (calls.match(/^ssh /gm) ?? []).length, calls };
  }

  it("first try ok: one call, exit 0", () => {
    const r = runWf(["ok"]);
    expect(r.status).toBe(0); expect(r.ssh).toBe(1); expect(r.out).toContain("RESULT: fine");
  });
  it("timeouts then ok: retried with growing waits, exit 0", () => {
    const r = runWf(["timeout", "refused", "ok"]);
    expect(r.status).toBe(0); expect(r.ssh).toBe(3);
    expect(r.calls).toMatch(/sleep 30\n[\s\S]*sleep 60\n/);
    expect(r.out).toContain("nothing ran on the VPS");
  });
  it("plain-LF timeout is retried too", () => {
    const r = runWf(["timeoutlf", "ok"]);
    expect(r.status).toBe(0); expect(r.ssh).toBe(2);
  });
  it("gives up after 4 failed connections", () => {
    const r = runWf(["timeout", "timeout", "timeout", "timeout", "ok"]);
    expect(r.status).toBe(255); expect(r.ssh).toBe(4); expect(r.out).toContain("could not connect after 4 attempts");
  });
  it.each([["hostkey"], ["dropped"]])("never retries a %s failure (the operation may have started)", (k) => {
    const r = runWf([k, "ok"]);
    expect(r.status).toBe(255); expect(r.ssh).toBe(1);
  });
  it("passes a remote failure through without retry", () => {
    const r = runWf(["remote1", "ok"], "backup-logs");
    expect(r.status).toBe(1); expect(r.ssh).toBe(1); expect(r.out).toContain("RESULT: STOPPED");
  });
  it("refuses an unknown operation before any ssh", () => {
    const r = runWf(["ok"], "restart");
    expect(r.status).toBe(64); expect(r.ssh).toBe(0);
  });
  it.each([["status; id"], ["status\n"], [""], ["gc-health "], ["$(id)"]])("refuses hostile operation %j before any ssh (review QA-07)", (op) => {
    const r = runWf(["ok"], op);
    expect(r.status).toBe(64); expect(r.ssh).toBe(0);
  });
  it.each([["SSH_KEY"], ["KNOWN_HOSTS"], ["HOST"]])("stops before ssh when %s is empty", (v) => {
    const r = runWf(["ok"], "status", { [v]: "" });
    expect(r.status).toBe(1); expect(r.ssh).toBe(0);
    expect(r.out).toContain(WFILE === WFR ? "environment vps-ops-read is not configured" : "environment vps-ops is not configured");
  });
  it("the read workflow refuses every operation outside its read list before any ssh", () => {
    if (WFILE !== WFR) return;
    for (const op of OPSLIST.filter((o) => !READLIST.includes(o))) {
      const r = runWf(["ok"], op);
      expect(r.status, op).toBe(64); expect(r.ssh).toBe(0);
    }
  });
});
