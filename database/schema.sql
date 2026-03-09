-- ============================================================================
-- udyogOS Factory Management System - SQLite Schema
-- ============================================================================
-- Version: 1.0.0
-- Offline-first with sync support
-- ============================================================================

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA cache_size = -64000;  -- 64MB cache
PRAGMA temp_store = MEMORY;

-- ============================================================================
-- SECTION 1: CORE SETUP TABLES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Factory: Root entity for business identity
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS factory (
    id                  TEXT PRIMARY KEY NOT NULL,
    name                TEXT NOT NULL,
    industry_type       TEXT,                           -- textile/plastic/fmcg/metal/etc
    address             TEXT,
    city                TEXT,
    state               TEXT,
    country             TEXT DEFAULT 'India',
    phone               TEXT,
    email               TEXT,
    gstin               TEXT,                           -- Tax ID (GST/VAT)
    logo_path           TEXT,                           -- Path to logo image
    currency_code       TEXT NOT NULL DEFAULT 'INR',
    date_format         TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
    fiscal_year_start   TEXT NOT NULL DEFAULT '04-01', -- MM-DD
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- ----------------------------------------------------------------------------
-- Machines: Equipment/machinery registry
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS machines (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    code                TEXT NOT NULL,                  -- Machine code (M-001)
    name                TEXT NOT NULL,
    type                TEXT,                           -- Machine category
    manufacturer        TEXT,
    model               TEXT,
    serial_number       TEXT,
    location            TEXT,                           -- Floor/area/line
    capacity_per_hour   REAL,
    capacity_unit       TEXT,                           -- pcs/kg/meters
    status              TEXT NOT NULL DEFAULT 'active', -- active/maintenance/retired
    purchase_date       TEXT,
    notes               TEXT,
    is_deleted          INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    UNIQUE (factory_id, code)
);

CREATE INDEX IF NOT EXISTS idx_machines_factory_status ON machines(factory_id, status);
CREATE INDEX IF NOT EXISTS idx_machines_factory_type ON machines(factory_id, type);

-- ----------------------------------------------------------------------------
-- Shifts: Working shift definitions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS shifts (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    name                TEXT NOT NULL,                  -- Morning/Evening/Night
    code                TEXT NOT NULL,                  -- S1/S2/S3
    start_time          TEXT NOT NULL,                  -- HH:MM (24hr)
    end_time            TEXT NOT NULL,                  -- HH:MM (24hr)
    break_minutes       INTEGER NOT NULL DEFAULT 0,
    is_overnight        INTEGER NOT NULL DEFAULT 0,     -- Crosses midnight
    is_active           INTEGER NOT NULL DEFAULT 1,
    display_order       INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    UNIQUE (factory_id, code)
);

CREATE INDEX IF NOT EXISTS idx_shifts_factory_active ON shifts(factory_id, is_active);

-- ============================================================================
-- SECTION 2: HUMAN RESOURCES TABLES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Employees: Worker registry
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS employees (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    employee_code       TEXT NOT NULL,                  -- E-001
    name                TEXT NOT NULL,
    phone               TEXT,
    role                TEXT NOT NULL DEFAULT 'operator', -- operator/supervisor/admin/manager
    department          TEXT,
    join_date           TEXT,
    hourly_rate         REAL,
    status              TEXT NOT NULL DEFAULT 'active', -- active/inactive/terminated
    can_login           INTEGER NOT NULL DEFAULT 0,
    pin_hash            TEXT,                           -- Hashed PIN for app login
    notes               TEXT,
    is_deleted          INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    UNIQUE (factory_id, employee_code)
);

CREATE INDEX IF NOT EXISTS idx_employees_factory_status ON employees(factory_id, status);
CREATE INDEX IF NOT EXISTS idx_employees_factory_role ON employees(factory_id, role);
CREATE INDEX IF NOT EXISTS idx_employees_can_login ON employees(factory_id, can_login) WHERE can_login = 1;

-- ----------------------------------------------------------------------------
-- Shift Assignments: Daily employee-machine-shift mapping
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS shift_assignments (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    employee_id         TEXT NOT NULL,
    machine_id          TEXT,                           -- NULL for non-machine roles
    shift_id            TEXT NOT NULL,
    assignment_date     TEXT NOT NULL,                  -- YYYY-MM-DD
    assigned_by         TEXT,                           -- Supervisor who assigned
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

CREATE INDEX IF NOT EXISTS idx_shift_assignments_date ON shift_assignments(factory_id, assignment_date);
CREATE INDEX IF NOT EXISTS idx_shift_assignments_machine ON shift_assignments(machine_id, assignment_date, shift_id);
CREATE INDEX IF NOT EXISTS idx_shift_assignments_employee ON shift_assignments(employee_id, assignment_date);

-- ============================================================================
-- SECTION 3: PRODUCT & MATERIAL TABLES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Products: Finished goods manufactured
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS products (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    sku                 TEXT NOT NULL,                  -- Stock Keeping Unit
    name                TEXT NOT NULL,
    description         TEXT,
    category            TEXT,
    unit                TEXT NOT NULL DEFAULT 'pcs',    -- pcs/kg/meters/liters
    unit_price          REAL,                           -- Selling price
    cost_price          REAL,
    min_stock_level     REAL,                           -- Reorder point
    current_stock       REAL NOT NULL DEFAULT 0,        -- Denormalized balance
    hsn_code            TEXT,                           -- Tax classification
    is_active           INTEGER NOT NULL DEFAULT 1,
    is_deleted          INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    UNIQUE (factory_id, sku)
);

CREATE INDEX IF NOT EXISTS idx_products_factory_category ON products(factory_id, category);
CREATE INDEX IF NOT EXISTS idx_products_factory_active ON products(factory_id, is_active);
CREATE INDEX IF NOT EXISTS idx_products_low_stock ON products(factory_id, current_stock, min_stock_level)
    WHERE min_stock_level IS NOT NULL AND current_stock <= min_stock_level;

-- ----------------------------------------------------------------------------
-- Raw Materials: Input materials for production
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS raw_materials (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    sku                 TEXT NOT NULL,                  -- Material code
    name                TEXT NOT NULL,
    description         TEXT,
    category            TEXT,
    unit                TEXT NOT NULL DEFAULT 'kg',     -- kg/meters/liters/pcs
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

CREATE INDEX IF NOT EXISTS idx_raw_materials_factory_category ON raw_materials(factory_id, category);
CREATE INDEX IF NOT EXISTS idx_raw_materials_low_stock ON raw_materials(factory_id, current_stock, min_stock_level)
    WHERE min_stock_level IS NOT NULL AND current_stock <= min_stock_level;

-- ----------------------------------------------------------------------------
-- Bill of Materials: Product recipes (what makes a product)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bill_of_materials (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    product_id          TEXT NOT NULL,
    raw_material_id     TEXT NOT NULL,
    quantity_required   REAL NOT NULL,                  -- Per unit of product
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

CREATE INDEX IF NOT EXISTS idx_bom_product ON bill_of_materials(product_id);
CREATE INDEX IF NOT EXISTS idx_bom_material ON bill_of_materials(raw_material_id);

-- ============================================================================
-- SECTION 4: INVENTORY TABLES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Inventory Transactions: All stock movements
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS inventory_transactions (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    item_type           TEXT NOT NULL,                  -- 'product' or 'raw_material'
    item_id             TEXT NOT NULL,                  -- FK to products or raw_materials
    transaction_type    TEXT NOT NULL,                  -- stock_in/stock_out/adjustment/
                                                        -- wastage/production_consume/production_output
    quantity            REAL NOT NULL,                  -- Positive=in, Negative=out
    unit                TEXT NOT NULL,
    unit_cost           REAL,                           -- Cost at transaction time
    reference_type      TEXT,                           -- order/production/purchase/manual
    reference_id        TEXT,                           -- FK to related record
    transaction_date    TEXT NOT NULL,                  -- YYYY-MM-DD
    performed_by        TEXT,                           -- FK to employees
    reason              TEXT,
    batch_number        TEXT,
    balance_after       REAL NOT NULL,                  -- Running balance
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    FOREIGN KEY (performed_by) REFERENCES employees(id) ON DELETE SET NULL,

    CHECK (item_type IN ('product', 'raw_material')),
    CHECK (transaction_type IN ('stock_in', 'stock_out', 'adjustment', 'wastage',
                                 'production_consume', 'production_output'))
);

CREATE INDEX IF NOT EXISTS idx_inventory_item ON inventory_transactions(factory_id, item_type, item_id);
CREATE INDEX IF NOT EXISTS idx_inventory_date ON inventory_transactions(factory_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_inventory_type ON inventory_transactions(factory_id, transaction_type);
CREATE INDEX IF NOT EXISTS idx_inventory_reference ON inventory_transactions(reference_type, reference_id);
CREATE INDEX IF NOT EXISTS idx_inventory_batch ON inventory_transactions(batch_number) WHERE batch_number IS NOT NULL;

-- ============================================================================
-- SECTION 5: PRODUCTION TABLES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Production Logs: Daily production records
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS production_logs (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    production_date     TEXT NOT NULL,                  -- YYYY-MM-DD
    shift_id            TEXT NOT NULL,
    machine_id          TEXT,
    product_id          TEXT NOT NULL,
    operator_id         TEXT,
    quantity_produced   REAL NOT NULL,                  -- Good output
    quantity_rejected   REAL NOT NULL DEFAULT 0,
    quantity_wasted     REAL NOT NULL DEFAULT 0,
    unit                TEXT NOT NULL,
    order_id            TEXT,                           -- If for specific order
    start_time          TEXT,                           -- HH:MM
    end_time            TEXT,                           -- HH:MM
    downtime_minutes    INTEGER NOT NULL DEFAULT 0,
    downtime_reason     TEXT,
    notes               TEXT,
    verified_by         TEXT,                           -- Supervisor verification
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

CREATE INDEX IF NOT EXISTS idx_production_date ON production_logs(factory_id, production_date);
CREATE INDEX IF NOT EXISTS idx_production_product ON production_logs(factory_id, product_id, production_date);
CREATE INDEX IF NOT EXISTS idx_production_machine ON production_logs(factory_id, machine_id, production_date);
CREATE INDEX IF NOT EXISTS idx_production_operator ON production_logs(operator_id, production_date);
CREATE INDEX IF NOT EXISTS idx_production_order ON production_logs(order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_production_shift ON production_logs(factory_id, shift_id, production_date);

-- ============================================================================
-- SECTION 6: CLIENT & ORDER TABLES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Clients: Customer registry
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clients (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    code                TEXT NOT NULL,                  -- C-001
    name                TEXT NOT NULL,
    contact_person      TEXT,
    phone               TEXT,
    email               TEXT,
    address             TEXT,
    city                TEXT,
    state               TEXT,
    gstin               TEXT,
    payment_terms       TEXT,                           -- Net 30/COD/etc
    credit_limit        REAL,
    notes               TEXT,
    is_active           INTEGER NOT NULL DEFAULT 1,
    is_deleted          INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    UNIQUE (factory_id, code)
);

CREATE INDEX IF NOT EXISTS idx_clients_factory_active ON clients(factory_id, is_active);
CREATE INDEX IF NOT EXISTS idx_clients_name ON clients(factory_id, name);

-- ----------------------------------------------------------------------------
-- Orders: Customer orders
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    order_number        TEXT NOT NULL,                  -- ORD-001
    client_id           TEXT NOT NULL,
    order_date          TEXT NOT NULL,                  -- YYYY-MM-DD
    expected_date       TEXT,                           -- Deadline
    status              TEXT NOT NULL DEFAULT 'pending', -- pending/confirmed/in_progress/
                                                         -- completed/shipped/cancelled
    priority            TEXT NOT NULL DEFAULT 'normal', -- low/normal/high/urgent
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

CREATE INDEX IF NOT EXISTS idx_orders_factory_status ON orders(factory_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_client ON orders(factory_id, client_id);
CREATE INDEX IF NOT EXISTS idx_orders_deadline ON orders(factory_id, expected_date) WHERE status NOT IN ('completed', 'shipped', 'cancelled');
CREATE INDEX IF NOT EXISTS idx_orders_date ON orders(factory_id, order_date);
CREATE INDEX IF NOT EXISTS idx_orders_priority ON orders(factory_id, priority, status) WHERE status NOT IN ('completed', 'shipped', 'cancelled');

-- ----------------------------------------------------------------------------
-- Order Items: Line items for each order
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

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON order_items(product_id);
CREATE INDEX IF NOT EXISTS idx_order_items_pending ON order_items(product_id, quantity_ordered, quantity_produced)
    WHERE quantity_produced < quantity_ordered;

-- ============================================================================
-- SECTION 7: SYNC INFRASTRUCTURE TABLES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Sync Devices: Track device identity for sync
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS _sync_devices (
    device_id           TEXT PRIMARY KEY NOT NULL,
    device_name         TEXT,
    platform            TEXT,                           -- windows/mac/linux
    app_version         TEXT,
    registered_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    last_sync_at        TEXT,
    sync_server_url     TEXT,
    sync_enabled        INTEGER NOT NULL DEFAULT 0
);

-- ----------------------------------------------------------------------------
-- Change Log: Event log for offline-first sync
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS _change_log (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    table_name          TEXT NOT NULL,
    row_id              TEXT NOT NULL,
    operation           TEXT NOT NULL,                  -- INSERT/UPDATE/DELETE
    data_json           TEXT NOT NULL,                  -- Full row as JSON
    changed_columns     TEXT,                           -- JSON array of changed columns
    device_id           TEXT NOT NULL,
    user_role           TEXT,                           -- operator/supervisor/admin
    user_id             TEXT,                           -- Employee who made change
    timestamp           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now')),
    synced              INTEGER NOT NULL DEFAULT 0,     -- 0=pending, 1=synced
    sync_attempts       INTEGER NOT NULL DEFAULT 0,
    sync_error          TEXT,

    CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE'))
);

CREATE INDEX IF NOT EXISTS idx_changelog_pending ON _change_log(synced, timestamp) WHERE synced = 0;
CREATE INDEX IF NOT EXISTS idx_changelog_table_row ON _change_log(table_name, row_id);
CREATE INDEX IF NOT EXISTS idx_changelog_timestamp ON _change_log(timestamp);

-- ----------------------------------------------------------------------------
-- Conflict Archive: Store resolved conflicts for audit
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS _conflict_archive (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    table_name          TEXT NOT NULL,
    row_id              TEXT NOT NULL,
    local_data          TEXT NOT NULL,                  -- Local version JSON
    remote_data         TEXT NOT NULL,                  -- Remote version JSON
    local_timestamp     TEXT NOT NULL,
    remote_timestamp    TEXT NOT NULL,
    local_device_id     TEXT NOT NULL,
    remote_device_id    TEXT NOT NULL,
    resolution          TEXT NOT NULL,                  -- local_wins/remote_wins
    resolution_reason   TEXT,                           -- timestamp/role_priority/manual
    winning_data        TEXT NOT NULL,                  -- Final applied data
    resolved_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_conflicts_table_row ON _conflict_archive(table_name, row_id);
CREATE INDEX IF NOT EXISTS idx_conflicts_date ON _conflict_archive(resolved_at);

-- ----------------------------------------------------------------------------
-- Sync Metadata: Track sync state per table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS _sync_metadata (
    table_name          TEXT PRIMARY KEY NOT NULL,
    last_pulled_at      TEXT,                           -- Last pull from server
    last_pushed_at      TEXT,                           -- Last push to server
    server_version      INTEGER NOT NULL DEFAULT 0      -- Server's version number
);

-- Initialize sync metadata for all tables
INSERT OR IGNORE INTO _sync_metadata (table_name) VALUES
    ('factory'),
    ('machines'),
    ('shifts'),
    ('employees'),
    ('shift_assignments'),
    ('products'),
    ('raw_materials'),
    ('bill_of_materials'),
    ('inventory_transactions'),
    ('production_logs'),
    ('clients'),
    ('orders'),
    ('order_items');

-- ============================================================================
-- SECTION 8: TRIGGERS FOR CHANGE TRACKING (Offline-First Sync)
-- ============================================================================

-- Get current device ID (must be set in app initialization)
-- We use a simple approach: store device_id in _sync_devices and reference it

-- ----------------------------------------------------------------------------
-- FACTORY Triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_factory_insert AFTER INSERT ON factory
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'factory', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'name', NEW.name, 'industry_type', NEW.industry_type,
               'address', NEW.address, 'city', NEW.city, 'state', NEW.state,
               'country', NEW.country, 'phone', NEW.phone, 'email', NEW.email,
               'gstin', NEW.gstin, 'currency_code', NEW.currency_code,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_factory_update AFTER UPDATE ON factory
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'factory', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'name', NEW.name, 'industry_type', NEW.industry_type,
               'address', NEW.address, 'city', NEW.city, 'state', NEW.state,
               'country', NEW.country, 'phone', NEW.phone, 'email', NEW.email,
               'gstin', NEW.gstin, 'currency_code', NEW.currency_code,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ----------------------------------------------------------------------------
-- MACHINES Triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_machines_insert AFTER INSERT ON machines
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'machines', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id, 'code', NEW.code,
               'name', NEW.name, 'type', NEW.type, 'status', NEW.status,
               'location', NEW.location, 'capacity_per_hour', NEW.capacity_per_hour,
               'capacity_unit', NEW.capacity_unit, 'is_deleted', NEW.is_deleted,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_machines_update AFTER UPDATE ON machines
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'machines', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id, 'code', NEW.code,
               'name', NEW.name, 'type', NEW.type, 'status', NEW.status,
               'location', NEW.location, 'capacity_per_hour', NEW.capacity_per_hour,
               'capacity_unit', NEW.capacity_unit, 'is_deleted', NEW.is_deleted,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_machines_delete AFTER DELETE ON machines
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'machines', OLD.id, 'DELETE',
           json_object('id', OLD.id),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ----------------------------------------------------------------------------
-- EMPLOYEES Triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_employees_insert AFTER INSERT ON employees
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'employees', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id, 'employee_code', NEW.employee_code,
               'name', NEW.name, 'phone', NEW.phone, 'role', NEW.role,
               'department', NEW.department, 'status', NEW.status,
               'can_login', NEW.can_login, 'is_deleted', NEW.is_deleted,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_employees_update AFTER UPDATE ON employees
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'employees', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id, 'employee_code', NEW.employee_code,
               'name', NEW.name, 'phone', NEW.phone, 'role', NEW.role,
               'department', NEW.department, 'status', NEW.status,
               'can_login', NEW.can_login, 'is_deleted', NEW.is_deleted,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ----------------------------------------------------------------------------
-- SHIFTS Triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_shifts_insert AFTER INSERT ON shifts
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'shifts', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id, 'name', NEW.name,
               'code', NEW.code, 'start_time', NEW.start_time, 'end_time', NEW.end_time,
               'break_minutes', NEW.break_minutes, 'is_overnight', NEW.is_overnight,
               'is_active', NEW.is_active, 'display_order', NEW.display_order,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_shifts_update AFTER UPDATE ON shifts
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'shifts', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id, 'name', NEW.name,
               'code', NEW.code, 'start_time', NEW.start_time, 'end_time', NEW.end_time,
               'break_minutes', NEW.break_minutes, 'is_overnight', NEW.is_overnight,
               'is_active', NEW.is_active, 'display_order', NEW.display_order,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ----------------------------------------------------------------------------
-- PRODUCTS Triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_products_insert AFTER INSERT ON products
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'products', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id, 'sku', NEW.sku,
               'name', NEW.name, 'description', NEW.description, 'category', NEW.category,
               'unit', NEW.unit, 'unit_price', NEW.unit_price, 'cost_price', NEW.cost_price,
               'min_stock_level', NEW.min_stock_level, 'current_stock', NEW.current_stock,
               'is_active', NEW.is_active, 'is_deleted', NEW.is_deleted,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_products_update AFTER UPDATE ON products
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'products', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id, 'sku', NEW.sku,
               'name', NEW.name, 'description', NEW.description, 'category', NEW.category,
               'unit', NEW.unit, 'unit_price', NEW.unit_price, 'cost_price', NEW.cost_price,
               'min_stock_level', NEW.min_stock_level, 'current_stock', NEW.current_stock,
               'is_active', NEW.is_active, 'is_deleted', NEW.is_deleted,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ----------------------------------------------------------------------------
-- RAW_MATERIALS Triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_raw_materials_insert AFTER INSERT ON raw_materials
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'raw_materials', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id, 'sku', NEW.sku,
               'name', NEW.name, 'description', NEW.description, 'category', NEW.category,
               'unit', NEW.unit, 'unit_cost', NEW.unit_cost,
               'min_stock_level', NEW.min_stock_level, 'current_stock', NEW.current_stock,
               'supplier_name', NEW.supplier_name, 'is_active', NEW.is_active,
               'is_deleted', NEW.is_deleted,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_raw_materials_update AFTER UPDATE ON raw_materials
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'raw_materials', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id, 'sku', NEW.sku,
               'name', NEW.name, 'description', NEW.description, 'category', NEW.category,
               'unit', NEW.unit, 'unit_cost', NEW.unit_cost,
               'min_stock_level', NEW.min_stock_level, 'current_stock', NEW.current_stock,
               'supplier_name', NEW.supplier_name, 'is_active', NEW.is_active,
               'is_deleted', NEW.is_deleted,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ----------------------------------------------------------------------------
-- PRODUCTION_LOGS Triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_production_logs_insert AFTER INSERT ON production_logs
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'production_logs', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'production_date', NEW.production_date, 'shift_id', NEW.shift_id,
               'machine_id', NEW.machine_id, 'product_id', NEW.product_id,
               'operator_id', NEW.operator_id, 'quantity_produced', NEW.quantity_produced,
               'quantity_rejected', NEW.quantity_rejected, 'quantity_wasted', NEW.quantity_wasted,
               'unit', NEW.unit, 'order_id', NEW.order_id,
               'downtime_minutes', NEW.downtime_minutes, 'notes', NEW.notes,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_production_logs_update AFTER UPDATE ON production_logs
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'production_logs', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'production_date', NEW.production_date, 'shift_id', NEW.shift_id,
               'machine_id', NEW.machine_id, 'product_id', NEW.product_id,
               'operator_id', NEW.operator_id, 'quantity_produced', NEW.quantity_produced,
               'quantity_rejected', NEW.quantity_rejected, 'quantity_wasted', NEW.quantity_wasted,
               'unit', NEW.unit, 'order_id', NEW.order_id,
               'downtime_minutes', NEW.downtime_minutes, 'notes', NEW.notes,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ----------------------------------------------------------------------------
-- ORDERS Triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_orders_insert AFTER INSERT ON orders
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'orders', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'order_number', NEW.order_number, 'client_id', NEW.client_id,
               'order_date', NEW.order_date, 'expected_date', NEW.expected_date,
               'status', NEW.status, 'priority', NEW.priority,
               'total_amount', NEW.total_amount, 'notes', NEW.notes,
               'is_deleted', NEW.is_deleted,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_orders_update AFTER UPDATE ON orders
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'orders', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'order_number', NEW.order_number, 'client_id', NEW.client_id,
               'order_date', NEW.order_date, 'expected_date', NEW.expected_date,
               'status', NEW.status, 'priority', NEW.priority,
               'total_amount', NEW.total_amount, 'notes', NEW.notes,
               'completed_date', NEW.completed_date, 'shipped_date', NEW.shipped_date,
               'is_deleted', NEW.is_deleted,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ----------------------------------------------------------------------------
-- CLIENTS Triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_clients_insert AFTER INSERT ON clients
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'clients', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'code', NEW.code, 'name', NEW.name,
               'contact_person', NEW.contact_person, 'phone', NEW.phone,
               'email', NEW.email, 'address', NEW.address,
               'city', NEW.city, 'gstin', NEW.gstin,
               'is_active', NEW.is_active, 'is_deleted', NEW.is_deleted,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_clients_update AFTER UPDATE ON clients
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'clients', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'code', NEW.code, 'name', NEW.name,
               'contact_person', NEW.contact_person, 'phone', NEW.phone,
               'email', NEW.email, 'address', NEW.address,
               'city', NEW.city, 'gstin', NEW.gstin,
               'is_active', NEW.is_active, 'is_deleted', NEW.is_deleted,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ----------------------------------------------------------------------------
-- INVENTORY_TRANSACTIONS Triggers (Insert only - transactions are immutable)
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_inventory_transactions_insert AFTER INSERT ON inventory_transactions
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'inventory_transactions', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'item_type', NEW.item_type, 'item_id', NEW.item_id,
               'transaction_type', NEW.transaction_type, 'quantity', NEW.quantity,
               'unit', NEW.unit, 'unit_cost', NEW.unit_cost,
               'reference_type', NEW.reference_type, 'reference_id', NEW.reference_id,
               'transaction_date', NEW.transaction_date, 'performed_by', NEW.performed_by,
               'reason', NEW.reason, 'batch_number', NEW.batch_number,
               'balance_after', NEW.balance_after, 'created_at', NEW.created_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ----------------------------------------------------------------------------
-- SHIFT_ASSIGNMENTS Triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_shift_assignments_insert AFTER INSERT ON shift_assignments
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'shift_assignments', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'employee_id', NEW.employee_id, 'machine_id', NEW.machine_id,
               'shift_id', NEW.shift_id, 'assignment_date', NEW.assignment_date,
               'assigned_by', NEW.assigned_by, 'notes', NEW.notes,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_shift_assignments_update AFTER UPDATE ON shift_assignments
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'shift_assignments', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'employee_id', NEW.employee_id, 'machine_id', NEW.machine_id,
               'shift_id', NEW.shift_id, 'assignment_date', NEW.assignment_date,
               'assigned_by', NEW.assigned_by, 'notes', NEW.notes,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_shift_assignments_delete AFTER DELETE ON shift_assignments
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'shift_assignments', OLD.id, 'DELETE',
           json_object('id', OLD.id),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ----------------------------------------------------------------------------
-- ORDER_ITEMS Triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_order_items_insert AFTER INSERT ON order_items
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'order_items', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'order_id', NEW.order_id,
               'product_id', NEW.product_id, 'quantity_ordered', NEW.quantity_ordered,
               'quantity_produced', NEW.quantity_produced, 'quantity_shipped', NEW.quantity_shipped,
               'unit', NEW.unit, 'unit_price', NEW.unit_price, 'line_total', NEW.line_total,
               'notes', NEW.notes,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_order_items_update AFTER UPDATE ON order_items
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'order_items', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'order_id', NEW.order_id,
               'product_id', NEW.product_id, 'quantity_ordered', NEW.quantity_ordered,
               'quantity_produced', NEW.quantity_produced, 'quantity_shipped', NEW.quantity_shipped,
               'unit', NEW.unit, 'unit_price', NEW.unit_price, 'line_total', NEW.line_total,
               'notes', NEW.notes,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ----------------------------------------------------------------------------
-- BOM Triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_bom_insert AFTER INSERT ON bill_of_materials
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'bill_of_materials', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'product_id', NEW.product_id, 'raw_material_id', NEW.raw_material_id,
               'quantity_required', NEW.quantity_required, 'unit', NEW.unit,
               'wastage_percent', NEW.wastage_percent, 'is_optional', NEW.is_optional,
               'notes', NEW.notes,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_bom_update AFTER UPDATE ON bill_of_materials
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'bill_of_materials', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'product_id', NEW.product_id, 'raw_material_id', NEW.raw_material_id,
               'quantity_required', NEW.quantity_required, 'unit', NEW.unit,
               'wastage_percent', NEW.wastage_percent, 'is_optional', NEW.is_optional,
               'notes', NEW.notes,
               'created_at', NEW.created_at, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_bom_delete AFTER DELETE ON bill_of_materials
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'bill_of_materials', OLD.id, 'DELETE',
           json_object('id', OLD.id),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ============================================================================
-- SECTION 9: VIEWS FOR COMMON QUERIES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- View: Active Machines with Factory Info
-- ----------------------------------------------------------------------------
CREATE VIEW IF NOT EXISTS v_active_machines AS
SELECT
    m.id,
    m.code,
    m.name,
    m.type,
    m.location,
    m.capacity_per_hour,
    m.capacity_unit,
    m.status,
    f.name AS factory_name
FROM machines m
JOIN factory f ON m.factory_id = f.id
WHERE m.is_deleted = 0 AND m.status = 'active';

-- ----------------------------------------------------------------------------
-- View: Current Stock Levels (Products)
-- ----------------------------------------------------------------------------
CREATE VIEW IF NOT EXISTS v_product_stock AS
SELECT
    p.id,
    p.sku,
    p.name,
    p.category,
    p.unit,
    p.current_stock,
    p.min_stock_level,
    CASE
        WHEN p.min_stock_level IS NOT NULL AND p.current_stock <= p.min_stock_level
        THEN 1 ELSE 0
    END AS is_low_stock,
    p.unit_price,
    p.current_stock * COALESCE(p.cost_price, 0) AS stock_value
FROM products p
WHERE p.is_deleted = 0 AND p.is_active = 1;

-- ----------------------------------------------------------------------------
-- View: Current Stock Levels (Raw Materials)
-- ----------------------------------------------------------------------------
CREATE VIEW IF NOT EXISTS v_material_stock AS
SELECT
    rm.id,
    rm.sku,
    rm.name,
    rm.category,
    rm.unit,
    rm.current_stock,
    rm.min_stock_level,
    CASE
        WHEN rm.min_stock_level IS NOT NULL AND rm.current_stock <= rm.min_stock_level
        THEN 1 ELSE 0
    END AS is_low_stock,
    rm.unit_cost,
    rm.current_stock * COALESCE(rm.unit_cost, 0) AS stock_value,
    rm.supplier_name
FROM raw_materials rm
WHERE rm.is_deleted = 0 AND rm.is_active = 1;

-- ----------------------------------------------------------------------------
-- View: Pending Orders with Client Info
-- ----------------------------------------------------------------------------
CREATE VIEW IF NOT EXISTS v_pending_orders AS
SELECT
    o.id,
    o.order_number,
    o.order_date,
    o.expected_date,
    o.status,
    o.priority,
    o.total_amount,
    c.name AS client_name,
    c.phone AS client_phone,
    julianday(o.expected_date) - julianday('now') AS days_until_deadline,
    (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) AS item_count
FROM orders o
JOIN clients c ON o.client_id = c.id
WHERE o.is_deleted = 0
  AND o.status NOT IN ('completed', 'shipped', 'cancelled')
ORDER BY
    CASE o.priority
        WHEN 'urgent' THEN 1
        WHEN 'high' THEN 2
        WHEN 'normal' THEN 3
        ELSE 4
    END,
    o.expected_date;

-- ----------------------------------------------------------------------------
-- View: Daily Production Summary
-- ----------------------------------------------------------------------------
CREATE VIEW IF NOT EXISTS v_daily_production AS
SELECT
    pl.production_date,
    p.name AS product_name,
    p.sku AS product_sku,
    s.name AS shift_name,
    m.name AS machine_name,
    e.name AS operator_name,
    pl.quantity_produced,
    pl.quantity_rejected,
    pl.quantity_wasted,
    pl.unit,
    pl.downtime_minutes,
    CASE WHEN pl.verified_by IS NOT NULL THEN 1 ELSE 0 END AS is_verified
FROM production_logs pl
JOIN products p ON pl.product_id = p.id
JOIN shifts s ON pl.shift_id = s.id
LEFT JOIN machines m ON pl.machine_id = m.id
LEFT JOIN employees e ON pl.operator_id = e.id;

-- ----------------------------------------------------------------------------
-- View: Employee Shift Schedule (Current Week)
-- ----------------------------------------------------------------------------
CREATE VIEW IF NOT EXISTS v_current_shift_schedule AS
SELECT
    sa.assignment_date,
    e.employee_code,
    e.name AS employee_name,
    e.role,
    s.name AS shift_name,
    s.start_time,
    s.end_time,
    m.code AS machine_code,
    m.name AS machine_name,
    sup.name AS assigned_by_name
FROM shift_assignments sa
JOIN employees e ON sa.employee_id = e.id
JOIN shifts s ON sa.shift_id = s.id
LEFT JOIN machines m ON sa.machine_id = m.id
LEFT JOIN employees sup ON sa.assigned_by = sup.id
WHERE sa.assignment_date >= date('now', '-1 day')
  AND sa.assignment_date <= date('now', '+7 day')
ORDER BY sa.assignment_date, s.display_order, e.name;

-- ----------------------------------------------------------------------------
-- View: Sync Status Summary
-- ----------------------------------------------------------------------------
CREATE VIEW IF NOT EXISTS v_sync_status AS
SELECT
    (SELECT COUNT(*) FROM _change_log WHERE synced = 0) AS pending_changes,
    (SELECT MAX(timestamp) FROM _change_log WHERE synced = 1) AS last_synced_change,
    (SELECT last_sync_at FROM _sync_devices LIMIT 1) AS last_sync_time,
    (SELECT sync_server_url FROM _sync_devices LIMIT 1) AS sync_server,
    (SELECT sync_enabled FROM _sync_devices LIMIT 1) AS sync_enabled;

-- ============================================================================
-- SECTION 10: UTILITY FUNCTIONS (via Application Layer)
-- ============================================================================

-- Note: SQLite doesn't support stored procedures. These queries should be
-- implemented in the application layer (TypeScript/JavaScript).

-- Example: Get next order number
-- SELECT 'ORD-' || printf('%05d', COALESCE(MAX(CAST(SUBSTR(order_number, 5) AS INTEGER)), 0) + 1)
-- FROM orders WHERE factory_id = ?;

-- Example: Calculate material requirements for an order
-- SELECT
--     rm.id, rm.name, rm.sku, rm.unit,
--     SUM(bom.quantity_required * oi.quantity_ordered * (1 + bom.wastage_percent/100)) AS required_qty,
--     rm.current_stock,
--     rm.current_stock - SUM(bom.quantity_required * oi.quantity_ordered * (1 + bom.wastage_percent/100)) AS balance
-- FROM order_items oi
-- JOIN bill_of_materials bom ON oi.product_id = bom.product_id
-- JOIN raw_materials rm ON bom.raw_material_id = rm.id
-- WHERE oi.order_id = ?
-- GROUP BY rm.id;

-- ============================================================================
-- END OF SCHEMA
-- ============================================================================
