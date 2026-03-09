/**
 * Raw Materials Repository
 *
 * Handles CRUD operations for raw materials inventory
 * Uses existing schema columns: sku (not code), unit_cost (not unit_price)
 */

import { BaseRepository } from './base';
import type {
  RawMaterial,
  CreateRawMaterialInput,
  UpdateRawMaterialInput,
  StockLevel,
} from '@shared/types';

export class RawMaterialRepository extends BaseRepository<
  RawMaterial,
  CreateRawMaterialInput,
  UpdateRawMaterialInput
> {
  protected tableName = 'raw_materials';

  // Using columns from initial schema
  protected columns = [
    'id',
    'factory_id',
    'sku',
    'name',
    'description',
    'category',
    'unit',
    'unit_cost',
    'min_stock_level',
    'current_stock',
    'supplier_name',
    'supplier_contact',
    'lead_time_days',
    'is_active',
    'is_deleted',
    'created_at',
    'updated_at',
  ];

  protected get searchColumns(): string[] {
    return ['name', 'sku', 'description', 'supplier_name'];
  }

  /**
   * Create new raw material
   */
  create(input: CreateRawMaterialInput): RawMaterial {
    const id = this.generateId();
    const timestamp = this.now();

    this.db
      .prepare(
        `INSERT INTO raw_materials (
          id, factory_id, sku, name, description, category, unit,
          unit_cost, current_stock, min_stock_level,
          lead_time_days, supplier_name, supplier_contact,
          is_active, is_deleted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.factory_id,
        input.sku,
        input.name,
        input.description || null,
        input.category || null,
        input.unit || 'kg',
        input.unit_cost || null,
        input.current_stock || 0,
        input.min_stock_level || null,
        input.lead_time_days || null,
        input.supplier_name || null,
        input.supplier_contact || null,
        input.is_active !== false ? 1 : 0,
        0,
        timestamp,
        timestamp
      );

    return this.getById(id)!;
  }

  /**
   * Update raw material
   */
  update(id: string, input: UpdateRawMaterialInput): RawMaterial {
    const updates: string[] = [];
    const values: unknown[] = [];

    const fields: (keyof UpdateRawMaterialInput)[] = [
      'sku',
      'name',
      'description',
      'category',
      'unit',
      'unit_cost',
      'min_stock_level',
      'lead_time_days',
      'supplier_name',
      'supplier_contact',
    ];

    for (const field of fields) {
      if (input[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(input[field]);
      }
    }

    if (input.is_active !== undefined) {
      updates.push('is_active = ?');
      values.push(input.is_active ? 1 : 0);
    }

    if (updates.length === 0) {
      return this.getById(id)!;
    }

    updates.push('updated_at = ?');
    values.push(this.now());
    values.push(id);

    this.db
      .prepare(`UPDATE raw_materials SET ${updates.join(', ')} WHERE id = ?`)
      .run(...values);

    return this.getById(id)!;
  }

  /**
   * Get material by SKU
   */
  getBySku(factoryId: string, sku: string): RawMaterial | null {
    const row = this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM raw_materials
         WHERE factory_id = ? AND sku = ? AND is_deleted = 0`
      )
      .get(factoryId, sku) as RawMaterial | undefined;

    return row || null;
  }

  /**
   * Search materials
   */
  search(query: string): RawMaterial[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM raw_materials
         WHERE is_deleted = 0
           AND (name LIKE ? OR sku LIKE ? OR description LIKE ? OR supplier_name LIKE ?)
         ORDER BY name
         LIMIT 50`
      )
      .all(`%${query}%`, `%${query}%`, `%${query}%`, `%${query}%`) as RawMaterial[];
  }

  /**
   * Get materials with low stock
   */
  getLowStock(): RawMaterial[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM raw_materials
         WHERE is_deleted = 0
           AND is_active = 1
           AND min_stock_level IS NOT NULL
           AND current_stock <= min_stock_level
         ORDER BY current_stock ASC`
      )
      .all() as RawMaterial[];
  }

  /**
   * Get materials needing reorder (same as low stock for existing schema)
   */
  getNeedingReorder(): RawMaterial[] {
    return this.getLowStock();
  }

  /**
   * Get materials by category
   */
  getByCategory(factoryId: string, category: string): RawMaterial[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM raw_materials
         WHERE factory_id = ? AND category = ? AND is_deleted = 0 AND is_active = 1
         ORDER BY name`
      )
      .all(factoryId, category) as RawMaterial[];
  }

  /**
   * Get materials by supplier name
   */
  getBySupplier(factoryId: string, supplierName: string): RawMaterial[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM raw_materials
         WHERE factory_id = ? AND supplier_name = ? AND is_deleted = 0 AND is_active = 1
         ORDER BY name`
      )
      .all(factoryId, supplierName) as RawMaterial[];
  }

  /**
   * Update stock level directly (add/subtract quantity)
   */
  updateStock(id: string, quantity: number): void {
    this.db
      .prepare(
        `UPDATE raw_materials
         SET current_stock = current_stock + ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(quantity, this.now(), id);
  }

  /**
   * Set absolute stock level
   */
  setStock(id: string, quantity: number): void {
    this.db
      .prepare(
        `UPDATE raw_materials
         SET current_stock = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(quantity, this.now(), id);
  }

  /**
   * Get stock levels with status
   */
  getStockLevels(factoryId: string): StockLevel[] {
    return this.db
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
         WHERE factory_id = ? AND is_deleted = 0 AND is_active = 1
         ORDER BY
           CASE
             WHEN current_stock <= 0 THEN 0
             WHEN min_stock_level IS NOT NULL AND current_stock <= min_stock_level THEN 1
             ELSE 2
           END,
           name`
      )
      .all(factoryId) as StockLevel[];
  }

  /**
   * Get all categories
   */
  getCategories(factoryId: string): string[] {
    const rows = this.db
      .prepare(
        `SELECT DISTINCT category
         FROM raw_materials
         WHERE factory_id = ? AND is_deleted = 0 AND category IS NOT NULL
         ORDER BY category`
      )
      .all(factoryId) as { category: string }[];

    return rows.map((r) => r.category);
  }

  /**
   * Get total stock value
   */
  getTotalStockValue(factoryId: string): number {
    const result = this.db
      .prepare(
        `SELECT COALESCE(SUM(current_stock * COALESCE(unit_cost, 0)), 0) as total
         FROM raw_materials
         WHERE factory_id = ? AND is_deleted = 0`
      )
      .get(factoryId) as { total: number };

    return result.total;
  }
}
