// Audited PnL corrections (schema.sql pnl_corrections): read side shared by the report and the dashboard.

export interface PnlCorrection {
  positionId: string;
  calcVersion: string;
  oldPnl: number | null;
  newPnl: number;
  delta: number;
  oldFees: number | null;
  newFees: number | null;
  /** Exchange evidence the new number was computed from (trade/order ids, commissions, funding rows). */
  evidence: unknown;
  approvedBy: string;
  createdAt: number;
}

/**
 * Closed positions with the PnL statistics must use: the latest correction's number when a position has
 * one, else the booked number. The booked row itself stays as it was (original_pnl / original_fees).
 */
export const CLOSED_EFFECTIVE_SQL = `
  SELECT p.*, p.realized_pnl AS original_pnl, p.fees AS original_fees,
         COALESCE(c.new_pnl, p.realized_pnl) AS effective_pnl,
         CASE WHEN c.new_pnl IS NULL THEN p.fees ELSE COALESCE(c.new_fees, p.fees) END AS effective_fees,
         c.new_pnl IS NOT NULL AS pnl_corrected
    FROM positions p
    LEFT JOIN LATERAL (
      SELECT new_pnl, new_fees FROM pnl_corrections WHERE position_id = p.id ORDER BY created_at DESC, id DESC LIMIT 1
    ) c ON true
   WHERE p.status = 'CLOSED'`;

export const CORRECTIONS_SQL = `
  SELECT c.position_id, c.calc_version, c.old_pnl, c.new_pnl, c.delta, c.old_fees, c.new_fees, c.approved_by, c.created_at, p.symbol
    FROM pnl_corrections c LEFT JOIN positions p ON p.id = c.position_id
   ORDER BY c.created_at, c.id`;
