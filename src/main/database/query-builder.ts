/**
 * Fluent Query Builder
 *
 * Provides a chainable API for building SQL queries
 */

import { getDb } from './connection';
import type Database from 'better-sqlite3';

// ============================================================================
// Types
// ============================================================================

type OrderDirection = 'ASC' | 'DESC' | 'asc' | 'desc';
type JoinType = 'INNER' | 'LEFT' | 'RIGHT' | 'CROSS';
type WhereOperator = '=' | '!=' | '>' | '>=' | '<' | '<=' | 'LIKE' | 'IN' | 'NOT IN' | 'IS' | 'IS NOT' | 'BETWEEN';

interface WhereCondition {
  column: string;
  operator: WhereOperator;
  value: unknown;
  connector: 'AND' | 'OR';
}

interface JoinCondition {
  type: JoinType;
  table: string;
  alias?: string;
  on: string;
}

interface OrderByCondition {
  column: string;
  direction: OrderDirection;
}

// ============================================================================
// Query Builder Class
// ============================================================================

export class QueryBuilder<T = unknown> {
  private db: Database.Database;
  private _table: string = '';
  private _alias: string = '';
  private _columns: string[] = ['*'];
  private _distinct: boolean = false;
  private _joins: JoinCondition[] = [];
  private _wheres: WhereCondition[] = [];
  private _groupBy: string[] = [];
  private _having: string = '';
  private _havingParams: unknown[] = [];
  private _orderBy: OrderByCondition[] = [];
  private _limit: number | null = null;
  private _offset: number | null = null;
  private _params: unknown[] = [];

  constructor(db?: Database.Database) {
    this.db = db || getDb();
  }

  // ==========================================================================
  // Static Factory
  // ==========================================================================

  static table<T = unknown>(name: string, alias?: string): QueryBuilder<T> {
    const builder = new QueryBuilder<T>();
    builder._table = name;
    builder._alias = alias || '';
    return builder;
  }

  // ==========================================================================
  // SELECT Clause
  // ==========================================================================

  /**
   * Set table name
   */
  table(name: string, alias?: string): this {
    this._table = name;
    this._alias = alias || '';
    return this;
  }

  /**
   * Set columns to select
   */
  select(...columns: string[]): this {
    this._columns = columns.length > 0 ? columns : ['*'];
    return this;
  }

  /**
   * Add DISTINCT
   */
  distinct(): this {
    this._distinct = true;
    return this;
  }

  /**
   * Select with alias
   */
  selectAs(column: string, alias: string): this {
    if (this._columns[0] === '*') {
      this._columns = [];
    }
    this._columns.push(`${column} AS ${alias}`);
    return this;
  }

  /**
   * Select raw expression
   */
  selectRaw(expression: string): this {
    if (this._columns[0] === '*') {
      this._columns = [];
    }
    this._columns.push(expression);
    return this;
  }

  // ==========================================================================
  // JOIN Clauses
  // ==========================================================================

  /**
   * INNER JOIN
   */
  join(table: string, on: string, alias?: string): this {
    this._joins.push({ type: 'INNER', table, on, alias });
    return this;
  }

  /**
   * LEFT JOIN
   */
  leftJoin(table: string, on: string, alias?: string): this {
    this._joins.push({ type: 'LEFT', table, on, alias });
    return this;
  }

  /**
   * RIGHT JOIN
   */
  rightJoin(table: string, on: string, alias?: string): this {
    this._joins.push({ type: 'RIGHT', table, on, alias });
    return this;
  }

  // ==========================================================================
  // WHERE Clauses
  // ==========================================================================

  /**
   * Add WHERE condition
   */
  where(column: string, operatorOrValue: WhereOperator | unknown, value?: unknown): this {
    if (value === undefined) {
      // Short form: where('column', value) => where('column', '=', value)
      this._wheres.push({
        column,
        operator: '=',
        value: operatorOrValue,
        connector: 'AND',
      });
    } else {
      this._wheres.push({
        column,
        operator: operatorOrValue as WhereOperator,
        value,
        connector: 'AND',
      });
    }
    return this;
  }

