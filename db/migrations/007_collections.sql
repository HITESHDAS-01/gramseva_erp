-- 007_collections.sql — daily/weekly collection routes and sheets

-- Collection routes / areas
CREATE TABLE IF NOT EXISTS collection_routes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,         -- 'Ward 5', 'Guwahati North', 'Beltola Area'
  area       TEXT,
  agent_id   INTEGER REFERENCES users(id),
  notes      TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Assign customers to routes
CREATE TABLE IF NOT EXISTS customer_routes (
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  route_id    INTEGER NOT NULL REFERENCES collection_routes(id),
  sort_order  INTEGER NOT NULL DEFAULT 0,   -- collection order on route
  PRIMARY KEY (customer_id, route_id)
);

-- Daily collection sheet (generated each day/week)
CREATE TABLE IF NOT EXISTS collection_sheets (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  sheet_date      TEXT NOT NULL,
  route_id        INTEGER REFERENCES collection_routes(id),
  agent_id        INTEGER REFERENCES users(id),
  freq            TEXT NOT NULL DEFAULT 'daily',  -- 'daily' | 'weekly'
  total_due       REAL NOT NULL DEFAULT 0,
  total_collected REAL NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'open',   -- 'open' | 'submitted' | 'verified'
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Individual entries in a collection sheet
CREATE TABLE IF NOT EXISTS collection_sheet_entries (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  sheet_id     INTEGER NOT NULL REFERENCES collection_sheets(id),
  loan_id      INTEGER NOT NULL,              -- customer_loans.id or financer_loans.id
  loan_type    TEXT NOT NULL,                 -- 'customer_loan' | 'financer_loan'
  customer_id  INTEGER NOT NULL REFERENCES customers(id),
  amount_due   REAL NOT NULL,
  amount_paid  REAL NOT NULL DEFAULT 0,
  is_collected INTEGER NOT NULL DEFAULT 0,
  notes        TEXT
);
