/**
 * Products Repository
 */

import { BaseRepository } from './base';
import type {
  Product,
  CreateProductInput,
  UpdateProductInput,
} from '@shared/types';

export class ProductRepository extends BaseRepository<
  Product,
  CreateProductInput,
  UpdateProductInput
> {
  protected tableName = 'products';

  protected columns = [
    'id',
    'factory_id',
    'sku',
    'name',
    'description',
    'category',
    'unit',
    'unit_price',
    'cost_price',
    'min_stock_level',
    'current_stock',
    'hsn_code',
    'is_active',
    'is_deleted',
    'created_at',
    'updated_at',
  ];

  protected get searchColumns(): string[] {
    return ['name', 'sku', 'description'];
  }

  /**
   * Create new product
   */
  create(input: CreateProductInput): Product {
    const id = this.generateId();
    const timestamp = this.now();

    this.db
      .prepare(
        `INSERT INTO products (
          id, factory_id, sku, name, description, category, unit,
          unit_price, cost_price, min_stock_level, current_stock,
          hsn_code, is_active, is_deleted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.factory_id,
        input.sku,
        input.name,
        input.description || null,
        input.category || null,
        input.unit || 'pcs',
        input.unit_price || null,
        input.cost_price || null,
        input.min_stock_level || null,
        input.current_stock || 0,
        input.hsn_code || null,
        input.is_active !== false ? 1 : 0,
        0,
        timestamp,
        timestamp
      );

    return this.getById(id)!;
  }

  /**
   * Update product
   */
  update(id: string, input: UpdateProductInput): Product {
    const updates: string[] = [];
    const values: unknown[] = [];

    const fields: (keyof UpdateProductInput)[] = [
      'sku',
      'name',
      'description',
      'category',
      'unit',
      'unit_price',
      'cost_price',
      'min_stock_level',
      'hsn_code',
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
      .prepare(`UPDATE products SET ${updates.join(', ')} WHERE id = ?`)
      .run(...values);

    return this.getById(id)!;
  }

  /**
   * Search products by name or SKU
   */
  search(query: string): Product[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM products
         WHERE is_deleted = 0
           AND (name LIKE ? OR sku LIKE ? OR description LIKE ?)
         ORDER BY name
         LIMIT 50`
      )
      .all(`%${query}%`, `%${query}%`, `%${query}%`) as Product[];
  }

  /**
   * Get products with low stock
   */
  getLowStock(): Product[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM products
         WHERE is_deleted = 0
           AND is_active = 1
           AND min_stock_level IS NOT NULL
           AND current_stock <= min_stock_level
         ORDER BY current_stock ASC`
      )
      .all() as Product[];
  }

  /**
   * Get product by SKU
   */
  getBySku(factoryId: string, sku: string): Product | null {
    const row = this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM products
         WHERE factory_id = ? AND sku = ? AND is_deleted = 0`
      )
      .get(factoryId, sku) as Product | undefined;

    return row || null;
  }

  /**
   * Update stock level
   */
  updateStock(id: string, quantity: number): void {
    this.db
      .prepare(
        `UPDATE products
         SET current_stock = current_stock + ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(quantity, this.now(), id);
  }

  /**
   * Get products by category
   */
  getByCategory(factoryId: string, category: string): Product[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM products
         WHERE factory_id = ? AND category = ? AND is_deleted = 0 AND is_active = 1
         ORDER BY name`
      )
      .all(factoryId, category) as Product[];
  }
}
