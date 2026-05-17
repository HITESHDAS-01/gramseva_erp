-- 003_cashbook.sql — accounts, cashbook, expense categories and expenses

CREATE TABLE IF NOT EXISTS accounts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  type        TEXT NOT NULL,
  account_no  TEXT,
  opening_bal REAL NOT NULL DEFAULT 0,
  is_active   INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO accounts (id, name, type, opening_bal)
  VALUES (1, 'Cash in Hand', 'cash', 0);

CREATE TABLE IF NOT EXISTS cashbook (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_date  TEXT NOT NULL,
  account_id  INTEGER NOT NULL REFERENCES accounts(id),
  type        TEXT NOT NULL,
  amount      REAL NOT NULL,
  category    TEXT NOT NULL,
  ref_id      INTEGER,
  ref_type    TEXT,
  narration   TEXT NOT NULL,
  recorded_by INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expense_categories (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL
);

INSERT OR IGNORE INTO expense_categories (name) VALUES
  ('Office Rent'), ('Staff Salary'), ('Electricity'),
  ('Stationery'), ('Printing'), ('Travelling'),
  ('Bank Charges'), ('Audit Fees'), ('Miscellaneous');

CREATE TABLE IF NOT EXISTS expenses (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  expense_date TEXT NOT NULL,
  category_id  INTEGER NOT NULL REFERENCES expense_categories(id),
  amount       REAL NOT NULL,
  paid_from    INTEGER NOT NULL REFERENCES accounts(id),
  description  TEXT,
  receipt_no   TEXT,
  recorded_by  INTEGER REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
