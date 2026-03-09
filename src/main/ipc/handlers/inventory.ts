/**
 * Inventory IPC Handlers
 *
 * Handles stock in, stock out, adjustments, and transfers
 */

import { ipcMain } from 'electron';
import { InventoryRepository } from '../../database/repositories/inventory';
import type {
  StockTransaction,
  StockTransactionType,
  StockInInput,
  StockOutInput,
  StockAdjustmentInput,
  StockTransferInput,
  ProductionConsumeInput,
  StockLevel,
  InventorySummary,
} from '@shared/types';

let inventoryRepo: InventoryRepository | null = null;

function getRepo(): InventoryRepository {
  if (!inventoryRepo) {
    inventoryRepo = new InventoryRepository();
  }
  return inventoryRepo;
}

export function registerInventoryHandlers(): void {
  console.log('[IPC] Inventory IPC registered');

  // ==========================================================================
  // Stock In Operations
  // ==========================================================================

  // Stock in (single item)
  ipcMain.handle(
    'inventory:stockIn',
    async (_, input: StockInInput): Promise<StockTransaction> => {
      return getRepo().stockIn(input);
    }
  );

  // Bulk stock in
  ipcMain.handle(
    'inventory:bulkStockIn',
    async (
      _,
      factoryId: string,
      items: Array<{
        item_type: 'product' | 'raw_material';
        item_id: string;
        quantity: number;
        unit_price?: number;
        batch_number?: string;
      }>,
      referenceType?: string,
      referenceId?: string,
      performedBy?: string
    ): Promise<StockTransaction[]> => {
      return getRepo().bulkStockIn(
        factoryId,
        items,
        referenceType,
        referenceId,
        performedBy
      );
    }
  );

  // ==========================================================================
  // Stock Out Operations
  // ==========================================================================

  // Stock out (single item)
  ipcMain.handle(
    'inventory:stockOut',
    async (_, input: StockOutInput): Promise<StockTransaction> => {
      return getRepo().stockOut(input);
    }
  );

  // ==========================================================================
  // Stock Adjustment
  // ==========================================================================

  // Adjust stock level
  ipcMain.handle(
    'inventory:adjustStock',
    async (_, input: StockAdjustmentInput): Promise<StockTransaction> => {
      return getRepo().adjustStock(input);
    }
  );

  // ==========================================================================
  // Stock Transfer
  // ==========================================================================

  // Transfer stock between locations
  ipcMain.handle(
    'inventory:transferStock',
    async (_, input: StockTransferInput): Promise<StockTransaction> => {
      return getRepo().transferStock(input);
    }
  );

  // ==========================================================================
  // Production Operations
  // ==========================================================================

  // Consume materials for production
  ipcMain.handle(
    'inventory:consumeForProduction',
    async (_, input: ProductionConsumeInput): Promise<StockTransaction[]> => {
      return getRepo().consumeForProduction(input);
    }
  );

  // Record production output
  ipcMain.handle(
    'inventory:recordProductionOutput',
    async (
      _,
      factoryId: string,
      productId: string,
      quantity: number,
      productionLogId: string,
      performedBy?: string
    ): Promise<StockTransaction> => {
      return getRepo().recordProductionOutput(
        factoryId,
        productId,
        quantity,
        productionLogId,
        performedBy
      );
    }
  );

  // ==========================================================================
  // Returns and Scrap
  // ==========================================================================

  // Record return
  ipcMain.handle(
    'inventory:recordReturn',
    async (
      _,
      factoryId: string,
      itemType: 'product' | 'raw_material',
      itemId: string,
      quantity: number,
      returnType: 'customer_return' | 'supplier_return',
      reason: string,
      referenceId?: string,
      performedBy?: string
    ): Promise<StockTransaction> => {
      return getRepo().recordReturn(
        factoryId,
        itemType,
        itemId,
        quantity,
        returnType,
        reason,
        referenceId,
        performedBy
      );
    }
  );

  // Record scrap
  ipcMain.handle(
    'inventory:recordScrap',
    async (
      _,
      factoryId: string,
      itemType: 'product' | 'raw_material',
      itemId: string,
      quantity: number,
      reason: string,
      notes?: string,
      performedBy?: string
    ): Promise<StockTransaction> => {
      return getRepo().recordScrap(
        factoryId,
        itemType,
        itemId,
        quantity,
        reason,
        notes,
        performedBy
      );
    }
  );

  // ==========================================================================
  // Query Operations
  // ==========================================================================

  // Get transaction by ID
  ipcMain.handle(
    'inventory:getById',
    async (_, id: string): Promise<StockTransaction | null> => {
      return getRepo().getById(id);
    }
  );

  // Get transactions for an item
  ipcMain.handle(
    'inventory:getByItem',
    async (
      _,
      itemType: 'product' | 'raw_material',
      itemId: string,
      limit?: number
    ): Promise<StockTransaction[]> => {
      return getRepo().getByItem(itemType, itemId, limit);
    }
  );

  // Get transactions by type
  ipcMain.handle(
    'inventory:getByType',
    async (
      _,
      factoryId: string,
      transactionType: StockTransactionType,
      startDate?: string,
      endDate?: string
    ): Promise<StockTransaction[]> => {
      return getRepo().getByType(factoryId, transactionType, startDate, endDate);
    }
  );

  // Get recent transactions
  ipcMain.handle(
    'inventory:getRecent',
    async (_, factoryId: string, limit?: number): Promise<StockTransaction[]> => {
      return getRepo().getRecent(factoryId, limit);
    }
  );

  // ==========================================================================
  // Stock Levels & Summary
  // ==========================================================================

  // Get all stock levels
  ipcMain.handle(
    'inventory:getAllStockLevels',
    async (_, factoryId: string): Promise<StockLevel[]> => {
      return getRepo().getAllStockLevels(factoryId);
    }
  );

  // Get inventory summary
  ipcMain.handle(
    'inventory:getSummary',
    async (_, factoryId: string): Promise<InventorySummary> => {
      return getRepo().getSummary(factoryId);
    }
  );
}
