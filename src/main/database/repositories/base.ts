/**
 * Base Repository Class
 *
 * Provides common CRUD operations for all repositories
 */

import type Database from 'better-sqlite3';
import { getDatabase, generateId, now } from '../index';
import type { PaginatedResult, ListOptions } from '@shared/types';

export abstract class BaseRepository<T, CreateInput, UpdateInput> {
  protected abstract tableName: string;
  protected abstract columns: string[];

  /**
   * Get database instance
   */
  protected get db(): Database.Database {
    return getDatabase();
  }

  /**
   * Get all columns as comma-separated string
   */
  protected get columnList(): string {
    return this.columns.join(', ');
  }

  /**
   * Get by ID
   */
  getById(id: string): T | null {
    const row = this.db
      .prepare(`SELECT ${this.columnList} FROM ${this.tableName} WHERE id = ? AND is_deleted = 0`)
      .get(id) as T | undefined;

    return row || null;
  }

  /**
   * List with pagination and filtering
   */
  list(options: ListOptions = {}): PaginatedResult<T> {
    const {
      page = 1,
      pageSize = 50,
      sortBy = 'created_at',
      sortOrder = 'desc',
      search,
      filters = {},
    } = options;

    const offset = (page - 1) * pageSize;

    // Build WHERE clause
    const conditions: string[] = ['is_deleted = 0'];
    const params: unknown[] = [];

    // Add search condition if provided
    if (search && this.searchColumns.length > 0) {
      const searchConditions = this.searchColumns
        .map((col) => `${col} LIKE ?`)
        .join(' OR ');
      conditions.push(`(${searchConditions})`);
      this.searchColumns.forEach(() => params.push(`%${search}%`));
    }

    // Add filter conditions
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== null) {
        conditions.push(`${key} = ?`);
        params.push(value);
      }
    }

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    // Get total count
    const countResult = this.db
      .prepare(`SELECT COUNT(*) as count FROM ${this.tableName} ${whereClause}`)
      .get(...params) as { count: number };

    const totalCount = countResult.count;
    const totalPages = Math.ceil(totalCount / pageSize);

    // Get items
    const items = this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM ${this.tableName}
         ${whereClause}
         ORDER BY ${sortBy} ${sortOrder.toUpperCase()}
         LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset) as T[];

    return {
      items,
      pagination: {
        page,
        pageSize,
        totalCount,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  }

  /**
   * Create new record
   */
  abstract create(input: CreateInput): T;

  /**
   * Update existing record
   */
  abstract update(id: string, input: UpdateInput): T;

  /**
   * Soft delete record
   */
  delete(id: string): void {
    this.db
      .prepare(
        `UPDATE ${this.tableName}
         SET is_deleted = 1, updated_at = ?
         WHERE id = ?`
      )
      .run(now(), id);
  }

  /**
   * Hard delete record (use with caution)
   */
  hardDelete(id: string): void {
    this.db.prepare(`DELETE FROM ${this.tableName} WHERE id = ?`).run(id);
  }

  /**
   * Check if record exists
   */
  exists(id: string): boolean {
    const result = this.db
      .prepare(
        `SELECT 1 FROM ${this.tableName} WHERE id = ? AND is_deleted = 0`
      )
      .get(id);

    return !!result;
  }

  /**
   * Get columns to search in
   */
  protected get searchColumns(): string[] {
    return ['name'];
  }

  /**
   * Generate new UUID
   */
  protected generateId(): string {
    return generateId();
  }

  /**
   * Get current timestamp
   */
  protected now(): string {
    return now();
  }
}
