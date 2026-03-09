-- Migration: 20240101000000_initial_schema
-- Description: Initial database schema for udyogOS factory management
-- Author: udyogOS Team
-- Requires: None (first migration)

-- ============================================================================
-- UP MIGRATION
-- ============================================================================

-- Enable required pragmas
PRAGMA foreign_keys = ON;

-- ----------------------------------------------------------------------------
-- Factory Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS factory (
    id                  TEXT PRIMARY KEY NOT NULL,
    name                TEXT NOT NULL,
    industry_type       TEXT,
    address             TEXT,
    city                TEXT,
    state               TEXT,
    country             TEXT DEFAULT 'India',
    phone               TEXT,
    email               TEXT,
    gstin               TEXT,
    logo_path           TEXT,
    currency_code       TEXT NOT NULL DEFAULT 'INR',
    date_format         TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
    fiscal_year_start   TEXT NOT NULL DEFAULT '04-01',
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- ----------------------------------------------------------------------------
-- Machines Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS machines (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    code                TEXT NOT NULL,
    name                TEXT NOT NULL,
    type                TEXT,
    manufacturer        TEXT,
    model               TEXT,
    serial_number       TEXT,
    location            TEXT,
    capacity_per_hour   REAL,
    capacity_unit       TEXT,
    status              TEXT NOT NULL DEFAULT 'active',
    purchase_date       TEXT,
    notes               TEXT,
    is_deleted          INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    UNIQUE (factory_id, code)
);

CREATE INDEX idx_machines_factory_status ON machines(factory_id, status);

-- ----------------------------------------------------------------------------
-- Shifts Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS shifts (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    name                TEXT NOT NULL,
    code                TEXT NOT NULL,
    start_time          TEXT NOT NULL,
    end_time            TEXT NOT NULL,
    break_minutes       INTEGER NOT NULL DEFAULT 0,
    is_overnight        INTEGER NOT NULL DEFAULT 0,
    is_active           INTEGER NOT NULL DEFAULT 1,
    display_order       INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    UNIQUE (factory_id, code)
);

CREATE INDEX idx_shifts_factory_active ON shifts(factory_id, is_active);

-- ----------------------------------------------------------------------------
-- Employees Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS employees (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    employee_code       TEXT NOT NULL,
    name                TEXT NOT NULL,
    phone               TEXT,
    role                TEXT NOT NULL DEFAULT 'operator',
    department          TEXT,
    join_date           TEXT,
    hourly_rate         REAL,
    status              TEXT NOT NULL DEFAULT 'active',
    can_login           INTEGER NOT NULL DEFAULT 0,
    pin_hash            TEXT,
    notes               TEXT,
    is_deleted          INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    UNIQUE (factory_id, employee_code)
);

CREATE INDEX idx_employees_factory_status ON employees(factory_id, status);
CREATE INDEX idx_employees_factory_role ON employees(factory_id, role);

-- ----------------------------------------------------------------------------
-- Shift Assignments Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS shift_assignments (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    employee_id         TEXT NOT NULL,
    machine_id          TEXT,
    shift_id            TEXT NOT NULL,
    assignment_date     TEXT NOT NULL,
    assigned_by         TEXT,
    notes               TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
    FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE SET NULL,
    FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE CASCADE,
    FOREIGN KEY (assigned_by) REFERENCES employees(id) ON DELETE SET NULL,
    UNIQUE (employee_id, assignment_date, shift_id)
);

CREATE INDEX idx_shift_assignments_date ON shift_assignments(factory_id, assignment_date);
CREATE INDEX idx_shift_assignments_machine ON shift_assignments(machine_id, assignment_date, shift_id);

-- ----------------------------------------------------------------------------
-- Products Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS products (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    sku                 TEXT NOT NULL,
    name                TEXT NOT NULL,
    description         TEXT,
    category            TEXT,
    unit                TEXT NOT NULL DEFAULT 'pcs',
    unit_price          REAL,
    cost_price          REAL,
    min_stock_level     REAL,
    current_stock       REAL NOT NULL DEFAULT 0,
    hsn_code            TEXT,
    is_active           INTEGER NOT NULL DEFAULT 1,
    is_deleted          INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    UNIQUE (factory_id, sku)
);

CREATE INDEX idx_products_factory_category ON products(factory_id, category);
CREATE INDEX idx_products_factory_active ON products(factory_id, is_active);

-- ----------------------------------------------------------------------------
-- Raw Materials Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS raw_materials (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    sku                 TEXT NOT NULL,
    name                TEXT NOT NULL,
    description         TEXT,
    category            TEXT,
    unit                TEXT NOT NULL DEFAULT 'kg',
    unit_cost           REAL,
    min_stock_level     REAL,
    current_stock       REAL NOT NULL DEFAULT 0,
    supplier_name       TEXT,
    supplier_contact    TEXT,
    lead_time_days      INTEGER,
    is_active           INTEGER NOT NULL DEFAULT 1,
    is_deleted          INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    UNIQUE (factory_id, sku)
);

CREATE INDEX idx_raw_materials_factory_category ON raw_materials(factory_id, category);

-- ----------------------------------------------------------------------------
-- Bill of Materials Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bill_of_materials (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    product_id          TEXT NOT NULL,
    raw_material_id     TEXT NOT NULL,
    quantity_required   REAL NOT NULL,
    unit                TEXT NOT NULL,
    wastage_percent     REAL NOT NULL DEFAULT 0,
    is_optional         INTEGER NOT NULL DEFAULT 0,
    notes               TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    FOREIGN KEY (raw_material_id) REFERENCES raw_materials(id) ON DELETE CASCADE,
    UNIQUE (product_id, raw_material_id)
);

CREATE INDEX idx_bom_product ON bill_of_materials(product_id);
CREATE INDEX idx_bom_material ON bill_of_materials(raw_material_id);

-- ----------------------------------------------------------------------------
-- Clients Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clients (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    code                TEXT NOT NULL,
    name                TEXT NOT NULL,
    contact_person      TEXT,
    phone               TEXT,
    email               TEXT,
    address             TEXT,
    city                TEXT,
    state               TEXT,
    gstin               TEXT,
    payment_terms       TEXT,
    credit_limit        REAL,
    notes               TEXT,
    is_active           INTEGER NOT NULL DEFAULT 1,
    is_deleted          INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    UNIQUE (factory_id, code)
);

CREATE INDEX idx_clients_factory_active ON clients(factory_id, is_active);

-- ----------------------------------------------------------------------------
-- Orders Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    order_number        TEXT NOT NULL,
    client_id           TEXT NOT NULL,
    order_date          TEXT NOT NULL,
    expected_date       TEXT,
    status              TEXT NOT NULL DEFAULT 'pending',
    priority            TEXT NOT NULL DEFAULT 'normal',
    total_amount        REAL,
    notes               TEXT,
    completed_date      TEXT,
    shipped_date        TEXT,
    created_by          TEXT,
    is_deleted          INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT,
    FOREIGN KEY (created_by) REFERENCES employees(id) ON DELETE SET NULL,
    UNIQUE (factory_id, order_number),
    CHECK (status IN ('pending', 'confirmed', 'in_progress', 'completed', 'shipped', 'cancelled')),
    CHECK (priority IN ('low', 'normal', 'high', 'urgent'))
);

