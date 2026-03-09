/**
 * Employees IPC Handlers
 */

import { ipcMain } from 'electron';
import { EmployeeRepository } from '../../database/repositories/employees';
import type {
  Employee,
  CreateEmployeeInput,
  UpdateEmployeeInput,
  PaginatedResult,
  ListOptions,
} from '@shared/types';

let employeeRepo: EmployeeRepository | null = null;

function getRepo(): EmployeeRepository {
  if (!employeeRepo) {
    employeeRepo = new EmployeeRepository();
  }
  return employeeRepo;
}

export function registerEmployeeHandlers(): void {
  ipcMain.handle(
    'employees:list',
    async (_, options?: ListOptions): Promise<PaginatedResult<Employee>> => {
      return getRepo().list(options);
    }
  );

  ipcMain.handle(
    'employees:get',
    async (_, id: string): Promise<Employee | null> => {
      return getRepo().getById(id);
    }
  );

  ipcMain.handle(
    'employees:create',
    async (_, input: CreateEmployeeInput): Promise<Employee> => {
      return getRepo().create(input);
    }
  );

  ipcMain.handle(
    'employees:update',
    async (_, id: string, input: UpdateEmployeeInput): Promise<Employee> => {
      return getRepo().update(id, input);
    }
  );

  ipcMain.handle('employees:delete', async (_, id: string): Promise<void> => {
    return getRepo().delete(id);
  });

  ipcMain.handle('employees:getActive', async (): Promise<Employee[]> => {
    return getRepo().getActive();
  });

  ipcMain.handle(
    'employees:getByRole',
    async (_, role: string): Promise<Employee[]> => {
      return getRepo().getByRole(role);
    }
  );
}
