// deploy/backup-once.sh (owner 2026-12-09): the one-shot backup runbook, run against a stub `docker`.
// Proves: the exit code is taken with pipefail; success removes the work volume; failure keeps the
// volume and the log for inspection; the database-URL file is always removed; preflight failure
// starts no backup; bad inputs stop before any container runs; no secret reaches argv or the log.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = join(process.cwd(), "deploy/backup-once.sh");
const KEY = "SECRETKEYVALUE0123456789";
const PW = "p@ss:w0rd+=&!SECRETPW";
const STUB = `#!/usr/bin/env bash
echo "docker $*" >> "$STUB_LOG"
case "$1 $2" in
  "network inspect") exit "\${STUB_NET_RC:-0}";;
  "volume rm") exit 0;;
esac
if [ "$1" = inspect ]; then cat "$STUB_ENV"; exit 0; fi
if [ "$1" = run ]; then
  for a in "$@"; do case "$prev" in --env-file) [ -f "$a" ] || { echo "env file $a missing" >&2; exit 97; }; echo "envfile-mode $(stat -c %a "$a")" >> "$STUB_LOG";; esac; prev=$a; done
  if printf '%s\\n' "$@" | grep -q 'backup.js'; then printf '%b' "$STUB_BACKUP_OUT"; exit "\${STUB_BACKUP_RC:-0}"; fi
  printf '%b' "$STUB_PRE_OUT"; exit "\${STUB_PRE_RC:-0}"
fi
exit 0
`;

function setup(opts: { mode?: number; bkenv?: string; env?: string } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "bkonce-"));
  const bin = join(dir, "bin");
  spawnSync("mkdir", [bin]);
  writeFileSync(join(bin, "docker"), STUB);
  chmodSync(join(bin, "docker"), 0o755);
  const bkenv = join(dir, "dailybot-backup.env");
  writeFileSync(bkenv, opts.bkenv ?? `BACKUP_S3_URL=https://AK:SK@s3.example.invalid/b?prefix=x\nBACKUP_KEY=${KEY}\n`);
  chmodSync(bkenv, opts.mode ?? 0o600);
  const envFile = join(dir, "inspect.txt");
  writeFileSync(envFile, opts.env ?? `PATH=/usr/bin\nREGISTRY_DATABASE_URL=postgres://trader:${PW}@db:5432/trader\nMODE=paper\n`);
  return { dir, bin, envFile, stubLog: join(dir, "stub.log") };
}

function runScript(s: ReturnType<typeof setup>, env: Record<string, string> = {}, args: string[] = []) {
  const r = spawnSync("bash", [SCRIPT, ...args], {
    encoding: "utf8",
    env: { PATH: `${s.bin}:${process.env.PATH}`, BK_DIR: s.dir, STUB_LOG: s.stubLog, STUB_ENV: s.envFile,
      STUB_PRE_OUT: "PREFLIGHT OK (user trader)\\n", STUB_BACKUP_OUT: '{"level":"info","msg":"BACKUP OK","stamp":"x"}\\n{"level":"error","msg":"backup status not recorded"}\\n', ...env },
  });
  const logName = readdirSync(s.dir).find((f) => f.startsWith("backup-once-") && f.endsWith(".log"));
  const log = logName ? readFileSync(join(s.dir, logName), "utf8") : "";
  const calls = existsSync(s.stubLog) ? readFileSync(s.stubLog, "utf8") : "";
  return { status: r.status, out: r.stdout + r.stderr, log, calls, dbenvLeft: existsSync(join(s.dir, "dailybot-db.env")) };
}

const noSecrets = (r: { out: string; log: string; calls: string }) => {
  for (const text of [r.out, r.log, r.calls]) {
    expect(text).not.toContain(KEY);
    expect(text).not.toContain("SECRETPW");
  }
};

