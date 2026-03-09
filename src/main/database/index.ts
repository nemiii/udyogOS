/**
 * Database Module for udyogOS
 *
 * Central export point for all database functionality:
 * - Connection management
 * - Service layer with CRUD operations
 * - Query builder
 * - Migrations
 * - Transactions
 */

import Database from 'better-sqlite3';
import * as path from 'path';
import * as fs from 'fs';
import { app } from 'electron';
import { v4 as uuidv4 } from 'uuid';
import * as os from 'os';

// Import sub-modules
import { DatabaseService } from './service';
import { Migrator } from './migrator';

// Re-export everything
export * from './connection';
export * from './service';
export * from './query-builder';
export * from './migrator';

// ============================================================================
// Types
// ============================================================================

export interface DatabaseConfig {
  /** Path to the database file */
  dbPath: string;
  /** Path to migrations directory */
  migrationsPath: string;
  /** Current app version */
  appVersion: string;
  /** Enable verbose logging */
  verbose?: boolean;
}

export interface InitResult {
  success: boolean;
  isNewDatabase: boolean;
  migrationStatus: MigrationStatus;
  migrationResults: MigrationResult[];
  error?: string;
}

export interface MigrationStatus {
  currentVersion: number;
  pendingMigrations: Migration[];
  appliedMigrations: AppliedMigration[];
  needsMigration: boolean;
}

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

// ============================================================================
// Default Paths
// ============================================================================

function getDefaultPaths(): { dbPath: string; migrationsPath: string } {
  const userDataPath = app?.getPath?.('userData') || process.cwd();

  return {
    dbPath: path.join(userDataPath, 'data', 'factory.db'),
    migrationsPath: path.join(
      app?.getAppPath?.() || process.cwd(),
      'database',
      'migrations'
    ),
  };
}

// ============================================================================
// Module State
// ============================================================================

let dbInstance: Database.Database | null = null;
let migratorInstance: Migrator | null = null;
let serviceInstance: DatabaseService | null = null;

// ============================================================================
// Initialization
// ============================================================================

/**
 * Initialize the database with migrations
 */
