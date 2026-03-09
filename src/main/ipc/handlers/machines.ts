/**
 * Machines IPC Handlers
 */

import { ipcMain } from 'electron';
import { MachineRepository } from '../../database/repositories/machines';
import type {
  Machine,
  CreateMachineInput,
  UpdateMachineInput,
  PaginatedResult,
  ListOptions,
} from '@shared/types';

let machineRepo: MachineRepository | null = null;

function getRepo(): MachineRepository {
  if (!machineRepo) {
    machineRepo = new MachineRepository();
  }
  return machineRepo;
}

export function registerMachineHandlers(): void {
  ipcMain.handle(
    'machines:list',
    async (_, options?: ListOptions): Promise<PaginatedResult<Machine>> => {
      return getRepo().list(options);
    }
  );

  ipcMain.handle(
    'machines:get',
    async (_, id: string): Promise<Machine | null> => {
      return getRepo().getById(id);
    }
  );

  ipcMain.handle(
    'machines:create',
    async (_, input: CreateMachineInput): Promise<Machine> => {
      return getRepo().create(input);
    }
  );

  ipcMain.handle(
    'machines:update',
    async (_, id: string, input: UpdateMachineInput): Promise<Machine> => {
      return getRepo().update(id, input);
    }
  );

  ipcMain.handle('machines:delete', async (_, id: string): Promise<void> => {
    return getRepo().delete(id);
  });

  ipcMain.handle('machines:getActive', async (): Promise<Machine[]> => {
    return getRepo().getActive();
  });
}
