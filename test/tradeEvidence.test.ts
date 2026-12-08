// Owner 2026-12-02 (A): the first new stop close is shown with its raw exchange fills and funding, and
// every link algo stop -> actualOrderId -> exit fill -> clientAlgoId -> position -> net PnL is checked.
import { describe, expect, it } from "vitest";
import { evidenceChecks, evidenceLines, type TradeEvidence } from "../src/report/tradeEvidence.js";

// The real ETH stop close of 2026-12-02 (A testnet, audit 22:38 UTC).
const eth = (): TradeEvidence => ({
  position: "2fef8ffd-3c35-4021-a1bc-1cbde044cac1", symbol: "ETHUSDT", side: "SHORT", verifiedEntryQty: 0.612, entryQtySource: "order te-ETHUSDT-mwoxfuo0-E FILLED",
  stop: { id: "1000000296006668", clientId: "te-ETHUSDT-mwp60hs0-Smwpn5s00", status: "FINISHED", triggeredOrderId: "16876703004" },
  ambiguous: null, flat: true, net: -21.50775017, realized: -20.58156, fees: 0.81713015, funding: -0.10906002,
  fills: [
    { time: 1795190408431, tradeId: "353656160", orderId: "16875966030", clientOrderId: "te-ETHUSDT-mwoxfuo0-E", algoId: null, side: "SELL", qty: 0.612, price: 1652.16, realizedPnl: 0, commission: 0.40444876 },
    { time: 1795268186080, tradeId: "354056981", orderId: "16876703004", clientOrderId: "te-ETHUSDT-mwp60hs0-Smwpn5s00", algoId: "1000000296006668", side: "BUY", qty: 0.612, price: 1685.79, realizedPnl: -20.58156, commission: 0.41268139 },
  ],
  fundingRows: [{ id: "1763110125177489700", time: 1795219200000, amount: -0.03391681 }, { id: "1764318085316690200", time: 1795248000000, amount: -0.07514321 }],
  calcVersion: "pnl-fills-v2",
});

describe("trade evidence", () => {
  it("verifies the real ETH stop close link by link and prints the raw fills and funding", () => {
    expect(evidenceChecks(eth())).toEqual([]);
    const lines = evidenceLines(eth(), "EXCHANGE_CLOSE");
    expect(lines[1]).toContain("algoId 1000000296006668 clientAlgoId te-ETHUSDT-mwp60hs0-Smwpn5s00 status FINISHED actualOrderId 16876703004");
    expect(lines.filter((l) => l.startsWith("  fill "))).toHaveLength(2);
    expect(lines.filter((l) => l.startsWith("  funding "))).toHaveLength(2);
    expect(lines.at(-1)).toContain("chain verified: algo stop -> actualOrderId -> exit fill -> clientAlgoId -> position");
  });

  it("names every broken link: partial exit, wrong algo id, foreign client id, missing funding, fee in BNB", () => {
    const e = eth();
    e.fills[1] = { ...e.fills[1]!, qty: 0.5, algoId: "999", clientOrderId: "tB-other", commissionAsset: "BNB" };
    e.fundingRows = null;
    const issues = evidenceChecks(e).join(" | ");
    expect(issues).toContain("exit fills 0.5 vs entry 0.612");
    expect(issues).toContain("algoId 999 vs stop 1000000296006668");
    expect(issues).toContain("client id tB-other vs clientAlgoId");
    expect(issues).toContain("funding not read");
    expect(issues).toContain("commission in BNB without an amount");
    expect(issues).toContain("BNB commissions do not add up to the BNB fee total");
    const noFill = eth();
    noFill.fills = noFill.fills.slice(0, 1);
    expect(evidenceChecks(noFill).join(" | ")).toContain("actualOrderId 16876703004 has no exit fill");
  });

  it("a BNB commission with its amount verifies when the per-asset total adds up; never also in USDT", () => {
    const e = eth();
    const usdtFee = e.fills[1]!.commission;
    e.fills[1] = { ...e.fills[1]!, commission: 0, commissionAsset: "BNB", commissionAmount: 0.0002 };
    e.fees -= usdtFee; e.net = e.net === null ? null : e.net + usdtFee;
    e.feesOther = { BNB: 0.0002 };
    expect(evidenceChecks(e)).toEqual([]);
    expect(evidenceLines(e, "STOP").join("\n")).toMatch(/other-asset fees \(not in the USDT net\): 0.0002 BNB/);
    expect(evidenceChecks({ ...e, feesOther: { BNB: 0.0003 } })).toContain("BNB commissions do not add up to the BNB fee total");
    const twice = { ...e, fills: e.fills.map((f, i) => (i === 1 ? { ...f, commission: 0.1 } : f)) };
    expect(evidenceChecks(twice).join(" | ")).toContain("also counted in USDT");
  });

  it("a partly filled stop (two exit fills of the same actualOrderId) still verifies when they add up", () => {
    const e = eth();
    const x = e.fills[1]!;
    e.fills = [e.fills[0]!, { ...x, qty: 0.4, realizedPnl: -13.452, commission: 0.26972 }, { ...x, tradeId: "354056982", qty: 0.212, realizedPnl: -7.12956, commission: 0.14296139 }];
    expect(evidenceChecks(e)).toEqual([]);
  });
});
