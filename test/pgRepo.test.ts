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
    await pool.query("DROP TABLE IF EXISTS positions, signals, events, equity, bot_state, pnl_corrections, candle_confirmations");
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

  it("candle confirmations: one row per candle, upserted (final-candle audit)", async () => {
    const base = {
      engine: "t", symbol: "BTCUSDT", interval: "1h", candleOpenTime: 1_796_000_000_000, status: "UNCONFIRMED" as const, method: "REST_STABILITY_30_15",
      firstObservedAt: 1_796_003_600_400, confirmedAt: null, confirmDelayMs: null, firstPayload: [1, 2, 3, 4, 5, 6, 7, 8, 9], firstPayloadHash: "a",
      lastPayload: [1, 2, 3, 4, 5, 6, 7, 8, 9], lastPayloadHash: "a", reads: 3, changes: 1, updatedAt: 1,
    };
    await repo.recordCandleConfirmation(base);
    await repo.recordCandleConfirmation({ ...base, status: "CONFIRMED", confirmedAt: 1_796_003_660_000, confirmDelayMs: 60_000, lastPayload: [1, 2, 3, 4, 5.5, 6, 7, 8, 9], lastPayloadHash: "b", reads: 4, updatedAt: 2 });
    const r = await pool.query("SELECT * FROM candle_confirmations");
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].status).toBe("CONFIRMED");
    expect(Number(r.rows[0].confirm_delay_ms)).toBe(60_000);
    expect(r.rows[0].last_payload).toEqual([1, 2, 3, 4, 5.5, 6, 7, 8, 9]);
    expect(r.rows[0].reads).toBe(4);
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

  it("a correction is tied to its booked row and its own record: a later change of either makes it stale (owner 2026-12-02 C)", async () => {
    const base = { symbol: "D", side: "LONG" as const, status: "CLOSED" as const, quantity: 1, entryPrice: 100, entryTime: 1,
      entryCandleOpenTime: 0, initialStop: 90, stop: 90, stopOrderId: null, leverage: 2, riskAmount: 10, exitPrice: 110, exitTime: 2,
      exitReason: "X", realizedPnl: 10, fees: 0.5, strategy: "t", plannedRisk: null, entryQuantity: 1 };
    const corr = (id: string) => ({ positionId: id, calcVersion: "v", oldPnl: 10, newPnl: 9.25, delta: -0.75, oldFees: 0.5, newFees: 0.75,
      evidence: { fills: [{ tradeId: "7", price: 110.1 }], funding: -0.000123456789 }, approvedBy: "owner", createdAt: 5 });
    const eff = async (id: string) => (await pool.query(`${CLOSED_EFFECTIVE_SQL} AND p.id = $1`, [id])).rows[0];
    const valid = async (id: string) => (await repo.listPnlCorrections()).find((c) => c.positionId === id)!.valid;

    // Booked row changed between the engine's read and the write: nothing written.
    await repo.insertPosition({ ...base, id: "h0", realizedPnl: 11 });
    expect(await repo.recordPnlCorrection(corr("h0"))).toBe(false);

    await repo.insertPosition({ ...base, id: "h1" });
    expect(await repo.recordPnlCorrection(corr("h1"))).toBe(true);
    expect(await valid("h1")).toBe(true);
    expect(Number((await eff("h1")).effective_pnl)).toBe(9.25);
    // The source row changes later (any accounting field): stale, the booked number is used again.
    await repo.updatePosition("h1", { exitPrice: 111 });
    expect(await valid("h1")).toBe(false);
    let e = await eff("h1");
    expect([Number(e.effective_pnl), Number(e.effective_fees), e.pnl_corrected, e.correction_stale]).toEqual([10, 0.5, false, true]);
    expect((await pool.query(CORRECTIONS_SQL)).rows.find((r) => r.position_id === "h1").valid).toBe(false);
    await repo.updatePosition("h1", { exitPrice: 110 }); // back exactly as it was: valid again
    expect(await valid("h1")).toBe(true);

    // The record itself is edited (number or evidence): stale.
    await pool.query("UPDATE pnl_corrections SET new_pnl = 99 WHERE position_id = 'h1'");
    expect(await valid("h1")).toBe(false);
    e = await eff("h1");
    expect([Number(e.effective_pnl), e.correction_stale]).toEqual([10, true]);
    await pool.query("UPDATE pnl_corrections SET new_pnl = 9.25 WHERE position_id = 'h1'");
    expect(await valid("h1")).toBe(true);
    await pool.query(`UPDATE pnl_corrections SET evidence = jsonb_set(evidence, '{fills,0,price}', '110.2') WHERE position_id = 'h1'`);
    expect(await valid("h1")).toBe(false);
  });

  it("any single accounting field of the booked row changed later makes the correction stale (field by field)", async () => {
    const base = { symbol: "F", side: "LONG" as const, status: "CLOSED" as const, quantity: 1, entryPrice: 100, entryTime: 1,
      entryCandleOpenTime: 0, initialStop: 90, stop: 90, stopOrderId: null, leverage: 2, riskAmount: 10, exitPrice: 110, exitTime: 2,
      exitReason: "X", realizedPnl: 10, fees: 0.5, strategy: "t", plannedRisk: null, entryQuantity: 1 };
    const changes: Partial<PositionRow>[] = [
      { symbol: "G" }, { side: "SHORT" }, { quantity: 1.0000001 }, { entryQuantity: 2 }, { entryPrice: 100.01 }, { entryTime: 3 },
      { exitPrice: 110.5 }, { exitTime: 4 }, { exitReason: "Y" }, { realizedPnl: 10.0001 }, { fees: 0.6 }, { strategy: "u" },
    ];
    for (const [i, ch] of changes.entries()) {
      const id = `ff${i}`;
      await repo.insertPosition({ ...base, id });
      expect(await repo.recordPnlCorrection({ positionId: id, calcVersion: "v", oldPnl: 10, newPnl: 9, delta: -1, oldFees: 0.5, newFees: 1, evidence: {}, approvedBy: "o", createdAt: 1 })).toBe(true);
      await repo.updatePosition(id, ch);
      const c = (await repo.listPnlCorrections()).find((x) => x.positionId === id)!;
      expect([Object.keys(ch)[0], c.valid]).toEqual([Object.keys(ch)[0], false]);
      const e = (await pool.query(`${CLOSED_EFFECTIVE_SQL} AND p.id = $1`, [id])).rows[0];
      expect([e.correction_stale, e.pnl_corrected]).toEqual([true, false]);
    }
  });

  it("two startups writing the same correction at the same moment store exactly one row", async () => {
    const pools = [new pg.Pool({ connectionString: url }), new pg.Pool({ connectionString: url }), new pg.Pool({ connectionString: url })];
    try {
      await repo.insertPosition({ id: "cc1", symbol: "H", side: "LONG", status: "CLOSED", quantity: 1, entryPrice: 100, entryTime: 1, entryCandleOpenTime: 0,
        initialStop: 90, stop: 90, stopOrderId: null, leverage: 2, riskAmount: 10, exitPrice: 110, exitTime: 2, exitReason: "X", realizedPnl: 10, fees: null,
        strategy: "t", plannedRisk: null, entryQuantity: 1 });
      const c = { positionId: "cc1", calcVersion: "v", oldPnl: 10, newPnl: 9, delta: -1, oldFees: null, newFees: 1, evidence: { n: 1 }, approvedBy: "o", createdAt: 1 };
      const res = await Promise.all(pools.map((p) => new PgRepo(p).recordPnlCorrection(c)));
      expect(res.filter(Boolean)).toHaveLength(1);
      expect((await pool.query("SELECT count(*)::int AS n FROM pnl_corrections WHERE position_id = 'cc1'")).rows[0].n).toBe(1);
    } finally {
      await Promise.all(pools.map((p) => p.end()));
    }
  });

  it("backfills the hashes of the two approved corrections written before them, nothing else", async () => {
    const { BACKFILL_HASHES_SQL } = await import("../src/db/corrections.js");
    const { APPROVED_PNL_CORRECTIONS } = await import("../src/engine/pnlCorrections.js");
    const sql = await readFile(new URL("../src/db/schema.sql", import.meta.url), "utf8");
    expect(sql).toContain(BACKFILL_HASHES_SQL(Date.UTC(2026, 11, 3), APPROVED_PNL_CORRECTIONS).trim() + ";"); // schema.sql = generated statement
    const [A, B] = APPROVED_PNL_CORRECTIONS.map((a) => a.positionId) as [string, string];
    const base = { symbol: "E", side: "LONG" as const, status: "CLOSED" as const, quantity: 1, entryPrice: 100, entryTime: 1,
      entryCandleOpenTime: 0, initialStop: 90, stop: 90, stopOrderId: null, leverage: 2, riskAmount: 10, exitPrice: 110, exitTime: 2,
      exitReason: "X", realizedPnl: 10, fees: null, strategy: "t", plannedRisk: null, entryQuantity: null };
    await repo.insertPosition({ ...base, id: A });
    await repo.insertPosition({ ...base, id: B, realizedPnl: 12 }); // booked row no longer the corrected original
    await repo.insertPosition({ ...base, id: "not-approved" });
    const legacy = (id: string, net: number, createdAt = Date.UTC(2026, 11, 2, 22, 32), evNet = net) => pool.query(
      `INSERT INTO pnl_corrections (position_id,calc_version,old_pnl,new_pnl,delta,old_fees,new_fees,evidence,approved_by,created_at)
       VALUES ($1,'legacy',10,$2,0,NULL,1,$3,'owner',$4)`, [id, net, JSON.stringify({ net: evNet }), createdAt]);
    const exp = (id: string) => APPROVED_PNL_CORRECTIONS.find((a) => a.positionId === id)!.expectedNet;
    await legacy(A, exp(A));
    await legacy(B, exp(B));
    await legacy("not-approved", 9);
    const valid = async () => Object.fromEntries((await repo.listPnlCorrections()).filter((c) => c.calcVersion === "legacy").map((c) => [c.positionId, c.valid]));
    expect(await valid()).toEqual({ [A]: false, [B]: false, "not-approved": false });
    await pool.query(sql); // migration (idempotent)
    await pool.query(sql);
    expect(await valid()).toEqual({ [A]: true, [B]: false, "not-approved": false });
    // A record edited before the migration (number differs from the approval) is never blessed.
    await pool.query("DELETE FROM pnl_corrections WHERE calc_version = 'legacy'");
    await legacy(A, exp(A) + 1);
    await pool.query(sql);
    expect(await valid()).toEqual({ [A]: false });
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
