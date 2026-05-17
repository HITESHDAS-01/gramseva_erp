-- 005_lender_loans.sql — enhanced loan system for Money Lender mode

-- Lender loans (links to customers, not members)
-- Note: existing 'loans' table is for members (SACCO mode)
-- This is a separate table for lender/financer mode
CREATE TABLE IF NOT EXISTS customer_loans (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id       INTEGER NOT NULL REFERENCES customers(id),
  loan_no           TEXT UNIQUE NOT NULL,           -- AUTO: LN-2025-0001
  principal         REAL NOT NULL,
  interest_rate     REAL NOT NULL,
  interest_type     TEXT NOT NULL DEFAULT 'flat',   -- 'flat' | 'reducing' | 'compound' | 'simple_daily'
  collection_freq   TEXT NOT NULL DEFAULT 'monthly',-- 'daily' | 'weekly' | 'monthly' | 'lumpsum'
  tenure_value      INTEGER NOT NULL,               -- e.g. 12 (months), 52 (weeks), 100 (days)
  tenure_unit       TEXT NOT NULL DEFAULT 'months', -- 'days' | 'weeks' | 'months'
  disburse_date     TEXT NOT NULL,
  first_emi_date    TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'active', -- 'active' | 'closed' | 'defaulted' | 'written_off'
  -- Collateral
  collateral_type   TEXT,                           -- 'gold' | 'land' | 'property' | 'cheque' | 'vehicle' | 'other'
  collateral_desc   TEXT,
  collateral_value  REAL,
  -- Guarantors (stored as text for flexibility — non-members can also be guarantors)
  guarantor1_name   TEXT,
  guarantor1_phone  TEXT,
  guarantor2_name   TEXT,
  guarantor2_phone  TEXT,
  -- Processing
  processing_fee    REAL NOT NULL DEFAULT 0,
  disbursed_amount  REAL NOT NULL,                  -- principal - processing_fee
  notes             TEXT,
  created_by        INTEGER REFERENCES users(id),
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

-- EMI schedule for customer loans
CREATE TABLE IF NOT EXISTS customer_loan_schedule (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id        INTEGER NOT NULL REFERENCES customer_loans(id),
  installment_no INTEGER NOT NULL,
  due_date       TEXT NOT NULL,
  principal      REAL NOT NULL,
  interest       REAL NOT NULL,
  total_due      REAL NOT NULL,
  is_paid        INTEGER NOT NULL DEFAULT 0,
  paid_date      TEXT,
  paid_amount    REAL
);

-- Repayments for customer loans
CREATE TABLE IF NOT EXISTS customer_repayments (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id           INTEGER NOT NULL REFERENCES customer_loans(id),
  schedule_id       INTEGER REFERENCES customer_loan_schedule(id),
  receipt_no        TEXT UNIQUE NOT NULL,
  repay_date        TEXT NOT NULL,
  amount_paid       REAL NOT NULL,
  principal_paid    REAL NOT NULL,
  interest_paid     REAL NOT NULL,
  penal_interest    REAL NOT NULL DEFAULT 0,        -- extra for late payment
  collection_method TEXT DEFAULT 'cash',            -- 'cash' | 'upi' | 'bank'
  collected_by      INTEGER REFERENCES users(id),
  notes             TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Penal interest rules per loan (override global setting)
CREATE TABLE IF NOT EXISTS loan_penal_rules (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id      INTEGER NOT NULL REFERENCES customer_loans(id),
  overdue_days INTEGER NOT NULL DEFAULT 0,          -- after X days overdue
  penal_rate   REAL NOT NULL,                       -- additional % per month
  is_compound  INTEGER NOT NULL DEFAULT 0           -- 0=simple, 1=compound
);
