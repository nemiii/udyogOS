/**
 * Bill of Materials (BOM) Repository
 *
 * Handles BOM and BOM item operations for product manufacturing
 */

import { getDatabase, generateId, now } from '../index';
import type {
  BOM,
  CreateBOMInput,
  UpdateBOMInput,
  BOMItem,
  CreateBOMItemInput,
  UpdateBOMItemInput,
  BOMWithItems,
} from '@shared/types';

export class BOMRepository {
  private get db() {
    return getDatabase();
  }

  // ==========================================================================
  // BOM Operations
  // ==========================================================================

  /**
   * Create new BOM
   */
  create(input: CreateBOMInput): BOM {
    const id = generateId();
    const timestamp = now();

    this.db
      .prepare(
        `INSERT INTO bom (
          id, factory_id, product_id, name, version, description,
          status, effective_date, expiry_date, yield_quantity,
          yield_unit, notes, is_deleted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.factory_id,
        input.product_id,
        input.name,
        input.version || '1.0',
        input.description || null,
        input.status || 'draft',
        input.effective_date || null,
        input.expiry_date || null,
        input.yield_quantity || 1,
        input.yield_unit || 'pcs',
        input.notes || null,
        0,
        timestamp,
        timestamp
      );

    return this.getById(id)!;
  }

  /**
   * Get BOM by ID
   */
  getById(id: string): BOM | null {
    const row = this.db
      .prepare(
        `SELECT b.*,
                p.name as product_name,
                p.sku as product_sku
         FROM bom b
         LEFT JOIN products p ON b.product_id = p.id
         WHERE b.id = ? AND b.is_deleted = 0`
      )
      .get(id) as BOM | undefined;

    return row || null;
  }

  /**
   * Get BOM with all items
   */
  getWithItems(id: string): BOMWithItems | null {
    const bom = this.getById(id);
    if (!bom) return null;

    const items = this.getItems(id);
    const totalCost = this.calculateMaterialCost(id);

    return {
      ...bom,
      items,
      total_material_cost: totalCost,
    };
  }

  /**
   * Update BOM
   */
  update(id: string, input: UpdateBOMInput): BOM {
    const updates: string[] = [];
    const values: unknown[] = [];

    const fields: (keyof UpdateBOMInput)[] = [
      'name',
      'version',
      'description',
      'status',
      'effective_date',
      'expiry_date',
      'yield_quantity',
      'yield_unit',
      'notes',
    ];

    for (const field of fields) {
      if (input[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(input[field]);
      }
    }

    if (updates.length === 0) {
      return this.getById(id)!;
    }

    updates.push('updated_at = ?');
    values.push(now());
    values.push(id);

    this.db
      .prepare(`UPDATE bom SET ${updates.join(', ')} WHERE id = ?`)
      .run(...values);

    return this.getById(id)!;
  }

  /**
   * Soft delete BOM
   */
  delete(id: string): void {
    this.db
      .prepare(
        `UPDATE bom SET is_deleted = 1, updated_at = ? WHERE id = ?`
      )
      .run(now(), id);
  }

  /**
   * List BOMs for a factory
   */
  list(factoryId: string): BOM[] {
    return this.db
      .prepare(
        `SELECT b.*,
                p.name as product_name,
                p.sku as product_sku
         FROM bom b
         LEFT JOIN products p ON b.product_id = p.id
         WHERE b.factory_id = ? AND b.is_deleted = 0
         ORDER BY b.name`
      )
      .all(factoryId) as BOM[];
  }

  /**
   * Get BOMs for a product
   */
  getByProduct(productId: string): BOM[] {
    return this.db
      .prepare(
        `SELECT b.*,
                p.name as product_name,
                p.sku as product_sku
         FROM bom b
         LEFT JOIN products p ON b.product_id = p.id
         WHERE b.product_id = ? AND b.is_deleted = 0
         ORDER BY b.version DESC`
      )
      .all(productId) as BOM[];
  }

  /**
   * Get active BOM for a product
   */
  getActiveForProduct(productId: string): BOMWithItems | null {
    const row = this.db
      .prepare(
        `SELECT b.*,
                p.name as product_name,
                p.sku as product_sku
         FROM bom b
         LEFT JOIN products p ON b.product_id = p.id
         WHERE b.product_id = ?
           AND b.is_deleted = 0
           AND b.status = 'active'
           AND (b.effective_date IS NULL OR b.effective_date <= date('now'))
           AND (b.expiry_date IS NULL OR b.expiry_date > date('now'))
         ORDER BY b.version DESC
         LIMIT 1`
      )
      .get(productId) as BOM | undefined;

    if (!row) return null;

    const items = this.getItems(row.id);
    const totalCost = this.calculateMaterialCost(row.id);

    return {
      ...row,
      items,
      total_material_cost: totalCost,
    };
  }

  /**
   * Activate a BOM (and deactivate others for same product)
   */
  activate(id: string): BOM {
    const bom = this.getById(id);
    if (!bom) throw new Error('BOM not found');

    this.db.transaction(() => {
      // Deactivate other BOMs for same product
      this.db
        .prepare(
          `UPDATE bom
           SET status = 'obsolete', updated_at = ?
           WHERE product_id = ? AND id != ? AND status = 'active'`
        )
        .run(now(), bom.product_id, id);

      // Activate this BOM
      this.db
        .prepare(
          `UPDATE bom
           SET status = 'active', updated_at = ?
           WHERE id = ?`
        )
        .run(now(), id);
    })();

    return this.getById(id)!;
  }

  /**
   * Clone BOM with new version
   */
  clone(id: string, newVersion: string): BOMWithItems {
    const original = this.getWithItems(id);
    if (!original) throw new Error('BOM not found');

    const newBOM = this.create({
      factory_id: original.factory_id,
      product_id: original.product_id,
      name: original.name,
      version: newVersion,
      description: original.description || undefined,
      status: 'draft',
      yield_quantity: original.yield_quantity,
      yield_unit: original.yield_unit,
      notes: `Cloned from version ${original.version}`,
    });

    // Clone items
    for (const item of original.items) {
      this.addItem({
        bom_id: newBOM.id,
        item_type: item.item_type,
        item_id: item.item_id,
        quantity: item.quantity,
        unit: item.unit,
        waste_percentage: item.waste_percentage,
        is_optional: item.is_optional === 1,
        notes: item.notes || undefined,
        sequence: item.sequence,
      });
    }

    return this.getWithItems(newBOM.id)!;
  }

  // ==========================================================================
  // BOM Item Operations
  // ==========================================================================

  /**
   * Add item to BOM
   */
  addItem(input: CreateBOMItemInput): BOMItem {
    const id = generateId();
    const timestamp = now();

    // Get max sequence if not provided
    let sequence = input.sequence;
    if (sequence === undefined) {
      const maxSeq = this.db
        .prepare(
          `SELECT COALESCE(MAX(sequence), 0) as max FROM bom_items WHERE bom_id = ?`
        )
        .get(input.bom_id) as { max: number };
      sequence = maxSeq.max + 1;
    }

    // Get unit from item if not provided
    let unit = input.unit;
    if (!unit) {
      if (input.item_type === 'raw_material') {
        const material = this.db
          .prepare('SELECT unit FROM raw_materials WHERE id = ?')
          .get(input.item_id) as { unit: string } | undefined;
        unit = material?.unit || 'pcs';
      } else {
        const product = this.db
          .prepare('SELECT unit FROM products WHERE id = ?')
          .get(input.item_id) as { unit: string } | undefined;
        unit = product?.unit || 'pcs';
      }
    }

    this.db
      .prepare(
        `INSERT INTO bom_items (
          id, bom_id, item_type, item_id, quantity, unit,
          waste_percentage, is_optional, notes, sequence,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.bom_id,
        input.item_type,
        input.item_id,
        input.quantity,
        unit,
        input.waste_percentage || 0,
        input.is_optional ? 1 : 0,
        input.notes || null,
        sequence,
        timestamp,
        timestamp
      );

    // Update BOM timestamp
    this.db
      .prepare('UPDATE bom SET updated_at = ? WHERE id = ?')
      .run(timestamp, input.bom_id);

    return this.getItemById(id)!;
  }

  /**
   * Get BOM item by ID
   */
  getItemById(id: string): BOMItem | null {
    const row = this.db
      .prepare(
        `SELECT bi.*,
                CASE bi.item_type
                  WHEN 'raw_material' THEN rm.name
                  WHEN 'product' THEN p.name
                END as item_name,
                CASE bi.item_type
                  WHEN 'raw_material' THEN rm.sku
                  WHEN 'product' THEN p.sku
                END as item_code,
                CASE bi.item_type
                  WHEN 'raw_material' THEN rm.unit_cost
                  WHEN 'product' THEN p.cost_price
                END as item_unit_price
         FROM bom_items bi
         LEFT JOIN raw_materials rm ON bi.item_type = 'raw_material' AND bi.item_id = rm.id
         LEFT JOIN products p ON bi.item_type = 'product' AND bi.item_id = p.id
         WHERE bi.id = ?`
      )
      .get(id) as BOMItem | undefined;

    return row || null;
  }

  /**
   * Get all items for a BOM
   */
  getItems(bomId: string): BOMItem[] {
    return this.db
      .prepare(
        `SELECT bi.*,
                CASE bi.item_type
                  WHEN 'raw_material' THEN rm.name
                  WHEN 'product' THEN p.name
                END as item_name,
                CASE bi.item_type
                  WHEN 'raw_material' THEN rm.sku
                  WHEN 'product' THEN p.sku
                END as item_code,
                CASE bi.item_type
                  WHEN 'raw_material' THEN rm.unit_cost
                  WHEN 'product' THEN p.cost_price
                END as item_unit_price
         FROM bom_items bi
         LEFT JOIN raw_materials rm ON bi.item_type = 'raw_material' AND bi.item_id = rm.id
         LEFT JOIN products p ON bi.item_type = 'product' AND bi.item_id = p.id
         WHERE bi.bom_id = ?
         ORDER BY bi.sequence`
      )
      .all(bomId) as BOMItem[];
  }

  /**
   * Update BOM item
   */
  updateItem(id: string, input: UpdateBOMItemInput): BOMItem {
    const updates: string[] = [];
    const values: unknown[] = [];

    const fields: (keyof UpdateBOMItemInput)[] = [
      'quantity',
      'unit',
      'waste_percentage',
      'notes',
      'sequence',
    ];

    for (const field of fields) {
      if (input[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(input[field]);
      }
    }

    if (input.is_optional !== undefined) {
      updates.push('is_optional = ?');
      values.push(input.is_optional ? 1 : 0);
    }

    if (updates.length === 0) {
      return this.getItemById(id)!;
    }

    updates.push('updated_at = ?');
    values.push(now());
    values.push(id);

    this.db
      .prepare(`UPDATE bom_items SET ${updates.join(', ')} WHERE id = ?`)
      .run(...values);

    // Update BOM timestamp
    const item = this.getItemById(id)!;
    this.db
      .prepare('UPDATE bom SET updated_at = ? WHERE id = ?')
      .run(now(), item.bom_id);

    return item;
  }

  /**
   * Remove item from BOM
   */
  removeItem(id: string): void {
    const item = this.getItemById(id);
    if (!item) return;

    this.db.prepare('DELETE FROM bom_items WHERE id = ?').run(id);

    // Update BOM timestamp
    this.db
      .prepare('UPDATE bom SET updated_at = ? WHERE id = ?')
      .run(now(), item.bom_id);
  }

  /**
   * Reorder items in BOM
   */
  reorderItems(bomId: string, itemIds: string[]): void {
    this.db.transaction(() => {
      itemIds.forEach((itemId, index) => {
        this.db
          .prepare('UPDATE bom_items SET sequence = ?, updated_at = ? WHERE id = ?')
          .run(index + 1, now(), itemId);
      });

      this.db
        .prepare('UPDATE bom SET updated_at = ? WHERE id = ?')
        .run(now(), bomId);
    })();
  }

  // ==========================================================================
  // Cost Calculations
  // ==========================================================================

  /**
   * Calculate total material cost for a BOM
   */
  calculateMaterialCost(bomId: string): number {
    const result = this.db
      .prepare(
        `SELECT SUM(
          bi.quantity * (1 + bi.waste_percentage / 100.0) *
          COALESCE(
            CASE bi.item_type
              WHEN 'raw_material' THEN rm.unit_cost
              WHEN 'product' THEN p.cost_price
            END,
            0
          )
        ) as total_cost
         FROM bom_items bi
         LEFT JOIN raw_materials rm ON bi.item_type = 'raw_material' AND bi.item_id = rm.id
         LEFT JOIN products p ON bi.item_type = 'product' AND bi.item_id = p.id
         WHERE bi.bom_id = ? AND bi.is_optional = 0`
      )
      .get(bomId) as { total_cost: number | null };

    return result.total_cost || 0;
  }

  /**
   * Calculate material cost per unit of output
   */
  calculateUnitCost(bomId: string): number {
    const bom = this.getById(bomId);
    if (!bom || bom.yield_quantity === 0) return 0;

    const totalCost = this.calculateMaterialCost(bomId);
    return totalCost / bom.yield_quantity;
  }

  /**
   * Get materials required for production quantity
   */
  getMaterialsRequired(
    bomId: string,
    productionQuantity: number
  ): Array<{
    item_type: 'raw_material' | 'product';
    item_id: string;
    item_name: string;
    item_code: string;
    required_quantity: number;
    unit: string;
    current_stock: number;
    shortage: number;
    is_optional: boolean;
  }> {
    const bom = this.getById(bomId);
    if (!bom) return [];

    const multiplier = productionQuantity / bom.yield_quantity;

    return this.db
      .prepare(
        `SELECT
          bi.item_type,
          bi.item_id,
          CASE bi.item_type
            WHEN 'raw_material' THEN rm.name
            WHEN 'product' THEN p.name
          END as item_name,
          CASE bi.item_type
            WHEN 'raw_material' THEN rm.sku
            WHEN 'product' THEN p.sku
          END as item_code,
          ROUND(bi.quantity * (1 + bi.waste_percentage / 100.0) * ?, 4) as required_quantity,
          bi.unit,
          CASE bi.item_type
            WHEN 'raw_material' THEN rm.current_stock
            WHEN 'product' THEN p.current_stock
          END as current_stock,
          CASE
            WHEN (
              CASE bi.item_type
                WHEN 'raw_material' THEN rm.current_stock
                WHEN 'product' THEN p.current_stock
              END
            ) < ROUND(bi.quantity * (1 + bi.waste_percentage / 100.0) * ?, 4)
            THEN ROUND(bi.quantity * (1 + bi.waste_percentage / 100.0) * ?, 4) -
              CASE bi.item_type
                WHEN 'raw_material' THEN rm.current_stock
                WHEN 'product' THEN p.current_stock
              END
            ELSE 0
          END as shortage,
          bi.is_optional
         FROM bom_items bi
         LEFT JOIN raw_materials rm ON bi.item_type = 'raw_material' AND bi.item_id = rm.id
         LEFT JOIN products p ON bi.item_type = 'product' AND bi.item_id = p.id
         WHERE bi.bom_id = ?
         ORDER BY bi.sequence`
      )
      .all(multiplier, multiplier, multiplier, bomId) as Array<{
        item_type: 'raw_material' | 'product';
        item_id: string;
        item_name: string;
        item_code: string;
        required_quantity: number;
        unit: string;
        current_stock: number;
        shortage: number;
        is_optional: boolean;
      }>;
  }

  /**
   * Check if materials are available for production
   */
  checkMaterialsAvailable(
    bomId: string,
    productionQuantity: number
  ): {
    available: boolean;
    shortages: Array<{
      item_type: string;
      item_id: string;
      item_name: string;
      required: number;
      available: number;
      shortage: number;
    }>;
  } {
    const materials = this.getMaterialsRequired(bomId, productionQuantity);

    const shortages = materials
      .filter((m) => !m.is_optional && m.shortage > 0)
      .map((m) => ({
        item_type: m.item_type,
        item_id: m.item_id,
        item_name: m.item_name,
        required: m.required_quantity,
        available: m.current_stock,
        shortage: m.shortage,
      }));

    return {
      available: shortages.length === 0,
      shortages,
    };
  }
}
