-- Idempotent schema. Applied by `npm run migrate`.
CREATE TABLE IF NOT EXISTS positions (
  id                     TEXT PRIMARY KEY,
  symbol                 TEXT NOT NULL,
  side                   TEXT NOT NULL CHECK (side IN ('LONG','SHORT')),
  status                 TEXT NOT NULL CHECK (status IN ('OPEN','CLOSED')),
  quantity               DOUBLE PRECISION NOT NULL,
  entry_price            DOUBLE PRECISION NOT NULL,
  entry_time             BIGINT NOT NULL,
  entry_candle_open_time BIGINT NOT NULL,
  initial_stop           DOUBLE PRECISION NOT NULL,
  stop                   DOUBLE PRECISION NOT NULL,
  stop_order_id          TEXT,
  leverage               INTEGER NOT NULL,
  risk_amount            DOUBLE PRECISION NOT NULL,
  exit_price             DOUBLE PRECISION,
  exit_time              BIGINT,
  exit_reason            TEXT,
  realized_pnl           DOUBLE PRECISION,
  fees                   DOUBLE PRECISION,
  strategy               TEXT NOT NULL
);
-- Planned risk of the entry (USDT): a reduction that fell short is resumed from it (idempotent upgrade).
ALTER TABLE positions ADD COLUMN IF NOT EXISTS planned_risk DOUBLE PRECISION;
ALTER TABLE positions ADD COLUMN IF NOT EXISTS entry_quantity DOUBLE PRECISION;
-- At most one open position per symbol, enforced by the database.
CREATE UNIQUE INDEX IF NOT EXISTS positions_one_open_per_symbol ON positions (symbol) WHERE status = 'OPEN';
CREATE INDEX IF NOT EXISTS positions_exit_time ON positions (exit_time);

