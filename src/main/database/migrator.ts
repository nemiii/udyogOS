/**
 * SQLite Migration System for udyogOS
 *
 * Handles schema versioning, safe upgrades, and rollbacks
 * Designed for offline-first factory environments
 */

import Database from 'better-sqlite3';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

// ============================================================================
// Types
// ============================================================================

export interface Migration {
  version: number;
  name: string;
  filename: string;
  upSql: string;
  downSql: string | null;
  checksum: string;
}

export interface AppliedMigration {
  version: number;
  name: string;
  applied_at: string;
  checksum: string;
  execution_time: number;
  rolled_back_at: string | null;
  app_version: string;
}

export interface MigrationResult {
  success: boolean;
  version: number;
  name: string;
  executionTime: number;
  error?: string;
}

export interface MigrationStatus {
  currentVersion: number;
  pendingMigrations: Migration[];
  appliedMigrations: AppliedMigration[];
  needsMigration: boolean;
}

export type MigrationProgressCallback = (
  current: number,
  total: number,
  migrationName: string
) => void;

// ============================================================================
// Constants
// ============================================================================

const MIGRATION_TABLE = '_schema_migrations';
const MIGRATION_LOCK_TABLE = '_migration_lock';
const BACKUP_RETENTION_DAYS = 30;

// ============================================================================
// Migrator Class
// ============================================================================

export class Migrator {
  private db: Database.Database;
  private migrationsDir: string;
  private backupDir: string;
  private appVersion: string;