CREATE INDEX idx_orders_factory_status ON orders(factory_id, status);
CREATE INDEX idx_orders_client ON orders(factory_id, client_id);
CREATE INDEX idx_orders_deadline ON orders(factory_id, expected_date);

-- ----------------------------------------------------------------------------
-- Order Items Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS order_items (
    id                  TEXT PRIMARY KEY NOT NULL,
    order_id            TEXT NOT NULL,
    product_id          TEXT NOT NULL,
    quantity_ordered    REAL NOT NULL,
    quantity_produced   REAL NOT NULL DEFAULT 0,
    quantity_shipped    REAL NOT NULL DEFAULT 0,
    unit                TEXT NOT NULL,
    unit_price          REAL,
    line_total          REAL,
    notes               TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
    UNIQUE (order_id, product_id)
);

CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_order_items_product ON order_items(product_id);

-- ----------------------------------------------------------------------------
-- Inventory Transactions Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS inventory_transactions (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    item_type           TEXT NOT NULL,
    item_id             TEXT NOT NULL,
    transaction_type    TEXT NOT NULL,
    quantity            REAL NOT NULL,
    unit                TEXT NOT NULL,
    unit_cost           REAL,
    reference_type      TEXT,
    reference_id        TEXT,
    transaction_date    TEXT NOT NULL,
    performed_by        TEXT,
    reason              TEXT,
    batch_number        TEXT,
    balance_after       REAL NOT NULL,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    FOREIGN KEY (performed_by) REFERENCES employees(id) ON DELETE SET NULL,
    CHECK (item_type IN ('product', 'raw_material')),
    CHECK (transaction_type IN ('stock_in', 'stock_out', 'adjustment', 'wastage', 'production_consume', 'production_output'))
);

