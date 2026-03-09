/**
 * IPC Handler Registration
 *
 * Registers all IPC handlers for communication between
 * the main process and renderer process.
 */

import { ipcMain, dialog, shell, app } from 'electron';
import { getMainWindow } from '../window';

// Import domain-specific handlers
import { registerFactoryHandlers } from './handlers/factory';
import { registerProductHandlers } from './handlers/products';
import { registerMachineHandlers } from './handlers/machines';
import { registerEmployeeHandlers } from './handlers/employees';
import { registerProductionHandlers } from './handlers/production';
import { registerOrderHandlers } from './handlers/orders';
import { registerReportHandlers } from './handlers/reports';
import { registerSyncHandlers } from './handlers/sync';
import { registerMaterialHandlers } from './handlers/materials';
import { registerBOMHandlers } from './handlers/bom';
import { registerInventoryHandlers } from './handlers/inventory';

// ============================================================================
// Core IPC Handlers
// ============================================================================

function registerCoreHandlers(): void {
  // Get app info
  ipcMain.handle('app:getInfo', () => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    userDataPath: app.getPath('userData'),
  }));

  // Show message dialog
  ipcMain.handle(
    'dialog:showMessage',
    async (_, options: Electron.MessageBoxOptions) => {
      const window = getMainWindow();
      if (window) {
        return dialog.showMessageBox(window, options);
      }
      return dialog.showMessageBox(options);
    }
  );

  // Show open file dialog
  ipcMain.handle(
    'dialog:showOpen',
    async (_, options: Electron.OpenDialogOptions) => {
      const window = getMainWindow();
      if (window) {
        return dialog.showOpenDialog(window, options);
      }
      return dialog.showOpenDialog(options);
    }
  );

  // Show save file dialog
  ipcMain.handle(
    'dialog:showSave',
    async (_, options: Electron.SaveDialogOptions) => {
      const window = getMainWindow();
      if (window) {
        return dialog.showSaveDialog(window, options);
      }
      return dialog.showSaveDialog(options);
    }
  );

  // Open external URL
  ipcMain.handle('shell:openExternal', async (_, url: string) => {
    await shell.openExternal(url);
  });

  // Open path in file explorer
  ipcMain.handle('shell:showItemInFolder', async (_, path: string) => {
    shell.showItemInFolder(path);
  });
}

// ============================================================================
// Main Registration Function
// ============================================================================

export function registerIpcHandlers(): void {
  console.log('Registering IPC handlers...');

  // Register core handlers
  registerCoreHandlers();

  // Register domain-specific handlers
  registerFactoryHandlers();
  registerProductHandlers();
  registerMachineHandlers();
  registerEmployeeHandlers();
  registerProductionHandlers();
  registerOrderHandlers();
  registerReportHandlers();
  registerSyncHandlers();
  registerMaterialHandlers();
  registerBOMHandlers();
  registerInventoryHandlers();

  console.log('IPC handlers registered successfully');
}
