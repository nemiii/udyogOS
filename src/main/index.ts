/**
 * udyogOS - Main Process Entry Point
 *
 * This is the entry point for the Electron main process.
 * It handles window creation, database initialization, and IPC setup.
 */

import { app, BrowserWindow, shell } from 'electron';
import * as path from 'path';
import { initializeDatabase, closeDatabase } from './database';
import { registerIpcHandlers } from './ipc';
import { setupAutoUpdater } from './updater';
import { setMainWindow, getMainWindow } from './window';

// ============================================================================
// Constants
// ============================================================================

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

// ============================================================================
// Window Management
// ============================================================================

let mainWindow: BrowserWindow | null = null;

async function createMainWindow(): Promise<BrowserWindow> {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    show: false, // Show after ready-to-show
    backgroundColor: '#f5f5f5',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false, // Required for better-sqlite3
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // Update window manager
  setMainWindow(mainWindow);

  // Load the app
  if (isDev) {
    // Development: load from Vite dev server
    await mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    // Production: load from built files
    await mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  // Show window when ready
  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  // Handle external links
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // Cleanup on close
  mainWindow.on('closed', () => {
    mainWindow = null;
    setMainWindow(null);
  });

  return mainWindow;
}

// ============================================================================
// App Lifecycle
// ============================================================================

async function initializeApp(): Promise<void> {
  console.log('Initializing udyogOS...');
  console.log(`Environment: ${isDev ? 'development' : 'production'}`);
  console.log(`App path: ${app.getAppPath()}`);
  console.log(`User data: ${app.getPath('userData')}`);

  // Initialize database with migrations
  const dbResult = await initializeDatabase(
    undefined,
    (current, total, name) => {
      console.log(`Migration [${current}/${total}]: ${name}`);
      // Send progress to splash screen if exists
      mainWindow?.webContents.send('migration-progress', {
        current,
        total,
        name,
      });
    }
  );

  if (!dbResult.success) {
    console.error('Database initialization failed:', dbResult.error);
    throw new Error(dbResult.error || 'Database initialization failed');
  }

  console.log(
    `Database initialized. Version: ${dbResult.migrationStatus.currentVersion}`
  );

  // Register IPC handlers
  try {
    console.log('About to register IPC handlers...');
    registerIpcHandlers();
    console.log('IPC handlers registered successfully');
  } catch (error) {
    console.error('Failed to register IPC handlers:', error);
    throw error;
  }

  // Create main window
  await createMainWindow();

  // Setup auto-updater (production only)
  if (!isDev) {
    setupAutoUpdater(mainWindow);
  }
}

// ============================================================================
// App Events
// ============================================================================

// Prevent multiple instances
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    // Focus existing window
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  // App ready
  app.whenReady().then(initializeApp).catch(console.error);

  // macOS: Re-create window when dock icon clicked
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });

  // Quit when all windows closed (except macOS)
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  // Cleanup before quit
  app.on('before-quit', () => {
    closeDatabase();
  });
}

// ============================================================================
// Exports
// ============================================================================

export { getMainWindow } from './window';
export { isDev };
