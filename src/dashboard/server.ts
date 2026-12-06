// Operations dashboard: one read-only page over all engine databases. No login (owner decision
// 2026-12-06: the page is open to anyone who has the URL); no write endpoints (the kill switch
// stays on the per-engine API, which keeps its token).
import Fastify from "fastify";
import { engineSnapshot, type EngineSource } from "./data.js";
import { DASHBOARD_HTML } from "./page.js";

export interface DashboardOptions {
  engines: EngineSource[];
  prices: (now: number) => Promise<Record<string, number>>;
  now?: () => number;
}

export function buildDashboard(opts: DashboardOptions) {
  const now = opts.now ?? Date.now;
  const app = Fastify({ logger: false, trustProxy: (_addr: string, hop: number) => hop < 1 });

  app.addHook("onSend", async (_req, reply) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Robots-Tag", "noindex, nofollow");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Referrer-Policy", "no-referrer");
    reply.header("Cache-Control", "no-store");
    reply.header("Content-Security-Policy", "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
  });

  app.get("/health", async () => ({ ok: true }));
  app.get("/", async (_req, reply) => reply.type("text/html; charset=utf-8").send(DASHBOARD_HTML));

  app.get("/api/overview", async () => {
    const t = now();
    const [prices, ...engines] = await Promise.all([
      opts.prices(t),
      ...opts.engines.map((e) => engineSnapshot(e, t).catch((err) => {
        // Details (host names, roles) stay in the server log; the client gets a generic message.
        console.error(JSON.stringify({ level: "error", msg: "dashboard snapshot failed", engine: e.key, error: err instanceof Error ? err.message : String(err) }));
        return { key: e.key, label: e.label, error: "veri alınamadı (sunucu loguna bakın)" };
      })),
    ]);
    return { generatedAt: t, prices, engines };
  });

  return app;
}
