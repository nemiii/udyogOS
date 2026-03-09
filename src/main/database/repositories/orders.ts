/**
 * Orders Repository
 */

import { getDatabase, generateId, now, transaction } from '../index';
import type {
  Order,
  OrderWithItems,
  OrderItem,
  CreateOrderInput,
  UpdateOrderInput,
  OrderStatus,
  PaginatedResult,
  ListOptions,
} from '@shared/types';

export class OrderRepository {
  private get db() {
    return getDatabase();
  }

  private columns = [
    'id',
    'factory_id',
    'order_number',
    'client_id',
    'order_date',
    'expected_date',
    'status',
    'priority',
    'total_amount',
    'notes',
    'completed_date',
    'shipped_date',
    'created_by',
    'is_deleted',
    'created_at',
    'updated_at',
  ];

  private get columnList(): string {
    return this.columns.join(', ');
  }

  getById(id: string): OrderWithItems | null {
    const order = this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM orders
         WHERE id = ? AND is_deleted = 0`
      )
      .get(id) as Order | undefined;

    if (!order) return null;

    const items = this.db
      .prepare(
        `SELECT id, order_id, product_id, quantity_ordered, quantity_produced,
                quantity_shipped, unit, unit_price, line_total, notes,
                created_at, updated_at
         FROM order_items
         WHERE order_id = ?`
      )
      .all(id) as OrderItem[];

    return { ...order, items };
  }

  list(options: ListOptions = {}): PaginatedResult<Order> {
    const {
      page = 1,
      pageSize = 50,
      sortBy = 'created_at',
      sortOrder = 'desc',
      filters = {},
    } = options;

    const offset = (page - 1) * pageSize;
    const conditions: string[] = ['is_deleted = 0'];
    const params: unknown[] = [];

    if (filters.status) {
      conditions.push('status = ?');
      params.push(filters.status);
    }

    if (filters.client_id) {
      conditions.push('client_id = ?');
      params.push(filters.client_id);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const countResult = this.db
      .prepare(`SELECT COUNT(*) as count FROM orders ${whereClause}`)
      .get(...params) as { count: number };

    const items = this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM orders
         ${whereClause}
         ORDER BY ${sortBy} ${sortOrder.toUpperCase()}
         LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset) as Order[];

    return {
      items,
      pagination: {
        page,
        pageSize,
        totalCount: countResult.count,
        totalPages: Math.ceil(countResult.count / pageSize),
        hasNextPage: page * pageSize < countResult.count,
        hasPrevPage: page > 1,
      },
    };
  }

  create(input: CreateOrderInput): Order {
    const id = generateId();
    const timestamp = now();
    const orderNumber = this.generateOrderNumber(input.factory_id);

    return transaction(() => {
      // Create order
      this.db
        .prepare(
          `INSERT INTO orders (
            id, factory_id, order_number, client_id, order_date, expected_date,
            status, priority, total_amount, notes, created_by,
            is_deleted, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.factory_id,
          orderNumber,
          input.client_id,
          input.order_date,
          input.expected_date || null,
          input.status || 'pending',
          input.priority || 'normal',
          input.total_amount || null,
          input.notes || null,
          input.created_by || null,
          0,
          timestamp,
          timestamp
        );

      // Create order items
      if (input.items && input.items.length > 0) {
        const insertItem = this.db.prepare(
          `INSERT INTO order_items (
            id, order_id, product_id, quantity_ordered, quantity_produced,
            quantity_shipped, unit, unit_price, line_total, notes,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );

        for (const item of input.items) {
          insertItem.run(
            generateId(),
            id,
            item.product_id,
            item.quantity_ordered,
            0,
            0,
            item.unit,
            item.unit_price || null,
            item.line_total || null,
            item.notes || null,
            timestamp,
            timestamp
          );
        }
      }

      return this.db
        .prepare(`SELECT ${this.columnList} FROM orders WHERE id = ?`)
        .get(id) as Order;
    });
  }

  update(id: string, input: UpdateOrderInput): Order {
    const updates: string[] = [];
    const values: unknown[] = [];

    const fields: (keyof UpdateOrderInput)[] = [
      'expected_date',
      'status',
      'priority',
      'total_amount',
      'notes',
      'completed_date',
      'shipped_date',
    ];

    for (const field of fields) {
      if (input[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(input[field]);
      }
    }

    if (updates.length === 0) {
      return this.db
        .prepare(`SELECT ${this.columnList} FROM orders WHERE id = ?`)
        .get(id) as Order;
    }

    updates.push('updated_at = ?');
    values.push(now());
    values.push(id);

    this.db
      .prepare(`UPDATE orders SET ${updates.join(', ')} WHERE id = ?`)
      .run(...values);

    return this.db
      .prepare(`SELECT ${this.columnList} FROM orders WHERE id = ?`)
      .get(id) as Order;
  }

  updateStatus(id: string, status: OrderStatus): Order {
    const timestamp = now();
    const updates: Record<string, unknown> = { status, updated_at: timestamp };

    if (status === 'completed') {
      updates.completed_date = timestamp.split('T')[0];
    } else if (status === 'shipped') {
      updates.shipped_date = timestamp.split('T')[0];
    }

    const setClauses = Object.keys(updates)
      .map((key) => `${key} = ?`)
      .join(', ');

    this.db
      .prepare(`UPDATE orders SET ${setClauses} WHERE id = ?`)
      .run(...Object.values(updates), id);

    return this.db
      .prepare(`SELECT ${this.columnList} FROM orders WHERE id = ?`)
      .get(id) as Order;
  }

  delete(id: string): void {
    this.db
      .prepare(`UPDATE orders SET is_deleted = 1, updated_at = ? WHERE id = ?`)
      .run(now(), id);
  }

  getPending(): Order[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM orders
         WHERE is_deleted = 0 AND status NOT IN ('completed', 'shipped', 'cancelled')
         ORDER BY
           CASE priority
             WHEN 'urgent' THEN 1
             WHEN 'high' THEN 2
             WHEN 'normal' THEN 3
             ELSE 4
           END,
           expected_date`
      )
      .all() as Order[];
  }

  getByClient(clientId: string): Order[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM orders
         WHERE client_id = ? AND is_deleted = 0
         ORDER BY created_at DESC`
      )
      .all(clientId) as Order[];
  }

  getOverdue(): Order[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM orders
         WHERE is_deleted = 0
           AND status NOT IN ('completed', 'shipped', 'cancelled')
           AND expected_date < date('now')
         ORDER BY expected_date`
      )
      .all() as Order[];
  }

  private generateOrderNumber(factoryId: string): string {
    const result = this.db
      .prepare(
        `SELECT MAX(CAST(SUBSTR(order_number, 5) AS INTEGER)) as maxNum
         FROM orders
         WHERE factory_id = ?`
      )
      .get(factoryId) as { maxNum: number | null };

    const nextNum = (result.maxNum || 0) + 1;
    return `ORD-${String(nextNum).padStart(5, '0')}`;
  }
}
