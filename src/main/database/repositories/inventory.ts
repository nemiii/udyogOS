/**
 * Inventory Repository
 *
 * Handles stock transactions: stock in, stock out, adjustments, transfers
 */

import { getDatabase, generateId, now } from '../index';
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
  BOMItem,
} from '@shared/types';

export class InventoryRepository {
  private get db() {
    return getDatabase();
  }

  // ==========================================================================
  // Stock In Operations
  // ==========================================================================

  /**
   * Record stock in (increase inventory)
   */
  stockIn(input: StockInInput): StockTransaction {
    const item = this.getItemDetails(input.item_type, input.item_id);
    if (!item) {
      throw new Error(`${input.item_type} not found: ${input.item_id}`);
    }

    const stockBefore = item.current_stock;
    const stockAfter = stockBefore + input.quantity;
    const totalValue = input.unit_price
      ? input.quantity * input.unit_price
      : null;

    const transaction = this.createTransaction({
      factory_id: input.factory_id,
      transaction_type: input.reference_type === 'purchase' ? 'purchase' : 'stock_in',
      item_type: input.item_type,
      item_id: input.item_id,
      quantity: input.quantity,
      unit: item.unit,
      unit_price: input.unit_price || null,
      total_value: totalValue,
      stock_before: stockBefore,
      stock_after: stockAfter,
      reference_type: input.reference_type || null,
      reference_id: input.reference_id || null,
      batch_number: input.batch_number || null,
      location_to: input.location || null,
      reason: input.reason || null,
      notes: input.notes || null,
      performed_by: input.performed_by || null,
    });

    // Update item stock
    this.updateItemStock(input.item_type, input.item_id, input.quantity);

    return transaction;
  }

  /**
   * Bulk stock in (e.g., from purchase order)
   */
  bulkStockIn(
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
  ): StockTransaction[] {
    const transactions: StockTransaction[] = [];

    this.db.transaction(() => {
      for (const item of items) {
        const transaction = this.stockIn({
          factory_id: factoryId,
          ...item,
          reference_type: referenceType,
          reference_id: referenceId,
          performed_by: performedBy,
        });
        transactions.push(transaction);
      }
    })();

    return transactions;
  }

  // ==========================================================================
  // Stock Out Operations
  // ==========================================================================

  /**
   * Record stock out (decrease inventory)
   */
  stockOut(input: StockOutInput): StockTransaction {
    const item = this.getItemDetails(input.item_type, input.item_id);
    if (!item) {
      throw new Error(`${input.item_type} not found: ${input.item_id}`);
    }

    if (item.current_stock < input.quantity) {
      throw new Error(
        `Insufficient stock. Available: ${item.current_stock}, Requested: ${input.quantity}`
      );
    }

    const stockBefore = item.current_stock;
    const stockAfter = stockBefore - input.quantity;
    const totalValue = input.unit_price
      ? input.quantity * input.unit_price
      : null;

    const transaction = this.createTransaction({
      factory_id: input.factory_id,
      transaction_type: input.reference_type === 'sale' ? 'sale' : 'stock_out',
      item_type: input.item_type,
      item_id: input.item_id,
      quantity: -input.quantity, // Negative for outgoing
      unit: item.unit,
      unit_price: input.unit_price || null,
      total_value: totalValue,
      stock_before: stockBefore,
      stock_after: stockAfter,
      reference_type: input.reference_type || null,
      reference_id: input.reference_id || null,
      batch_number: input.batch_number || null,
      location_from: input.location || null,
      reason: input.reason || null,
      notes: input.notes || null,
      performed_by: input.performed_by || null,
    });

    // Update item stock
    this.updateItemStock(input.item_type, input.item_id, -input.quantity);

    return transaction;
  }

  // ==========================================================================
  // Stock Adjustment
  // ==========================================================================

  /**
   * Adjust stock level (set to specific quantity)
   */
  adjustStock(input: StockAdjustmentInput): StockTransaction {
    const item = this.getItemDetails(input.item_type, input.item_id);
    if (!item) {
      throw new Error(`${input.item_type} not found: ${input.item_id}`);
    }

    const stockBefore = item.current_stock;
    const stockAfter = input.new_quantity;
    const difference = stockAfter - stockBefore;

    const transaction = this.createTransaction({
      factory_id: input.factory_id,
      transaction_type: 'adjustment',
      item_type: input.item_type,
      item_id: input.item_id,
      quantity: difference,
      unit: item.unit,
      unit_price: null,
      total_value: null,
      stock_before: stockBefore,
      stock_after: stockAfter,
      reason: input.reason,
      notes: input.notes || null,
      performed_by: input.performed_by || null,
    });

    // Set absolute stock
    this.setItemStock(input.item_type, input.item_id, input.new_quantity);

    return transaction;
  }

