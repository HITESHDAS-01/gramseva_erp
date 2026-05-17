-- 004_customers.sql — open customer ledger (Lender + Financer modes)

CREATE TABLE IF NOT EXISTS customers (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  cust_code    TEXT UNIQUE NOT NULL,       -- AUTO: CUST-0001
  name         TEXT NOT NULL,
  phone        TEXT,
  phone2       TEXT,                       -- alternate number
  address      TEXT,
  id_type      TEXT,                       -- 'aadhaar' | 'voter' | 'pan' | 'driving'
  id_number    TEXT,
  photo_path   TEXT,
  id_doc_path  TEXT,                       -- scanned ID document path
  occupation   TEXT,
  area         TEXT,                       -- village/ward for route grouping
  notes        TEXT,
  is_active    INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Customer documents (multiple docs per customer)
CREATE TABLE IF NOT EXISTS customer_documents (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  doc_type    TEXT NOT NULL,              -- 'aadhaar' | 'cheque' | 'property' | 'gold_receipt' | 'other'
  doc_path    TEXT NOT NULL,
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
