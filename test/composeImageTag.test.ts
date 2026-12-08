// Review D1 (owner 2026-12-08): the VPS compose must never fall back to the :main image tag that CI
// pushes on every merge. Without IMAGE_TAG, compose refuses to start; with it, every app service uses it.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const FILE = "docker-compose.vps.yml";
const text = readFileSync(FILE, "utf8");
const IMAGE = "ghcr.io/aliercankonus/dailybot:";

const hasCompose = (() => {
  try { execFileSync("docker", ["compose", "version"], { stdio: "ignore" }); return true; } catch { return false; }
})();

/** `docker compose config --images` with only the given variables (no .env, no host environment). */
function images(env: Record<string, string>) {
  const r = spawnSync("docker", ["compose", "-p", "dailybot", "-f", FILE, "config", "--images"], {
    env: { PATH: process.env.PATH ?? "", ...env }, encoding: "utf8",
  });
  return { status: r.status, out: r.stdout, err: r.stderr };
}
const secrets = { POSTGRES_PASSWORD: "x", API_TOKEN: "y" };

describe("VPS compose image tag (review D1)", () => {
  it("every app image is the dailybot image with a REQUIRED IMAGE_TAG, never a default", () => {
    const refs = text.match(/image:[^\n]+/g)!.map((l) => l.replace(/image:\s*/, "").trim());
    const app = refs.filter((r) => r.startsWith(IMAGE));
    expect(app.length).toBeGreaterThan(0);
    for (const r of app) expect(r).toMatch(/^ghcr\.io\/aliercankonus\/dailybot:\$\{IMAGE_TAG:\?[^}]+\}$/);
    expect(text).not.toMatch(/IMAGE_TAG:-/);
    expect(text).not.toMatch(/dailybot:main\b/);
  });

  it.skipIf(!hasCompose)("compose refuses to start when IMAGE_TAG is unset", () => {
    const r = images(secrets);
    expect(r.status).not.toBe(0);
    expect(r.err).toMatch(/IMAGE_TAG/);
    expect(r.out).not.toMatch(/dailybot:main/);
  });

  it.skipIf(!hasCompose)("compose refuses to start when IMAGE_TAG is empty", () => {
    const r = images({ ...secrets, IMAGE_TAG: "" });
    expect(r.status).not.toBe(0);
    expect(r.err).toMatch(/IMAGE_TAG/);
  });

  it.skipIf(!hasCompose)("with IMAGE_TAG set, every app service runs exactly that tag (postgres unchanged)", () => {
    const sha = "57591ebd940b0f2bd24e06b3abda80963b2af68b";
    const r = images({ ...secrets, IMAGE_TAG: sha });
    expect(r.status).toBe(0);
    const list = r.out.trim().split("\n");
    const app = list.filter((i) => i.startsWith(IMAGE));
    expect(app.length).toBe(12);
    expect(new Set(app)).toEqual(new Set([`${IMAGE}${sha}`]));
    expect(list.filter((i) => !i.startsWith(IMAGE)).every((i) => i === "postgres:16-alpine")).toBe(true);
  });
});
