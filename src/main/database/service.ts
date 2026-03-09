/**
 * SQLite Database Service
 *
 * Provides high-level database operations:
 * - CRUD helpers
 * - Transaction management
 * - Query builders
 * - Error handling
 */

import Database from 'better-sqlite3';
import { getDb } from './connection';
import { v4 as uuidv4 } from 'uuid';

// ============================================================================
// Types
// ============================================================================

export interface QueryOptions {
  /** Columns to select (default: *) */
  columns?: string[];
  /** WHERE conditions */
  where?: WhereClause;
  /** ORDER BY clause */
  orderBy?: OrderByClause;
  /** LIMIT */
  limit?: number;
  /** OFFSET */
  offset?: number;
  /** JOIN clauses */
  joins?: JoinClause[];
}

export interface WhereClause {
  [column: string]: WhereValue;
}

export type WhereValue =
  | string
  | number
  | boolean
  | null
  | { $eq: unknown }
  | { $ne: unknown }
  | { $gt: number }
  | { $gte: number }
  | { $lt: number }
  | { $lte: number }
  | { $like: string }
  | { $in: unknown[] }
  | { $notIn: unknown[] }
  | { $isNull: boolean }
  | { $between: [number, number] };

export interface OrderByClause {
  [column: string]: 'ASC' | 'DESC' | 'asc' | 'desc';
}

export interface JoinClause {
  type: 'INNER' | 'LEFT' | 'RIGHT';
  table: string;
  on: string;
  alias?: string;
}

export interface InsertOptions {
  /** Return inserted row */
  returning?: boolean;
  /** Ignore conflicts */
  orIgnore?: boolean;
  /** Replace on conflict */
  orReplace?: boolean;
}

export interface UpdateOptions {
  /** Return updated row */
  returning?: boolean;
}

export interface DeleteOptions {
  /** Soft delete (set is_deleted = 1) */
  soft?: boolean;
}

export interface BulkInsertResult {
  inserted: number;
  failed: number;
  errors: Array<{ index: number; error: string }>;
}

// ============================================================================
// Custom Errors
// ============================================================================

export class DatabaseError extends Error {
  public readonly code: string;
  public readonly query?: string;
  public readonly params?: unknown[];

  constructor(
    message: string,
    code: string,
    query?: string,
    params?: unknown[]
  ) {
    super(message);
    this.name = 'DatabaseError';
    this.code = code;
    this.query = query;
    this.params = params;
  }
}

export class NotFoundError extends DatabaseError {
  constructor(table: string, id: string) {
    super(`Record not found in ${table}: ${id}`, 'NOT_FOUND');
    this.name = 'NotFoundError';
  }
}

export class UniqueConstraintError extends DatabaseError {
  public readonly column: string;

  constructor(message: string, column: string) {
    super(message, 'UNIQUE_CONSTRAINT');
    this.name = 'UniqueConstraintError';
    this.column = column;
  }
}

export class ForeignKeyError extends DatabaseError {
  constructor(message: string) {
    super(message, 'FOREIGN_KEY');
    this.name = 'ForeignKeyError';
  }
}

// ============================================================================
// Database Service Class
// ============================================================================

export class DatabaseService {
  private db: Database.Database;

  constructor(db?: Database.Database) {
    this.db = db || getDb();
  }

  // ==========================================================================
  // Query Execution
  // ==========================================================================

  /**
   * Execute a raw SQL query and return all rows
   */
  query<T = unknown>(sql: string, params: unknown[] = []): T[] {
    try {
      return this.db.prepare(sql).all(...params) as T[];
    } catch (error) {
      throw this.wrapError(error, sql, params);
    }
  }

  /**
   * Execute a raw SQL query and return first row
   */
  queryOne<T = unknown>(sql: string, params: unknown[] = []): T | undefined {
    try {
      return this.db.prepare(sql).get(...params) as T | undefined;
    } catch (error) {
      throw this.wrapError(error, sql, params);
    }
  }