CREATE INDEX idx_inventory_item ON inventory_transactions(factory_id, item_type, item_id);
CREATE INDEX idx_inventory_date ON inventory_transactions(factory_id, transaction_date);
CREATE INDEX idx_inventory_type ON inventory_transactions(factory_id, transaction_type);

-- ----------------------------------------------------------------------------
-- Production Logs Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS production_logs (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    production_date     TEXT NOT NULL,
    shift_id            TEXT NOT NULL,
    machine_id          TEXT,
    product_id          TEXT NOT NULL,
    operator_id         TEXT,
    quantity_produced   REAL NOT NULL,
    quantity_rejected   REAL NOT NULL DEFAULT 0,
    quantity_wasted     REAL NOT NULL DEFAULT 0,
    unit                TEXT NOT NULL,
    order_id            TEXT,
    start_time          TEXT,
    end_time            TEXT,
    downtime_minutes    INTEGER NOT NULL DEFAULT 0,
    downtime_reason     TEXT,
    notes               TEXT,
    verified_by         TEXT,
    verified_at         TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE RESTRICT,
    FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE SET NULL,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
    FOREIGN KEY (operator_id) REFERENCES employees(id) ON DELETE SET NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL,
    FOREIGN KEY (verified_by) REFERENCES employees(id) ON DELETE SET NULL
);

CREATE INDEX idx_production_date ON production_logs(factory_id, production_date);
CREATE INDEX idx_production_product ON production_logs(factory_id, product_id, production_date);
CREATE INDEX idx_production_machine ON production_logs(factory_id, machine_id, production_date);

-- ----------------------------------------------------------------------------
-- Sync Infrastructure Tables
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS _sync_devices (
    device_id           TEXT PRIMARY KEY NOT NULL,
    device_name         TEXT,
    platform            TEXT,
    app_version         TEXT,
    registered_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    last_sync_at        TEXT,
    sync_server_url     TEXT,
    sync_enabled        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS _change_log (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    table_name          TEXT NOT NULL,
    row_id              TEXT NOT NULL,
    operation           TEXT NOT NULL,
    data_json           TEXT NOT NULL,
    changed_columns     TEXT,
    device_id           TEXT NOT NULL,
    user_role           TEXT,
    user_id             TEXT,
    timestamp           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now')),
    synced              INTEGER NOT NULL DEFAULT 0,
    sync_attempts       INTEGER NOT NULL DEFAULT 0,
    sync_error          TEXT,
    CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE'))
);

CREATE INDEX idx_changelog_pending ON _change_log(synced, timestamp);
CREATE INDEX idx_changelog_table_row ON _change_log(table_name, row_id);

CREATE TABLE IF NOT EXISTS _conflict_archive (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    table_name          TEXT NOT NULL,
    row_id              TEXT NOT NULL,
    local_data          TEXT NOT NULL,
    remote_data         TEXT NOT NULL,
    local_timestamp     TEXT NOT NULL,
    remote_timestamp    TEXT NOT NULL,
    local_device_id     TEXT NOT NULL,
    remote_device_id    TEXT NOT NULL,
    resolution          TEXT NOT NULL,
    resolution_reason   TEXT,
    winning_data        TEXT NOT NULL,
    resolved_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS _sync_metadata (
    table_name          TEXT PRIMARY KEY NOT NULL,
    last_pulled_at      TEXT,
    last_pushed_at      TEXT,
    server_version      INTEGER NOT NULL DEFAULT 0
);

-- Initialize sync metadata
INSERT INTO _sync_metadata (table_name) VALUES
    ('factory'), ('machines'), ('shifts'), ('employees'), ('shift_assignments'),
    ('products'), ('raw_materials'), ('bill_of_materials'), ('inventory_transactions'),
    ('production_logs'), ('clients'), ('orders'), ('order_items');

-- ============================================================================
-- DOWN MIGRATION (Rollback)
-- ============================================================================
-- @DOWN

-- Drop sync tables
DROP TABLE IF EXISTS _sync_metadata;
DROP TABLE IF EXISTS _conflict_archive;
DROP TABLE IF EXISTS _change_log;
DROP TABLE IF EXISTS _sync_devices;

-- Drop core tables in reverse dependency order
DROP TABLE IF EXISTS production_logs;
DROP TABLE IF EXISTS inventory_transactions;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS clients;
DROP TABLE IF EXISTS bill_of_materials;
DROP TABLE IF EXISTS raw_materials;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS shift_assignments;
DROP TABLE IF EXISTS employees;
DROP TABLE IF EXISTS shifts;
DROP TABLE IF EXISTS machines;
DROP TABLE IF EXISTS factory;
