// Review D1 (owner 2026-12-08): the VPS compose must never fall back to the :main image tag that CI
// pushes on every merge. Without IMAGE_TAG or GC_IMAGE_TAG, compose refuses to start.
// D-1/D-2 (owner 2026-12-09): GC can be updated alone; the backup job is not started yet.
// D-1 step 2 (owner 2026-12-13): TS (engine-gls, api-gls) has its own TS_IMAGE_TAG, so TS can be deployed before A.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const FILE = "docker-compose.vps.yml";
const text = readFileSync(FILE, "utf8");
const IMAGE = "ghcr.io/aliercankonus/dailybot:";

const hasCompose = (() => {
  try { execFileSync("docker", ["compose", "version"], { stdio: "ignore" }); return true; } catch { return false; }
})();

/** `docker compose config` as JSON with only the given variables (no .env, no host environment). */
function config(env: Record<string, string>, extra: string[] = []) {
  const r = spawnSync("docker", ["compose", "-p", "dailybot", "-f", FILE, ...extra, "config", "--format", "json"], {
    env: { PATH: process.env.PATH ?? "", ...env }, encoding: "utf8",
  });
  const services = r.status === 0 ? (JSON.parse(r.stdout).services as Record<string, { image: string; environment?: Record<string, string> }>) : {};
  return { status: r.status, err: r.stderr, out: r.stdout, services };
}
const secrets = { POSTGRES_PASSWORD: "x", API_TOKEN: "y" };
const A_SHA = "57591ebd940b0f2bd24e06b3abda80963b2af68b";
const GC_SHA = "5fb43563c3e55c63e980fec052be19e270c206ca";
const TS_SHA = "33983642d5e1f2558e1ef5747d92185df38449fe";
const both = { ...secrets, IMAGE_TAG: A_SHA, GC_IMAGE_TAG: GC_SHA, TS_IMAGE_TAG: TS_SHA };
// D-1 (owner 2026-12-09): only GC (engine-st, api-st, migrate), the dashboard (login) and the
// backup job (profile, not started) run GC_IMAGE_TAG; A, TS and the rest stay on IMAGE_TAG.
const GC_SERVICES = ["api-st", "dashboard", "engine-st", "migrate"];
const TS_SERVICES = ["api-gls", "engine-gls"];
const OTHER_SERVICES = ["api", "engine", "liquidations", "repair", "report"]; // IMAGE_TAG: A and the rest

