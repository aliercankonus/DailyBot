// The daily backup project (docs/DAILY_BACKUP_PLAN.md, owner 2026-12-10, option B): one service on the
// live network, and nothing that could change the live `dailybot` project, its volumes or its secrets.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FILE = "docker-compose.backup.yml";
const text = readFileSync(FILE, "utf8");
const DIGEST = "sha256:c6945bbf30dd0e57e8d66521ce532b02eb78150fc435b2e3ca82e93c904fa122";
const hasCompose = (() => {
  try { execFileSync("docker", ["compose", "version"], { stdio: "ignore" }); return true; } catch { return false; }
})();
type Svc = { image: string; command?: string[]; environment?: Record<string, string>; volumes?: { type: string; source?: string; target: string }[]; ports?: unknown[]; networks?: Record<string, unknown>; network_mode?: string; tmpfs?: string[]; read_only?: boolean; cap_drop?: string[]; security_opt?: string[]; restart?: string; privileged?: boolean; healthcheck?: { test: string[] } };
type Cfg = { name: string; services: Record<string, Svc>; volumes?: Record<string, { external?: boolean; name?: string }>; networks?: Record<string, { external?: boolean; name?: string }> };

function config(envFile: string | null) {
  // Run in a scratch folder named "dailybot": the file itself must fix the project name.
  const dir = join(mkdtempSync(join(tmpdir(), "bkc-")), "dailybot");
  execFileSync("mkdir", ["-p", dir]);
  copyFileSync(FILE, join(dir, FILE));
  if (envFile !== null) writeFileSync(join(dir, "backup.env"), envFile);
  const r = spawnSync("docker", ["compose", "-f", FILE, "config", "--format", "json"], { cwd: dir, env: { PATH: process.env.PATH ?? "" }, encoding: "utf8" });
  return { status: r.status, err: r.stderr, cfg: r.status === 0 ? JSON.parse(r.stdout) as Cfg : undefined };
}
const ENV = "DATABASE_URL=postgres://trader:SECRETPW@db:5432/trader\nBACKUP_S3_URL=https://k:SECRETS3@s3.example.invalid/b?region=r\nBACKUP_KEY=SECRETKEY\n";

describe("daily backup compose (separate project)", () => {
  it("fixed project name, digest-pinned restore-proven image, no secret and no live volume in the file", () => {
    expect(text).toMatch(/^name: dailybot-backup$/m);
    expect(text).toContain(`dailybot:46267e05b308c347b9453b348ba204e68c12a038@${DIGEST}`);
    expect(text).not.toMatch(/dailybot:main\b/);
    expect(text).not.toMatch(/\$\{/); // no interpolation: secrets come only from ./backup.env
    expect(text).not.toMatch(/^\s*(DATABASE_URL|BACKUP_S3_URL|BACKUP_KEY|POSTGRES_PASSWORD)\s*:/m);
    expect(text.replace(/#.*$/gm, "")).not.toMatch(/pgdata|bkwork|privileged|network_mode|docker\.sock|ports:/);
  });

  it("service name differs from every live service (no ambiguous DNS name on the shared network)", () => {
    const live = readFileSync("docker-compose.vps.yml", "utf8");
    const liveNames = [...live.matchAll(/^  ([a-z][a-z0-9-]*):\s*$/gm)].map((m) => m[1]);
    expect(liveNames).toContain("backup"); // the live file's own, profile-gated service
    const ours = [...text.matchAll(/^  ([a-z][a-z0-9-]*):\s*$/gm)].map((m) => m[1]).filter((n) => n !== "live" && n !== "work");
    expect(ours).toEqual(["db-backup"]);
    for (const n of ours) expect(liveNames).not.toContain(n);
  });

  it.skipIf(!hasCompose)("refuses to start without ./backup.env", () => {
    const r = config(null);
    expect(r.status).not.toBe(0);
    expect(r.err).toMatch(/backup\.env/);
  });

  it.skipIf(!hasCompose)("one hardened service on the external live network, its own volume, nothing published", () => {
    const { cfg, status, err } = config(ENV);
    expect(status, err).toBe(0);
    expect(cfg!.name).toBe("dailybot-backup"); // never the live project, even from a folder named dailybot
    expect(Object.keys(cfg!.services)).toEqual(["db-backup"]);
    const s = cfg!.services["db-backup"]!;
    expect(s.image).toContain(DIGEST);
    expect(s.command).toEqual(["node", "dist/cli/backup.js"]); // the long-running scheduler, not --restore
    expect(s.environment!.BACKUP_AT).toBe("02:17");
    expect(s.environment!.BACKUP_MARK).toBe("/data/backup-ok.json");
    expect(s.ports ?? []).toEqual([]);
    expect(s.network_mode).toBeUndefined();
    expect(s.privileged).toBeFalsy();
    expect(s.read_only).toBe(true);
    expect(s.cap_drop).toEqual(["ALL"]);
    expect(s.security_opt).toContain("no-new-privileges:true");
    expect(s.restart).toBe("unless-stopped");
    expect(s.healthcheck!.test).toEqual(["CMD", "node", "dist/cli/backup.js", "--health"]);
    expect(s.volumes).toEqual([expect.objectContaining({ type: "volume", source: "work", target: "/data" })]);
    expect(Object.keys(s.networks!)).toEqual(["live"]);
    expect(cfg!.networks!.live).toEqual(expect.objectContaining({ external: true, name: "dailybot_default" }));
    expect(Object.keys(cfg!.networks!)).toEqual(["live"]);
    for (const v of Object.values(cfg!.volumes ?? {})) { expect(v.external).toBeFalsy(); expect(v.name).toBe("dailybot-backup_work"); }
    // the secrets reach the container only through the env file
    expect(s.environment!.DATABASE_URL).toMatch(/@db:5432\//);
    expect(s.environment!.BACKUP_KEY).toBe("SECRETKEY");
  });
});