  /**
   * Add OR WHERE condition
   */
  orWhere(column: string, operatorOrValue: WhereOperator | unknown, value?: unknown): this {
    if (value === undefined) {
      this._wheres.push({
        column,
        operator: '=',
        value: operatorOrValue,
        connector: 'OR',
      });
    } else {
      this._wheres.push({
        column,
        operator: operatorOrValue as WhereOperator,
        value,
        connector: 'OR',
      });
    }
    return this;
  }

  /**
   * WHERE column IS NULL
   */
  whereNull(column: string): this {
    this._wheres.push({
      column,
      operator: 'IS',
      value: null,
      connector: 'AND',
    });
    return this;
  }

  /**
   * WHERE column IS NOT NULL
   */
  whereNotNull(column: string): this {
    this._wheres.push({
      column,
      operator: 'IS NOT',
      value: null,
      connector: 'AND',
    });
    return this;
  }

  /**
   * WHERE column IN (...)
   */
  whereIn(column: string, values: unknown[]): this {
    this._wheres.push({
      column,
      operator: 'IN',
      value: values,
      connector: 'AND',
    });
    return this;
  }

  /**
   * WHERE column NOT IN (...)
   */
  whereNotIn(column: string, values: unknown[]): this {
    this._wheres.push({
      column,
      operator: 'NOT IN',
      value: values,
      connector: 'AND',
    });
    return this;
  }

  /**
   * WHERE column BETWEEN min AND max
   */
  whereBetween(column: string, min: unknown, max: unknown): this {
    this._wheres.push({
      column,
      operator: 'BETWEEN',
      value: [min, max],
      connector: 'AND',
    });
    return this;
  }

  /**
   * WHERE column LIKE pattern
   */
  whereLike(column: string, pattern: string): this {
    this._wheres.push({
      column,
      operator: 'LIKE',
      value: pattern,
      connector: 'AND',
    });
    return this;
  }

  /**
   * Add raw WHERE condition
   */
  whereRaw(sql: string, params: unknown[] = []): this {
    this._wheres.push({
      column: sql,
      operator: '=' as WhereOperator,
      value: { __raw: true, params },
      connector: 'AND',
    });
    return this;
  }

  // ==========================================================================
  // GROUP BY & HAVING
  // ==========================================================================

  /**
   * GROUP BY columns
   */
  groupBy(...columns: string[]): this {
    this._groupBy = columns;
    return this;
  }

  /**
   * HAVING clause
   */
  having(sql: string, params: unknown[] = []): this {
    this._having = sql;
    this._havingParams = params;
    return this;
  }

  // ==========================================================================
  // ORDER BY
  // ==========================================================================

  /**
   * ORDER BY column
   */
  orderBy(column: string, direction: OrderDirection = 'ASC'): this {
    this._orderBy.push({ column, direction });
    return this;
  }

  /**
   * ORDER BY column DESC
   */
  orderByDesc(column: string): this {
    return this.orderBy(column, 'DESC');
  }

  /**
   * Clear ORDER BY
   */
  clearOrderBy(): this {
    this._orderBy = [];
    return this;
  }

  // ==========================================================================
  // LIMIT & OFFSET
  // ==========================================================================

  /**
   * LIMIT results
   */
  limit(count: number): this {
    this._limit = count;
    return this;
  }

  /**
   * OFFSET results
   */
  offset(count: number): this {
    this._offset = count;
    return this;
  }

  /**
   * Pagination helper
   */
  paginate(page: number, pageSize: number): this {
    this._limit = pageSize;
    this._offset = (page - 1) * pageSize;
    return this;
  }

  // ==========================================================================
  // Query Execution
  // ==========================================================================

