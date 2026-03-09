/**
 * Database Startup Handler for Electron
 *
 * Manages the database initialization flow including:
 * - Migration UI display
 * - Backup handling
 * - Error recovery
 */

import { BrowserWindow, dialog, app } from 'electron';
import * as path from 'path';
import {
  initializeDatabase,
  getMigrator,
  closeDatabase,
  InitResult,
} from './index';

// ============================================================================
// Types
// ============================================================================

export interface StartupOptions {
  /** Show migration progress UI */
  showMigrationUI?: boolean;
  /** Parent window for dialogs */
  parentWindow?: BrowserWindow | null;
  /** Custom migration progress handler */
  onProgress?: (current: number, total: number, name: string) => void;
  /** Called when initialization completes */
  onComplete?: (result: InitResult) => void;
  /** Called on error */
  onError?: (error: string) => void;
}

// ============================================================================
// Startup Flow
// ============================================================================

/**
 * Start database initialization with UI handling
 */
export async function startDatabaseInitialization(
  options: StartupOptions = {}
): Promise<InitResult> {
  const {
    showMigrationUI = true,
    parentWindow = null,
    onProgress,
    onComplete,
    onError,
  } = options;

  let migrationWindow: BrowserWindow | null = null;

  try {
    // First, check if migrations are needed without running them
    const preCheckResult = await initializeDatabase(
      { appVersion: app.getVersion() },
      () => {} // Empty progress handler for pre-check
    );

    // If migration failed during pre-check, handle error
    if (!preCheckResult.success && preCheckResult.error) {
      throw new Error(preCheckResult.error);
    }

    // Check if we actually need migrations
    const migrator = getMigrator();
    const status = migrator.getStatus();

    if (status.needsMigration && showMigrationUI) {
      // Show migration UI
      migrationWindow = createMigrationWindow(parentWindow);

      // Wait for window to be ready
      await new Promise<void>((resolve) => {
        migrationWindow!.webContents.on('did-finish-load', () => {
          resolve();
        });
      });
    }

    // Close and reinitialize to run migrations
    closeDatabase();

    // Now run with actual migration execution
    const result = await initializeDatabase(
      { appVersion: app.getVersion() },
      (current, total, name) => {
        // Update migration UI
        if (migrationWindow && !migrationWindow.isDestroyed()) {
          migrationWindow.webContents.send('migration-progress', {
            current,
            total,
            name,
            percent: Math.round((current / total) * 100),
          });
        }

        // Call custom handler
        if (onProgress) {
          onProgress(current, total, name);
        }
      }
    );

    // Close migration window
    if (migrationWindow && !migrationWindow.isDestroyed()) {
      migrationWindow.close();
      migrationWindow = null;
    }

    if (!result.success) {
      throw new Error(result.error || 'Database initialization failed');
    }

    if (onComplete) {
      onComplete(result);
    }

    return result;
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : String(error);

    // Close migration window if open
    if (migrationWindow && !migrationWindow.isDestroyed()) {
      migrationWindow.close();
    }

    // Show error dialog
    await showDatabaseErrorDialog(errorMessage, parentWindow);

    if (onError) {
      onError(errorMessage);
    }

    return {
      success: false,
      isNewDatabase: false,
      migrationStatus: {
        currentVersion: 0,
        pendingMigrations: [],
        appliedMigrations: [],
        needsMigration: false,
      },
      migrationResults: [],
      error: errorMessage,
    };
  }
}

// ============================================================================
// Migration UI Window
// ============================================================================

function createMigrationWindow(parent: BrowserWindow | null): BrowserWindow {
  const window = new BrowserWindow({
    width: 450,
    height: 250,
    parent: parent || undefined,
    modal: !!parent,
    show: false,
    frame: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    closable: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, '../preload/migration-preload.js'),
    },
  });

  // Load migration UI HTML
  window.loadFile(
    path.join(__dirname, '../../renderer/migration/migration.html')
  );

  window.once('ready-to-show', () => {
    window.show();
  });

  return window;
}

// ============================================================================
// Error Handling
// ============================================================================

async function showDatabaseErrorDialog(
  error: string,
  parent: BrowserWindow | null
): Promise<void> {
  const result = await dialog.showMessageBox(parent || (undefined as any), {
    type: 'error',
    title: 'Database Error',
    message: 'Failed to initialize database',
    detail: `${error}\n\nWould you like to:\n• Try again\n• Restore from backup\n• Exit application`,
    buttons: ['Try Again', 'Restore Backup', 'Exit'],
    defaultId: 0,
    cancelId: 2,
  });

  switch (result.response) {
    case 0: // Try Again
      await startDatabaseInitialization({ parentWindow: parent });
      break;

    case 1: // Restore Backup
      await handleBackupRestore(parent);
      break;

    case 2: // Exit
    default:
      app.quit();
      break;
  }
}

async function handleBackupRestore(
  parent: BrowserWindow | null
): Promise<void> {
  const result = await dialog.showOpenDialog(parent || (undefined as any), {
    title: 'Select Backup File',
    filters: [{ name: 'SQLite Database', extensions: ['db'] }],
    properties: ['openFile'],
  });

  if (result.canceled || result.filePaths.length === 0) {
    // User cancelled, show error dialog again
    await showDatabaseErrorDialog('No backup selected', parent);
    return;
  }

  const backupPath = result.filePaths[0];

  try {
    const migrator = getMigrator();
    migrator.restoreFromBackup(backupPath);

    await dialog.showMessageBox(parent || (undefined as any), {
      type: 'info',
      title: 'Restore Complete',
      message: 'Database restored successfully',
      detail: 'The application will now restart.',
      buttons: ['OK'],
    });

    // Restart app
    app.relaunch();
    app.quit();
  } catch (error) {
    await dialog.showMessageBox(parent || (undefined as any), {
      type: 'error',
      title: 'Restore Failed',
      message: 'Failed to restore from backup',
      detail: error instanceof Error ? error.message : String(error),
      buttons: ['OK'],
    });

    await showDatabaseErrorDialog('Restore failed', parent);
  }
}

// ============================================================================
// Exports
// ============================================================================

export type { InitResult };
