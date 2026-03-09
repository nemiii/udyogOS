/**
 * Bill of Materials (BOM) IPC Handlers
 */

import { ipcMain } from 'electron';
import { BOMRepository } from '../../database/repositories/bom';
import type {
  BOM,
  CreateBOMInput,
  UpdateBOMInput,
  BOMItem,
  CreateBOMItemInput,
  UpdateBOMItemInput,
  BOMWithItems,
} from '@shared/types';

let bomRepo: BOMRepository | null = null;

function getRepo(): BOMRepository {
  if (!bomRepo) {
    bomRepo = new BOMRepository();
  }
  return bomRepo;
}

export function registerBOMHandlers(): void {
  console.log('[IPC] BOM IPC registered');

  // ==========================================================================
  // BOM Operations
  // ==========================================================================

  // Create BOM
  ipcMain.handle(
    'bom:create',
    async (_, input: CreateBOMInput): Promise<BOM> => {
      return getRepo().create(input);
    }
  );

  // Get BOM by ID
  ipcMain.handle(
    'bom:getById',
    async (_, id: string): Promise<BOM | null> => {
      return getRepo().getById(id);
    }
  );

  // Get BOM with items
  ipcMain.handle(
    'bom:getWithItems',
    async (_, id: string): Promise<BOMWithItems | null> => {
      return getRepo().getWithItems(id);
    }
  );

  // Update BOM
  ipcMain.handle(
    'bom:update',
    async (_, id: string, input: UpdateBOMInput): Promise<BOM> => {
      return getRepo().update(id, input);
    }
  );

  // Delete BOM
  ipcMain.handle(
    'bom:delete',
    async (_, id: string): Promise<void> => {
      return getRepo().delete(id);
    }
  );

  // List BOMs for factory
  ipcMain.handle(
    'bom:list',
    async (_, factoryId: string): Promise<BOM[]> => {
      return getRepo().list(factoryId);
    }
  );

  // Get BOMs for product
  ipcMain.handle(
    'bom:getByProduct',
    async (_, productId: string): Promise<BOM[]> => {
      return getRepo().getByProduct(productId);
    }
  );

  // Get active BOM for product
  ipcMain.handle(
    'bom:getActiveForProduct',
    async (_, productId: string): Promise<BOMWithItems | null> => {
      return getRepo().getActiveForProduct(productId);
    }
  );

  // Activate BOM
  ipcMain.handle(
    'bom:activate',
    async (_, id: string): Promise<BOM> => {
      return getRepo().activate(id);
    }
  );

  // Clone BOM
  ipcMain.handle(
    'bom:clone',
    async (_, id: string, newVersion: string): Promise<BOMWithItems> => {
      return getRepo().clone(id, newVersion);
    }
  );

  // ==========================================================================
  // BOM Item Operations
  // ==========================================================================

  // Add item to BOM
  ipcMain.handle(
    'bom:addItem',
    async (_, input: CreateBOMItemInput): Promise<BOMItem> => {
      return getRepo().addItem(input);
    }
  );

  // Get BOM item by ID
  ipcMain.handle(
    'bom:getItemById',
    async (_, id: string): Promise<BOMItem | null> => {
      return getRepo().getItemById(id);
    }
  );

  // Get BOM items
  ipcMain.handle(
    'bom:getItems',
    async (_, bomId: string): Promise<BOMItem[]> => {
      return getRepo().getItems(bomId);
    }
  );

  // Update BOM item
  ipcMain.handle(
    'bom:updateItem',
    async (_, id: string, input: UpdateBOMItemInput): Promise<BOMItem> => {
      return getRepo().updateItem(id, input);
    }
  );

  // Remove BOM item
  ipcMain.handle(
    'bom:removeItem',
    async (_, id: string): Promise<void> => {
      return getRepo().removeItem(id);
    }
  );

  // Reorder BOM items
  ipcMain.handle(
    'bom:reorderItems',
    async (_, bomId: string, itemIds: string[]): Promise<void> => {
      return getRepo().reorderItems(bomId, itemIds);
    }
  );

  // ==========================================================================
  // Cost Calculations
  // ==========================================================================

  // Calculate material cost
  ipcMain.handle(
    'bom:calculateMaterialCost',
    async (_, bomId: string): Promise<number> => {
      return getRepo().calculateMaterialCost(bomId);
    }
  );

  // Calculate unit cost
  ipcMain.handle(
    'bom:calculateUnitCost',
    async (_, bomId: string): Promise<number> => {
      return getRepo().calculateUnitCost(bomId);
    }
  );

  // Get materials required for production
  ipcMain.handle(
    'bom:getMaterialsRequired',
    async (
      _,
      bomId: string,
      productionQuantity: number
    ): Promise<
      Array<{
        item_type: 'raw_material' | 'product';
        item_id: string;
        item_name: string;
        item_code: string;
        required_quantity: number;
        unit: string;
        current_stock: number;
        shortage: number;
        is_optional: boolean;
      }>
    > => {
      return getRepo().getMaterialsRequired(bomId, productionQuantity);
    }
  );

  // Check materials availability
  ipcMain.handle(
    'bom:checkMaterialsAvailable',
    async (
      _,
      bomId: string,
      productionQuantity: number
    ): Promise<{
      available: boolean;
      shortages: Array<{
        item_type: string;
        item_id: string;
        item_name: string;
        required: number;
        available: number;
        shortage: number;
      }>;
    }> => {
      return getRepo().checkMaterialsAvailable(bomId, productionQuantity);
    }
  );
}
