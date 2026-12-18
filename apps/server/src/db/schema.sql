-- ============================================================================
-- Quote Generator - SQLite schema
--
-- Two kinds of table here:
--
--   * Account tables (technician, device, login_attempt) live only on the
--     server. They are never synced to the phone.
--   * Synced tables (price_item, customer, quote, quote_line, job,
--     service_due) mirror the Dexie stores on the phone.
--
-- Every synced row carries:
--   id          client-generated UUID v7 - the client owns identity, because
--               rows are created offline with no server to ask
--   updated_at  epoch ms, drives last-write-wins
--   deleted_at  soft delete, so a deletion can propagate (a row that simply
--               vanished locally is indistinguishable from one never synced)
--   server_seq  monotonic per technician, assigned by the server; this is
--               the pull cursor
-- ============================================================================

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS technician (
  id             TEXT PRIMARY KEY,
  -- Stored in a canonical form (+94XXXXXXXXX) so 077..., 0077... and
  -- +9477... are the same account.
  phone          TEXT NOT NULL UNIQUE,
  pin_hash       TEXT NOT NULL,
  name           TEXT NOT NULL,
  business_name  TEXT,
  public_phone   TEXT,
  logo_data_url  TEXT,
  plan           TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro')),
  lang           TEXT NOT NULL DEFAULT 'en'   CHECK (lang IN ('en', 'si', 'ta')),
  trade          TEXT NOT NULL DEFAULT 'both' CHECK (trade IN ('ac', 'plumbing', 'both')),
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  -- Bumped by an admin PIN reset to invalidate every outstanding token.
  token_version  INTEGER NOT NULL DEFAULT 1
);

-- One row per install. The device code is the middle part of a quote number
-- and must be unique within a technician - see packages/shared/quote-number.ts.
CREATE TABLE IF NOT EXISTS device (
  id             TEXT PRIMARY KEY,
  technician_id  TEXT NOT NULL REFERENCES technician(id) ON DELETE CASCADE,
  code           TEXT NOT NULL,
  label          TEXT,
  created_at     INTEGER NOT NULL,
  last_seen_at   INTEGER NOT NULL,
  UNIQUE (technician_id, code)
);

-- Login throttling, keyed by phone rather than technician so that attempts
-- against a phone number that does not exist are throttled identically and
-- cannot be used to discover which numbers are registered.
CREATE TABLE IF NOT EXISTS login_attempt (
  phone          TEXT PRIMARY KEY,
  failed_count   INTEGER NOT NULL DEFAULT 0,
  last_failed_at INTEGER,
  locked_until   INTEGER
);

