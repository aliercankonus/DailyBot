// Owner-approved PnL corrections (2026-12-02). The engine's startup audit writes each one as an audited
// pnl_corrections row (old and new number, exchange evidence, calc version) ONLY when its own fresh
// computation from the exchange's fills is verified and equals the approved number; the booked row is
// never overwritten, and a second run writes nothing (one row per position and calc version).

/** The PnL calculation the corrections come from (src/engine/pnl.ts: fills by client id, entry order verified, funding). */
export const PNL_CALC_VERSION = "pnl-fills-v2";

export interface ApprovedCorrection {
  positionId: string;
  /** The net PnL the owner approved (from the audit of 2026-12-02 22:21 UTC on Binance testnet data). */
  expectedNet: number;
  approvedBy: string;
}

export const APPROVED_PNL_CORRECTIONS: ApprovedCorrection[] = [
  // A testnet, BTCUSDT SHORT: booked 62.54628 gross (no fees, no funding).
  { positionId: "4ddd4386-52bd-4922-b8ba-54f702595a95", expectedNet: 61.63242672, approvedBy: "owner 2026-12-02" },
  // A testnet, ETHUSDT SHORT: booked -21.39869015 (funding missing).
  { positionId: "2fef8ffd-3c35-4021-a1bc-1cbde044cac1", expectedNet: -21.50775017, approvedBy: "owner 2026-12-02" },
];

/** The approved number must be reproduced to within this (USDT), else nothing is written. */
export const CORRECTION_TOLERANCE = 1e-6;