CREATE TABLE IF NOT EXISTS signals (
  id                BIGSERIAL PRIMARY KEY,
  symbol            TEXT NOT NULL,
  candle_open_time  BIGINT NOT NULL,
  side              TEXT,
  accepted          BOOLEAN NOT NULL,
  gate              TEXT,
  detail            TEXT NOT NULL,
  created_at        BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS signals_created ON signals (created_at DESC);
-- The engine records each candle it skips because a position is open once (retries are no-ops).
-- Idempotent clean-up first, so the index can always be created (keeps the oldest row per candle).
DELETE FROM signals a USING signals b WHERE a.gate = 'IN_POSITION' AND b.gate = 'IN_POSITION' AND a.symbol = b.symbol AND a.candle_open_time = b.candle_open_time AND a.id > b.id;
CREATE UNIQUE INDEX IF NOT EXISTS signals_in_position_once ON signals (symbol, candle_open_time) WHERE gate = 'IN_POSITION';

CREATE TABLE IF NOT EXISTS events (
  id          BIGSERIAL PRIMARY KEY,
  level       TEXT NOT NULL,
  kind        TEXT NOT NULL,
  symbol      TEXT,
  message     TEXT NOT NULL,
  data        JSONB,
  created_at  BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_created ON events (created_at DESC);

CREATE TABLE IF NOT EXISTS equity (
  time    BIGINT PRIMARY KEY,
  equity  DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS bot_state (
  key    TEXT PRIMARY KEY,
  value  JSONB NOT NULL
);

-- Engines that trade a real exchange (testnet/live) register a fingerprint of their API key here
-- (in the main database), so two engines can never share one Binance account by mistake.
CREATE TABLE IF NOT EXISTS engine_accounts (
  fingerprint    TEXT PRIMARY KEY,
  bot_name       TEXT NOT NULL,
  -- The engine's own database: two engines with the same BOT_NAME but different databases still clash.
  instance       TEXT NOT NULL,
  registered_at  BIGINT NOT NULL
);
-- Added after the first version of the table (idempotent upgrade).
ALTER TABLE engine_accounts ADD COLUMN IF NOT EXISTS instance TEXT NOT NULL DEFAULT '';

-- Binance USD-M forced liquidations (public !forceOrder stream: at most the largest one per symbol
-- per second, so a lower bound of real activity). Collected by src/cli/liquidations.ts for research.
CREATE TABLE IF NOT EXISTS liquidations (
  id           BIGSERIAL PRIMARY KEY,
  symbol       TEXT NOT NULL,
  side         TEXT NOT NULL CHECK (side IN ('BUY','SELL')),   -- SELL = a long was liquidated
  price        DOUBLE PRECISION NOT NULL,
  avg_price    DOUBLE PRECISION NOT NULL,
  quantity     DOUBLE PRECISION NOT NULL,
  notional     DOUBLE PRECISION NOT NULL,                       -- avg_price x filled quantity, USDT
  status       TEXT NOT NULL,
  trade_time   BIGINT NOT NULL,
  received_at  BIGINT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS liquidations_dedupe ON liquidations (symbol, trade_time, side, quantity, price);
CREATE INDEX IF NOT EXISTS liquidations_time ON liquidations (trade_time);

-- Audited PnL corrections (owner, 2026-12-02): the booked row is never overwritten. A correction keeps
-- the old and the new number, the exchange evidence it was computed from (trade/order ids, commissions,
-- funding rows), the calculation version and who approved it. Statistics use the latest correction of a
-- position; (position_id, calc_version) makes applying the same correction twice a no-op.
CREATE TABLE IF NOT EXISTS pnl_corrections (
  id            BIGSERIAL PRIMARY KEY,
  position_id   TEXT NOT NULL,
  calc_version  TEXT NOT NULL,
  old_pnl       DOUBLE PRECISION,
  new_pnl       DOUBLE PRECISION NOT NULL,
  delta         DOUBLE PRECISION NOT NULL,
  old_fees      DOUBLE PRECISION,
  new_fees      DOUBLE PRECISION,
  evidence      JSONB NOT NULL,
  approved_by   TEXT NOT NULL,
  created_at    BIGINT NOT NULL,
  UNIQUE (position_id, calc_version)
);
-- Each correction is tied to the booked row it corrected and to its own record (owner, 2026-12-02): if
-- either changes later, the correction is stale and no longer applied (src/db/corrections.ts).
ALTER TABLE pnl_corrections ADD COLUMN IF NOT EXISTS source_hash TEXT;
ALTER TABLE pnl_corrections ADD COLUMN IF NOT EXISTS record_hash TEXT;
-- One-time backfill for the two owner-approved corrections written 2026-12-02 22:32 UTC, before the
-- hashes existed: only those two positions, created before 2026-12-03 00:00 UTC, whose recorded and
-- evidence net equal the approved number and whose booked PnL and fees are still the corrected originals.
-- Idempotent (only rows without a hash). Generated by BACKFILL_HASHES_SQL; a test keeps them equal.
UPDATE pnl_corrections c
   SET source_hash = encode(sha256(convert_to(concat_ws('|', coalesce((p.id)::text, '<null>'), coalesce((p.symbol)::text, '<null>'), coalesce((p.side)::text, '<null>'), coalesce((p.status)::text, '<null>'), coalesce((p.quantity)::text, '<null>'), coalesce((p.entry_quantity)::text, '<null>'), coalesce((p.entry_price)::text, '<null>'), coalesce((p.entry_time)::text, '<null>'), coalesce((p.exit_price)::text, '<null>'), coalesce((p.exit_time)::text, '<null>'), coalesce((p.exit_reason)::text, '<null>'), coalesce((p.realized_pnl)::text, '<null>'), coalesce((p.fees)::text, '<null>'), coalesce((p.strategy)::text, '<null>')), 'UTF8')), 'hex'), record_hash = encode(sha256(convert_to(concat_ws('|', coalesce((c.position_id)::text, '<null>'), coalesce((c.calc_version)::text, '<null>'), coalesce((c.old_pnl)::text, '<null>'), coalesce((c.new_pnl)::text, '<null>'), coalesce((c.old_fees)::text, '<null>'), coalesce((c.new_fees)::text, '<null>'), coalesce(((c.evidence)::jsonb)::text, '<null>'), coalesce((c.approved_by)::text, '<null>')), 'UTF8')), 'hex')
  FROM positions p, (VALUES ('4ddd4386-52bd-4922-b8ba-54f702595a95', 61.63242672), ('2fef8ffd-3c35-4021-a1bc-1cbde044cac1', -21.50775017)) AS a(position_id, expected_net)
 WHERE p.id = c.position_id AND a.position_id = c.position_id AND c.source_hash IS NULL AND c.created_at < 1796256000000
   AND abs(c.new_pnl - a.expected_net) <= 1e-6 AND abs((c.evidence->>'net')::double precision - a.expected_net) <= 1e-6
   AND p.realized_pnl IS NOT DISTINCT FROM c.old_pnl AND p.fees IS NOT DISTINCT FROM c.old_fees;

-- Final-candle confirmation audit (src/engine/candleConfirm.ts): one row per candle the engine read after its
-- close; a candle-driven decision without a CONFIRMED/RECONFIRMED row is an engine defect. One engine per
-- database (as for lastProcessed): the key is not engine-scoped. Payloads are the nine kline
-- fields (open, high, low, close, volume, quote volume, trades, taker buy base, taker buy quote).
CREATE TABLE IF NOT EXISTS candle_confirmations (
  symbol              TEXT NOT NULL,
  interval            TEXT NOT NULL,
  candle_open_time    BIGINT NOT NULL,
  engine              TEXT NOT NULL,
  status              TEXT NOT NULL,
  method              TEXT NOT NULL,
  first_observed_at   BIGINT NOT NULL,
  confirmed_at        BIGINT,
  confirm_delay_ms    BIGINT,
  first_payload       JSONB NOT NULL,
  first_payload_hash  TEXT NOT NULL,
  last_payload        JSONB NOT NULL,
  last_payload_hash   TEXT NOT NULL,
  reads               INTEGER NOT NULL,
  changes             INTEGER NOT NULL,
  updated_at          BIGINT NOT NULL,
  PRIMARY KEY (symbol, interval, candle_open_time)
);

-- Backup runs (src/backup/status.ts), written by the backup service into the main database; the daily
-- report flags a failed run or no successful backup within 26 h (src/report/backupHealth.ts).
CREATE TABLE IF NOT EXISTS backup_runs (
  id                  BIGSERIAL PRIMARY KEY,
  started_at          TIMESTAMPTZ NOT NULL,
  finished_at         TIMESTAMPTZ NOT NULL,
  ok                  BOOLEAN NOT NULL,
  stamp               TEXT,
  databases           INTEGER,
  bytes               BIGINT,
  snapshot_spread_ms  BIGINT,
  warning             TEXT,
  error               TEXT
);
CREATE INDEX IF NOT EXISTS backup_runs_finished ON backup_runs (finished_at DESC);