  /**
   * Build and return the SQL query
   */
  toSql(): { sql: string; params: unknown[] } {
    const parts: string[] = [];
    const params: unknown[] = [];

    // SELECT
    const distinctStr = this._distinct ? 'DISTINCT ' : '';
    parts.push(`SELECT ${distinctStr}${this._columns.join(', ')}`);

    // FROM
    const tableAlias = this._alias ? ` AS ${this._alias}` : '';
    parts.push(`FROM ${this._table}${tableAlias}`);

    // JOINs
    for (const join of this._joins) {
      const alias = join.alias ? ` AS ${join.alias}` : '';
      parts.push(`${join.type} JOIN ${join.table}${alias} ON ${join.on}`);
    }

    // WHERE
    if (this._wheres.length > 0) {
      const whereClause = this.buildWhereClause(params);
      parts.push(`WHERE ${whereClause}`);
    }

    // GROUP BY
    if (this._groupBy.length > 0) {
      parts.push(`GROUP BY ${this._groupBy.join(', ')}`);
    }

    // HAVING
    if (this._having) {
      parts.push(`HAVING ${this._having}`);
      params.push(...this._havingParams);
    }

    // ORDER BY
    if (this._orderBy.length > 0) {
      const orderClauses = this._orderBy
        .map((o) => `${o.column} ${o.direction.toUpperCase()}`)
        .join(', ');
      parts.push(`ORDER BY ${orderClauses}`);
    }

    // LIMIT
    if (this._limit !== null) {
      parts.push(`LIMIT ${this._limit}`);
    }

    // OFFSET
    if (this._offset !== null) {
      parts.push(`OFFSET ${this._offset}`);
    }

    return { sql: parts.join(' '), params };
  }

  /**
   * Execute query and return all results
   */
  get(): T[] {
    const { sql, params } = this.toSql();
    return this.db.prepare(sql).all(...params) as T[];
  }

  /**
   * Execute query and return first result
   */
  first(): T | undefined {
    this._limit = 1;
    const results = this.get();
    return results[0];
  }

  /**
   * Execute query and return first result or throw
   */
  firstOrFail(): T {
    const result = this.first();
    if (!result) {
      throw new Error(`No results found for query on ${this._table}`);
    }
    return result;
  }

  /**
   * Get count of results
   */
  count(column: string = '*'): number {
    const original = this._columns;
    this._columns = [`COUNT(${column}) AS count`];
    this._limit = null;
    this._offset = null;
    this._orderBy = [];

    const { sql, params } = this.toSql();
    const result = this.db.prepare(sql).get(...params) as { count: number };

    this._columns = original;

    return result?.count || 0;
  }

  /**
   * Check if any results exist
   */
  exists(): boolean {
    this._columns = ['1'];
    this._limit = 1;
    return this.first() !== undefined;
  }

  /**
   * Get array of single column values
   */
  pluck(column: string): unknown[] {
    this._columns = [column];
    const results = this.get() as Array<Record<string, unknown>>;
    return results.map((row) => row[column]);
  }

  /**
   * Get sum of column
   */
  sum(column: string): number {
    this._columns = [`COALESCE(SUM(${column}), 0) AS sum`];
    this._limit = null;
    this._offset = null;

    const { sql, params } = this.toSql();
    const result = this.db.prepare(sql).get(...params) as { sum: number };

    return result?.sum || 0;
  }

  /**
   * Get average of column
   */
  avg(column: string): number {
    this._columns = [`AVG(${column}) AS avg`];
    this._limit = null;
    this._offset = null;

    const { sql, params } = this.toSql();
    const result = this.db.prepare(sql).get(...params) as { avg: number };

    return result?.avg || 0;
  }

  /**
   * Get min value of column
   */
  min(column: string): unknown {
    this._columns = [`MIN(${column}) AS min`];
    this._limit = null;
    this._offset = null;

    const { sql, params } = this.toSql();
    const result = this.db.prepare(sql).get(...params) as { min: unknown };

    return result?.min;
  }

