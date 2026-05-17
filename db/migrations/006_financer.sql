-- 006_financer.sql — products + product-linked EMI for Small Financer mode

-- Product / Item catalogue
CREATE TABLE IF NOT EXISTS products (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  product_code TEXT UNIQUE NOT NULL,
  name         TEXT NOT NULL,
  brand        TEXT,
  category     TEXT,                 -- 'Electronics' | 'Furniture' | 'Vehicle' | 'Other'
  mrp          REAL,                 -- Maximum Retail Price
  cost_price   REAL,                 -- your purchase cost
  is_active    INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Financer-specific loan (product-linked)
CREATE TABLE IF NOT EXISTS financer_loans (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id        INTEGER NOT NULL REFERENCES customers(id),
  loan_no            TEXT UNIQUE NOT NULL,
  -- Product details
  product_id         INTEGER REFERENCES products(id),
  product_name       TEXT NOT NULL,         -- snapshot at time of sale
  product_brand      TEXT,
  serial_no          TEXT,                  -- for electronics tracking
  product_price      REAL NOT NULL,         -- agreed sale price
  -- Financing
  down_payment       REAL NOT NULL DEFAULT 0,
  financed_amount    REAL NOT NULL,         -- product_price - down_payment
  emi_amount         REAL NOT NULL,         -- fixed EMI
  total_emis         INTEGER NOT NULL,
  collection_freq    TEXT NOT NULL DEFAULT 'monthly',
  disburse_date      TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'active', -- 'active'|'closed'|'repossessed'|'defaulted'
  -- Repossession
  repossession_date  TEXT,
  repossession_notes TEXT,
  notes              TEXT,
  created_by         INTEGER REFERENCES users(id),
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

-- EMI schedule for financer loans
CREATE TABLE IF NOT EXISTS financer_loan_schedule (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id     INTEGER NOT NULL REFERENCES financer_loans(id),
  emi_no      INTEGER NOT NULL,
  due_date    TEXT NOT NULL,
  emi_amount  REAL NOT NULL,
  is_paid     INTEGER NOT NULL DEFAULT 0,
  paid_date   TEXT,
  paid_amount REAL,
  late_fee    REAL NOT NULL DEFAULT 0
);

-- Repayments for financer loans
CREATE TABLE IF NOT EXISTS financer_repayments (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id       INTEGER NOT NULL REFERENCES financer_loans(id),
  schedule_id   INTEGER REFERENCES financer_loan_schedule(id),
  receipt_no    TEXT UNIQUE NOT NULL,
  repay_date    TEXT NOT NULL,
  amount_paid   REAL NOT NULL,
  late_fee_paid REAL NOT NULL DEFAULT 0,
  collected_by  INTEGER REFERENCES users(id),
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
