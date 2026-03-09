-- Migration: 20240201090000_add_machine_maintenance
-- Description: Add machine maintenance tracking fields and table
-- Author: udyogOS Team
-- Requires: 20240101000000_initial_schema

-- ============================================================================
-- UP MIGRATION
-- ============================================================================

-- Step 1: Add maintenance-related columns to machines table
-- Using ALTER TABLE with defaults for backward compatibility
ALTER TABLE machines ADD COLUMN last_maintenance_date TEXT;
ALTER TABLE machines ADD COLUMN next_maintenance_date TEXT;
ALTER TABLE machines ADD COLUMN maintenance_interval_days INTEGER;
ALTER TABLE machines ADD COLUMN total_runtime_hours REAL DEFAULT 0;

-- Step 2: Create maintenance logs table
CREATE TABLE IF NOT EXISTS machine_maintenance (
    id                  TEXT PRIMARY KEY NOT NULL,
    factory_id          TEXT NOT NULL,
    machine_id          TEXT NOT NULL,
    maintenance_type    TEXT NOT NULL,              -- preventive/corrective/breakdown
    description         TEXT NOT NULL,
    performed_by        TEXT,                       -- Employee or external vendor
    performed_at        TEXT NOT NULL,
    duration_minutes    INTEGER,
    cost                REAL,
    parts_replaced      TEXT,                       -- JSON array of parts
    notes               TEXT,
    next_due_date       TEXT,
    status              TEXT NOT NULL DEFAULT 'completed', -- scheduled/in_progress/completed
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

    FOREIGN KEY (factory_id) REFERENCES factory(id) ON DELETE CASCADE,
    FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE CASCADE,
    FOREIGN KEY (performed_by) REFERENCES employees(id) ON DELETE SET NULL,

    CHECK (maintenance_type IN ('preventive', 'corrective', 'breakdown')),
    CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled'))
);

-- Step 3: Create indexes for common queries
CREATE INDEX idx_maintenance_machine ON machine_maintenance(machine_id);
CREATE INDEX idx_maintenance_date ON machine_maintenance(factory_id, performed_at);
CREATE INDEX idx_maintenance_due ON machine_maintenance(next_due_date)
    WHERE next_due_date IS NOT NULL AND status = 'completed';
CREATE INDEX idx_machines_next_maintenance ON machines(factory_id, next_maintenance_date)
    WHERE next_maintenance_date IS NOT NULL;

-- Step 4: Add sync trigger for new table
CREATE TRIGGER IF NOT EXISTS trg_machine_maintenance_insert
AFTER INSERT ON machine_maintenance
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'machine_maintenance', NEW.id, 'INSERT',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'machine_id', NEW.machine_id, 'maintenance_type', NEW.maintenance_type,
               'description', NEW.description, 'performed_at', NEW.performed_at,
               'status', NEW.status, 'created_at', NEW.created_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

CREATE TRIGGER IF NOT EXISTS trg_machine_maintenance_update
AFTER UPDATE ON machine_maintenance
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'machine_maintenance', NEW.id, 'UPDATE',
           json_object(
               'id', NEW.id, 'factory_id', NEW.factory_id,
               'machine_id', NEW.machine_id, 'maintenance_type', NEW.maintenance_type,
               'description', NEW.description, 'performed_at', NEW.performed_at,
               'status', NEW.status, 'updated_at', NEW.updated_at
           ),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- Step 5: Add to sync metadata
INSERT OR IGNORE INTO _sync_metadata (table_name) VALUES ('machine_maintenance');

-- Step 6: Create view for maintenance due alerts
CREATE VIEW IF NOT EXISTS v_maintenance_due AS
SELECT
    m.id AS machine_id,
    m.code AS machine_code,
    m.name AS machine_name,
    m.location,
    m.next_maintenance_date,
    julianday(m.next_maintenance_date) - julianday('now') AS days_until_due,
    (SELECT MAX(performed_at) FROM machine_maintenance mm WHERE mm.machine_id = m.id) AS last_maintenance,
    (SELECT maintenance_type FROM machine_maintenance mm WHERE mm.machine_id = m.id ORDER BY performed_at DESC LIMIT 1) AS last_maintenance_type
FROM machines m
WHERE m.is_deleted = 0
  AND m.status = 'active'
  AND m.next_maintenance_date IS NOT NULL
  AND julianday(m.next_maintenance_date) <= julianday('now', '+7 days')
ORDER BY m.next_maintenance_date;

-- ============================================================================
-- DOWN MIGRATION (Rollback)
-- ============================================================================
-- @DOWN

-- Drop view
DROP VIEW IF EXISTS v_maintenance_due;

-- Remove from sync metadata
DELETE FROM _sync_metadata WHERE table_name = 'machine_maintenance';

-- Drop triggers
DROP TRIGGER IF EXISTS trg_machine_maintenance_update;
DROP TRIGGER IF EXISTS trg_machine_maintenance_insert;

-- Drop indexes
DROP INDEX IF EXISTS idx_machines_next_maintenance;
DROP INDEX IF EXISTS idx_maintenance_due;
DROP INDEX IF EXISTS idx_maintenance_date;
DROP INDEX IF EXISTS idx_maintenance_machine;

-- Drop table
DROP TABLE IF EXISTS machine_maintenance;

-- Note: SQLite doesn't support DROP COLUMN before version 3.35.0 (2021)
-- For older SQLite versions, we leave the columns but they become unused
-- The columns added (last_maintenance_date, next_maintenance_date, etc.)
-- will remain but be ignored by older app versions
