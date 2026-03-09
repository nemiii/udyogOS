# SQLite Migration Strategy Summary

## Quick Reference

### File Structure

```
udyogOS/
├── database/
│   ├── schema.sql                          # Full schema reference
│   ├── MIGRATION_STRATEGY.md               # This file
│   └── migrations/
│       ├── README.md                       # Detailed migration guide
│       ├── 20240101000000_initial_schema.sql
│       ├── 20240201090000_add_machine_maintenance.sql
│       └── 20240315140000_add_quality_control.sql
│
└── src/main/database/
    ├── index.ts                            # Database module
    ├── migrator.ts                         # Migration runner
    └── startup.ts                          # Electron integration
```

---

## Versioning System

### Version Format
```
YYYYMMDDHHMMSS_description.sql
```

### Version Tracking Table
```sql
CREATE TABLE _schema_migrations (
    version         INTEGER PRIMARY KEY,    -- 20240101000000
    name            TEXT NOT NULL,          -- "initial schema"
    applied_at      TEXT NOT NULL,          -- ISO timestamp
    checksum        TEXT NOT NULL,          -- MD5 of migration
    execution_time  INTEGER,                -- Milliseconds
    rolled_back_at  TEXT,                   -- NULL if active
    app_version     TEXT                    -- App that ran it
);
```

---

## Migration Commands

### Check Status
```typescript
import { getMigrator } from './database';

const status = getMigrator().getStatus();
console.log(`Current version: ${status.currentVersion}`);
console.log(`Pending: ${status.pendingMigrations.length}`);
```

### Run Migrations
```typescript
const results = await getMigrator().migrate((current, total, name) => {
  console.log(`[${current}/${total}] ${name}`);
});
```

### Rollback
```typescript
const results = getMigrator().rollbackTo(20240101000000);
```

### Create Backup
```typescript
const backupPath = await getMigrator().createBackup();
```

---

## Safety Rules

| Rule | Reason |
|------|--------|
| Always backup before migration | Recovery from failures |
| Run in transaction | Atomic success/failure |
| Never delete columns | Backward compatibility |
| Add columns with defaults | Safe for existing data |
| Soft delete, don't hard delete | Sync compatibility |
| Test on production-like data | Catch edge cases |

---

## Adding a New Migration

### 1. Create the file
```bash
# Format: YYYYMMDDHHMMSS_description.sql
touch database/migrations/20240401120000_add_feature_x.sql
```

### 2. Write UP migration
```sql
-- Migration: 20240401120000_add_feature_x
-- Description: Add feature X tables and columns
-- Author: Your Name
-- Requires: 20240315140000_add_quality_control

-- ============================================================================
-- UP MIGRATION
-- ============================================================================

-- Add new table
CREATE TABLE IF NOT EXISTS feature_x (...);

-- Add column to existing table (with default!)
ALTER TABLE products ADD COLUMN new_field TEXT DEFAULT NULL;

-- Add index
CREATE INDEX idx_feature_x ON feature_x(some_column);

-- Add sync trigger
CREATE TRIGGER trg_feature_x_insert ...;

-- Register for sync
INSERT OR IGNORE INTO _sync_metadata (table_name) VALUES ('feature_x');
```

### 3. Write DOWN migration
```sql
-- ============================================================================
-- DOWN MIGRATION (Rollback)
-- ============================================================================
-- @DOWN

DELETE FROM _sync_metadata WHERE table_name = 'feature_x';
DROP TRIGGER IF EXISTS trg_feature_x_insert;
DROP INDEX IF EXISTS idx_feature_x;
DROP TABLE IF EXISTS feature_x;
-- Note: new_field column will remain (SQLite limitation)
```

### 4. Test locally
```bash
npm run db:migrate
npm run db:rollback
npm run db:migrate
```

---

## Backward Compatibility Matrix

```
┌──────────────────┬─────────────────┬─────────────────┐
│ Schema Version   │ Min App Version │ Max App Version │
├──────────────────┼─────────────────┼─────────────────┤
│ v1 (initial)     │ 1.0.0           │ 1.2.x           │
│ v2 (maintenance) │ 1.1.0           │ 1.4.x           │
│ v3 (quality)     │ 1.2.0           │ current         │
└──────────────────┴─────────────────┴─────────────────┘

Rule: Support current version + 2 previous versions
```

---

## Change Types & Strategies

| Change | Safe? | Strategy |
|--------|-------|----------|
| Add table | ✅ | Just add |
| Add column (nullable) | ✅ | Just add |
| Add column (required) | ⚠️ | Use DEFAULT |
| Remove column | ❌ | Don't (deprecate) |
| Rename column | ❌ | Add new, migrate data |
| Change type | ❌ | Add new column |
| Add index | ✅ | Just add |
| Add constraint | ⚠️ | Validate data first |
| Add trigger | ✅ | Just add |

---

## Error Recovery

### Scenario 1: Migration Fails Mid-Way
```
1. Transaction automatically rolls back
2. Error message displayed to user
3. Option to retry or restore backup
```

### Scenario 2: App Crashes During Migration
```
1. On restart, detect incomplete state
2. Offer to restore from auto-backup
3. Retry migration
```

### Scenario 3: Data Corruption Detected
```
1. Run PRAGMA integrity_check
2. If fails, restore from backup
3. If no backup, contact support
```

---

## Factory Deployment Checklist

Before deploying update to factory:

```
□ Tested on copy of production data
□ Tested rollback procedure
□ Tested power failure recovery
□ Migration time < 5 minutes
□ Backup space available (2x DB size)
□ Support contact available
□ Deploy during shift change (minimal impact)
```

---

## API Reference

### Migrator Class

```typescript
class Migrator {
  // Get current status
  getStatus(): MigrationStatus

  // Run all pending migrations
  migrate(onProgress?): Promise<MigrationResult[]>

  // Rollback to specific version
  rollbackTo(version: number): MigrationResult[]

  // Create database backup
  createBackup(): Promise<string>

  // Restore from backup
  restoreFromBackup(path: string): void

  // Check database integrity
  validateIntegrity(): { valid: boolean, errors: string[] }
}
```

### Types

```typescript
interface MigrationStatus {
  currentVersion: number;
  pendingMigrations: Migration[];
  appliedMigrations: AppliedMigration[];
  needsMigration: boolean;
}

interface MigrationResult {
  success: boolean;
  version: number;
  name: string;
  executionTime: number;
  error?: string;
}
```

---

## Troubleshooting

### "Migration checksum mismatch"
- Migration file was modified after being applied
- **Fix**: Restore backup or manually update checksum

### "Another migration is in progress"
- Lock wasn't released (crash/force quit)
- **Fix**: Delete row from `_migration_lock` table

### "Foreign key violation"
- Migration order issue or missing dependency
- **Fix**: Check `Requires:` header in migration

### "Database is locked"
- Another process has the database open
- **Fix**: Close other apps, restart