  // ==========================================================================
  // Stock Transfer
  // ==========================================================================

  /**
   * Transfer stock between locations
   */
  transferStock(input: StockTransferInput): StockTransaction {
    const item = this.getItemDetails(input.item_type, input.item_id);
    if (!item) {
      throw new Error(`${input.item_type} not found: ${input.item_id}`);
    }

    // For location-based tracking, just record the transfer
    // Stock quantity doesn't change, only location
    const transaction = this.createTransaction({
      factory_id: input.factory_id,
      transaction_type: 'transfer',
      item_type: input.item_type,
      item_id: input.item_id,
      quantity: input.quantity, // Positive, represents transferred amount
      unit: item.unit,
      unit_price: null,
      total_value: null,
      stock_before: item.current_stock,
      stock_after: item.current_stock, // No change in total
      location_from: input.location_from,
      location_to: input.location_to,
      notes: input.notes || null,
      performed_by: input.performed_by || null,
    });

    // Update storage location if tracking at item level
    this.updateItemLocation(input.item_type, input.item_id, input.location_to);

    return transaction;
  }

  // ==========================================================================
  // Production Operations
  // ==========================================================================

  /**
   * Consume materials for production (from BOM)
   */
  consumeForProduction(input: ProductionConsumeInput): StockTransaction[] {
    const transactions: StockTransaction[] = [];

    // Get BOM items
    const bomItems = this.db
      .prepare(
        `SELECT bi.*,
                b.yield_quantity
         FROM bom_items bi
         JOIN bom b ON bi.bom_id = b.id
         WHERE bi.bom_id = ?`
      )
      .all(input.bom_id) as (BOMItem & { yield_quantity: number })[];

    if (bomItems.length === 0) {
      throw new Error('BOM has no items');
    }

    const yieldQty = bomItems[0].yield_quantity || 1;
    const multiplier = input.quantity_produced / yieldQty;

    this.db.transaction(() => {
      for (const bomItem of bomItems) {
        // Skip optional items if not explicitly included
        if (bomItem.is_optional) continue;

        const requiredQty =
          bomItem.quantity * (1 + bomItem.waste_percentage / 100) * multiplier;

        const item = this.getItemDetails(bomItem.item_type, bomItem.item_id);
        if (!item) continue;

        const stockBefore = item.current_stock;
        const stockAfter = Math.max(0, stockBefore - requiredQty);

        const transaction = this.createTransaction({
          factory_id: input.factory_id,
          transaction_type: 'production_consume',
          item_type: bomItem.item_type,
          item_id: bomItem.item_id,
          quantity: -requiredQty,
          unit: bomItem.unit,
          unit_price: null,
          total_value: null,
          stock_before: stockBefore,
          stock_after: stockAfter,
          reference_type: 'production_log',
          reference_id: input.production_log_id,
          reason: `Consumed for production (BOM: ${input.bom_id})`,
          performed_by: input.performed_by || null,
        });

        transactions.push(transaction);

        // Update stock
        this.updateItemStock(bomItem.item_type, bomItem.item_id, -requiredQty);
      }
    })();

    return transactions;
  }

  /**
   * Record production output (finished goods)
   */
  recordProductionOutput(
    factoryId: string,
    productId: string,
    quantity: number,
    productionLogId: string,
    performedBy?: string
  ): StockTransaction {
    const item = this.getItemDetails('product', productId);
    if (!item) {
      throw new Error(`Product not found: ${productId}`);
    }

    const stockBefore = item.current_stock;
    const stockAfter = stockBefore + quantity;

    const transaction = this.createTransaction({
      factory_id: factoryId,
      transaction_type: 'production_output',
      item_type: 'product',
      item_id: productId,
      quantity: quantity,
      unit: item.unit,
      unit_price: null,
      total_value: null,
      stock_before: stockBefore,
      stock_after: stockAfter,
      reference_type: 'production_log',
      reference_id: productionLogId,
      reason: 'Production output',
      performed_by: performedBy || null,
    });

    // Update product stock
    this.updateItemStock('product', productId, quantity);

    return transaction;
  }

  // ==========================================================================
  // Returns and Scrap
  // ==========================================================================

