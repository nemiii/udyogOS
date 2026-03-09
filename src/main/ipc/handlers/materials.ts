/**
 * Raw Materials IPC Handlers
 */

import { ipcMain } from 'electron';
import { RawMaterialRepository } from '../../database/repositories/materials';
import type {
  RawMaterial,
  CreateRawMaterialInput,
  UpdateRawMaterialInput,
  ListOptions,
  PaginatedResult,
  StockLevel,
} from '@shared/types';

let materialRepo: RawMaterialRepository | null = null;

function getRepo(): RawMaterialRepository {
  if (!materialRepo) {
    materialRepo = new RawMaterialRepository();
  }
  return materialRepo;
}

export function registerMaterialHandlers(): void {
  console.log('[IPC] Materials IPC registered');

  // Create raw material
  ipcMain.handle(
    'materials:create',
    async (_, input: CreateRawMaterialInput): Promise<RawMaterial> => {
      return getRepo().create(input);
    }
  );

  // Get raw material by ID
  ipcMain.handle(
    'materials:getById',
    async (_, id: string): Promise<RawMaterial | null> => {
      return getRepo().getById(id);
    }
  );

  // Get raw material by SKU
  ipcMain.handle(
    'materials:getBySku',
    async (_, factoryId: string, sku: string): Promise<RawMaterial | null> => {
      return getRepo().getBySku(factoryId, sku);
    }
  );

  // Update raw material
  ipcMain.handle(
    'materials:update',
    async (_, id: string, input: UpdateRawMaterialInput): Promise<RawMaterial> => {
      return getRepo().update(id, input);
    }
  );

  // Delete raw material (soft)
  ipcMain.handle(
    'materials:delete',
    async (_, id: string): Promise<void> => {
      return getRepo().delete(id);
    }
  );

  // List raw materials with pagination
  ipcMain.handle(
    'materials:list',
    async (_, options: ListOptions): Promise<PaginatedResult<RawMaterial>> => {
      return getRepo().list(options);
    }
  );

  // Search raw materials
  ipcMain.handle(
    'materials:search',
    async (_, query: string): Promise<RawMaterial[]> => {
      return getRepo().search(query);
    }
  );

  // Get materials with low stock
  ipcMain.handle(
    'materials:getLowStock',
    async (): Promise<RawMaterial[]> => {
      return getRepo().getLowStock();
    }
  );

  // Get materials needing reorder
  ipcMain.handle(
    'materials:getNeedingReorder',
    async (): Promise<RawMaterial[]> => {
      return getRepo().getNeedingReorder();
    }
  );

  // Get materials by category
  ipcMain.handle(
    'materials:getByCategory',
    async (_, factoryId: string, category: string): Promise<RawMaterial[]> => {
      return getRepo().getByCategory(factoryId, category);
    }
  );

  // Get materials by supplier name
  ipcMain.handle(
    'materials:getBySupplier',
    async (_, factoryId: string, supplierName: string): Promise<RawMaterial[]> => {
      return getRepo().getBySupplier(factoryId, supplierName);
    }
  );

  // Get stock levels
  ipcMain.handle(
    'materials:getStockLevels',
    async (_, factoryId: string): Promise<StockLevel[]> => {
      return getRepo().getStockLevels(factoryId);
    }
  );

  // Get categories
  ipcMain.handle(
    'materials:getCategories',
    async (_, factoryId: string): Promise<string[]> => {
      return getRepo().getCategories(factoryId);
    }
  );

  // Get total stock value
  ipcMain.handle(
    'materials:getTotalStockValue',
    async (_, factoryId: string): Promise<number> => {
      return getRepo().getTotalStockValue(factoryId);
    }
  );
}
