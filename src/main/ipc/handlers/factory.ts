/**
 * Factory IPC Handlers
 *
 * Handles factory setup and configuration operations
 */

import { ipcMain } from 'electron';
import { FactoryRepository } from '../../database/repositories/factory';
import type { Factory, CreateFactoryInput, UpdateFactoryInput } from '@shared/types';

// Lazy initialization to avoid accessing database before it's ready
let factoryRepo: FactoryRepository | null = null;

function getRepo(): FactoryRepository {
  if (!factoryRepo) {
    factoryRepo = new FactoryRepository();
  }
  return factoryRepo;
}

export function registerFactoryHandlers(): void {
  console.log("[IPC] Factory IPC registered");

  // Get factory info
  ipcMain.handle('factory:get', async (): Promise<Factory | null> => {
    return getRepo().get();
  });

  // Create factory (initial setup)
  ipcMain.handle(
    'factory:create',
    async (_, input: CreateFactoryInput): Promise<Factory> => {
      return getRepo().create(input);
    }
  );

  // Update factory info
  ipcMain.handle(
    'factory:update',
    async (_, id: string, input: UpdateFactoryInput): Promise<Factory> => {
      return getRepo().update(id, input);
    }
  );

  // Check if factory is set up
  ipcMain.handle('factory:isSetup', async (): Promise<boolean> => {
    return getRepo().isSetup();
  });
}
