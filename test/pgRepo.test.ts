// Runs only when TEST_DATABASE_URL points at a disposable Postgres database.
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PgRepo } from "../src/db/pgRepo.js";
import type { PositionRow } from "../src/db/repo.js";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("PgRepo (postgres)", () => {
  let pool: pg.Pool;
  let repo: PgRepo;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    await pool.query("DROP TABLE IF EXISTS positions, signals, events, equity, bot_state");
    const sql = await readFile(new URL("../src/db/schema.sql", import.meta.url), "utf8");
    await pool.query(sql);
    await pool.query(sql); // idempotent
    repo = new PgRepo(pool);
  });
  afterAll(async () => pool?.end());

  const row = (id: string): PositionRow => ({
    id, symbol: "BTCUSDT", side: "LONG", status: "OPEN", quantity: 0.01, entryPrice: 50000,
    entryTime: 1_700_000_000_000, entryCandleOpenTime: 1_699_990_000_000, initialStop: 49000, stop: 49000,
    stopOrderId: null, leverage: 2, riskAmount: 10, exitPrice: null, exitTime: null, exitReason: null,
    realizedPnl: null, fees: null, strategy: "t", plannedRisk: null, entryQuantity: null,
  });

  it("round-trips a position with numeric BIGINTs", async () => {
    await repo.insertPosition(row("a"));
    const p = await repo.getOpenPosition("BTCUSDT");
    expect(p).toEqual(row("a"));
    expect(typeof p!.entryTime).toBe("number");
  });

  it("enforces one open position per symbol", async () => {
    await expect(repo.insertPosition(row("b"))).rejects.toThrow();
  });

  it("updates and lists closed positions", async () => {
    await repo.updatePosition("a", { status: "CLOSED", exitTime: 1_700_000_100_000, exitPrice: 51000, realizedPnl: 10 });
    expect(await repo.getOpenPosition("BTCUSDT")).toBeNull();
    const closed = await repo.listClosedSince(0);
    expect(closed[0]!.exitPrice).toBe(51000);
    await repo.insertPosition({ ...row("c"), status: "CLOSED", exitTime: 1_700_000_200_000 });
    const latest = await repo.listClosed(1);
    expect(latest.map((p) => p.id)).toEqual(["c"]);
    expect(latest[0]!.exitTime).toBe(1_700_000_200_000);
    expect((await repo.listClosed(10)).map((p) => p.id)).toEqual(["c", "a"]);
  });

  it("stores state, signals, events and equity", async () => {
    await repo.setState("k", { on: true, n: 1 });
    expect(await repo.getState("k")).toEqual({ on: true, n: 1 });
    await repo.recordSignal({ symbol: "X", candleOpenTime: 1, side: "SHORT", accepted: false, gate: "NO_SIGNAL", detail: "d", createdAt: 2 });
    await repo.recordEvent({ level: "info", kind: "K", symbol: null, message: "m", data: { a: 1 }, createdAt: 3 });
    await repo.recordEquity(900_000, 1000);
    await repo.recordEquity(900_000, 1001);
    const eq = await pool.query("SELECT equity FROM equity");
    expect(eq.rows).toEqual([{ equity: 1001 }]);
  });

  it("casState writes only at the expected version (absent row = 0, legacy row without version = 0)", async () => {
    expect(await repo.casState("v", 1, { version: 2 })).toBe(false); // no row: only expected 0 may create it
    expect(await repo.getState("v")).toBeNull();
    expect(await repo.casState("v", 0, { version: 1, a: 1 })).toBe(true);
    expect(await repo.casState("v", 0, { version: 1, a: 2 })).toBe(false); // stale writer
    expect(await repo.casState("v", 1, { version: 2, a: 3 })).toBe(true);
    expect(await repo.getState("v")).toEqual({ version: 2, a: 3 });
    await repo.setState("legacy", { a: 1 });
    expect(await repo.casState("legacy", 1, { version: 2 })).toBe(false);
    expect(await repo.casState("legacy", 0, { version: 1, a: 9 })).toBe(true);
    expect(await repo.getState("legacy")).toEqual({ version: 1, a: 9 });
  });

  it("keeps one IN_POSITION row per symbol and candle; other gates may repeat", async () => {
    const sig = (gate: string, t: number) => ({ symbol: "Y", candleOpenTime: 7, side: null, accepted: false, gate, detail: "d", createdAt: t });
    await repo.recordSignal(sig("IN_POSITION", 1));
    await repo.recordSignal(sig("IN_POSITION", 2)); // retried tick: no-op, no error
    await repo.recordSignal(sig("NO_SIGNAL", 3));
    await repo.recordSignal(sig("NO_SIGNAL", 4));
    const r = await pool.query("SELECT gate, count(*)::int AS n FROM signals WHERE symbol = 'Y' GROUP BY gate ORDER BY gate");
    expect(r.rows).toEqual([{ gate: "IN_POSITION", n: 1 }, { gate: "NO_SIGNAL", n: 2 }]);
  });
});