export async function initializeDatabase(
  config?: Partial<DatabaseConfig>,
  onMigrationProgress?: (current: number, total: number, name: string) => void
): Promise<InitResult> {
  const defaults = getDefaultPaths();

  const finalConfig: DatabaseConfig = {
    dbPath: config?.dbPath || defaults.dbPath,
    migrationsPath: config?.migrationsPath || defaults.migrationsPath,
    appVersion: config?.appVersion || app?.getVersion?.() || '1.0.0',
    verbose: config?.verbose || false,
  };

  // Ensure data directory exists
  const dataDir = path.dirname(finalConfig.dbPath);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const isNewDatabase = !fs.existsSync(finalConfig.dbPath);

  try {
    // Open database connection
    dbInstance = new Database(finalConfig.dbPath, {
      verbose: finalConfig.verbose ? console.log : undefined,
    });

    // Configure SQLite for optimal performance
    dbInstance.pragma('journal_mode = WAL');
    dbInstance.pragma('foreign_keys = ON');
    dbInstance.pragma('synchronous = NORMAL');
    dbInstance.pragma('cache_size = -64000'); // 64MB
    dbInstance.pragma('temp_store = MEMORY');
    dbInstance.pragma('mmap_size = 268435456'); // 256MB

    // Register device if new database
    if (isNewDatabase) {
      await registerDevice(dbInstance);
    }

    // Initialize migrator
    const backupDir = path.join(dataDir, 'backups');
    migratorInstance = new Migrator(
      dbInstance,
      finalConfig.migrationsPath,
      backupDir,
      finalConfig.appVersion
    );

    // Check migration status
    const migrationStatus = migratorInstance.getStatus();

    // Run pending migrations
    let migrationResults: MigrationResult[] = [];
    if (migrationStatus.needsMigration) {
      migrationResults = await migratorInstance.migrate(onMigrationProgress);

      // Check for failures
      const failed = migrationResults.find((r) => !r.success);
      if (failed) {
        return {
          success: false,
          isNewDatabase,
          migrationStatus,
          migrationResults,
          error: `Migration failed: ${failed.name} - ${failed.error}`,
        };
      }
    }

    // Validate database integrity
    const integrity = migratorInstance.validateIntegrity();
    if (!integrity.valid) {
      return {
        success: false,
        isNewDatabase,
        migrationStatus,
        migrationResults,
        error: `Database integrity check failed: ${integrity.errors.join(', ')}`,
      };
    }

    // Initialize service
    serviceInstance = new DatabaseService(dbInstance);

    console.log(`Database initialized: ${finalConfig.dbPath}`);
    console.log(`Schema version: ${migratorInstance.getStatus().currentVersion}`);

    return {
      success: true,
      isNewDatabase,
      migrationStatus: migratorInstance.getStatus(),
      migrationResults,
    };
  } catch (error) {
    console.error('Database initialization failed:', error);

    return {
      success: false,
      isNewDatabase,
      migrationStatus: {
        currentVersion: 0,
        pendingMigrations: [],
        appliedMigrations: [],
        needsMigration: false,
      },
      migrationResults: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Register this device for sync
 */
async function registerDevice(database: Database.Database): Promise<void> {
  const deviceId = uuidv4();
  const deviceName = os.hostname();
  const platform = process.platform;
  const appVersion = app?.getVersion?.() || '1.0.0';

  // Create sync_devices table if not exists
  database.exec(`
    CREATE TABLE IF NOT EXISTS _sync_devices (
      device_id       TEXT PRIMARY KEY NOT NULL,
      device_name     TEXT,
      platform        TEXT,
      app_version     TEXT,
      registered_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
      last_sync_at    TEXT,
      sync_server_url TEXT,
      sync_enabled    INTEGER NOT NULL DEFAULT 0
    );
  `);

  database
    .prepare(
      `INSERT OR REPLACE INTO _sync_devices
       (device_id, device_name, platform, app_version)
       VALUES (?, ?, ?, ?)`
    )
    .run(deviceId, deviceName, platform, appVersion);
}

// ============================================================================
// Accessor Functions
// ============================================================================

/**
 * Get the raw database instance
 */
export function getDatabase(): Database.Database {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initializeDatabase first.');
  }
  return dbInstance;
}

/**
 * Get the migrator instance
 */
export function getMigrator(): Migrator {
  if (!migratorInstance) {
    throw new Error('Migrator not initialized. Call initializeDatabase first.');
  }
  return migratorInstance;
}

/**
 * Get the database service instance
 */
export function getService(): DatabaseService {
  if (!serviceInstance) {
    throw new Error('Service not initialized. Call initializeDatabase first.');
  }
  return serviceInstance;
}

/**
 * Close all database connections
 */
export function closeDatabase(): void {
  if (dbInstance) {
    try {
      // Checkpoint WAL before closing
      dbInstance.pragma('wal_checkpoint(TRUNCATE)');
      dbInstance.close();
      console.log('Database connection closed');
    } catch (error) {
      console.error('Error closing database:', error);
    } finally {
      dbInstance = null;
      migratorInstance = null;
      serviceInstance = null;
    }
  }
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Generate a new UUID
 */
export function generateId(): string {
  return uuidv4();
}

/**
 * Get current ISO timestamp
 */
export function now(): string {
  return new Date().toISOString();
}

/**
 * Get today's date (YYYY-MM-DD)
 */
export function today(): string {
  return new Date().toISOString().split('T')[0];
}

// ============================================================================
// Convenience Query Functions
// ============================================================================

/**
 * Run a raw SQL query and return all results
 */
export function rawQuery<T>(sql: string, params: unknown[] = []): T[] {
  return getDatabase().prepare(sql).all(...params) as T[];
}

/**
 * Run a raw SQL query and return first result
 */
export function rawQueryOne<T>(sql: string, params: unknown[] = []): T | undefined {
  return getDatabase().prepare(sql).get(...params) as T | undefined;
}

/**
 * Run a raw SQL statement (INSERT, UPDATE, DELETE)
 */
export function execute(sql: string, params: unknown[] = []): Database.RunResult {
  return getDatabase().prepare(sql).run(...params);
}

/**
 * Run multiple operations in a transaction
 */
export function transaction<T>(fn: () => T): T {
  return getDatabase().transaction(fn)();
}

// ============================================================================
// Type Exports
// ============================================================================

export type { Database };
