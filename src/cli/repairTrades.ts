// One-shot: repair closed positions that were recorded without fill prices, from Binance trade history.
// Env: DATABASE_URL (engine db), BINANCE_API_KEY/SECRET, BINANCE_BASE_URL (default demo for MODE=testnet),
// REPAIR=dry (print only) or REPAIR=apply (write). Anything else: skip. Never places orders (read-only on Binance).
import pg from "pg";
import { BinanceFutures } from "../exchange/binanceFutures.js";
import { PgRepo } from "../db/pgRepo.js";
import { needsRepair, repairFromFills } from "../report/repairTrades.js";
import { entryClientIds, nextPosition, positionIds } from "../engine/pnl.js";
import { clientPrefixFor } from "../engine/engine.js";
import { checkedOrigin, TRADING_ORIGINS } from "../config.js";

const mode = process.env.REPAIR;
if (mode !== "dry" && mode !== "apply") {
  console.log("repair skipped (set REPAIR=dry or REPAIR=apply to run)");
  process.exit(0);
}
const { DATABASE_URL, BINANCE_API_KEY, BINANCE_API_SECRET } = process.env;
if (!DATABASE_URL || !BINANCE_API_KEY || !BINANCE_API_SECRET) {
  console.error("repair: DATABASE_URL, BINANCE_API_KEY and BINANCE_API_SECRET are required");
  process.exit(1);
}
// Same endpoint isolation as the engine: testnet keys only ever go to a demo origin, live keys to production.
const env = process.env.MODE === "live" ? "live" : "testnet";
const baseUrl = process.env.BINANCE_BASE_URL ? checkedOrigin(`BINANCE_BASE_URL (MODE=${env})`, process.env.BINANCE_BASE_URL, TRADING_ORIGINS[env]) : TRADING_ORIGINS[env][0];
const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 1 });
const repo = new PgRepo(pool);
const ex = new BinanceFutures({ apiKey: BINANCE_API_KEY, apiSecret: BINANCE_API_SECRET, baseUrl, stopOrderApi: "auto" }); // read-only; "auto" lets describeStop read algo stops
await ex.syncTime();

const allRows = [...(await repo.listClosed(1000)), ...(await repo.listOpenPositions())];
const rows = allRows.filter(needsRepair);
// Same ids as the engine that wrote the rows: the repair service runs on A's database (BOT_NAME=A, 4h).
const PREFIX = clientPrefixFor(process.env.BOT_NAME ?? "A");
const IV = 4 * 3600_000;
console.log(JSON.stringify({ msg: "repair candidates", mode, count: rows.length }));
for (const p of rows) {
  if (p.stopOrderId) await ex.describeStop(p.symbol, p.stopOrderId).catch(() => null); // ties a triggered algo stop's fill
  const fills = await ex.getFills(p.symbol, p.entryTime - 2 * 60_000);
  const funding = await ex.getFundingFees(p.symbol, p.entryTime - 2 * 60_000);
  const next = nextPosition(p, allRows);
  let entryOrder = null;
  if (!(p.entryQuantity && p.entryQuantity > 0)) for (const cid of entryClientIds(p, PREFIX, IV)) if ((entryOrder = await ex.getOrder(p.symbol, cid)) !== null) break;
  const patch = repairFromFills(p, fills, funding, {
    owner: positionIds(p, PREFIX, IV), entryOrder,
    nextEntryTime: next?.entryTime ?? Infinity, nextOwner: next ? positionIds(next, PREFIX, IV) : undefined,
  });
  const before = { entryPrice: p.entryPrice, exitPrice: p.exitPrice, realizedPnl: p.realizedPnl, fees: p.fees };
  if (!patch) {
    console.log(JSON.stringify({ msg: "repair not possible (the fills do not bring the position back to flat)", id: p.id, symbol: p.symbol, before, fills: fills.length }));
    continue;
  }
  if (mode === "apply") {
    await repo.updatePosition(p.id, patch);
    await repo.recordEvent({ createdAt: Date.now(), level: "info", kind: "POSITION_REPAIRED", symbol: p.symbol, message: `prices rebuilt from exchange fills: ${JSON.stringify(before)} -> ${JSON.stringify(patch)}` });
  }
  console.log(JSON.stringify({ msg: mode === "apply" ? "repaired" : "would repair", id: p.id, symbol: p.symbol, side: p.side, before, after: patch }));
}
await pool.end();