  /**
   * Get max value of column
   */
  max(column: string): unknown {
    this._columns = [`MAX(${column}) AS max`];
    this._limit = null;
    this._offset = null;

    const { sql, params } = this.toSql();
    const result = this.db.prepare(sql).get(...params) as { max: unknown };

    return result?.max;
  }

  // ==========================================================================
  // Modification Methods
  // ==========================================================================

  /**
   * Insert record
   */
  insert(data: Record<string, unknown>): Database.RunResult {
    const columns = Object.keys(data);
    const placeholders = columns.map(() => '?').join(', ');
    const values = Object.values(data);

    const sql = `INSERT INTO ${this._table} (${columns.join(', ')}) VALUES (${placeholders})`;
    return this.db.prepare(sql).run(...values);
  }

  /**
   * Update records matching conditions
   */
  update(data: Record<string, unknown>): number {
    const setClauses = Object.keys(data)
      .map((col) => `${col} = ?`)
      .join(', ');
    const setValues = Object.values(data);

    const params: unknown[] = [...setValues];
    const whereClause = this._wheres.length > 0
      ? `WHERE ${this.buildWhereClause(params)}`
      : '';

    const sql = `UPDATE ${this._table} SET ${setClauses} ${whereClause}`;
    const result = this.db.prepare(sql).run(...params);

    return result.changes;
  }

  /**
   * Delete records matching conditions
   */
  deleteRecords(): number {
    const params: unknown[] = [];
    const whereClause = this._wheres.length > 0
      ? `WHERE ${this.buildWhereClause(params)}`
      : '';

    const sql = `DELETE FROM ${this._table} ${whereClause}`;
    const result = this.db.prepare(sql).run(...params);

    return result.changes;
  }

  // ==========================================================================
  // Private Helpers
  // ==========================================================================

  /**
   * Build WHERE clause
   */
  private buildWhereClause(params: unknown[]): string {
    const conditions: string[] = [];

    for (let i = 0; i < this._wheres.length; i++) {
      const w = this._wheres[i];
      let condition: string;

      // Handle raw conditions
      if (typeof w.value === 'object' && w.value !== null && '__raw' in w.value) {
        const raw = w.value as { __raw: boolean; params: unknown[] };
        condition = w.column;
        params.push(...raw.params);
      } else if (w.operator === 'IN' || w.operator === 'NOT IN') {
        const values = w.value as unknown[];
        const placeholders = values.map(() => '?').join(', ');
        condition = `${w.column} ${w.operator} (${placeholders})`;
        params.push(...values);
      } else if (w.operator === 'BETWEEN') {
        const [min, max] = w.value as [unknown, unknown];
        condition = `${w.column} BETWEEN ? AND ?`;
        params.push(min, max);
      } else if (w.operator === 'IS' || w.operator === 'IS NOT') {
        condition = `${w.column} ${w.operator} NULL`;
      } else {
        condition = `${w.column} ${w.operator} ?`;
        params.push(w.value);
      }

      if (i === 0) {
        conditions.push(condition);
      } else {
        conditions.push(`${w.connector} ${condition}`);
      }
    }

    return conditions.join(' ');
  }

  /**
   * Clone this builder
   */
  clone(): QueryBuilder<T> {
    const builder = new QueryBuilder<T>(this.db);
    builder._table = this._table;
    builder._alias = this._alias;
    builder._columns = [...this._columns];
    builder._distinct = this._distinct;
    builder._joins = [...this._joins];
    builder._wheres = [...this._wheres];
    builder._groupBy = [...this._groupBy];
    builder._having = this._having;
    builder._havingParams = [...this._havingParams];
    builder._orderBy = [...this._orderBy];
    builder._limit = this._limit;
    builder._offset = this._offset;
    return builder;
  }
}

// ============================================================================
// Factory Function
// ============================================================================

export function query<T = unknown>(table: string, alias?: string): QueryBuilder<T> {
  return QueryBuilder.table<T>(table, alias);
}
