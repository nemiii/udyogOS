/**
 * SQLite Connection Manager
 *
 * Handles database connections with:
 * - Connection pooling (single connection for SQLite)
 * - Automatic reconnection
 * - Health checks
 * - Graceful shutdown
 */

import Database from 'better-sqlite3';
import * as path from 'path';
import * as fs from 'fs';
import { app } from 'electron';

// ============================================================================
// Types
// ============================================================================

export interface ConnectionConfig {
  /** Path to database file */
  dbPath: string;
  /** Enable WAL mode (recommended) */
  walMode?: boolean;
  /** Enable foreign keys */
  foreignKeys?: boolean;
  /** Cache size in KB (negative) or pages (positive) */
  cacheSize?: number;
  /** Busy timeout in milliseconds */
  busyTimeout?: number;
  /** Enable verbose logging */
  verbose?: boolean;
  /** Read-only mode */
  readonly?: boolean;
}

export interface ConnectionStats {
  isConnected: boolean;
  dbPath: string;
  fileSize: number;
  walSize: number;
  pageCount: number;
  pageSize: number;
  journalMode: string;
  foreignKeys: boolean;
}

// ============================================================================
// Default Configuration
// ============================================================================

const DEFAULT_CONFIG: Partial<ConnectionConfig> = {
  walMode: true,
  foreignKeys: true,
  cacheSize: -64000, // 64MB
  busyTimeout: 5000,
  verbose: false,
  readonly: false,
};

// ============================================================================
// Connection Manager Class
// ============================================================================

export class ConnectionManager {
  private db: Database.Database | null = null;
  private config: ConnectionConfig;
  private isShuttingDown = false;

  constructor(config: Partial<ConnectionConfig> = {}) {
    const userDataPath = app?.getPath?.('userData') || process.cwd();

    this.config = {
      dbPath: path.join(userDataPath, 'data', 'factory.db'),
      ...DEFAULT_CONFIG,
      ...config,
    } as ConnectionConfig;
  }

  // ==========================================================================
  // Connection Lifecycle
  // ==========================================================================

  /**
   * Open database connection
   */
  open(): Database.Database {
    if (this.db) {
      return this.db;
    }

    // Ensure directory exists
    const dbDir = path.dirname(this.config.dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    // Open connection
    this.db = new Database(this.config.dbPath, {
      verbose: this.config.verbose ? console.log : undefined,
      readonly: this.config.readonly,
    });

    // Configure connection
    this.configure();

    // Register shutdown handler
    this.registerShutdownHandler();

    console.log(`Database connected: ${this.config.dbPath}`);

    return this.db;
  }

  /**
   * Get active connection (opens if needed)
   */
  getConnection(): Database.Database {
    if (!this.db) {
      return this.open();
    }
    return this.db;
  }

  /**
   * Close database connection
   */
  close(): void {
    if (this.db) {
      try {
        // Checkpoint WAL before closing
        if (this.config.walMode) {
          this.db.pragma('wal_checkpoint(TRUNCATE)');
        }

        this.db.close();
        console.log('Database connection closed');
      } catch (error) {
        console.error('Error closing database:', error);
      } finally {
        this.db = null;
      }
    }
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.db !== null && this.db.open;
  }

  /**
   * Get connection statistics
   */
  getStats(): ConnectionStats {
    const db = this.getConnection();

    const pageCount = db.pragma('page_count', { simple: true }) as number;
    const pageSize = db.pragma('page_size', { simple: true }) as number;
    const journalMode = db.pragma('journal_mode', { simple: true }) as string;
    const foreignKeys = db.pragma('foreign_keys', { simple: true }) as number;

    // Get file sizes
    let fileSize = 0;
    let walSize = 0;

    try {
      const stats = fs.statSync(this.config.dbPath);
      fileSize = stats.size;

      const walPath = `${this.config.dbPath}-wal`;
      if (fs.existsSync(walPath)) {
        walSize = fs.statSync(walPath).size;
      }
    } catch {
      // File might not exist yet
    }

    return {
      isConnected: this.isConnected(),
      dbPath: this.config.dbPath,
      fileSize,
      walSize,
      pageCount,
      pageSize,
      journalMode,
      foreignKeys: foreignKeys === 1,
    };
  }

  /**
   * Health check
   */
  healthCheck(): { healthy: boolean; errors: string[] } {
    const errors: string[] = [];

    try {
      const db = this.getConnection();

      // Test basic query
      db.prepare('SELECT 1').get();

      // Run integrity check
      const integrity = db.pragma('integrity_check', { simple: true }) as string;
      if (integrity !== 'ok') {
        errors.push(`Integrity check failed: ${integrity}`);
      }

      // Check foreign key violations
      const fkCheck = db.pragma('foreign_key_check') as unknown[];
      if (fkCheck.length > 0) {
        errors.push(`Foreign key violations: ${fkCheck.length}`);
      }
    } catch (error) {
      errors.push(error instanceof Error ? error.message : 'Unknown error');
    }

    return {
      healthy: errors.length === 0,
      errors,
    };
  }

  // ==========================================================================
  // Private Methods
  // ==========================================================================

  /**
   * Configure database pragmas
   */
  private configure(): void {
    if (!this.db) return;

    // Journal mode (WAL for better concurrency)
    if (this.config.walMode) {
      this.db.pragma('journal_mode = WAL');
    }

    // Foreign keys
    if (this.config.foreignKeys) {
      this.db.pragma('foreign_keys = ON');
    }

    // Cache size
    if (this.config.cacheSize) {
      this.db.pragma(`cache_size = ${this.config.cacheSize}`);
    }

    // Busy timeout
    if (this.config.busyTimeout) {
      this.db.pragma(`busy_timeout = ${this.config.busyTimeout}`);
    }

    // Performance optimizations
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('temp_store = MEMORY');
    this.db.pragma('mmap_size = 268435456'); // 256MB memory-mapped I/O
  }

  /**
   * Register process shutdown handler
   */
  private registerShutdownHandler(): void {
    if (this.isShuttingDown) return;

    const shutdown = () => {
      if (!this.isShuttingDown) {
        this.isShuttingDown = true;
        this.close();
      }
    };

    process.on('exit', shutdown);
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    process.on('uncaughtException', (error) => {
      console.error('Uncaught exception:', error);
      shutdown();
      process.exit(1);
    });
  }
}

// ============================================================================
// Singleton Instance
// ============================================================================

let connectionManager: ConnectionManager | null = null;

export function getConnectionManager(
  config?: Partial<ConnectionConfig>
): ConnectionManager {
  if (!connectionManager) {
    connectionManager = new ConnectionManager(config);
  }
  return connectionManager;
}

export function getDb(): Database.Database {
  return getConnectionManager().getConnection();
}

export function closeDb(): void {
  if (connectionManager) {
    connectionManager.close();
    connectionManager = null;
  }
}