  constructor(
    db: Database.Database,
    migrationsDir: string,
    backupDir: string,
    appVersion: string
  ) {
    this.db = db;
    this.migrationsDir = migrationsDir;
    this.backupDir = backupDir;
    this.appVersion = appVersion;

    this.ensureMigrationTables();
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  /**
   * Get current migration status
   */
  getStatus(): MigrationStatus {
    const currentVersion = this.getCurrentVersion();
    const appliedMigrations = this.getAppliedMigrations();
    const allMigrations = this.loadMigrationFiles();

    const appliedVersions = new Set(
      appliedMigrations
        .filter((m) => !m.rolled_back_at)
        .map((m) => m.version)
    );

    const pendingMigrations = allMigrations.filter(
      (m) => !appliedVersions.has(m.version)
    );

    return {
      currentVersion,
      pendingMigrations,
      appliedMigrations,
      needsMigration: pendingMigrations.length > 0,
    };
  }

  /**
   * Run all pending migrations
   */
  async migrate(
    onProgress?: MigrationProgressCallback
  ): Promise<MigrationResult[]> {
    const status = this.getStatus();

    if (!status.needsMigration) {
      return [];
    }

    // Acquire migration lock
    if (!this.acquireLock()) {
      throw new Error('Another migration is in progress');
    }

    const results: MigrationResult[] = [];

    try {
      // Create backup before migration
      const backupPath = await this.createBackup();
      console.log(`Backup created: ${backupPath}`);

      const pending = status.pendingMigrations.sort(
        (a, b) => a.version - b.version
      );

      for (let i = 0; i < pending.length; i++) {
        const migration = pending[i];

        if (onProgress) {
          onProgress(i + 1, pending.length, migration.name);
        }

        const result = this.runMigration(migration);
        results.push(result);

        if (!result.success) {
          // Stop on first failure
          console.error(`Migration failed: ${migration.name}`);
          console.error(`Error: ${result.error}`);
          console.log(`Restoring from backup: ${backupPath}`);

          // Restore is handled by caller if needed
          break;
        }
      }

      // Clean old backups if all succeeded
      if (results.every((r) => r.success)) {
        this.cleanOldBackups();
      }
    } finally {
      this.releaseLock();
    }

    return results;
  }

  /**
   * Run a specific migration
   */
  runMigration(migration: Migration): MigrationResult {
    const startTime = Date.now();

    try {
      // Verify checksum hasn't changed
      const existingMigration = this.db
        .prepare(
          `SELECT checksum FROM ${MIGRATION_TABLE}
           WHERE version = ? AND rolled_back_at IS NULL`
        )
        .get(migration.version) as { checksum: string } | undefined;

      if (existingMigration) {
        if (existingMigration.checksum !== migration.checksum) {
          throw new Error(
            `Migration checksum mismatch for version ${migration.version}. ` +
              `Migration file has been modified after being applied.`
          );
        }
        // Already applied
        return {
          success: true,
          version: migration.version,
          name: migration.name,
          executionTime: 0,
        };
      }

      // Run migration in transaction
      this.db.exec('BEGIN IMMEDIATE TRANSACTION');

      try {
        // Execute UP migration
        this.db.exec(migration.upSql);

        // Record migration
        const executionTime = Date.now() - startTime;

        this.db
          .prepare(
            `INSERT INTO ${MIGRATION_TABLE}
             (version, name, checksum, execution_time, app_version)
             VALUES (?, ?, ?, ?, ?)`
          )
          .run(
            migration.version,
            migration.name,
            migration.checksum,
            executionTime,
            this.appVersion
          );

        this.db.exec('COMMIT');

        return {
          success: true,
          version: migration.version,
          name: migration.name,
          executionTime,
        };
      } catch (error) {
        this.db.exec('ROLLBACK');
        throw error;
      }
    } catch (error) {
      return {
        success: false,
        version: migration.version,
        name: migration.name,
        executionTime: Date.now() - startTime,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Rollback to a specific version
   */
  rollbackTo(targetVersion: number): MigrationResult[] {
    const status = this.getStatus();
    const results: MigrationResult[] = [];

    // Get migrations to rollback (in reverse order)
    const toRollback = status.appliedMigrations
      .filter((m) => m.version > targetVersion && !m.rolled_back_at)
      .sort((a, b) => b.version - a.version);

    if (toRollback.length === 0) {
      return [];
    }

    // Load migration files for DOWN sql
    const migrationFiles = this.loadMigrationFiles();
    const migrationMap = new Map(migrationFiles.map((m) => [m.version, m]));

    if (!this.acquireLock()) {
      throw new Error('Another migration is in progress');
    }

    try {
      for (const applied of toRollback) {
        const migration = migrationMap.get(applied.version);

        if (!migration) {
          results.push({
            success: false,
            version: applied.version,
            name: applied.name,
            executionTime: 0,
            error: 'Migration file not found',
          });
          break;
        }

        if (!migration.downSql) {
          results.push({
            success: false,
            version: applied.version,
            name: applied.name,
            executionTime: 0,
            error: 'Migration does not have DOWN section',
          });
          break;
        }

        const result = this.runRollback(migration);
        results.push(result);

        if (!result.success) {
          break;
        }
      }
    } finally {
      this.releaseLock();
    }

    return results;
  }

  /**
   * Create a database backup
   */
  async createBackup(): Promise<string> {
    const timestamp = new Date()
      .toISOString()
      .replace(/[-:]/g, '')
      .replace('T', '_')
      .slice(0, 15);

    const backupFilename = `factory_backup_${timestamp}.db`;
    const backupPath = path.join(this.backupDir, backupFilename);

    // Ensure backup directory exists
    if (!fs.existsSync(this.backupDir)) {
      fs.mkdirSync(this.backupDir, { recursive: true });
    }

    // Use SQLite backup API
    await this.db.backup(backupPath);

    return backupPath;
  }

  /**
   * Restore from a backup file
   */
  restoreFromBackup(backupPath: string): void {
    if (!fs.existsSync(backupPath)) {
      throw new Error(`Backup file not found: ${backupPath}`);
    }

    // Close current connection
    const dbPath = this.db.name;
    this.db.close();

    // Copy backup over current database
    fs.copyFileSync(backupPath, dbPath);

    // Reopen connection
    this.db = new Database(dbPath);
  }

  /**
   * Validate database integrity
   */
  validateIntegrity(): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    // Run SQLite integrity check
    const integrityResult = this.db
      .prepare('PRAGMA integrity_check')
      .all() as { integrity_check: string }[];

    if (
      integrityResult.length !== 1 ||
      integrityResult[0].integrity_check !== 'ok'
    ) {
      errors.push(
        `Integrity check failed: ${JSON.stringify(integrityResult)}`
      );
    }

    // Check foreign key constraints
    const fkErrors = this.db
      .prepare('PRAGMA foreign_key_check')
      .all() as { table: string; rowid: number; parent: string }[];

    if (fkErrors.length > 0) {
      errors.push(`Foreign key violations: ${JSON.stringify(fkErrors)}`);
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  // ==========================================================================
  // Private Methods
  // ==========================================================================

  /**
   * Ensure migration tracking tables exist
   */
  private ensureMigrationTables(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE} (
        version         INTEGER PRIMARY KEY,
        name            TEXT NOT NULL,
        applied_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
        checksum        TEXT NOT NULL,
        execution_time  INTEGER,
        rolled_back_at  TEXT,
        app_version     TEXT
      );

      CREATE TABLE IF NOT EXISTS ${MIGRATION_LOCK_TABLE} (
        id              INTEGER PRIMARY KEY CHECK (id = 1),
        locked_at       TEXT NOT NULL,
        locked_by       TEXT NOT NULL
      );
    `);
  }

  /**
   * Get current schema version
   */
  private getCurrentVersion(): number {
    const result = this.db
      .prepare(
        `SELECT MAX(version) as version FROM ${MIGRATION_TABLE}
         WHERE rolled_back_at IS NULL`
      )
      .get() as { version: number | null };

    return result?.version ?? 0;
  }

  /**
   * Get list of applied migrations
   */
  private getAppliedMigrations(): AppliedMigration[] {
    return this.db
      .prepare(
        `SELECT version, name, applied_at, checksum, execution_time,
                rolled_back_at, app_version
         FROM ${MIGRATION_TABLE}
         ORDER BY version`
      )
      .all() as AppliedMigration[];
  }

  /**
   * Load migration files from disk
   */
  private loadMigrationFiles(): Migration[] {
    if (!fs.existsSync(this.migrationsDir)) {
      return [];
    }

    const files = fs
      .readdirSync(this.migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    return files.map((filename) => {
      const filePath = path.join(this.migrationsDir, filename);
      const content = fs.readFileSync(filePath, 'utf-8');

      // Parse version from filename: 20240115100000_description.sql
      const versionMatch = filename.match(/^(\d{14})_(.+)\.sql$/);
      if (!versionMatch) {
        throw new Error(`Invalid migration filename: ${filename}`);
      }

      const version = parseInt(versionMatch[1], 10);
      const name = versionMatch[2].replace(/_/g, ' ');

      // Split UP and DOWN sections
      const [upSql, downSql] = this.parseMigrationContent(content);

      // Calculate checksum of UP migration only
      const checksum = crypto.createHash('md5').update(upSql).digest('hex');

      return {
        version,
        name,
        filename,
        upSql,
        downSql,
        checksum,
      };
    });
  }

  /**
   * Parse migration content into UP and DOWN sections
   */
  private parseMigrationContent(content: string): [string, string | null] {
    const downMarker = '-- @DOWN';
    const downIndex = content.indexOf(downMarker);

    if (downIndex === -1) {
      return [content.trim(), null];
    }

    const upSql = content.slice(0, downIndex).trim();
    const downSql = content.slice(downIndex + downMarker.length).trim();

    return [upSql, downSql || null];
  }

  /**
   * Run a rollback (DOWN migration)
   */
  private runRollback(migration: Migration): MigrationResult {
    const startTime = Date.now();

    if (!migration.downSql) {
      return {
        success: false,
        version: migration.version,
        name: migration.name,
        executionTime: 0,
        error: 'No DOWN migration defined',
      };
    }

    try {
      this.db.exec('BEGIN IMMEDIATE TRANSACTION');

      try {
        // Execute DOWN migration
        this.db.exec(migration.downSql);

        // Mark as rolled back
        this.db
          .prepare(
            `UPDATE ${MIGRATION_TABLE}
             SET rolled_back_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
             WHERE version = ?`
          )
          .run(migration.version);

        this.db.exec('COMMIT');

        return {
          success: true,
          version: migration.version,
          name: migration.name,
          executionTime: Date.now() - startTime,
        };
      } catch (error) {
        this.db.exec('ROLLBACK');
        throw error;
      }
    } catch (error) {
      return {
        success: false,
        version: migration.version,
        name: migration.name,
        executionTime: Date.now() - startTime,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Acquire migration lock
   */
  private acquireLock(): boolean {
    try {
      const hostname = require('os').hostname();
      const pid = process.pid;

      this.db
        .prepare(
          `INSERT INTO ${MIGRATION_LOCK_TABLE} (id, locked_at, locked_by)
           VALUES (1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), ?)`
        )
        .run(`${hostname}:${pid}`);

      return true;
    } catch {
      // Lock already held
      // Check if lock is stale (older than 1 hour)
      const lock = this.db
        .prepare(`SELECT locked_at FROM ${MIGRATION_LOCK_TABLE} WHERE id = 1`)
        .get() as { locked_at: string } | undefined;

      if (lock) {
        const lockTime = new Date(lock.locked_at).getTime();
        const now = Date.now();
        const oneHour = 60 * 60 * 1000;

        if (now - lockTime > oneHour) {
          // Stale lock, force release
          this.releaseLock();
          return this.acquireLock();
        }
      }

      return false;
    }
  }

  /**
   * Release migration lock
   */
  private releaseLock(): void {
    this.db.prepare(`DELETE FROM ${MIGRATION_LOCK_TABLE} WHERE id = 1`).run();
  }

  /**
   * Clean old backup files
   */
  private cleanOldBackups(): void {
    if (!fs.existsSync(this.backupDir)) {
      return;
    }

    const cutoffDate = Date.now() - BACKUP_RETENTION_DAYS * 24 * 60 * 60 * 1000;

    const files = fs.readdirSync(this.backupDir);

    for (const file of files) {
      if (!file.startsWith('factory_backup_')) {
        continue;
      }

      const filePath = path.join(this.backupDir, file);
      const stat = fs.statSync(filePath);

      if (stat.mtimeMs < cutoffDate) {
        fs.unlinkSync(filePath);
        console.log(`Deleted old backup: ${file}`);
      }
    }
  }
}

// ============================================================================
// Factory Function
// ============================================================================

export function createMigrator(
  dbPath: string,
  migrationsDir: string,
  appVersion: string
): Migrator {
  const db = new Database(dbPath);

  // Enable WAL mode and foreign keys
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  const backupDir = path.join(path.dirname(dbPath), 'backups');

  return new Migrator(db, migrationsDir, backupDir, appVersion);
}

// ============================================================================
// CLI for Manual Operations
// ============================================================================

if (require.main === module) {
  const args = process.argv.slice(2);
  const command = args[0];
  const dbPath = args[1] || './data/factory.db';
  const migrationsDir = args[2] || './database/migrations';

  const migrator = createMigrator(dbPath, migrationsDir, '1.0.0');

  switch (command) {
    case 'status':
      console.log(JSON.stringify(migrator.getStatus(), null, 2));
      break;

    case 'migrate':
      migrator
        .migrate((current, total, name) => {
          console.log(`[${current}/${total}] Running: ${name}`);
        })
        .then((results) => {
          console.log('Migration results:', JSON.stringify(results, null, 2));
        });
      break;

    case 'rollback':
      const targetVersion = parseInt(args[3] || '0', 10);
      const results = migrator.rollbackTo(targetVersion);
      console.log('Rollback results:', JSON.stringify(results, null, 2));
      break;

    case 'validate':
      console.log(JSON.stringify(migrator.validateIntegrity(), null, 2));
      break;

    case 'backup':
      migrator.createBackup().then((path) => {
        console.log(`Backup created: ${path}`);
      });
      break;

    default:
      console.log(`
Usage: ts-node migrator.ts <command> [dbPath] [migrationsDir]

Commands:
  status              Show migration status
  migrate             Run pending migrations
  rollback <version>  Rollback to specific version
  validate            Check database integrity
  backup              Create backup
      `);
  }
}