  /**
   * Execute a raw SQL statement (INSERT, UPDATE, DELETE)
   */
  execute(sql: string, params: unknown[] = []): Database.RunResult {
    try {
      return this.db.prepare(sql).run(...params);
    } catch (error) {
      throw this.wrapError(error, sql, params);
    }
  }

  /**
   * Execute raw SQL without returning results
   */
  exec(sql: string): void {
    try {
      this.db.exec(sql);
    } catch (error) {
      throw this.wrapError(error, sql);
    }
  }

  // ==========================================================================
  // CRUD Operations
  // ==========================================================================

  /**
   * Find all records matching criteria
   */
  findAll<T>(table: string, options: QueryOptions = {}): T[] {
    const { sql, params } = this.buildSelectQuery(table, options);
    return this.query<T>(sql, params);
  }

  /**
   * Find one record matching criteria
   */
  findOne<T>(table: string, options: QueryOptions = {}): T | undefined {
    const result = this.findAll<T>(table, { ...options, limit: 1 });
    return result[0];
  }

  /**
   * Find record by ID
   */
  findById<T>(table: string, id: string, columns?: string[]): T | undefined {
    return this.findOne<T>(table, {
      columns,
      where: { id, is_deleted: 0 },
    });
  }

  /**
   * Find record by ID or throw
   */
  findByIdOrFail<T>(table: string, id: string, columns?: string[]): T {
    const record = this.findById<T>(table, id, columns);
    if (!record) {
      throw new NotFoundError(table, id);
    }
    return record;
  }

  /**
   * Count records matching criteria
   */
  count(table: string, where?: WhereClause): number {
    const { whereClause, params } = this.buildWhereClause(where || {});
    const sql = `SELECT COUNT(*) as count FROM ${table} ${whereClause}`;
    const result = this.queryOne<{ count: number }>(sql, params);
    return result?.count || 0;
  }

  /**
   * Check if record exists
   */
  exists(table: string, where: WhereClause): boolean {
    const { whereClause, params } = this.buildWhereClause(where);
    const sql = `SELECT 1 FROM ${table} ${whereClause} LIMIT 1`;
    return this.queryOne(sql, params) !== undefined;
  }

  /**
   * Insert a record
   */
  insert<T>(
    table: string,
    data: Record<string, unknown>,
    options: InsertOptions = {}
  ): T {
    const id = (data.id as string) || uuidv4();
    const timestamp = new Date().toISOString();

    const record = {
      ...data,
      id,
      created_at: data.created_at || timestamp,
      updated_at: data.updated_at || timestamp,
    };

    const columns = Object.keys(record);
    const placeholders = columns.map(() => '?').join(', ');
    const values = Object.values(record);

    let insertType = 'INSERT';
    if (options.orIgnore) insertType = 'INSERT OR IGNORE';
    if (options.orReplace) insertType = 'INSERT OR REPLACE';

    const sql = `${insertType} INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`;

    this.execute(sql, values);

    if (options.returning !== false) {
      return this.findByIdOrFail<T>(table, id);
    }

    return { id } as T;
  }

