/**
 * Factory Repository
 *
 * Handles factory/business setup data operations
 */

import { getDatabase, generateId, now } from '../index';
import type { Factory, CreateFactoryInput, UpdateFactoryInput } from '@shared/types';

export class FactoryRepository {
  private get db() {
    return getDatabase();
  }

  /**
   * Get factory configuration (single record)
   */
  get(): Factory | null {
    const row = this.db
      .prepare(
        `SELECT id, name, industry_type, address, city, state, country,
                phone, email, gstin, logo_path, currency_code, date_format,
                fiscal_year_start, created_at, updated_at
         FROM factory
         LIMIT 1`
      )
      .get() as Factory | undefined;

    return row || null;
  }

  /**
   * Check if factory is set up
   */
  isSetup(): boolean {
    const result = this.db
      .prepare('SELECT 1 FROM factory LIMIT 1')
      .get();

    return !!result;
  }

  /**
   * Create factory (first-time setup)
   */
  create(input: CreateFactoryInput): Factory {
    const id = generateId();
    const timestamp = now();

    this.db
      .prepare(
        `INSERT INTO factory (
          id, name, industry_type, address, city, state, country,
          phone, email, gstin, currency_code, date_format,
          fiscal_year_start, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.name,
        input.industry_type || null,
        input.address || null,
        input.city || null,
        input.state || null,
        input.country || 'India',
        input.phone || null,
        input.email || null,
        input.gstin || null,
        input.currency_code || 'INR',
        input.date_format || 'DD/MM/YYYY',
        input.fiscal_year_start || '04-01',
        timestamp,
        timestamp
      );

    return this.get()!;
  }

  /**
   * Update factory details
   */
  update(id: string, input: UpdateFactoryInput): Factory {
    const updates: string[] = [];
    const values: unknown[] = [];

    // Build dynamic update
    const fields: (keyof UpdateFactoryInput)[] = [
      'name',
      'industry_type',
      'address',
      'city',
      'state',
      'country',
      'phone',
      'email',
      'gstin',
      'logo_path',
      'currency_code',
      'date_format',
      'fiscal_year_start',
    ];

    for (const field of fields) {
      if (input[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(input[field]);
      }
    }

    if (updates.length === 0) {
      return this.get()!;
    }

    updates.push('updated_at = ?');
    values.push(now());
    values.push(id);

    this.db
      .prepare(`UPDATE factory SET ${updates.join(', ')} WHERE id = ?`)
      .run(...values);

    return this.get()!;
  }
}
