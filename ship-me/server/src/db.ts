import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type Db = DatabaseSync

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  role          TEXT NOT NULL CHECK (role IN ('shipper', 'carrier')),
  name          TEXT NOT NULL,
  company       TEXT NOT NULL DEFAULT '',
  email         TEXT NOT NULL UNIQUE,
  phone         TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shipments (
  id                   TEXT PRIMARY KEY,
  ref                  TEXT NOT NULL UNIQUE,
  shipper_id           TEXT NOT NULL REFERENCES users (id),
  title                TEXT NOT NULL,
  category             TEXT NOT NULL,
  description          TEXT NOT NULL DEFAULT '',
  declared_value_idr   INTEGER,
  packages_json        TEXT NOT NULL,
  pickup_json          TEXT NOT NULL,
  delivery_json        TEXT NOT NULL,
  origin_province      TEXT NOT NULL,
  destination_province TEXT NOT NULL,
  pickup_ready_at      TEXT NOT NULL,
  deliver_by           TEXT NOT NULL,
  preferred_mode       TEXT NOT NULL CHECK (preferred_mode IN ('air', 'sea', 'road')),
  accept_other_modes   INTEGER NOT NULL DEFAULT 0,
  bidding_closes_at    TEXT NOT NULL,
  max_budget_idr       INTEGER,
  status               TEXT NOT NULL DEFAULT 'open'
                       CHECK (status IN ('open', 'awarded', 'in_transit', 'delivered', 'cancelled')),
  winning_bid_id       TEXT,
  extensions           INTEGER NOT NULL DEFAULT 0,
  created_at           TEXT NOT NULL,
  awarded_at           TEXT,
  picked_up_at         TEXT,
  delivered_at         TEXT,
  cancelled_at         TEXT
);
CREATE INDEX IF NOT EXISTS shipments_market ON shipments (status, bidding_closes_at);
CREATE INDEX IF NOT EXISTS shipments_shipper ON shipments (shipper_id, created_at);

CREATE TABLE IF NOT EXISTS bids (
  id          TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments (id),
  carrier_id  TEXT NOT NULL REFERENCES users (id),
  amount_idr  INTEGER NOT NULL,
  mode        TEXT NOT NULL CHECK (mode IN ('air', 'sea', 'road')),
  pickup_at   TEXT NOT NULL,
  deliver_by  TEXT NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'withdrawn', 'won', 'lost')),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  UNIQUE (shipment_id, carrier_id)
);
CREATE INDEX IF NOT EXISTS bids_carrier ON bids (carrier_id);

CREATE TABLE IF NOT EXISTS events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  shipment_id TEXT NOT NULL REFERENCES shipments (id),
  kind        TEXT NOT NULL,
  at          TEXT NOT NULL,
  text        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_shipment ON events (shipment_id, id);
`

/** Opens (and migrates) the database. Pass ":memory:" for tests. */
export function openDb(file: string): Db {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  db.exec(SCHEMA)
  return db
}

export function transaction<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

export interface UserRow {
  id: string
  role: 'shipper' | 'carrier'
  name: string
  company: string
  email: string
  phone: string
  password_hash: string
  created_at: string
}

export interface ShipmentRow {
  id: string
  ref: string
  shipper_id: string
  title: string
  category: string
  description: string
  declared_value_idr: number | null
  packages_json: string
  pickup_json: string
  delivery_json: string
  origin_province: string
  destination_province: string
  pickup_ready_at: string
  deliver_by: string
  preferred_mode: 'air' | 'sea' | 'road'
  accept_other_modes: number
  bidding_closes_at: string
  max_budget_idr: number | null
  status: 'open' | 'awarded' | 'in_transit' | 'delivered' | 'cancelled'
  winning_bid_id: string | null
  extensions: number
  created_at: string
  awarded_at: string | null
  picked_up_at: string | null
  delivered_at: string | null
  cancelled_at: string | null
}

export interface BidRow {
  id: string
  shipment_id: string
  carrier_id: string
  amount_idr: number
  mode: 'air' | 'sea' | 'road'
  pickup_at: string
  deliver_by: string
  note: string
  status: 'active' | 'withdrawn' | 'won' | 'lost'
  created_at: string
  updated_at: string
}

export interface EventRow {
  id: number
  shipment_id: string
  kind: string
  at: string
  text: string
}
