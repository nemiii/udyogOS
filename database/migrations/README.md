# SQLite Migration Strategy for udyogOS

## Overview

This document outlines the migration strategy for safely upgrading SQLite schemas in factory environments where:
- Internet connectivity is unreliable
- Technical expertise is limited
- Data loss is unacceptable
- Downtime must be minimal

---

## 1. Versioning System

### Schema Version Table

```sql
CREATE TABLE IF NOT EXISTS _schema_migrations (
    version         INTEGER PRIMARY KEY,
    name            TEXT NOT NULL,
    applied_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    checksum        TEXT NOT NULL,          -- MD5 of migration SQL
    execution_time  INTEGER,                -- Milliseconds to run
    rolled_back_at  TEXT,                   -- NULL if active
    app_version     TEXT                    -- App version that ran this
);
```

### Version Format

```
YYYYMMDDHHMMSS_description.sql

Examples:
  20240115100000_initial_schema.sql
  20240120143000_add_machine_maintenance_fields.sql
  20240201090000_create_quality_checks_table.sql
```

### Version Tracking

```
┌─────────────────────────────────────────────────────────────┐
│                    VERSION LIFECYCLE                         │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│   [Migration File]                                          │
│         │                                                   │
│         ▼                                                   │
│   ┌───────────┐    ┌───────────┐    ┌───────────┐          │
│   │  PENDING  │───▶│  RUNNING  │───▶│  APPLIED  │          │
│   └───────────┘    └─────┬─────┘    └───────────┘          │
│                          │                 │                │
│                          ▼                 ▼                │
│                    ┌───────────┐    ┌───────────┐          │
│                    │  FAILED   │    │ ROLLED    │          │
│                    │           │    │ BACK      │          │
│                    └───────────┘    └───────────┘          │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

---

## 2. Migration File Structure

### Standard Migration Template

```sql
-- Migration: 20240201090000_add_quality_checks
-- Description: Add quality check tracking for production
-- Author: Developer Name
-- Requires: 20240115100000_initial_schema

-- ============================================================================
-- UP MIGRATION
-- ============================================================================

-- Step 1: Create new table
CREATE TABLE IF NOT EXISTS quality_checks (
    id              TEXT PRIMARY KEY NOT NULL,
    production_id   TEXT NOT NULL,
    check_type      TEXT NOT NULL,
    result          TEXT NOT NULL,
    notes           TEXT,
    checked_by      TEXT,
    checked_at      TEXT NOT NULL,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

    FOREIGN KEY (production_id) REFERENCES production_logs(id) ON DELETE CASCADE,
    FOREIGN KEY (checked_by) REFERENCES employees(id) ON DELETE SET NULL
);

-- Step 2: Create indexes
CREATE INDEX IF NOT EXISTS idx_quality_checks_production ON quality_checks(production_id);
CREATE INDEX IF NOT EXISTS idx_quality_checks_date ON quality_checks(checked_at);

-- Step 3: Add sync trigger
CREATE TRIGGER IF NOT EXISTS trg_quality_checks_insert AFTER INSERT ON quality_checks
BEGIN
    INSERT INTO _change_log (table_name, row_id, operation, data_json, device_id, timestamp)
    SELECT 'quality_checks', NEW.id, 'INSERT',
           json_object('id', NEW.id, 'production_id', NEW.production_id,
                       'check_type', NEW.check_type, 'result', NEW.result),
           COALESCE((SELECT device_id FROM _sync_devices LIMIT 1), 'unknown'),
           strftime('%Y-%m-%dT%H:%M:%f', 'now');
END;

-- ============================================================================
-- DOWN MIGRATION (Rollback)
-- ============================================================================
-- @DOWN

