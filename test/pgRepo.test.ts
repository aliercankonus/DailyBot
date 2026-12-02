// Runs only when TEST_DATABASE_URL points at a disposable Postgres database.
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLOSED_EFFECTIVE_SQL, CORRECTIONS_SQL } from "../src/db/corrections.js";
import { PgRepo } from "../src/db/pgRepo.js";
import type { PositionRow } from "../src/db/repo.js";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("PgRepo (postgres)", () => {
  let pool: pg.Pool;
  let repo: PgRepo;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    await pool.query("DROP TABLE IF EXISTS positions, signals, events, equity, bot_state, pnl_corrections");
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

  it("PnL corrections: stored once per position and calc version; statistics read the corrected number, the booked row stays", async () => {
    const row = { id: "pc1", symbol: "C", side: "SHORT" as const, status: "CLOSED" as const, quantity: 1, entryPrice: 100, entryTime: 1,
      entryCandleOpenTime: 0, initialStop: 110, stop: 110, stopOrderId: null, leverage: 2, riskAmount: 10, exitPrice: 90, exitTime: 2,
      exitReason: "X", realizedPnl: 10, fees: null, strategy: "t", plannedRisk: null, entryQuantity: null };
    await repo.insertPosition(row);
    const c = { positionId: "pc1", calcVersion: "pnl-fills-v2", oldPnl: 10, newPnl: 9.2, delta: -0.8, oldFees: null, newFees: 0.8,
      evidence: { fills: [{ tradeId: "1", orderId: "9" }] }, approvedBy: "owner", createdAt: 5 };
    expect(await repo.recordPnlCorrection(c)).toBe(true);
    expect(await repo.recordPnlCorrection({ ...c, newPnl: 1, createdAt: 6 })).toBe(false); // idempotent
    const list = await repo.listPnlCorrections();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ newPnl: 9.2, delta: -0.8, evidence: { fills: [{ tradeId: "1", orderId: "9" }] } });
    const eff = (await pool.query(`${CLOSED_EFFECTIVE_SQL} AND p.id = 'pc1'`)).rows[0];
    expect(Number(eff.effective_pnl)).toBe(9.2);
    expect(Number(eff.effective_fees)).toBe(0.8);
    expect(Number(eff.original_pnl)).toBe(10);
    expect(eff.pnl_corrected).toBe(true);
    expect((await repo.listClosed(10)).find((p) => p.id === "pc1")!.realizedPnl).toBe(10); // booked row kept
    const audit = (await pool.query(CORRECTIONS_SQL)).rows;
    expect(audit[0]).toMatchObject({ position_id: "pc1", symbol: "C", calc_version: "pnl-fills-v2" });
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