  /**
   * Record stock return (from customer or to supplier)
   */
  recordReturn(
    factoryId: string,
    itemType: 'product' | 'raw_material',
    itemId: string,
    quantity: number,
    returnType: 'customer_return' | 'supplier_return',
    reason: string,
    referenceId?: string,
    performedBy?: string
  ): StockTransaction {
    const item = this.getItemDetails(itemType, itemId);
    if (!item) {
      throw new Error(`${itemType} not found: ${itemId}`);
    }

    const stockBefore = item.current_stock;
    // Customer return increases stock, supplier return decreases stock
    const isIncoming = returnType === 'customer_return';
    const stockAfter = isIncoming
      ? stockBefore + quantity
      : stockBefore - quantity;

    const transaction = this.createTransaction({
      factory_id: factoryId,
      transaction_type: 'return',
      item_type: itemType,
      item_id: itemId,
      quantity: isIncoming ? quantity : -quantity,
      unit: item.unit,
      unit_price: null,
      total_value: null,
      stock_before: stockBefore,
      stock_after: stockAfter,
      reference_type: returnType,
      reference_id: referenceId || null,
      reason: reason,
      performed_by: performedBy || null,
    });

    this.updateItemStock(itemType, itemId, isIncoming ? quantity : -quantity);

    return transaction;
  }

  /**
   * Record scrap/wastage
   */
  recordScrap(
    factoryId: string,
    itemType: 'product' | 'raw_material',
    itemId: string,
    quantity: number,
    reason: string,
    notes?: string,
    performedBy?: string
  ): StockTransaction {
    const item = this.getItemDetails(itemType, itemId);
    if (!item) {
      throw new Error(`${itemType} not found: ${itemId}`);
    }

    const stockBefore = item.current_stock;
    const stockAfter = Math.max(0, stockBefore - quantity);

    const transaction = this.createTransaction({
      factory_id: factoryId,
      transaction_type: 'scrap',
      item_type: itemType,
      item_id: itemId,
      quantity: -quantity,
      unit: item.unit,
      unit_price: null,
      total_value: null,
      stock_before: stockBefore,
      stock_after: stockAfter,
      reason: reason,
      notes: notes || null,
      performed_by: performedBy || null,
    });

    this.updateItemStock(itemType, itemId, -quantity);

    return transaction;
  }

  // ==========================================================================
  // Query Operations
  // ==========================================================================

  /**
   * Get transaction by ID
   */
  getById(id: string): StockTransaction | null {
    const row = this.db
      .prepare(
        `SELECT st.*,
                CASE st.item_type
                  WHEN 'product' THEN p.name
                  WHEN 'raw_material' THEN rm.name
                END as item_name,
                CASE st.item_type
                  WHEN 'product' THEN p.sku
                  WHEN 'raw_material' THEN rm.sku
                END as item_code,
                e.name as performer_name
         FROM stock_transactions st
         LEFT JOIN products p ON st.item_type = 'product' AND st.item_id = p.id
         LEFT JOIN raw_materials rm ON st.item_type = 'raw_material' AND st.item_id = rm.id
         LEFT JOIN employees e ON st.performed_by = e.id
         WHERE st.id = ?`
      )
      .get(id) as StockTransaction | undefined;

    return row || null;
  }

  /**
   * Get transactions for an item
   */
  getByItem(
    itemType: 'product' | 'raw_material',
    itemId: string,
    limit = 100
  ): StockTransaction[] {
    return this.db
      .prepare(
        `SELECT st.*,
                CASE st.item_type
                  WHEN 'product' THEN p.name
                  WHEN 'raw_material' THEN rm.name
                END as item_name,
                CASE st.item_type
                  WHEN 'product' THEN p.sku
                  WHEN 'raw_material' THEN rm.sku
                END as item_code,
                e.name as performer_name
         FROM stock_transactions st
         LEFT JOIN products p ON st.item_type = 'product' AND st.item_id = p.id
         LEFT JOIN raw_materials rm ON st.item_type = 'raw_material' AND st.item_id = rm.id
         LEFT JOIN employees e ON st.performed_by = e.id
         WHERE st.item_type = ? AND st.item_id = ?
         ORDER BY st.performed_at DESC
         LIMIT ?`
      )
      .all(itemType, itemId, limit) as StockTransaction[];
  }