  /**
   * Insert multiple records
   */
  insertMany<T>(
    table: string,
    records: Array<Record<string, unknown>>,
    options: InsertOptions = {}
  ): BulkInsertResult {
    const result: BulkInsertResult = {
      inserted: 0,
      failed: 0,
      errors: [],
    };

    const insertFn = this.db.transaction((items: Array<Record<string, unknown>>) => {
      for (let i = 0; i < items.length; i++) {
        try {
          this.insert<T>(table, items[i], { ...options, returning: false });
          result.inserted++;
        } catch (error) {
          result.failed++;
          result.errors.push({
            index: i,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }
    });

    insertFn(records);

    return result;
  }

  /**
   * Update a record by ID
   */
  update<T>(
    table: string,
    id: string,
    data: Record<string, unknown>,
    options: UpdateOptions = {}
  ): T {
    // Ensure record exists
    this.findByIdOrFail(table, id);

    const timestamp = new Date().toISOString();
    const record = {
      ...data,
      updated_at: timestamp,
    };

    // Remove undefined values and id
    const updates: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record)) {
      if (value !== undefined && key !== 'id') {
        updates[key] = value;
      }
    }

    if (Object.keys(updates).length === 0) {
      return this.findByIdOrFail<T>(table, id);
    }

    const setClauses = Object.keys(updates)
      .map((col) => `${col} = ?`)
      .join(', ');
    const values = [...Object.values(updates), id];

    const sql = `UPDATE ${table} SET ${setClauses} WHERE id = ?`;
    this.execute(sql, values);

    if (options.returning !== false) {
      return this.findByIdOrFail<T>(table, id);
    }

    return { id } as T;
  }

  /**
   * Update multiple records matching criteria
   */
  updateMany(
    table: string,
    where: WhereClause,
    data: Record<string, unknown>
  ): number {
    const timestamp = new Date().toISOString();
    const record = { ...data, updated_at: timestamp };

    const setClauses = Object.keys(record)
      .map((col) => `${col} = ?`)
      .join(', ');
    const setValues = Object.values(record);

    const { whereClause, params: whereParams } = this.buildWhereClause(where);
    const sql = `UPDATE ${table} SET ${setClauses} ${whereClause}`;

    const result = this.execute(sql, [...setValues, ...whereParams]);
    return result.changes;
  }

  /**
   * Delete a record by ID
   */
  delete(table: string, id: string, options: DeleteOptions = {}): void {
    if (options.soft !== false) {
      // Soft delete
      this.update(table, id, { is_deleted: 1 }, { returning: false });
    } else {
      // Hard delete
      const sql = `DELETE FROM ${table} WHERE id = ?`;
      this.execute(sql, [id]);
    }
  }

  /**
   * Delete multiple records matching criteria
   */
  deleteMany(table: string, where: WhereClause, options: DeleteOptions = {}): number {
    const { whereClause, params } = this.buildWhereClause(where);

    if (options.soft !== false) {
      const sql = `UPDATE ${table} SET is_deleted = 1, updated_at = ? ${whereClause}`;
      const result = this.execute(sql, [new Date().toISOString(), ...params]);
      return result.changes;
    } else {
      const sql = `DELETE FROM ${table} ${whereClause}`;
      const result = this.execute(sql, params);
      return result.changes;
    }
  }

  // ==========================================================================
  // Transactions
  // ==========================================================================

  /**
   * Run operations in a transaction
   */
  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  /**
   * Run async-like operations in a transaction
   */
  transactionAsync<T>(fn: (trx: TransactionHelper) => T): T {
    const helper = new TransactionHelper(this.db);
    return this.db.transaction(() => fn(helper))();
  }

  /**
   * Begin manual transaction
   */
  beginTransaction(): void {
    this.exec('BEGIN IMMEDIATE TRANSACTION');
  }

  /**
   * Commit manual transaction
   */
  commit(): void {
    this.exec('COMMIT');
  }

  /**
   * Rollback manual transaction
   */
  rollback(): void {
    this.exec('ROLLBACK');
  }

  /**
   * Create a savepoint
   */
  savepoint(name: string): void {
    this.exec(`SAVEPOINT ${name}`);
  }

  /**
   * Release a savepoint
   */
  releaseSavepoint(name: string): void {
    this.exec(`RELEASE SAVEPOINT ${name}`);
  }

  /**
   * Rollback to a savepoint
   */
  rollbackToSavepoint(name: string): void {
    this.exec(`ROLLBACK TO SAVEPOINT ${name}`);
  }

  // ==========================================================================
  // Utility Methods
  // ==========================================================================

  /**
   * Generate a new UUID
   */
  generateId(): string {
    return uuidv4();
  }

  /**
   * Get current ISO timestamp
   */
  now(): string {
    return new Date().toISOString();
  }

  /**
   * Get today's date (YYYY-MM-DD)
   */
  today(): string {
    return new Date().toISOString().split('T')[0];
  }

  /**
   * Escape a LIKE pattern
   */
  escapeLike(value: string): string {
    return value.replace(/[%_\\]/g, '\\$&');
  }

  /**
   * Get table info
   */
  getTableInfo(table: string): Array<{
    cid: number;
    name: string;
    type: string;
    notnull: number;
    dflt_value: unknown;
    pk: number;
  }> {
    return this.query(`PRAGMA table_info(${table})`);
  }

  /**
   * Check if table exists
   */
  tableExists(table: string): boolean {
    const result = this.queryOne<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type='table' AND name=?`,
      [table]
    );
    return result !== undefined;
  }

  // ==========================================================================
  // Query Building Helpers
  // ==========================================================================

  /**
   * Build SELECT query
   */
  private buildSelectQuery(
    table: string,
    options: QueryOptions
  ): { sql: string; params: unknown[] } {
    const {
      columns = ['*'],
      where = {},
      orderBy,
      limit,
      offset,
      joins = [],
    } = options;

    const parts: string[] = [];
    const params: unknown[] = [];

    // SELECT
    parts.push(`SELECT ${columns.join(', ')}`);

    // FROM
    parts.push(`FROM ${table}`);

    // JOINs
    for (const join of joins) {
      const alias = join.alias ? ` AS ${join.alias}` : '';
      parts.push(`${join.type} JOIN ${join.table}${alias} ON ${join.on}`);
    }

    // WHERE
    const { whereClause, params: whereParams } = this.buildWhereClause(where);
    if (whereClause) {
      parts.push(whereClause);
      params.push(...whereParams);
    }

    // ORDER BY
    if (orderBy) {
      const orderClauses = Object.entries(orderBy)
        .map(([col, dir]) => `${col} ${dir.toUpperCase()}`)
        .join(', ');
      parts.push(`ORDER BY ${orderClauses}`);
    }

    // LIMIT
    if (limit !== undefined) {
      parts.push(`LIMIT ${limit}`);
    }

    // OFFSET
    if (offset !== undefined) {
      parts.push(`OFFSET ${offset}`);
    }

    return { sql: parts.join(' '), params };
  }

  /**
   * Build WHERE clause from conditions
   */
  private buildWhereClause(where: WhereClause): {
    whereClause: string;
    params: unknown[];
  } {
    const conditions: string[] = [];
    const params: unknown[] = [];

    for (const [column, value] of Object.entries(where)) {
      if (value === null) {
        conditions.push(`${column} IS NULL`);
      } else if (typeof value === 'object' && value !== null) {
        const { condition, param } = this.buildOperatorCondition(column, value);
        conditions.push(condition);
        if (param !== undefined) {
          if (Array.isArray(param)) {
            params.push(...param);
          } else {
            params.push(param);
          }
        }
      } else {
        conditions.push(`${column} = ?`);
        params.push(value);
      }
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    return { whereClause, params };
  }

  /**
   * Build condition for operator-based where values
   */
  private buildOperatorCondition(
    column: string,
    value: Record<string, unknown>
  ): { condition: string; param?: unknown } {
    const [operator, operand] = Object.entries(value)[0];

    switch (operator) {
      case '$eq':
        return { condition: `${column} = ?`, param: operand };
      case '$ne':
        return { condition: `${column} != ?`, param: operand };
      case '$gt':
        return { condition: `${column} > ?`, param: operand };
      case '$gte':
        return { condition: `${column} >= ?`, param: operand };
      case '$lt':
        return { condition: `${column} < ?`, param: operand };
      case '$lte':
        return { condition: `${column} <= ?`, param: operand };
      case '$like':
        return { condition: `${column} LIKE ?`, param: operand };
      case '$in': {
        const arr = operand as unknown[];
        const placeholders = arr.map(() => '?').join(', ');
        return { condition: `${column} IN (${placeholders})`, param: arr };
      }
      case '$notIn': {
        const arr = operand as unknown[];
        const placeholders = arr.map(() => '?').join(', ');
        return { condition: `${column} NOT IN (${placeholders})`, param: arr };
      }
      case '$isNull':
        return {
          condition: operand ? `${column} IS NULL` : `${column} IS NOT NULL`,
        };
      case '$between': {
        const [min, max] = operand as [number, number];
        return { condition: `${column} BETWEEN ? AND ?`, param: [min, max] };
      }
      default:
        throw new Error(`Unknown operator: ${operator}`);
    }
  }

  /**
   * Wrap native error in custom error
   */
  private wrapError(
    error: unknown,
    sql?: string,
    params?: unknown[]
  ): DatabaseError {
    if (error instanceof DatabaseError) {
      return error;
    }

    const message = error instanceof Error ? error.message : 'Unknown error';

    // Check for specific SQLite errors
    if (message.includes('UNIQUE constraint failed')) {
      const match = message.match(/UNIQUE constraint failed: (\w+)\.(\w+)/);
      const column = match ? match[2] : 'unknown';
      return new UniqueConstraintError(message, column);
    }

    if (message.includes('FOREIGN KEY constraint failed')) {
      return new ForeignKeyError(message);
    }

    return new DatabaseError(message, 'DATABASE_ERROR', sql, params);
  }
}

// ============================================================================
// Transaction Helper
// ============================================================================

export class TransactionHelper {
  private db: Database.Database;
  private service: DatabaseService;

  constructor(db: Database.Database) {
    this.db = db;
    this.service = new DatabaseService(db);
  }

  findById<T>(table: string, id: string): T | undefined {
    return this.service.findById<T>(table, id);
  }

  insert<T>(table: string, data: Record<string, unknown>): T {
    return this.service.insert<T>(table, data);
  }

  update<T>(table: string, id: string, data: Record<string, unknown>): T {
    return this.service.update<T>(table, id, data);
  }

  delete(table: string, id: string): void {
    return this.service.delete(table, id);
  }

  query<T>(sql: string, params?: unknown[]): T[] {
    return this.service.query<T>(sql, params);
  }

  execute(sql: string, params?: unknown[]): Database.RunResult {
    return this.service.execute(sql, params);
  }
}

// ============================================================================
// Singleton Instance
// ============================================================================

let dbService: DatabaseService | null = null;

export function getDatabaseService(): DatabaseService {
  if (!dbService) {
    dbService = new DatabaseService();
  }
  return dbService;
}

// ============================================================================
// Convenience Exports
// ============================================================================

export const db = {
  query: <T>(sql: string, params?: unknown[]) =>
    getDatabaseService().query<T>(sql, params),
  queryOne: <T>(sql: string, params?: unknown[]) =>
    getDatabaseService().queryOne<T>(sql, params),
  execute: (sql: string, params?: unknown[]) =>
    getDatabaseService().execute(sql, params),
  findAll: <T>(table: string, options?: QueryOptions) =>
    getDatabaseService().findAll<T>(table, options),
  findOne: <T>(table: string, options?: QueryOptions) =>
    getDatabaseService().findOne<T>(table, options),
  findById: <T>(table: string, id: string) =>
    getDatabaseService().findById<T>(table, id),
  insert: <T>(table: string, data: Record<string, unknown>) =>
    getDatabaseService().insert<T>(table, data),
  update: <T>(table: string, id: string, data: Record<string, unknown>) =>
    getDatabaseService().update<T>(table, id, data),
  delete: (table: string, id: string) =>
    getDatabaseService().delete(table, id),
  transaction: <T>(fn: () => T) =>
    getDatabaseService().transaction(fn),
  count: (table: string, where?: WhereClause) =>
    getDatabaseService().count(table, where),
  exists: (table: string, where: WhereClause) =>
    getDatabaseService().exists(table, where),
};
