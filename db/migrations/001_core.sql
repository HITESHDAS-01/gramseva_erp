-- 001_core.sql — settings, users, members, transactions, audit log

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Core defaults (blueprint §5)
INSERT OR IGNORE INTO settings VALUES
  ('org_name', 'My Organization'),
  ('org_reg_no', ''),
  ('org_address', ''),
  ('org_phone', ''),
  ('grace_period_days', '5'),
  ('penalty_percent', '2'),
  ('savings_multiplier', '3'),
  ('financial_year_start', '04'),
  ('currency_symbol', '₹'),
  ('setup_complete', 'false');

-- Multi-mode defaults (blueprint §36)
INSERT OR IGNORE INTO settings VALUES
  ('business_mode', 'sacco'),               -- 'sacco' | 'lender' | 'financer'
  ('default_collection_freq', 'monthly'),   -- 'daily' | 'weekly' | 'monthly'
  ('default_interest_type', 'flat'),        -- 'flat' | 'reducing' | 'compound'
  ('penal_interest_rate', '2'),             -- % per month on overdue
  ('penal_interest_type', 'simple'),        -- 'simple' | 'compound'
  ('processing_fee_percent', '1'),          -- % of loan as processing fee
  ('loan_no_prefix', 'LN'),                 -- LN-2025-0001
  ('cust_code_prefix', 'CUST'),             -- CUST-0001
  ('enable_routes', 'false'),               -- enable collection routes
  ('enable_agent_login', 'false');          -- enable restricted agent login

CREATE TABLE IF NOT EXISTS users (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  username   TEXT UNIQUE NOT NULL,
  pin_hash   TEXT NOT NULL,
  role       TEXT NOT NULL DEFAULT 'staff',
  is_active  INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS members (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  member_code          TEXT UNIQUE NOT NULL,
  name                 TEXT NOT NULL,
  phone                TEXT,
  photo_path           TEXT,
  category             TEXT,
  join_date            TEXT NOT NULL,
  savings_term_months  INTEGER NOT NULL DEFAULT 24,
  fixed_monthly_amount REAL NOT NULL DEFAULT 0,
  is_active            INTEGER NOT NULL DEFAULT 1,
  created_at           TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS transactions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id   INTEGER NOT NULL REFERENCES members(id),
  receipt_no  TEXT UNIQUE NOT NULL,
  txn_date    TEXT NOT NULL,
  amount      REAL NOT NULL,
  penalty     REAL NOT NULL DEFAULT 0,
  month_for   TEXT NOT NULL,
  notes       TEXT,
  recorded_by INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Audit log (mirrors portal's trigger-based audit log)
-- Rust commands write to this on every create/update/delete
CREATE TABLE IF NOT EXISTS audit_log (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name   TEXT NOT NULL,               -- 'members' | 'loans' | 'transactions' | etc.
  record_id    INTEGER NOT NULL,
  action       TEXT NOT NULL,               -- 'INSERT' | 'UPDATE' | 'DELETE'
  old_values   TEXT,                        -- JSON snapshot before change
  new_values   TEXT,                        -- JSON snapshot after change
  performed_by INTEGER REFERENCES users(id),
  performed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
