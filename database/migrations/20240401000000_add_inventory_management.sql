-- Migration: Add Inventory Management Tables
-- Version: 20240401000000
-- Description: Adds enhanced BOM (with versioning), stock transactions, and sync tables
-- Note: raw_materials already exists from initial schema with sku, unit_cost columns

-- ============================================================================
-- Bill of Materials (BOM) Table - Enhanced with versioning
-- ============================================================================

CREATE TABLE IF NOT EXISTS bom (
  id                TEXT PRIMARY KEY NOT NULL,
  factory_id        TEXT NOT NULL,
  product_id        TEXT NOT NULL,
  name              TEXT NOT NULL,
  version           TEXT NOT NULL DEFAULT '1.0',
  description       TEXT,
  status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'obsolete')),
  effective_date    TEXT,
  expiry_date       TEXT,
  yield_quantity    REAL NOT NULL DEFAULT 1,
  yield_unit        TEXT NOT NULL DEFAULT 'pcs',
  notes             TEXT,
  is_deleted        INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

  FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bom_factory
  ON bom(factory_id);

CREATE INDEX IF NOT EXISTS idx_bom_product
  ON bom(product_id);

CREATE INDEX IF NOT EXISTS idx_bom_status
  ON bom(status);

-- ============================================================================
-- BOM Items Table (Materials/Components in a BOM)
-- ============================================================================

CREATE TABLE IF NOT EXISTS bom_items (
  id                TEXT PRIMARY KEY NOT NULL,
  bom_id            TEXT NOT NULL,
  item_type         TEXT NOT NULL CHECK (item_type IN ('raw_material', 'product')),
  item_id           TEXT NOT NULL,
  quantity          REAL NOT NULL,
  unit              TEXT NOT NULL DEFAULT 'pcs',
  waste_percentage  REAL NOT NULL DEFAULT 0,
  is_optional       INTEGER NOT NULL DEFAULT 0,
  notes             TEXT,
  sequence          INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

  FOREIGN KEY (bom_id) REFERENCES bom(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bom_items_bom
  ON bom_items(bom_id);

CREATE INDEX IF NOT EXISTS idx_bom_items_item
  ON bom_items(item_type, item_id);

-- ============================================================================
-- Stock Transactions Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS stock_transactions (
  id                TEXT PRIMARY KEY NOT NULL,
  factory_id        TEXT NOT NULL,
  transaction_type  TEXT NOT NULL CHECK (transaction_type IN (
    'stock_in', 'stock_out', 'adjustment', 'transfer',
    'production_consume', 'production_output',
    'purchase', 'sale', 'return', 'scrap', 'initial'
  )),
  item_type         TEXT NOT NULL CHECK (item_type IN ('product', 'raw_material')),
  item_id           TEXT NOT NULL,
  quantity          REAL NOT NULL,
  unit              TEXT NOT NULL,
  unit_price        REAL,
  total_value       REAL,
  stock_before      REAL NOT NULL,
  stock_after       REAL NOT NULL,
  reference_type    TEXT,
  reference_id      TEXT,
  batch_number      TEXT,
  location_from     TEXT,
  location_to       TEXT,
  reason            TEXT,
  notes             TEXT,
  performed_by      TEXT,
  performed_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

  FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
  FOREIGN KEY (performed_by) REFERENCES employees(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_stock_transactions_factory
  ON stock_transactions(factory_id);

CREATE INDEX IF NOT EXISTS idx_stock_transactions_item
  ON stock_transactions(item_type, item_id);

CREATE INDEX IF NOT EXISTS idx_stock_transactions_type
  ON stock_transactions(transaction_type);

CREATE INDEX IF NOT EXISTS idx_stock_transactions_date
  ON stock_transactions(performed_at);

CREATE INDEX IF NOT EXISTS idx_stock_transactions_reference
  ON stock_transactions(reference_type, reference_id);

-- ============================================================================
-- Enhanced Sync Tables for Offline-First
-- ============================================================================

-- Extended sync events table with more tracking fields
CREATE TABLE IF NOT EXISTS _sync_events (
  id                TEXT PRIMARY KEY NOT NULL,
  sequence_num      INTEGER NOT NULL,
  event_type        TEXT NOT NULL,
  entity_type       TEXT NOT NULL,
  entity_id         TEXT NOT NULL,
  data_before       TEXT,
  data_after        TEXT,
  changed_fields    TEXT,
  device_id         TEXT NOT NULL,
  user_id           TEXT,
  session_id        TEXT,
  client_timestamp  TEXT NOT NULL,
  server_timestamp  TEXT,
  sync_status       TEXT NOT NULL DEFAULT 'pending',
  sync_attempts     INTEGER DEFAULT 0,
  last_sync_error   TEXT,
  synced_at         TEXT,
  vector_clock      TEXT NOT NULL,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_sync_events_status
  ON _sync_events(sync_status);

CREATE INDEX IF NOT EXISTS idx_sync_events_entity
  ON _sync_events(entity_type, entity_id);

CREATE INDEX IF NOT EXISTS idx_sync_events_device
  ON _sync_events(device_id);

CREATE INDEX IF NOT EXISTS idx_sync_events_sequence
  ON _sync_events(sequence_num);

CREATE INDEX IF NOT EXISTS idx_sync_events_timestamp
  ON _sync_events(client_timestamp);

-- Sync checkpoints table
CREATE TABLE IF NOT EXISTS _sync_checkpoints (
  id                TEXT PRIMARY KEY NOT NULL,
  device_id         TEXT NOT NULL,
  entity_type       TEXT NOT NULL,
  last_event_id     TEXT,
  last_sequence     INTEGER,
  checkpoint_at     TEXT NOT NULL,
  sync_state        TEXT,

  FOREIGN KEY (device_id) REFERENCES _sync_devices(device_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_checkpoint_device_entity
  ON _sync_checkpoints(device_id, entity_type);

-- Sync conflicts table (enhanced version of _conflict_archive)
CREATE TABLE IF NOT EXISTS _sync_conflicts (
  id                TEXT PRIMARY KEY NOT NULL,
  event_id          TEXT NOT NULL,
  conflict_type     TEXT NOT NULL,
  entity_type       TEXT NOT NULL,
  entity_id         TEXT NOT NULL,
  local_data        TEXT NOT NULL,
  remote_data       TEXT NOT NULL,
  local_timestamp   TEXT NOT NULL,
  remote_timestamp  TEXT NOT NULL,
  local_device_id   TEXT NOT NULL,
  remote_device_id  TEXT NOT NULL,
  resolution        TEXT,
  resolution_reason TEXT,
  resolved_data     TEXT,
  resolved_by       TEXT,
  resolved_at       TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

  FOREIGN KEY (event_id) REFERENCES _sync_events(id)
);

-- ============================================================================
-- Update sync metadata for new tables
-- ============================================================================

INSERT OR IGNORE INTO _sync_metadata (table_name) VALUES
  ('bom'),
  ('bom_items'),
  ('stock_transactions');

-- @DOWN
-- Rollback: Remove all inventory management additions

DROP TABLE IF EXISTS _sync_conflicts;
DROP TABLE IF EXISTS _sync_checkpoints;
DROP TABLE IF EXISTS _sync_events;
DROP TABLE IF EXISTS stock_transactions;
DROP TABLE IF EXISTS bom_items;
DROP TABLE IF EXISTS bom;
