// Heartbeat ("dead man's switch") for the daily backup: after each run the service pings an external
// monitor (healthchecks.io-style URL in BACKUP_PING_URL). The monitor alerts the owner when a success
// ping is missing for longer than its period + grace, or when a /fail ping arrives. Outbound only:
// nothing on the VPS is opened, and no agent needs access. The URL is a secret (it lets anyone ping
// the check): it is never logged. A ping can never fail or delay a backup beyond its timeout.

export type Heartbeat = { url: URL } | null;
type Log = (level: string, msg: string, data?: object) => void;

/** Empty -> null (heartbeat off). Only https URLs without credentials are accepted. */
export function parsePingUrl(raw: string | undefined): Heartbeat | "invalid" {
  const s = (raw ?? "").trim();
  if (!s) return null;
  try {
    const url = new URL(s);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return "invalid";
    return { url };
  } catch {
    return "invalid";
  }
}

export async function ping(hb: Heartbeat, kind: "success" | "fail", log: Log, fetchImpl: typeof fetch = fetch, timeoutMs = 10_000): Promise<boolean> {
  if (!hb) return false;
  const target = kind === "fail" ? new URL(`${hb.url.href.replace(/\/+$/, "")}/fail`) : hb.url;
  try {
    // redirect: "error" so a redirecting monitor cannot carry the secret URL to another host.
    const r = await fetchImpl(target, { method: "POST", redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
    await r.body?.cancel().catch(() => {});
    if (!r.ok) { log("warn", "BACKUP PING FAILED", { kind, status: r.status }); return false; }
    return true;
  } catch (e) {
    log("warn", "BACKUP PING FAILED", { kind, error: (e as Error).name }); // name only: messages can echo the URL
    return false;
  }
}
