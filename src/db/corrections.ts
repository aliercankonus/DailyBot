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
  /**
   * Read side only: true while the booked position row and the correction record are exactly as they
   * were when the correction was written (source_hash / record_hash). A changed row or record = stale:
   * the correction is not applied and the booked number is used until the owner decides again.
   */
  valid?: boolean;
}

const v = (e: string) => `coalesce((${e})::text, '<null>')`;
const sha = (parts: string[]) => `encode(sha256(convert_to(concat_ws('|', ${parts.map(v).join(", ")}), 'UTF8')), 'hex')`;

/** Fingerprint of the booked position row a correction was made against (alias `p`). */
export const POSITION_HASH_SQL = (p: string) => sha(
  ["id", "symbol", "side", "status", "quantity", "entry_quantity", "entry_price", "entry_time", "exit_price", "exit_time", "exit_reason", "realized_pnl", "fees", "strategy"].map((c) => `${p}.${c}`),
);

/** Fingerprint of the correction record itself (numbers, evidence, approver). Takes SQL expressions. */
export const RECORD_HASH_SQL = (x: { positionId: string; calcVersion: string; oldPnl: string; newPnl: string; oldFees: string; newFees: string; evidence: string; approvedBy: string }) =>
  sha([x.positionId, x.calcVersion, x.oldPnl, x.newPnl, x.oldFees, x.newFees, `(${x.evidence})::jsonb`, x.approvedBy]);

const RECORD_HASH_OF = (c: string) => RECORD_HASH_SQL({
  positionId: `${c}.position_id`, calcVersion: `${c}.calc_version`, oldPnl: `${c}.old_pnl`, newPnl: `${c}.new_pnl`,
  oldFees: `${c}.old_fees`, newFees: `${c}.new_fees`, evidence: `${c}.evidence`, approvedBy: `${c}.approved_by`,
});

/** True when correction `c` still matches position `p` and its own record (both unchanged). */
export const CORRECTION_VALID_SQL = (c: string, p: string) =>
  `(${c}.source_hash IS NOT NULL AND ${c}.source_hash = ${POSITION_HASH_SQL(p)} AND ${c}.record_hash IS NOT NULL AND ${c}.record_hash = ${RECORD_HASH_OF(c)})`;

/** Backfill for corrections written before the hashes existed (schema.sql), see there. */
export const BACKFILL_HASHES_SQL = (cutoff: number, approved: { positionId: string; expectedNet: number }[]) => {
  for (const a of approved) if (!/^[0-9a-f-]{36}$/.test(a.positionId) || !Number.isFinite(a.expectedNet)) throw new Error("backfill: bad approved correction");
  const list = approved.map((a) => `('${a.positionId}', ${a.expectedNet})`).join(", ");
  return `
UPDATE pnl_corrections c
   SET source_hash = ${POSITION_HASH_SQL("p")}, record_hash = ${RECORD_HASH_OF("c")}
  FROM positions p, (VALUES ${list}) AS a(position_id, expected_net)
 WHERE p.id = c.position_id AND a.position_id = c.position_id AND c.source_hash IS NULL AND c.created_at < ${cutoff}
   AND abs(c.new_pnl - a.expected_net) <= 1e-6 AND abs((c.evidence->>'net')::double precision - a.expected_net) <= 1e-6
   AND p.realized_pnl IS NOT DISTINCT FROM c.old_pnl AND p.fees IS NOT DISTINCT FROM c.old_fees`;
};

/**
 * Closed positions with the PnL statistics must use: the latest correction's number when a position has
 * one, else the booked number. The booked row itself stays as it was (original_pnl / original_fees).
 */
export const CLOSED_EFFECTIVE_SQL = `
  SELECT p.*, p.realized_pnl AS original_pnl, p.fees AS original_fees,
         CASE WHEN c.ok THEN c.new_pnl ELSE p.realized_pnl END AS effective_pnl,
         CASE WHEN c.ok THEN COALESCE(c.new_fees, p.fees) ELSE p.fees END AS effective_fees,
         COALESCE(c.ok, false) AS pnl_corrected,
         (c.id IS NOT NULL AND NOT c.ok) AS correction_stale
    FROM positions p
    LEFT JOIN LATERAL (
      SELECT x.id, x.new_pnl, x.new_fees, ${CORRECTION_VALID_SQL("x", "p")} AS ok
        FROM pnl_corrections x WHERE x.position_id = p.id ORDER BY x.created_at DESC, x.id DESC LIMIT 1
    ) c ON true
   WHERE p.status = 'CLOSED'`;

export const CORRECTIONS_SQL = `
  SELECT c.position_id, c.calc_version, c.old_pnl, c.new_pnl, c.delta, c.old_fees, c.new_fees, c.approved_by, c.created_at, p.symbol,
         c.source_hash, COALESCE(${CORRECTION_VALID_SQL("c", "p")}, false) AS valid
    FROM pnl_corrections c LEFT JOIN positions p ON p.id = c.position_id
   ORDER BY c.created_at, c.id`;