  /**
   * Get transactions by type
   */
  getByType(
    factoryId: string,
    transactionType: StockTransactionType,
    startDate?: string,
    endDate?: string
  ): StockTransaction[] {
    let query = `
      SELECT st.*,
             CASE st.item_type
               WHEN 'product' THEN p.name
               WHEN 'raw_material' THEN rm.name
             END as item_name,
             CASE st.item_type
               WHEN 'product' THEN p.sku
               WHEN 'raw_material' THEN rm.sku
             END as item_code,
             e.name as performer_name
      FROM stock_transactions st
      LEFT JOIN products p ON st.item_type = 'product' AND st.item_id = p.id
      LEFT JOIN raw_materials rm ON st.item_type = 'raw_material' AND st.item_id = rm.id
      LEFT JOIN employees e ON st.performed_by = e.id
      WHERE st.factory_id = ? AND st.transaction_type = ?`;

    const params: unknown[] = [factoryId, transactionType];

    if (startDate) {
      query += ' AND st.performed_at >= ?';
      params.push(startDate);
    }

    if (endDate) {
      query += ' AND st.performed_at <= ?';
      params.push(endDate);
    }

    query += ' ORDER BY st.performed_at DESC LIMIT 500';

    return this.db.prepare(query).all(...params) as StockTransaction[];
  }

  /**
   * Get recent transactions
   */
  getRecent(factoryId: string, limit = 50): StockTransaction[] {
    return this.db
      .prepare(
        `SELECT st.*,
                CASE st.item_type
                  WHEN 'product' THEN p.name
                  WHEN 'raw_material' THEN rm.name
                END as item_name,
                CASE st.item_type
                  WHEN 'product' THEN p.sku
                  WHEN 'raw_material' THEN rm.sku
                END as item_code,
                e.name as performer_name
         FROM stock_transactions st
         LEFT JOIN products p ON st.item_type = 'product' AND st.item_id = p.id
         LEFT JOIN raw_materials rm ON st.item_type = 'raw_material' AND st.item_id = rm.id
         LEFT JOIN employees e ON st.performed_by = e.id
         WHERE st.factory_id = ?
         ORDER BY st.performed_at DESC
         LIMIT ?`
      )
      .all(factoryId, limit) as StockTransaction[];
  }

  // ==========================================================================
  // Stock Levels & Summary
  // ==========================================================================

  /**
   * Get all stock levels
   */
  getAllStockLevels(factoryId: string): StockLevel[] {
    const products = this.db
      .prepare(
        `SELECT
          'product' as item_type,
          id as item_id,
          sku as item_code,
          name as item_name,
          unit,
          current_stock,
          min_stock_level,
          NULL as max_stock_level,
          NULL as reorder_point,
          COALESCE(current_stock * cost_price, 0) as stock_value,
          CASE
            WHEN current_stock <= 0 THEN 'critical'
            WHEN min_stock_level IS NOT NULL AND current_stock <= min_stock_level THEN 'low'
            ELSE 'ok'
          END as status
         FROM products
         WHERE factory_id = ? AND is_deleted = 0 AND is_active = 1`
      )
      .all(factoryId) as StockLevel[];

    const materials = this.db
      .prepare(
        `SELECT
          'raw_material' as item_type,
          id as item_id,
          sku as item_code,
          name as item_name,
          unit,
          current_stock,
          min_stock_level,
          NULL as max_stock_level,
          min_stock_level as reorder_point,
          COALESCE(current_stock * unit_cost, 0) as stock_value,
          CASE
            WHEN current_stock <= 0 THEN 'critical'
            WHEN min_stock_level IS NOT NULL AND current_stock <= min_stock_level THEN 'low'
            ELSE 'ok'
          END as status
         FROM raw_materials
         WHERE factory_id = ? AND is_deleted = 0 AND is_active = 1`
      )
      .all(factoryId) as StockLevel[];

    return [...products, ...materials].sort((a, b) => {
      // Sort by status priority then name
      const statusOrder = { critical: 0, low: 1, overstocked: 2, ok: 3 };
      const aOrder = statusOrder[a.status];
      const bOrder = statusOrder[b.status];
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.item_name.localeCompare(b.item_name);
    });
  }

