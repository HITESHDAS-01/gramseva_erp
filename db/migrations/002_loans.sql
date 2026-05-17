-- 002_loans.sql — member loans, external loans, investments

CREATE TABLE IF NOT EXISTS loans (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id       INTEGER NOT NULL REFERENCES members(id),
  loan_no         TEXT UNIQUE NOT NULL,
  amount          REAL NOT NULL,
  interest_rate   REAL NOT NULL,
  tenure_months   INTEGER NOT NULL,
  disburse_date   TEXT,
  status          TEXT NOT NULL DEFAULT 'pending',
  guarantor1_id   INTEGER REFERENCES members(id),
  guarantor2_id   INTEGER REFERENCES members(id),
  collateral_desc TEXT,
  notes           TEXT,
  approved_by     INTEGER REFERENCES users(id),
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS loan_schedule (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id   INTEGER NOT NULL REFERENCES loans(id),
  emi_no    INTEGER NOT NULL,
  due_date  TEXT NOT NULL,
  principal REAL NOT NULL,
  interest  REAL NOT NULL,
  total_emi REAL NOT NULL,
  is_paid   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS loan_repayments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id        INTEGER NOT NULL REFERENCES loans(id),
  receipt_no     TEXT UNIQUE NOT NULL,
  repay_date     TEXT NOT NULL,
  principal_paid REAL NOT NULL,
  interest_paid  REAL NOT NULL,
  notes          TEXT,
  recorded_by    INTEGER REFERENCES users(id),
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS external_loans (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  lender_name   TEXT NOT NULL,
  amount        REAL NOT NULL,
  interest_rate REAL NOT NULL,
  start_date    TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active',
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS external_loan_repayments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id        INTEGER NOT NULL REFERENCES external_loans(id),
  repay_date     TEXT NOT NULL,
  principal_paid REAL NOT NULL,
  interest_paid  REAL NOT NULL,
  notes          TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS investments (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  type            TEXT NOT NULL,
  description     TEXT NOT NULL,
  invested_amount REAL NOT NULL,
  expected_return REAL,
  start_date      TEXT NOT NULL,
  maturity_date   TEXT,
  status          TEXT NOT NULL DEFAULT 'active',
  notes           TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS investment_returns (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  investment_id INTEGER NOT NULL REFERENCES investments(id),
  return_date   TEXT NOT NULL,
  amount        REAL NOT NULL,
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
