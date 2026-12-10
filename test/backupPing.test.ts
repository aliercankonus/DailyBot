// Backup heartbeat (src/backup/ping.ts): success pings the URL, failure pings URL/fail, a ping problem
// never throws, the URL (a secret) never reaches the log, and only plain https URLs are accepted.
import { describe, expect, it } from "vitest";
import { parsePingUrl, ping } from "../src/backup/ping.js";

const URL_S = "https://hc-ping.com/0f3c1a2b-SECRETUUID-4d5e";

function rec(status = 200, fail?: Error) {
  const calls: { url: string; method?: string; hasSignal: boolean; redirect?: string }[] = [];
  const logs: string[] = [];
  const fetchImpl = (async (u: URL | string, init?: RequestInit) => {
    calls.push({ url: String(u), method: init?.method, hasSignal: !!init?.signal, redirect: init?.redirect });
    if (fail) throw fail;
    return new Response("", { status });
  }) as typeof fetch;
  const log = (level: string, msg: string, data: object = {}) => logs.push(JSON.stringify({ level, msg, ...data }));
  return { calls, logs, fetchImpl, log };
}

describe("parsePingUrl", () => {
  it("empty or missing turns the heartbeat off", () => {
    expect(parsePingUrl(undefined)).toBeNull();
    expect(parsePingUrl("")).toBeNull();
    expect(parsePingUrl("   ")).toBeNull();
  });
  it("accepts a plain https URL (trimmed)", () => {
    const hb = parsePingUrl(` ${URL_S} `);
    expect(hb && hb !== "invalid" && hb.url.href).toBe(URL_S);
  });
  it.each(["http://hc-ping.com/x", "ftp://x/y", "not a url", "https://u:p@hc-ping.com/x", "https://hc-ping.com/x?y=1", "https://hc-ping.com/x#f", "hc-ping.com/x"])(
    "refuses %j", (raw) => expect(parsePingUrl(raw)).toBe("invalid"));
});

describe("ping", () => {
  const hb = parsePingUrl(URL_S) as { url: URL };

  it("success pings the URL itself with a timeout signal", async () => {
    const r = rec();
    expect(await ping(hb, "success", r.log, r.fetchImpl)).toBe(true);
    expect(r.calls).toEqual([{ url: URL_S, method: "POST", hasSignal: true, redirect: "error" }]);
    expect(r.logs).toEqual([]);
  });

  it("failure pings URL/fail (also with a trailing slash on the URL)", async () => {
    let r = rec();
    await ping(hb, "fail", r.log, r.fetchImpl);
    expect(r.calls[0].url).toBe(`${URL_S}/fail`);
    r = rec();
    await ping(parsePingUrl(`${URL_S}/`) as { url: URL }, "fail", r.log, r.fetchImpl);
    expect(r.calls[0].url).toBe(`${URL_S}/fail`);
  });

  it("no heartbeat configured: no request", async () => {
    const r = rec();
    expect(await ping(null, "success", r.log, r.fetchImpl)).toBe(false);
    expect(r.calls).toEqual([]);
  });

  it("a network error or non-2xx never throws and never logs the URL", async () => {
    const err = new TypeError(`fetch failed for ${URL_S}`);
    let r = rec(200, err);
    expect(await ping(hb, "success", r.log, r.fetchImpl)).toBe(false);
    expect(r.logs.join()).toContain("BACKUP PING FAILED");
    expect(r.logs.join()).not.toContain("SECRETUUID");
    r = rec(500);
    expect(await ping(hb, "fail", r.log, r.fetchImpl)).toBe(false);
    expect(r.logs.join()).toContain('"status":500');
    expect(r.logs.join()).not.toContain("SECRETUUID");
  });

  it("a hanging monitor is cut off by the timeout", async () => {
    const r = rec();
    const hang = ((_u: URL, init?: RequestInit) => new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("t", "TimeoutError"))))) as typeof fetch;
    const t0 = Date.now();
    expect(await ping(hb, "success", r.log, hang, 50)).toBe(false);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(r.logs.join()).toContain("TimeoutError");
  });
});

describe("backup CLI wiring", () => {
  it("pings success after a recorded success and fail after a failure or a bad configuration", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/cli/backup.ts", "utf8");
    expect(src.match(/await ping\(hb, "success", log\);/g)).toHaveLength(1);
    expect(src.match(/await ping\(hb, "fail", log\);/g)).toHaveLength(2);
    expect(src).toMatch(/markSuccess\(MARK, m\);[\s\S]*BACKUP OK[\s\S]*await ping\(hb, "success"/); // only after the mark is written
    expect(src).not.toMatch(/log\([^)]*BACKUP_PING_URL[^)]*process\.env/); // the URL is never logged
  });
});