describe("VPS compose image tags (review D1, owner D-1/D-2)", () => {
  it("every app image is the dailybot image with a REQUIRED IMAGE_TAG or GC_IMAGE_TAG, never a default", () => {
    const refs = text.match(/image:[^\n]+/g)!.map((l) => l.replace(/image:\s*/, "").trim());
    const app = refs.filter((r) => r.startsWith(IMAGE));
    expect(app.length).toBe(3); // node (IMAGE_TAG), node-gc (GC_IMAGE_TAG), node-ts (TS_IMAGE_TAG)
    for (const r of app) expect(r).toMatch(/^ghcr\.io\/aliercankonus\/dailybot:\$\{(GC_|TS_)?IMAGE_TAG:\?[^}]+\}$/);
    expect(app.map((r) => r.match(/\{(\w+):/)![1]).sort()).toEqual(["GC_IMAGE_TAG", "IMAGE_TAG", "TS_IMAGE_TAG"]);
    expect(text).not.toMatch(/IMAGE_TAG:-/);
    expect(text).not.toMatch(/dailybot:main\b/);
  });

  for (const [name, env] of [
    ["IMAGE_TAG is unset", { ...secrets, GC_IMAGE_TAG: GC_SHA, TS_IMAGE_TAG: TS_SHA }],
    ["IMAGE_TAG is empty", { ...secrets, IMAGE_TAG: "", GC_IMAGE_TAG: GC_SHA, TS_IMAGE_TAG: TS_SHA }],
    ["GC_IMAGE_TAG is unset", { ...secrets, IMAGE_TAG: A_SHA, TS_IMAGE_TAG: TS_SHA }],
    ["GC_IMAGE_TAG is empty", { ...secrets, IMAGE_TAG: A_SHA, GC_IMAGE_TAG: "", TS_IMAGE_TAG: TS_SHA }],
    ["TS_IMAGE_TAG is unset", { ...secrets, IMAGE_TAG: A_SHA, GC_IMAGE_TAG: GC_SHA }],
    ["TS_IMAGE_TAG is empty", { ...secrets, IMAGE_TAG: A_SHA, GC_IMAGE_TAG: GC_SHA, TS_IMAGE_TAG: "" }],
  ] as const) {
    it.skipIf(!hasCompose)(`compose refuses to start when ${name}`, () => {
      const r = config(env);
      expect(r.status).not.toBe(0);
      expect(r.err).toMatch(name.startsWith("GC") ? /GC_IMAGE_TAG/ : name.startsWith("TS") ? /TS_IMAGE_TAG/ : /IMAGE_TAG/);
      expect(r.out).not.toMatch(/dailybot:main/);
    });
  }

  it.skipIf(!hasCompose)("GC services and the dashboard run GC_IMAGE_TAG; TS runs TS_IMAGE_TAG; A and the rest keep IMAGE_TAG", () => {
    const r = config(both);
    expect(r.status).toBe(0);
    const img = Object.fromEntries(Object.entries(r.services).map(([k, v]) => [k, v.image]));
    for (const s of GC_SERVICES) expect(img[s], s).toBe(`${IMAGE}${GC_SHA}`);
    for (const s of TS_SERVICES) expect(img[s], s).toBe(`${IMAGE}${TS_SHA}`);
    for (const s of OTHER_SERVICES) expect(img[s], s).toBe(`${IMAGE}${A_SHA}`);
    expect(Object.keys(img).sort()).toEqual([...GC_SERVICES, ...TS_SERVICES, ...OTHER_SERVICES, "db", "release"].sort());
    expect(img.db).toBe("postgres:16-alpine");
    expect(img.release).toBe("postgres:16-alpine");
  });

  it.skipIf(!hasCompose)("TS moves alone: with IMAGE_TAG and TS_IMAGE_TAG apart only engine-gls and api-gls follow TS_IMAGE_TAG", () => {
    const r = config({ ...both, TS_IMAGE_TAG: GC_SHA });
    expect(r.status).toBe(0);
    for (const s of TS_SERVICES) expect(r.services[s]!.image, s).toBe(`${IMAGE}${GC_SHA}`);
    for (const s of OTHER_SERVICES) expect(r.services[s]!.image, s).toBe(`${IMAGE}${A_SHA}`);
  });

  it.skipIf(!hasCompose)("the backup job is not started by default (profile backup), and runs GC_IMAGE_TAG when enabled", () => {
    expect(config(both).services.backup).toBeUndefined();
    const r = config(both, ["--profile", "backup"]);
    expect(r.status).toBe(0);
    expect(r.services.backup!.image).toBe(`${IMAGE}${GC_SHA}`);
  });

  it.skipIf(!hasCompose)("the dashboard gets the login variables (login restored, owner 2026-12-09)", () => {
    const env = config({ ...both, DASHBOARD_PASSWORD: "p".repeat(20) }).services.dashboard!.environment!;
    expect(env.DASHBOARD_PASSWORD).toBe("p".repeat(20));
    expect(env.DASHBOARD_USER).toBe("admin");
  });

  it.skipIf(!hasCompose)("the dashboard is healthy only when / refuses an anonymous request (SEC-DASH-01)", () => {
    const hc = (config(both).services.dashboard as unknown as { healthcheck: { test: string[] } }).healthcheck.test.join(" ");
    expect(hc).toContain("http://127.0.0.1:8080/'");
    expect(hc).toContain("r.status===401");
  });
});