DROP TRIGGER IF EXISTS trg_quality_checks_insert;
DROP INDEX IF EXISTS idx_quality_checks_date;
DROP INDEX IF EXISTS idx_quality_checks_production;
DROP TABLE IF EXISTS quality_checks;
```

---

## 3. Migration Runner Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         MIGRATION RUNNER FLOW                                │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌──────────────┐                                                           │
│  │  App Start   │                                                           │
│  └──────┬───────┘                                                           │
│         │                                                                   │
│         ▼                                                                   │
│  ┌──────────────────┐     ┌──────────────────┐                             │
│  │ Check DB exists? │─No─▶│ Create fresh DB  │                             │
│  └────────┬─────────┘     │ Run all migrations│                            │
│           │               └──────────────────┘                             │
│          Yes                                                                │
│           │                                                                 │
│           ▼                                                                 │
│  ┌──────────────────┐                                                       │
│  │ Create backup    │  ← CRITICAL: Always backup before migration          │
│  │ factory_backup_  │                                                       │
│  │ YYYYMMDD_HHMMSS │                                                       │
│  └────────┬─────────┘                                                       │
│           │                                                                 │
│           ▼                                                                 │
│  ┌──────────────────┐     ┌──────────────────┐                             │
│  │ Get current      │     │ Scan migrations/ │                             │
│  │ schema version   │     │ directory        │                             │
│  └────────┬─────────┘     └────────┬─────────┘                             │
│           │                        │                                        │
│           └───────────┬────────────┘                                        │
│                       ▼                                                     │
│              ┌──────────────────┐                                           │
│              │ Compare versions │                                           │
│              │ Find pending     │                                           │
│              └────────┬─────────┘                                           │
│                       │                                                     │
│           ┌───────────┴───────────┐                                         │
│           │                       │                                         │
│        No pending            Has pending                                    │
│           │                       │                                         │
│           ▼                       ▼                                         │
│  ┌──────────────┐      ┌──────────────────┐                                │
│  │ Start app    │      │ Show migration   │                                │
│  │ normally     │      │ UI to user       │                                │
│  └──────────────┘      └────────┬─────────┘                                │
│                                 │                                           │
│                                 ▼                                           │
│                        ┌──────────────────┐                                │
│                        │ Run migrations   │                                │
│                        │ in transaction   │                                │
│                        └────────┬─────────┘                                │
│                                 │                                           │
│                    ┌────────────┴────────────┐                             │
│                    │                         │                              │
│                 Success                    Failure                          │
│                    │                         │                              │
│                    ▼                         ▼                              │
│           ┌──────────────┐         ┌──────────────────┐                    │
│           │ Commit       │         │ Rollback         │                    │
│           │ Delete backup│         │ Restore backup   │                    │
│           │ (optional)   │         │ Show error       │                    │
│           └──────────────┘         └──────────────────┘                    │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Safety Rules for Factory Environments

### Rule 1: ALWAYS Backup Before Migration

```typescript
// Backup naming: factory_backup_20240201_143052.db
const backupPath = `${dbDir}/backups/factory_backup_${timestamp}.db`;
```

### Rule 2: Run Migrations in Transactions

```typescript
db.exec('BEGIN IMMEDIATE TRANSACTION');
try {
    runMigration(sql);
    db.exec('COMMIT');
} catch (error) {
    db.exec('ROLLBACK');
    restoreFromBackup();
}
```

### Rule 3: Never Delete Columns in Production

```
BAD:  ALTER TABLE products DROP COLUMN old_field;
GOOD: -- Leave column, stop using it in code
      -- Mark as deprecated in schema comments
```

### Rule 4: Add Columns with Defaults

```sql
-- BAD: Will fail if table has data
ALTER TABLE products ADD COLUMN new_field TEXT NOT NULL;

-- GOOD: Safe for existing data
ALTER TABLE products ADD COLUMN new_field TEXT DEFAULT NULL;
-- Or with default value:
ALTER TABLE products ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0;
```

### Rule 5: Create New Tables, Don't Modify Structure

```
Instead of renaming/restructuring:
1. Create new table with correct structure
2. Migrate data from old to new
3. Drop old table (or keep for safety)
4. Update application code
```

---

## 5. Backward Compatibility Matrix

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    COMPATIBILITY REQUIREMENTS                                │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  Schema Version    App Version Range    Support Status                      │
│  ─────────────────────────────────────────────────────                      │
│  v1 (initial)      1.0.0 - 1.2.x        ✓ Supported                        │
│  v2 (+quality)     1.1.0 - 1.3.x        ✓ Supported                        │
│  v3 (+maintenance) 1.2.0 - current      ✓ Supported                        │
│                                                                             │
│  Rule: App version N must support schema versions N-2 to N                  │
│        (2 version backward compatibility window)                            │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Compatibility Strategies

| Change Type | Strategy | Example |
|-------------|----------|---------|
| Add table | Safe | Just add, old code ignores |
| Add column (nullable) | Safe | Old code ignores new column |
| Add column (required) | Use default | `DEFAULT 0` or `DEFAULT ''` |
| Remove column | Don't | Mark deprecated, remove in v+3 |
| Rename column | Don't | Add new, copy data, deprecate old |
| Change type | Don't | Add new column with new type |
| Add constraint | Careful | Validate data first |
| Add index | Safe | Performance only, no schema change |

---

## 6. Rollback Strategy

### Automatic Rollback Triggers

```
Rollback is triggered when:
1. Migration SQL throws an error
2. Post-migration validation fails
3. User explicitly requests rollback
4. Sync conflict requires schema rollback
```

### Rollback Levels

```
Level 1: Transaction Rollback (Automatic)
─────────────────────────────────────────
- Single migration fails
- Transaction rolls back
- No data loss
- Immediate recovery

