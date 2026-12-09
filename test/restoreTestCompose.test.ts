// The isolated restore test (docs/BACKUP.md, owner 2026-12-09): its compose project must not be able
// to reach or change the live database, its volumes or the running services, and must never fall
// back to the :main image.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const FILE = "docker-compose.restore-test.yml";
const text = readFileSync(FILE, "utf8");
const hasCompose = (() => {
  try { execFileSync("docker", ["compose", "version"], { stdio: "ignore" }); return true; } catch { return false; }
})();
type Svc = { image: string; environment?: Record<string, string>; volumes?: { type: string; source?: string; target: string }[]; ports?: unknown[]; networks?: Record<string, unknown>; network_mode?: string; tmpfs?: string[] };
function config(env: Record<string, string>) {
  // No -p: the file itself must fix the project name (SEC-FIN-04).
  const r = spawnSync("docker", ["compose", "-f", FILE, "config", "--format", "json"], {
    env: { PATH: process.env.PATH ?? "", ...env }, encoding: "utf8",
  });
  return { status: r.status, err: r.stderr, cfg: r.status === 0 ? JSON.parse(r.stdout) as { services: Record<string, Svc>; volumes?: Record<string, { external?: boolean; name?: string }>; networks?: Record<string, { external?: boolean; name?: string }> } : undefined };
}
const env = { BACKUP_S3_URL: "https://k:s@s3.example.invalid/b", BACKUP_KEY: "x", IMAGE_TAG: "5fb43563c3e55c63e980fec052be19e270c206ca" };

describe("isolated restore-test compose", () => {
  it("never falls back to :main and names no live host", () => {
    expect(text).not.toMatch(/IMAGE_TAG:-/);
    expect(text).not.toMatch(/dailybot:main\b/);
    expect(text).not.toMatch(/@db[:/]/);
    expect(text).not.toMatch(/^\s*DATABASE_URL:/m);
    expect(text).not.toMatch(/external:\s*true/);
    expect(text).not.toMatch(/network_mode/);
    expect(text).toMatch(/^name: dailybot-restore-test$/m); // never the live "dailybot" project, whatever the folder
  });

  it.skipIf(!hasCompose)("refuses to start without IMAGE_TAG, BACKUP_S3_URL or BACKUP_KEY", () => {
    for (const k of ["IMAGE_TAG", "BACKUP_S3_URL", "BACKUP_KEY"] as const) {
      const e: Record<string, string> = { ...env }; delete e[k];
      const r = config(e);
      expect(r.status, k).not.toBe(0);
      expect(r.err).toMatch(new RegExp(k));
    }
  });

  it.skipIf(!hasCompose)("only its own throw-away database, network and volume; nothing published", () => {
    const { cfg, status } = config(env);
    expect(status).toBe(0);
    expect(Object.keys(cfg!.services).sort()).toEqual(["restore", "restoredb"]);
    const { restore, restoredb } = cfg!.services;
    expect(restore!.environment!.RESTORE_DATABASE_URL).toMatch(/@restoredb:5432\//);
    expect(restore!.environment!.DATABASE_URL).toBeUndefined();
    expect(restoredb!.tmpfs).toContain("/var/lib/postgresql/data"); // data in RAM, gone afterwards
    for (const s of [restore!, restoredb!]) {
      expect(s.ports ?? []).toEqual([]);
      expect(s.network_mode).toBeUndefined();
      for (const v of s.volumes ?? []) expect(v.type === "volume" && !String(v.source).startsWith("dailybot_")).toBe(true);
    }
    for (const v of Object.values(cfg!.volumes ?? {})) { expect(v.external).toBeFalsy(); expect(v.name).toBe("dailybot-restore-test_work"); }
    for (const n of Object.values(cfg!.networks ?? {})) { expect(n.external).toBeFalsy(); expect(n.name).toBe("dailybot-restore-test_default"); }
  });
});