describe("deploy/backup-once.sh", () => {
  it("success: preflight, backup, exit 0, work volume removed, URL file removed, no secret anywhere", () => {
    const s = setup();
    const r = runScript(s);
    expect(r.status).toBe(0);
    expect(r.log).toMatch(/PREFLIGHT OK/);
    expect(r.log).toMatch(/RESULT: BACKUP OK/);
    const vol = r.log.match(/work volume (dailybot-backup-once-\S+)\)/)![1];
    expect(r.calls).toContain(`docker volume rm ${vol}`);
    expect(r.calls).toMatch(/docker run --rm --network dailybot_default --read-only/);
    expect(r.calls).toContain("ghcr.io/aliercankonus/dailybot:a5f43a502944460ef007c35f92f36c75a7751df6@sha256:5b826f9a96fea8e9252f7c97af915cbfd9bea52d9503b6f358ff53747d30b8fc node dist/cli/backup.js --once");
    expect(r.calls).toMatch(/-v dailybot-backup-once-\S+:\/data/);
    expect(r.calls.match(/envfile-mode (\d+)/g)!.every((m) => m.endsWith("600"))).toBe(true); // URL file is root-only
    expect(r.dbenvLeft).toBe(false);
    noSecrets(r);
  });

  it("--preflight-only: preflight runs, no backup container, no volume, exit 0, URL file removed", () => {
    const s = setup();
    const r = runScript(s, {}, ["--preflight-only"]);
    expect(r.status).toBe(0);
    expect(r.log).toMatch(/PREFLIGHT OK \(user trader\)/);
    expect(r.log).toMatch(/RESULT: PREFLIGHT OK; --preflight-only: no backup was started/);
    expect(r.calls).not.toContain("backup.js");
    expect(r.calls).not.toMatch(/-v dailybot-backup-once/);
    expect(r.calls).not.toContain("docker volume");
    expect(r.dbenvLeft).toBe(false);
    noSecrets(r);
  });

  it("--preflight-only with a failing preflight: exit 1, no backup", () => {
    const s = setup();
    const r = runScript(s, { STUB_PRE_RC: "1", STUB_PRE_OUT: "PREFLIGHT FAILED: password authentication failed\\n" }, ["--preflight-only"]);
    expect(r.status).toBe(1);
    expect(r.log).toMatch(/RESULT: PREFLIGHT FAILED/);
    expect(r.calls).not.toContain("backup.js");
  });

  it("backup fails (exit 1 through the tee pipeline): exit 1, volume and log KEPT, URL file removed", () => {
    const s = setup();
    const r = runScript(s, { STUB_BACKUP_RC: "1", STUB_BACKUP_OUT: '{"level":"error","msg":"BACKUP FAILED","error":"S3 PUT failed: HTTP 403"}\\n' });
    expect(r.status).toBe(1);
    expect(r.log).toMatch(/backup exit code: 1/);
    expect(r.log).toMatch(/RESULT: BACKUP FAILED \(exit 1\); KEPT for inspection: volume dailybot-backup-once-\S+ and log/);
    expect(r.calls).not.toContain("docker volume rm");
    expect(r.dbenvLeft).toBe(false);
    noSecrets(r);
  });

  it("a BACKUP OK line with a non-zero exit code counts as a failure (volume kept)", () => {
    const s = setup();
    const r = runScript(s, { STUB_BACKUP_RC: "3" });
    expect(r.status).toBe(1);
    expect(r.log).toMatch(/RESULT: BACKUP FAILED \(exit 3\)/);
    expect(r.calls).not.toContain("docker volume rm");
  });

  it("exit 0 without a BACKUP OK line counts as a failure (volume kept)", () => {
    const s = setup();
    const r = runScript(s, { STUB_BACKUP_OUT: '{"level":"info","msg":"something else"}\\n' });
    expect(r.status).toBe(1);
    expect(r.log).toMatch(/RESULT: BACKUP FAILED \(exit 0\)/);
    expect(r.calls).not.toContain("docker volume rm");
  });

  it("preflight fails: no backup container, no volume, exit 1", () => {
    const s = setup();
    const r = runScript(s, { STUB_PRE_RC: "1", STUB_PRE_OUT: "PREFLIGHT FAILED: password authentication failed for user \"trader\"\\n" });
    expect(r.status).toBe(1);
    expect(r.log).toMatch(/RESULT: PREFLIGHT FAILED \(exit 1\); no backup was started/);
    expect(r.calls).not.toMatch(/backup\.js/);
    expect(r.calls).not.toMatch(/\/data/);
    expect(r.dbenvLeft).toBe(false);
  });

  for (const [name, opts, env, why] of [
    ["backup env file not mode 600", { mode: 0o644 }, {}, /must be mode 600/],
    ["backup env file without BACKUP_KEY", { bkenv: "BACKUP_S3_URL=https://a:b@h/b\n" }, {}, /needs BACKUP_S3_URL= and BACKUP_KEY=/],
    ["project network missing", {}, { STUB_NET_RC: "1" }, /network dailybot_default not found/],
    ["live URL not readable from the source container", { env: "PATH=/usr/bin\n" }, {}, /could not read the live database URL/],
  ] as const) {
    it(`stops before any container runs when the ${name}`, () => {
      const s = setup(opts);
      const r = runScript(s, env);
      expect(r.status).toBe(2);
      expect(r.log).toMatch(why);
      expect(r.calls).not.toMatch(/docker run/);
      expect(r.dbenvLeft).toBe(false);
    });
  }
});