Level 2: Backup Restore (Manual)
─────────────────────────────────────────
- Multiple migrations applied
- One in middle fails
- Restore from pre-migration backup
- May lose recent data (since backup)

Level 3: Point-in-Time Recovery (Advanced)
─────────────────────────────────────────
- Use _change_log to replay changes
- Restore backup + replay changes
- Complex, for critical situations
```

### Rollback Procedure

```
┌─────────────────────────────────────────────────────────────┐
│                    ROLLBACK PROCEDURE                        │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  1. STOP the application                                    │
│                                                             │
│  2. IDENTIFY the target version                             │
│     - Check _schema_migrations table                        │
│     - Find last known good version                          │
│                                                             │
│  3. BACKUP current (broken) database                        │
│     - For forensics/debugging                               │
│                                                             │
│  4. CHOOSE rollback method:                                 │
│                                                             │
│     Option A: Run DOWN migrations                           │
│     ────────────────────────────────                        │
│     - Execute @DOWN section of each migration               │
│     - In reverse order                                      │
│     - Update _schema_migrations                             │
│                                                             │
│     Option B: Restore backup                                │
│     ────────────────────────────────                        │
│     - Copy backup file over current DB                      │
│     - Faster, but loses data since backup                   │
│                                                             │
│  5. VERIFY database integrity                               │
│     - PRAGMA integrity_check;                               │
│     - Run application health checks                         │
│                                                             │
│  6. RESTART application                                     │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

---

## 7. Factory Deployment Considerations

### Pre-Migration Checklist

```
□ Backup created and verified
□ Disk space available (2x DB size minimum)
□ Power supply stable (use UPS if available)
□ No active production entry in progress
□ End of shift preferred (minimal disruption)
□ Support contact available
```

### User-Facing Migration UI

```
┌─────────────────────────────────────────────────────────────┐
│                                                             │
│   ┌─────────────────────────────────────────────────────┐   │
│   │              Database Update Required                │   │
│   └─────────────────────────────────────────────────────┘   │
│                                                             │
│   A new version of udyogOS requires a database update.      │
│                                                             │
│   Current version: 1.2.0                                    │
│   New version:     1.3.0                                    │
│                                                             │
│   ┌─────────────────────────────────────────────────────┐   │
│   │  ✓ Your data will be backed up automatically        │   │
│   │  ✓ This process takes about 1-2 minutes             │   │
│   │  ✓ Do not turn off the computer                     │   │
│   └─────────────────────────────────────────────────────┘   │
│                                                             │
│   [============================          ] 70%              │
│   Updating production records...                            │
│                                                             │
│                                        [ Update Now ]       │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### Offline Update Package

For factories without internet:

```
update-package-1.3.0/
├── udyogOS-1.3.0-setup.exe      # New app installer
├── migrations/
│   ├── 20240201090000_xxx.sql   # New migrations
│   └── 20240215120000_yyy.sql
├── checksums.json                # Verify file integrity
├── UPDATE_INSTRUCTIONS.txt       # Simple instructions
└── rollback/
    └── udyogOS-1.2.0-setup.exe  # Previous version for rollback
```

---

## 8. Migration Testing Protocol

### Before Release

```
1. Test on copy of production data
   - Get anonymized backup from pilot factory
   - Run migrations
   - Verify all features work

2. Test rollback procedure
   - Apply migration
   - Rollback
   - Verify data intact

3. Test interruption recovery
   - Start migration
   - Kill process mid-way
   - Restart, verify recovery

4. Performance test
   - Measure migration time on large dataset
   - Ensure reasonable for factory environment
```

### Staged Rollout

```
Week 1: Internal testing
Week 2: 1 pilot factory
Week 3: 5 factories (diverse types)
Week 4: General release
```
