// Offline check of the branch's strict evidenceChecks against the real A BTC stop close of 2026-12-07
// (position 5ed7b81c, data copied from the 0496ae9 report 2026-12-07 12:31 UTC; see handoff.md).
// The 0496ae9 report showed the stop row as NEW / actualOrderId none and did not record the exit
// fill's algoId, so the algo stop -> actualOrderId link is NOT provable from this data.
import { describe, expect, it } from "vitest";
import { evidenceChecks, type TradeEvidence } from "../src/report/tradeEvidence.js";

const funding: [string, number, number][] = [
  ["1809012594948260400", Date.parse("2026-12-03T16:00:00Z"), 0.10519575],
  ["1810220548963781600", Date.parse("2026-12-04T00:00:00Z"), 0.06621942],
  ["1811428508389949400", Date.parse("2026-12-04T08:00:00Z"), 0.10172686],
  ["1812636467774178800", Date.parse("2026-12-04T16:00:00Z"), 0.10286046],
  ["1813844427284236500", Date.parse("2026-12-05T00:00:00Z"), 0.09137599],
  ["1815052387004006700", Date.parse("2026-12-05T08:00:00Z"), 0.08194534],
  ["1816260347310983000", Date.parse("2026-12-05T16:00:00Z"), 0.08495541],
  ["1817468306737153500", Date.parse("2026-12-06T00:00:00Z"), 0.08659326],
  ["1818676265743893200", Date.parse("2026-12-06T08:00:00Z"), 0.0883001],
  ["1819884224792576300", Date.parse("2026-12-06T16:00:00Z"), -0.10225051],
  ["1821092185099554000", Date.parse("2026-12-07T00:00:00Z"), 0.09327825],
];

const btc = (): TradeEvidence => ({
  position: "5ed7b81c-da30-4ec1-ac48-33eabdf2d0f0", symbol: "BTCUSDT", side: "SHORT", verifiedEntryQty: 0.0201, entryQtySource: "row",
  stop: { id: "1000000318403791", clientId: "tA-BTCUSDT-mx79la80-Smxc9mrk0", status: "NEW", triggeredOrderId: null },
  ambiguous: null, flat: true, net: 179.18752426, realized: 179.21763, fees: 0.83030607, funding: 0.80020033,
  fills: [
    { time: Date.parse("2026-12-03T08:00:07.295Z"), tradeId: "564122720", orderId: "28706200715", clientOrderId: "tA-BTCUSDT-mx710n40-E", algoId: null, side: "SELL", qty: 0.0201, price: 56094.1, realizedPnl: 0, commission: 0.45099656 },
    { time: Date.parse("2026-12-07T03:00:47.065Z"), tradeId: "566247398", orderId: "28714302572", clientOrderId: "tA-BTCUSDT-mx79la80-Smxc9mrk0", algoId: null, side: "BUY", qty: 0.0201, price: 47177.8, realizedPnl: 179.21763, commission: 0.37930951 },
  ],
  fundingRows: funding.map(([id, time, amount]) => ({ id, time, amount })),
  calcVersion: "pnl-fills-v2",
});

describe("real BTC stop close 2026-12-07 (5ed7b81c) through the branch's strict checks", () => {
  it("quantities, trade ids, client ids, commissions, funding and net all add up", () => {
    expect(evidenceChecks(btc())).toEqual([]);
  });

  it("documents the gap: an exit filled under the stop's clientAlgoId while the stop record says NEW / no actualOrderId is not flagged", () => {
    const e = btc();
    expect(e.fills[1]!.clientOrderId).toBe(e.stop!.clientId);
    expect(e.stop!.triggeredOrderId).toBeNull();
    // Current behaviour: no issue is raised because the fill carries no algoId. Proposal (owner decision,
    // accounting package): flag this combination so the stop link stays pending until proven.
    expect(evidenceChecks(e).some((i) => i.includes("actualOrderId"))).toBe(false);
  });
});
