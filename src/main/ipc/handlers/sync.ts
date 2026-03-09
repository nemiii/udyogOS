/**
 * Sync IPC Handlers
 */

import { ipcMain } from 'electron';
import { SyncService } from '../../services/sync';
import { getMigrator } from '../../database';
import type { SyncStatus, SyncResult, SyncConfig } from '@shared/types';

let syncService: SyncService | null = null;

function getService(): SyncService {
  if (!syncService) {
    syncService = new SyncService();
  }
  return syncService;
}

export function registerSyncHandlers(): void {
  // Get sync status
  ipcMain.handle('sync:getStatus', async (): Promise<SyncStatus> => {
    return getService().getStatus();
  });

  // Trigger manual sync
  ipcMain.handle('sync:trigger', async (): Promise<SyncResult> => {
    return getService().sync();
  });

  // Configure sync settings
  ipcMain.handle(
    'sync:configure',
    async (_, config: SyncConfig): Promise<void> => {
      return getService().configure(config);
    }
  );

  // Get pending changes count
  ipcMain.handle('sync:getPendingCount', async (): Promise<number> => {
    return getService().getPendingChangesCount();
  });

  // Create database backup
  ipcMain.handle('sync:createBackup', async (): Promise<string> => {
    const migrator = getMigrator();
    return migrator.createBackup();
  });

  // Get backup list
  ipcMain.handle('sync:listBackups', async (): Promise<string[]> => {
    return getService().listBackups();
  });

  // Restore from backup
  ipcMain.handle(
    'sync:restoreBackup',
    async (_, backupPath: string): Promise<void> => {
      const migrator = getMigrator();
      migrator.restoreFromBackup(backupPath);
    }
  );

  // Check server connectivity
  ipcMain.handle(
    'sync:checkConnection',
    async (_, serverUrl: string): Promise<boolean> => {
      return getService().checkConnection(serverUrl);
    }
  );
}