-- ---------------------------------------------------------------------------
-- Per-technician sequence, the pull cursor
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS sync_seq (
  technician_id  TEXT PRIMARY KEY REFERENCES technician(id) ON DELETE CASCADE,
  last_seq       INTEGER NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------------------
-- Synced tables
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS price_item (
  id             TEXT PRIMARY KEY,
  technician_id  TEXT NOT NULL REFERENCES technician(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  category       TEXT NOT NULL CHECK (category IN ('service', 'part')),
  trade          TEXT NOT NULL CHECK (trade IN ('ac', 'plumbing', 'both')),
  unit           TEXT NOT NULL DEFAULT '',
  price_cents    INTEGER NOT NULL,
  active         INTEGER NOT NULL DEFAULT 1,
  template_key   TEXT,
  sort_index     INTEGER NOT NULL DEFAULT 0,
  updated_at     INTEGER NOT NULL,
  deleted_at     INTEGER,
  server_seq     INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS customer (
  id             TEXT PRIMARY KEY,
  technician_id  TEXT NOT NULL REFERENCES technician(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  phone          TEXT,
  address        TEXT,
  notes          TEXT,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  deleted_at     INTEGER,
  server_seq     INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS quote (
  id             TEXT PRIMARY KEY,
  technician_id  TEXT NOT NULL REFERENCES technician(id) ON DELETE CASCADE,
  customer_id    TEXT,
  customer_name  TEXT,
  customer_phone TEXT,
  revised_from_id TEXT,
  reopened_at    INTEGER,
  number         TEXT NOT NULL,
  status         TEXT NOT NULL CHECK (status IN ('draft','sent','approved','declined','expired')),
  discount_kind  TEXT NOT NULL CHECK (discount_kind IN ('pct', 'flat')),
  discount_value INTEGER NOT NULL DEFAULT 0,
  subtotal_cents INTEGER NOT NULL DEFAULT 0,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  total_cents    INTEGER NOT NULL DEFAULT 0,
  note           TEXT,
  lang           TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'si', 'ta')),
  valid_until    INTEGER NOT NULL,
  public_token   TEXT NOT NULL UNIQUE,
  created_at     INTEGER NOT NULL,
  sent_at        INTEGER,
  approved_at    INTEGER,
  approved_name  TEXT,
  declined_at    INTEGER,
  updated_at     INTEGER NOT NULL,
  deleted_at     INTEGER,
  server_seq     INTEGER NOT NULL,
  -- The display number must be unique per technician. This is the hard
  -- guarantee behind the offline numbering scheme.
  UNIQUE (technician_id, number)
);

CREATE TABLE IF NOT EXISTS quote_line (
  id               TEXT PRIMARY KEY,
  technician_id    TEXT NOT NULL REFERENCES technician(id) ON DELETE CASCADE,
  quote_id         TEXT NOT NULL,
  price_item_id    TEXT,
  -- Name, unit and price are SNAPSHOT: editing the price list later must
  -- never rewrite a quote the customer has already seen.
  name             TEXT NOT NULL,
  unit             TEXT NOT NULL DEFAULT '',
  unit_price_cents INTEGER NOT NULL,
  qty_milli        INTEGER NOT NULL,
  line_total_cents INTEGER NOT NULL,
  sort_index       INTEGER NOT NULL DEFAULT 0,
  updated_at       INTEGER NOT NULL,
  deleted_at       INTEGER,
  server_seq       INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS job (
  id             TEXT PRIMARY KEY,
  technician_id  TEXT NOT NULL REFERENCES technician(id) ON DELETE CASCADE,
  quote_id       TEXT NOT NULL,
  customer_id    TEXT,
  completed_at   INTEGER NOT NULL,
  notes          TEXT,
  updated_at     INTEGER NOT NULL,
  deleted_at     INTEGER,
  server_seq     INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS service_due (
  id               TEXT PRIMARY KEY,
  technician_id    TEXT NOT NULL REFERENCES technician(id) ON DELETE CASCADE,
  customer_id      TEXT NOT NULL,
  job_id           TEXT,
  -- A due date is a calendar day, not an instant: stored as YYYY-MM-DD.
  due_date         TEXT NOT NULL,
  kind             TEXT NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('pending','reminded','done','skipped')),
  last_reminded_at INTEGER,
  updated_at       INTEGER NOT NULL,
  deleted_at       INTEGER,
  server_seq       INTEGER NOT NULL
);

-- ---------------------------------------------------------------------------
-- Indexes. Every synced table is pulled by (technician_id, server_seq), so
-- that pair is the index that matters most.
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS ix_price_item_pull  ON price_item  (technician_id, server_seq);
CREATE INDEX IF NOT EXISTS ix_customer_pull    ON customer    (technician_id, server_seq);
CREATE INDEX IF NOT EXISTS ix_quote_pull       ON quote       (technician_id, server_seq);
CREATE INDEX IF NOT EXISTS ix_quote_line_pull  ON quote_line  (technician_id, server_seq);
CREATE INDEX IF NOT EXISTS ix_job_pull         ON job         (technician_id, server_seq);
CREATE INDEX IF NOT EXISTS ix_service_due_pull ON service_due (technician_id, server_seq);

CREATE INDEX IF NOT EXISTS ix_quote_line_quote ON quote_line (quote_id);
CREATE INDEX IF NOT EXISTS ix_quote_created    ON quote (technician_id, created_at);
CREATE INDEX IF NOT EXISTS ix_service_due_date ON service_due (technician_id, due_date);
