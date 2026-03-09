-- Migration: 20240315140000_add_quality_control
-- Description: Add quality control checks for production batches
-- Author: udyogOS Team
-- Requires: 20240101000000_initial_schema

-- ============================================================================
-- UP MIGRATION
-- ============================================================================

-- Step 1: Create quality parameters table (defines what to check)
CREATE TABLE IF NOT EXISTS quality_parameters (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    product_id          TEXT,                       -- NULL = applies to all products
    name                TEXT NOT NULL,              -- e.g., "Weight", "Dimension", "Color"
    check_type          TEXT NOT NULL,              -- numeric/boolean/text
    unit                TEXT,                       -- kg, mm, etc.
    min_value           REAL,                       -- For numeric checks
    max_value           REAL,
    target_value        REAL,
    is_critical         INTEGER NOT NULL DEFAULT 0, -- Critical failure if out of spec
    is_active           INTEGER NOT NULL DEFAULT 1,
    display_order       INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,

    CHECK (check_type IN ('numeric', 'boolean', 'text'))
);

CREATE INDEX idx_quality_params_product ON quality_parameters(factory_id, product_id);

-- Step 2: Create quality checks table (actual check results)
CREATE TABLE IF NOT EXISTS quality_checks (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    production_log_id   TEXT NOT NULL,
    parameter_id        TEXT NOT NULL,
    sample_number       INTEGER NOT NULL DEFAULT 1, -- For multiple samples
    measured_value      TEXT,                       -- Stored as text, parsed by type
    is_passed           INTEGER NOT NULL,           -- 0=fail, 1=pass
    checked_by          TEXT,
    checked_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    notes               TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    FOREIGN KEY (production_log_id) REFERENCES production_logs(id) ON DELETE CASCADE,
    FOREIGN KEY (parameter_id) REFERENCES quality_parameters(id) ON DELETE RESTRICT,
    FOREIGN KEY (checked_by) REFERENCES employees(id) ON DELETE SET NULL
);

CREATE INDEX idx_quality_checks_production ON quality_checks(production_log_id);
CREATE INDEX idx_quality_checks_date ON quality_checks(factory_id, checked_at);
CREATE INDEX idx_quality_checks_failed ON quality_checks(factory_id, is_passed)
    WHERE is_passed = 0;

-- Step 3: Add quality status to production_logs
ALTER TABLE production_logs ADD COLUMN quality_status TEXT DEFAULT 'pending';
-- Values: pending/passed/failed/partial

-- Step 4: Create quality summary view
CREATE VIEW IF NOT EXISTS v_quality_summary AS
SELECT
    pl.id AS production_log_id,
    pl.production_date,
    p.name AS product_name,
    p.sku,
    pl.quantity_produced,
    COUNT(qc.id) AS total_checks,
    SUM(CASE WHEN qc.is_passed = 1 THEN 1 ELSE 0 END) AS passed_checks,
    SUM(CASE WHEN qc.is_passed = 0 THEN 1 ELSE 0 END) AS failed_checks,
    SUM(CASE WHEN qc.is_passed = 0 AND qp.is_critical = 1 THEN 1 ELSE 0 END) AS critical_failures,
    CASE
        WHEN COUNT(qc.id) = 0 THEN 'pending'
        WHEN SUM(CASE WHEN qc.is_passed = 0 AND qp.is_critical = 1 THEN 1 ELSE 0 END) > 0 THEN 'failed'
        WHEN SUM(CASE WHEN qc.is_passed = 0 THEN 1 ELSE 0 END) > 0 THEN 'partial'
        ELSE 'passed'
    END AS computed_status
FROM production_logs pl
JOIN products p ON pl.product_id = p.id
LEFT JOIN quality_checks qc ON pl.id = qc.production_log_id
LEFT JOIN quality_parameters qp ON qc.parameter_id = qp.id
GROUP BY pl.id;

-- Step 5: Add sync triggers
CREATE TRIGGER IF NOT EXISTS trg_quality_parameters_insert
AFTER INSERT ON quality_parameters
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'quality_parameters', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id, 'product_id', NEW.product_id,
               'name', NEW.name, 'check_type', NEW.check_type, 'unit', NEW.unit,
               'min_value', NEW.min_value, 'max_value', NEW.max_value,
               'is_critical', NEW.is_critical, 'is_active', NEW.is_active
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_quality_parameters_update
AFTER UPDATE ON quality_parameters
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'quality_parameters', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id, 'product_id', NEW.product_id,
               'name', NEW.name, 'check_type', NEW.check_type, 'unit', NEW.unit,
               'min_value', NEW.min_value, 'max_value', NEW.max_value,
               'is_critical', NEW.is_critical, 'is_active', NEW.is_active
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_quality_checks_insert
AFTER INSERT ON quality_checks
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'quality_checks', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'production_log_id', NEW.production_log_id,
               'parameter_id', NEW.parameter_id, 'sample_number', NEW.sample_number,
               'measured_value', NEW.measured_value, 'is_passed', NEW.is_passed,
               'checked_by', NEW.checked_by, 'checked_at', NEW.checked_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- Step 6: Register tables for sync
INSERT OR IGNORE INTO _sync_metadata (table_name) VALUES
    ('quality_parameters'),
    ('quality_checks');

-- ============================================================================
-- DOWN MIGRATION (Rollback)
-- ============================================================================
-- @DOWN

-- Remove from sync metadata
DELETE FROM _sync_metadata WHERE table_name IN ('quality_parameters', 'quality_checks');

-- Drop triggers
DROP TRIGGER IF EXISTS trg_quality_checks_insert;
DROP TRIGGER IF EXISTS trg_quality_parameters_update;
DROP TRIGGER IF EXISTS trg_quality_parameters_insert;

-- Drop view
DROP VIEW IF EXISTS v_quality_summary;

-- Drop indexes
DROP INDEX IF EXISTS idx_quality_checks_failed;
DROP INDEX IF EXISTS idx_quality_checks_date;
DROP INDEX IF EXISTS idx_quality_checks_production;
DROP INDEX IF EXISTS idx_quality_params_product;

-- Drop tables
DROP TABLE IF EXISTS quality_checks;
DROP TABLE IF EXISTS quality_parameters;

-- Note: quality_status column on production_logs will remain (SQLite limitation)
-- It will be ignored by older app versions