  /**
   * Get inventory summary
   */
  getSummary(factoryId: string): InventorySummary {
    const productStats = this.db
      .prepare(
        `SELECT
          COUNT(*) as total,
          SUM(CASE WHEN current_stock <= 0 THEN 1 ELSE 0 END) as critical,
          SUM(CASE WHEN min_stock_level IS NOT NULL AND current_stock > 0 AND current_stock <= min_stock_level THEN 1 ELSE 0 END) as low,
          COALESCE(SUM(current_stock * COALESCE(cost_price, 0)), 0) as value
         FROM products
         WHERE factory_id = ? AND is_deleted = 0 AND is_active = 1`
      )
      .get(factoryId) as {
        total: number;
        critical: number;
        low: number;
        value: number;
      };

    const materialStats = this.db
      .prepare(
        `SELECT
          COUNT(*) as total,
          SUM(CASE WHEN current_stock <= 0 THEN 1 ELSE 0 END) as critical,
          SUM(CASE WHEN current_stock > 0 AND min_stock_level IS NOT NULL AND current_stock <= min_stock_level THEN 1 ELSE 0 END) as low,
          0 as overstocked,
          COALESCE(SUM(current_stock * COALESCE(unit_cost, 0)), 0) as value
         FROM raw_materials
         WHERE factory_id = ? AND is_deleted = 0 AND is_active = 1`
      )
      .get(factoryId) as {
        total: number;
        critical: number;
        low: number;
        overstocked: number;
        value: number;
      };

    const recentTransactions = this.getRecent(factoryId, 10);

    return {
      total_products: productStats.total,
      total_raw_materials: materialStats.total,
      total_stock_value: productStats.value + materialStats.value,
      low_stock_items: productStats.low + materialStats.low,
      critical_stock_items: productStats.critical + materialStats.critical,
      overstocked_items: materialStats.overstocked,
      recent_transactions: recentTransactions,
    };
  }

  // ==========================================================================
  // Private Helpers
  // ==========================================================================

  private createTransaction(data: {
    factory_id: string;
    transaction_type: StockTransactionType;
    item_type: 'product' | 'raw_material';
    item_id: string;
    quantity: number;
    unit: string;
    unit_price: number | null;
    total_value: number | null;
    stock_before: number;
    stock_after: number;
    reference_type?: string | null;
    reference_id?: string | null;
    batch_number?: string | null;
    location_from?: string | null;
    location_to?: string | null;
    reason?: string | null;
    notes?: string | null;
    performed_by?: string | null;
  }): StockTransaction {
    const id = generateId();
    const timestamp = now();

    this.db
      .prepare(
        `INSERT INTO stock_transactions (
          id, factory_id, transaction_type, item_type, item_id,
          quantity, unit, unit_price, total_value,
          stock_before, stock_after,
          reference_type, reference_id, batch_number,
          location_from, location_to,
          reason, notes, performed_by, performed_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        data.factory_id,
        data.transaction_type,
        data.item_type,
        data.item_id,
        data.quantity,
        data.unit,
        data.unit_price,
        data.total_value,
        data.stock_before,
        data.stock_after,
        data.reference_type || null,
        data.reference_id || null,
        data.batch_number || null,
        data.location_from || null,
        data.location_to || null,
        data.reason || null,
        data.notes || null,
        data.performed_by || null,
        timestamp,
        timestamp
      );

    return this.getById(id)!;
  }

  private getItemDetails(
    itemType: 'product' | 'raw_material',
    itemId: string
  ): { current_stock: number; unit: string } | null {
    if (itemType === 'product') {
      return this.db
        .prepare('SELECT current_stock, unit FROM products WHERE id = ?')
        .get(itemId) as { current_stock: number; unit: string } | undefined || null;
    } else {
      return this.db
        .prepare('SELECT current_stock, unit FROM raw_materials WHERE id = ?')
        .get(itemId) as { current_stock: number; unit: string } | undefined || null;
    }
  }

  private updateItemStock(
    itemType: 'product' | 'raw_material',
    itemId: string,
    quantityChange: number
  ): void {
    const table = itemType === 'product' ? 'products' : 'raw_materials';
    this.db
      .prepare(
        `UPDATE ${table}
         SET current_stock = current_stock + ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(quantityChange, now(), itemId);
  }

  private setItemStock(
    itemType: 'product' | 'raw_material',
    itemId: string,
    quantity: number
  ): void {
    const table = itemType === 'product' ? 'products' : 'raw_materials';
    this.db
      .prepare(
        `UPDATE ${table}
         SET current_stock = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(quantity, now(), itemId);
  }

  private updateItemLocation(
    _itemType: 'product' | 'raw_material',
    _itemId: string,
    _location: string
  ): void {
    // Note: storage_location column not in initial schema
    // Location tracking would need to be added via migration
  }
}
