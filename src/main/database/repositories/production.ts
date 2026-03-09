/**
 * Production Logs Repository
 *
 * Enhanced production tracking with:
 * - Machine and shift selection
 * - Detailed wastage tracking
 * - BOM material consumption
 * - Efficiency metrics
 */

import { getDatabase, generateId, now } from '../index';
import type {
  ProductionLog,
  ProductionLogWithDetails,
  CreateProductionLogInput,
  UpdateProductionLogInput,
  RecordProductionInput,
  DailyProductionSummary,
  ProductionEfficiency,
  ShiftProductionSummary,
  MachineProductionSummary,
  ProductProductionSummary,
  AvailableMachine,
  AvailableShift,
  ProductionContext,
  WastageEntry,
  PaginatedResult,
  ListOptions,
} from '@shared/types';

export class ProductionRepository {
  private get db() {
    return getDatabase();
  }

  private columns = [
    'id',
    'factory_id',
    'production_date',
    'shift_id',
    'machine_id',
    'product_id',
    'operator_id',
    'quantity_produced',
    'quantity_rejected',
    'quantity_wasted',
    'unit',
    'order_id',
    'start_time',
    'end_time',
    'downtime_minutes',
    'downtime_reason',
    'notes',
    'verified_by',
    'verified_at',
    'created_at',
    'updated_at',
  ];

  private get columnList(): string {
    return this.columns.map((c) => `pl.${c}`).join(', ');
  }

  // ==========================================================================
  // Basic CRUD Operations
  // ==========================================================================

  getById(id: string): ProductionLog | null {
    const row = this.db
      .prepare(
        `SELECT ${this.columns.join(', ')}
         FROM production_logs
         WHERE id = ?`
      )
      .get(id) as ProductionLog | undefined;

    return row || null;
  }

  /**
   * Get production log with all related entity details
   */
  getWithDetails(id: string): ProductionLogWithDetails | null {
    const row = this.db
      .prepare(
        `SELECT ${this.columnList},
                p.name as product_name,
                p.sku as product_sku,
                m.name as machine_name,
                m.code as machine_code,
                s.name as shift_name,
                s.code as shift_code,
                e.name as operator_name,
                v.name as verifier_name,
                o.order_number
         FROM production_logs pl
         LEFT JOIN products p ON pl.product_id = p.id
         LEFT JOIN machines m ON pl.machine_id = m.id
         LEFT JOIN shifts s ON pl.shift_id = s.id
         LEFT JOIN employees e ON pl.operator_id = e.id
         LEFT JOIN employees v ON pl.verified_by = v.id
         LEFT JOIN orders o ON pl.order_id = o.id
         WHERE pl.id = ?`
      )
      .get(id) as ProductionLogWithDetails | undefined;

    return row || null;
  }

  list(options: ListOptions = {}): PaginatedResult<ProductionLogWithDetails> {
    const {
      page = 1,
      pageSize = 50,
      sortBy = 'production_date',
      sortOrder = 'desc',
      factoryId,
    } = options;
    const offset = (page - 1) * pageSize;

    let whereClause = '1=1';
    const params: unknown[] = [];

    if (factoryId) {
      whereClause += ' AND pl.factory_id = ?';
      params.push(factoryId);
    }

    const countResult = this.db
      .prepare(`SELECT COUNT(*) as count FROM production_logs pl WHERE ${whereClause}`)
      .get(...params) as { count: number };

    const items = this.db
      .prepare(
        `SELECT ${this.columnList},
                p.name as product_name,
                p.sku as product_sku,
                m.name as machine_name,
                m.code as machine_code,
                s.name as shift_name,
                s.code as shift_code,
                e.name as operator_name,
                v.name as verifier_name,
                o.order_number
         FROM production_logs pl
         LEFT JOIN products p ON pl.product_id = p.id
         LEFT JOIN machines m ON pl.machine_id = m.id
         LEFT JOIN shifts s ON pl.shift_id = s.id
         LEFT JOIN employees e ON pl.operator_id = e.id
         LEFT JOIN employees v ON pl.verified_by = v.id
         LEFT JOIN orders o ON pl.order_id = o.id
         WHERE ${whereClause}
         ORDER BY pl.${sortBy} ${sortOrder.toUpperCase()}
         LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset) as ProductionLogWithDetails[];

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

  create(input: CreateProductionLogInput): ProductionLog {
    const id = generateId();
    const timestamp = now();

    this.db
      .prepare(
        `INSERT INTO production_logs (
          id, factory_id, production_date, shift_id, machine_id, product_id,
          operator_id, quantity_produced, quantity_rejected, quantity_wasted,
          unit, order_id, start_time, end_time, downtime_minutes, downtime_reason,
          notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.factory_id,
        input.production_date,
        input.shift_id,
        input.machine_id || null,
        input.product_id,
        input.operator_id || null,
        input.quantity_produced,
        input.quantity_rejected || 0,
        input.quantity_wasted || 0,
        input.unit,
        input.order_id || null,
        input.start_time || null,
        input.end_time || null,
        input.downtime_minutes || 0,
        input.downtime_reason || null,
        input.notes || null,
        timestamp,
        timestamp
      );

    return this.getById(id)!;
  }

  update(id: string, input: UpdateProductionLogInput): ProductionLog {
    const updates: string[] = [];
    const values: unknown[] = [];

    const fields: (keyof UpdateProductionLogInput)[] = [
      'production_date',
      'shift_id',
      'machine_id',
      'product_id',
      'operator_id',
      'quantity_produced',
      'quantity_rejected',
      'quantity_wasted',
      'unit',
      'order_id',
      'start_time',
      'end_time',
      'downtime_minutes',
      'downtime_reason',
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
      .prepare(`UPDATE production_logs SET ${updates.join(', ')} WHERE id = ?`)
      .run(...values);

    return this.getById(id)!;
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM production_logs WHERE id = ?').run(id);
  }

  // ==========================================================================
  // Enhanced Production Recording
  // ==========================================================================

  /**
   * Record production with optional BOM material consumption
   */
  recordProduction(input: RecordProductionInput): ProductionLogWithDetails {
    const id = generateId();
    const timestamp = now();

    // Calculate total wastage from entries if provided
    const totalWasted = input.wastage_entries
      ? input.wastage_entries.reduce((sum, w) => sum + w.quantity, 0)
      : 0;

    // Build notes with wastage breakdown if provided
    let notes = input.notes || '';
    if (input.wastage_entries && input.wastage_entries.length > 0) {
      const wastageDetails = input.wastage_entries
        .map((w) => `${w.type}: ${w.quantity}${w.reason ? ` (${w.reason})` : ''}`)
        .join('; ');
      notes = notes
        ? `${notes} | Wastage: ${wastageDetails}`
        : `Wastage: ${wastageDetails}`;
    }

    this.db.transaction(() => {
      // Create production log
      this.db
        .prepare(
          `INSERT INTO production_logs (
            id, factory_id, production_date, shift_id, machine_id, product_id,
            operator_id, quantity_produced, quantity_rejected, quantity_wasted,
            unit, order_id, start_time, end_time, downtime_minutes, downtime_reason,
            notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.factory_id,
          input.production_date,
          input.shift_id,
          input.machine_id,
          input.product_id,
          input.operator_id || null,
          input.quantity_produced,
          input.quantity_rejected || 0,
          totalWasted,
          input.unit,
          input.order_id || null,
          input.start_time || null,
          input.end_time || null,
          input.downtime_minutes || 0,
          input.downtime_reason || null,
          notes || null,
          timestamp,
          timestamp
        );

      // Update product stock (add produced quantity)
      this.db
        .prepare(
          `UPDATE products
           SET current_stock = current_stock + ?,
               updated_at = ?
           WHERE id = ?`
        )
        .run(input.quantity_produced, timestamp, input.product_id);

      // Consume BOM materials if requested
      if (input.consume_materials) {
        this.consumeBOMMaterials(
          input.factory_id,
          input.product_id,
          input.quantity_produced,
          id,
          input.bom_id,
          input.operator_id
        );
      }

      // Update order progress if linked to an order
      if (input.order_id) {
        this.db
          .prepare(
            `UPDATE order_items
             SET quantity_produced = quantity_produced + ?,
                 updated_at = ?
             WHERE order_id = ? AND product_id = ?`
          )
          .run(input.quantity_produced, timestamp, input.order_id, input.product_id);
      }
    })();

    return this.getWithDetails(id)!;
  }

  /**
   * Consume materials based on BOM for production
   */
  private consumeBOMMaterials(
    factoryId: string,
    productId: string,
    quantityProduced: number,
    productionLogId: string,
    bomId?: string,
    performedBy?: string
  ): void {
    // Get BOM - use specified BOM or find active BOM for product
    let bom: { id: string; yield_quantity: number } | undefined;

    if (bomId) {
      bom = this.db
        .prepare('SELECT id, yield_quantity FROM bom WHERE id = ? AND is_deleted = 0')
        .get(bomId) as { id: string; yield_quantity: number } | undefined;
    } else {
      bom = this.db
        .prepare(
          `SELECT id, yield_quantity FROM bom
           WHERE product_id = ? AND status = 'active' AND is_deleted = 0
           AND (effective_date IS NULL OR effective_date <= date('now'))
           AND (expiry_date IS NULL OR expiry_date > date('now'))
           ORDER BY version DESC LIMIT 1`
        )
        .get(productId) as { id: string; yield_quantity: number } | undefined;
    }

    if (!bom) return; // No BOM found, skip material consumption

    const multiplier = quantityProduced / (bom.yield_quantity || 1);
    const timestamp = now();

    // Get BOM items
    const items = this.db
      .prepare(
        `SELECT item_type, item_id, quantity, unit, waste_percentage, is_optional
         FROM bom_items WHERE bom_id = ?`
      )
      .all(bom.id) as Array<{
      item_type: 'raw_material' | 'product';
      item_id: string;
      quantity: number;
      unit: string;
      waste_percentage: number;
      is_optional: number;
    }>;

    for (const item of items) {
      if (item.is_optional) continue;

      const requiredQty = item.quantity * (1 + item.waste_percentage / 100) * multiplier;

      // Get current stock
      const table = item.item_type === 'product' ? 'products' : 'raw_materials';
      const stockInfo = this.db
        .prepare(`SELECT current_stock, unit FROM ${table} WHERE id = ?`)
        .get(item.item_id) as { current_stock: number; unit: string } | undefined;

      if (!stockInfo) continue;

      const stockBefore = stockInfo.current_stock;
      const stockAfter = Math.max(0, stockBefore - requiredQty);

      // Record stock transaction
      this.db
        .prepare(
          `INSERT INTO stock_transactions (
            id, factory_id, transaction_type, item_type, item_id,
            quantity, unit, stock_before, stock_after,
            reference_type, reference_id, reason, performed_by,
            performed_at, created_at
          ) VALUES (?, ?, 'production_consume', ?, ?, ?, ?, ?, ?, 'production_log', ?, ?, ?, ?, ?)`
        )
        .run(
          generateId(),
          factoryId,
          item.item_type,
          item.item_id,
          -requiredQty,
          item.unit,
          stockBefore,
          stockAfter,
          productionLogId,
          `Consumed for production of ${quantityProduced} units`,
          performedBy || null,
          timestamp,
          timestamp
        );

      // Update stock
      this.db
        .prepare(
          `UPDATE ${table}
           SET current_stock = current_stock - ?,
               updated_at = ?
           WHERE id = ?`
        )
        .run(requiredQty, timestamp, item.item_id);
    }
  }

  // ==========================================================================
  // Query Operations
  // ==========================================================================

  getByDate(factoryId: string, date: string): ProductionLogWithDetails[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList},
                p.name as product_name,
                p.sku as product_sku,
                m.name as machine_name,
                m.code as machine_code,
                s.name as shift_name,
                s.code as shift_code,
                e.name as operator_name,
                v.name as verifier_name,
                o.order_number
         FROM production_logs pl
         LEFT JOIN products p ON pl.product_id = p.id
         LEFT JOIN machines m ON pl.machine_id = m.id
         LEFT JOIN shifts s ON pl.shift_id = s.id
         LEFT JOIN employees e ON pl.operator_id = e.id
         LEFT JOIN employees v ON pl.verified_by = v.id
         LEFT JOIN orders o ON pl.order_id = o.id
         WHERE pl.factory_id = ? AND pl.production_date = ?
         ORDER BY pl.created_at DESC`
      )
      .all(factoryId, date) as ProductionLogWithDetails[];
  }

  getByDateRange(
    factoryId: string,
    startDate: string,
    endDate: string
  ): ProductionLogWithDetails[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList},
                p.name as product_name,
                p.sku as product_sku,
                m.name as machine_name,
                m.code as machine_code,
                s.name as shift_name,
                s.code as shift_code,
                e.name as operator_name,
                v.name as verifier_name,
                o.order_number
         FROM production_logs pl
         LEFT JOIN products p ON pl.product_id = p.id
         LEFT JOIN machines m ON pl.machine_id = m.id
         LEFT JOIN shifts s ON pl.shift_id = s.id
         LEFT JOIN employees e ON pl.operator_id = e.id
         LEFT JOIN employees v ON pl.verified_by = v.id
         LEFT JOIN orders o ON pl.order_id = o.id
         WHERE pl.factory_id = ?
           AND pl.production_date >= ?
           AND pl.production_date <= ?
         ORDER BY pl.production_date DESC, pl.created_at DESC`
      )
      .all(factoryId, startDate, endDate) as ProductionLogWithDetails[];
  }

  getByShift(factoryId: string, shiftId: string, date?: string): ProductionLogWithDetails[] {
    let query = `
      SELECT ${this.columnList},
             p.name as product_name,
             p.sku as product_sku,
             m.name as machine_name,
             m.code as machine_code,
             s.name as shift_name,
             s.code as shift_code,
             e.name as operator_name,
             v.name as verifier_name,
             o.order_number
      FROM production_logs pl
      LEFT JOIN products p ON pl.product_id = p.id
      LEFT JOIN machines m ON pl.machine_id = m.id
      LEFT JOIN shifts s ON pl.shift_id = s.id
      LEFT JOIN employees e ON pl.operator_id = e.id
      LEFT JOIN employees v ON pl.verified_by = v.id
      LEFT JOIN orders o ON pl.order_id = o.id
      WHERE pl.factory_id = ? AND pl.shift_id = ?`;

    const params: unknown[] = [factoryId, shiftId];

    if (date) {
      query += ' AND pl.production_date = ?';
      params.push(date);
    }

    query += ' ORDER BY pl.production_date DESC, pl.created_at DESC';

    return this.db.prepare(query).all(...params) as ProductionLogWithDetails[];
  }

  getByMachine(
    factoryId: string,
    machineId: string,
    date?: string
  ): ProductionLogWithDetails[] {
    let query = `
      SELECT ${this.columnList},
             p.name as product_name,
             p.sku as product_sku,
             m.name as machine_name,
             m.code as machine_code,
             s.name as shift_name,
             s.code as shift_code,
             e.name as operator_name,
             v.name as verifier_name,
             o.order_number
      FROM production_logs pl
      LEFT JOIN products p ON pl.product_id = p.id
      LEFT JOIN machines m ON pl.machine_id = m.id
      LEFT JOIN shifts s ON pl.shift_id = s.id
      LEFT JOIN employees e ON pl.operator_id = e.id
      LEFT JOIN employees v ON pl.verified_by = v.id
      LEFT JOIN orders o ON pl.order_id = o.id
      WHERE pl.factory_id = ? AND pl.machine_id = ?`;

    const params: unknown[] = [factoryId, machineId];

    if (date) {
      query += ' AND pl.production_date = ?';
      params.push(date);
    }

    query += ' ORDER BY pl.production_date DESC, pl.created_at DESC';

    return this.db.prepare(query).all(...params) as ProductionLogWithDetails[];
  }

  getByOperator(
    factoryId: string,
    operatorId: string,
    startDate?: string,
    endDate?: string
  ): ProductionLogWithDetails[] {
    let query = `
      SELECT ${this.columnList},
             p.name as product_name,
             p.sku as product_sku,
             m.name as machine_name,
             m.code as machine_code,
             s.name as shift_name,
             s.code as shift_code,
             e.name as operator_name,
             v.name as verifier_name,
             o.order_number
      FROM production_logs pl
      LEFT JOIN products p ON pl.product_id = p.id
      LEFT JOIN machines m ON pl.machine_id = m.id
      LEFT JOIN shifts s ON pl.shift_id = s.id
      LEFT JOIN employees e ON pl.operator_id = e.id
      LEFT JOIN employees v ON pl.verified_by = v.id
      LEFT JOIN orders o ON pl.order_id = o.id
      WHERE pl.factory_id = ? AND pl.operator_id = ?`;

    const params: unknown[] = [factoryId, operatorId];

    if (startDate) {
      query += ' AND pl.production_date >= ?';
      params.push(startDate);
    }
    if (endDate) {
      query += ' AND pl.production_date <= ?';
      params.push(endDate);
    }

    query += ' ORDER BY pl.production_date DESC, pl.created_at DESC';

    return this.db.prepare(query).all(...params) as ProductionLogWithDetails[];
  }

  // ==========================================================================
  // Summaries and Metrics
  // ==========================================================================

  getDailySummary(factoryId: string, date: string): DailyProductionSummary {
    const result = this.db
      .prepare(
        `SELECT
          COUNT(*) as totalEntries,
          COALESCE(SUM(quantity_produced), 0) as totalProduced,
          COALESCE(SUM(quantity_rejected), 0) as totalRejected,
          COALESCE(SUM(quantity_wasted), 0) as totalWasted,
          COALESCE(SUM(downtime_minutes), 0) as totalDowntime
         FROM production_logs
         WHERE factory_id = ? AND production_date = ?`
      )
      .get(factoryId, date) as DailyProductionSummary;

    return result;
  }

  getEfficiencyMetrics(
    factoryId: string,
    startDate: string,
    endDate: string
  ): ProductionEfficiency {
    const stats = this.db
      .prepare(
        `SELECT
          COALESCE(SUM(quantity_produced), 0) as total_produced,
          COALESCE(SUM(quantity_rejected), 0) as total_rejected,
          COALESCE(SUM(quantity_wasted), 0) as total_wasted,
          COALESCE(SUM(downtime_minutes), 0) as total_downtime,
          COUNT(DISTINCT production_date) as days,
          COUNT(DISTINCT machine_id) as machines
         FROM production_logs
         WHERE factory_id = ?
           AND production_date >= ?
           AND production_date <= ?`
      )
      .get(factoryId, startDate, endDate) as {
      total_produced: number;
      total_rejected: number;
      total_wasted: number;
      total_downtime: number;
      days: number;
      machines: number;
    };

    const totalOutput =
      stats.total_produced + stats.total_rejected + stats.total_wasted;
    const goodOutput = stats.total_produced;

    // Calculate available time (assume 8 hours per shift, 3 shifts per day)
    const availableMinutes = stats.days * 24 * 60; // Total minutes
    const actualRunTime = availableMinutes - stats.total_downtime;

    return {
      total_produced: stats.total_produced,
      total_rejected: stats.total_rejected,
      total_wasted: stats.total_wasted,
      good_output: goodOutput,
      yield_percentage: totalOutput > 0 ? (goodOutput / totalOutput) * 100 : 0,
      rejection_rate: totalOutput > 0 ? (stats.total_rejected / totalOutput) * 100 : 0,
      wastage_rate: totalOutput > 0 ? (stats.total_wasted / totalOutput) * 100 : 0,
      oee:
        availableMinutes > 0
          ? (actualRunTime / availableMinutes) *
            (totalOutput > 0 ? goodOutput / totalOutput : 0) *
            100
          : 0,
      downtime_percentage:
        availableMinutes > 0 ? (stats.total_downtime / availableMinutes) * 100 : 0,
    };
  }

  getShiftSummary(
    factoryId: string,
    startDate: string,
    endDate: string
  ): ShiftProductionSummary[] {
    return this.db
      .prepare(
        `SELECT
          pl.shift_id,
          s.name as shift_name,
          s.code as shift_code,
          COUNT(*) as total_entries,
          COALESCE(SUM(pl.quantity_produced), 0) as total_produced,
          COALESCE(SUM(pl.quantity_rejected), 0) as total_rejected,
          COALESCE(SUM(pl.quantity_wasted), 0) as total_wasted,
          COALESCE(SUM(pl.downtime_minutes), 0) as total_downtime,
          CASE
            WHEN SUM(pl.quantity_produced) + SUM(pl.quantity_rejected) + SUM(pl.quantity_wasted) > 0
            THEN ROUND(SUM(pl.quantity_produced) * 100.0 /
              (SUM(pl.quantity_produced) + SUM(pl.quantity_rejected) + SUM(pl.quantity_wasted)), 2)
            ELSE 0
          END as efficiency
         FROM production_logs pl
         JOIN shifts s ON pl.shift_id = s.id
         WHERE pl.factory_id = ?
           AND pl.production_date >= ?
           AND pl.production_date <= ?
         GROUP BY pl.shift_id, s.name, s.code
         ORDER BY s.display_order`
      )
      .all(factoryId, startDate, endDate) as ShiftProductionSummary[];
  }

  getMachineSummary(
    factoryId: string,
    startDate: string,
    endDate: string
  ): MachineProductionSummary[] {
    // Get days in range for utilization calculation
    const daysResult = this.db
      .prepare(
        `SELECT COUNT(DISTINCT production_date) as days
         FROM production_logs
         WHERE factory_id = ? AND production_date >= ? AND production_date <= ?`
      )
      .get(factoryId, startDate, endDate) as { days: number };

    const totalDays = daysResult.days || 1;

    return this.db
      .prepare(
        `SELECT
          pl.machine_id,
          m.name as machine_name,
          m.code as machine_code,
          COUNT(*) as total_entries,
          COALESCE(SUM(pl.quantity_produced), 0) as total_produced,
          COALESCE(SUM(pl.quantity_rejected), 0) as total_rejected,
          COALESCE(SUM(pl.quantity_wasted), 0) as total_wasted,
          COALESCE(SUM(pl.downtime_minutes), 0) as total_downtime,
          CASE
            WHEN SUM(pl.quantity_produced) + SUM(pl.quantity_rejected) + SUM(pl.quantity_wasted) > 0
            THEN ROUND(SUM(pl.quantity_produced) * 100.0 /
              (SUM(pl.quantity_produced) + SUM(pl.quantity_rejected) + SUM(pl.quantity_wasted)), 2)
            ELSE 0
          END as efficiency,
          ROUND(COUNT(DISTINCT pl.production_date) * 100.0 / ?, 2) as utilization
         FROM production_logs pl
         JOIN machines m ON pl.machine_id = m.id
         WHERE pl.factory_id = ?
           AND pl.production_date >= ?
           AND pl.production_date <= ?
           AND pl.machine_id IS NOT NULL
         GROUP BY pl.machine_id, m.name, m.code
         ORDER BY total_produced DESC`
      )
      .all(totalDays, factoryId, startDate, endDate) as MachineProductionSummary[];
  }

  getProductSummary(
    factoryId: string,
    startDate: string,
    endDate: string
  ): ProductProductionSummary[] {
    return this.db
      .prepare(
        `SELECT
          pl.product_id,
          p.name as product_name,
          p.sku as product_sku,
          COALESCE(SUM(pl.quantity_produced), 0) as total_produced,
          COALESCE(SUM(pl.quantity_rejected), 0) as total_rejected,
          COALESCE(SUM(pl.quantity_wasted), 0) as total_wasted,
          COALESCE(SUM(pl.quantity_produced), 0) as good_output,
          CASE
            WHEN SUM(pl.quantity_produced) + SUM(pl.quantity_rejected) + SUM(pl.quantity_wasted) > 0
            THEN ROUND(SUM(pl.quantity_produced) * 100.0 /
              (SUM(pl.quantity_produced) + SUM(pl.quantity_rejected) + SUM(pl.quantity_wasted)), 2)
            ELSE 0
          END as average_efficiency
         FROM production_logs pl
         JOIN products p ON pl.product_id = p.id
         WHERE pl.factory_id = ?
           AND pl.production_date >= ?
           AND pl.production_date <= ?
         GROUP BY pl.product_id, p.name, p.sku
         ORDER BY total_produced DESC`
      )
      .all(factoryId, startDate, endDate) as ProductProductionSummary[];
  }

  // ==========================================================================
  // Machine and Shift Selection
  // ==========================================================================

  /**
   * Get available machines for production
   */
  getAvailableMachines(factoryId: string): AvailableMachine[] {
    // Get today's assignments to show current operator/product
    const today = new Date().toISOString().split('T')[0];

    return this.db
      .prepare(
        `SELECT
          m.id,
          m.code,
          m.name,
          m.type,
          m.location,
          m.capacity_per_hour,
          m.capacity_unit,
          m.status,
          e.name as current_operator,
          latest_prod.product_name as current_product
         FROM machines m
         LEFT JOIN (
           SELECT sa.machine_id, e.name
           FROM shift_assignments sa
           JOIN employees e ON sa.employee_id = e.id
           WHERE sa.assignment_date = ?
           ORDER BY sa.created_at DESC
         ) e ON m.id = e.machine_id
         LEFT JOIN (
           SELECT pl.machine_id, p.name as product_name
           FROM production_logs pl
           JOIN products p ON pl.product_id = p.id
           WHERE pl.production_date = ?
           ORDER BY pl.created_at DESC
         ) latest_prod ON m.id = latest_prod.machine_id
         WHERE m.factory_id = ?
           AND m.is_deleted = 0
           AND m.status = 'active'
         GROUP BY m.id
         ORDER BY m.code`
      )
      .all(today, today, factoryId) as AvailableMachine[];
  }

  /**
   * Get available shifts for selection
   */
  getAvailableShifts(factoryId: string): AvailableShift[] {
    const currentTime = new Date().toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    });

    return this.db
      .prepare(
        `SELECT
          id,
          code,
          name,
          start_time,
          end_time,
          is_overnight,
          CASE
            WHEN is_overnight = 1 THEN
              (? >= start_time OR ? < end_time)
            ELSE
              (? >= start_time AND ? < end_time)
          END as is_current
         FROM shifts
         WHERE factory_id = ? AND is_active = 1
         ORDER BY display_order`
      )
      .all(
        currentTime,
        currentTime,
        currentTime,
        currentTime,
        factoryId
      ) as AvailableShift[];
  }

  /**
   * Get current shift
   */
  getCurrentShift(factoryId: string): AvailableShift | null {
    const shifts = this.getAvailableShifts(factoryId);
    return shifts.find((s) => s.is_current) || null;
  }

  /**
   * Get production context for starting a new production entry
   */
  getProductionContext(factoryId: string): ProductionContext {
    const availableMachines = this.getAvailableMachines(factoryId);
    const availableShifts = this.getAvailableShifts(factoryId);
    const currentShift = availableShifts.find((s) => s.is_current) || null;

    // Get recently produced products
    const recentProducts = this.db
      .prepare(
        `SELECT DISTINCT p.id, p.sku, p.name, p.unit
         FROM production_logs pl
         JOIN products p ON pl.product_id = p.id
         WHERE pl.factory_id = ?
         ORDER BY pl.created_at DESC
         LIMIT 10`
      )
      .all(factoryId) as Array<{ id: string; sku: string; name: string; unit: string }>;

    return {
      available_machines: availableMachines,
      available_shifts: availableShifts,
      current_shift: currentShift,
      recent_products: recentProducts,
    };
  }

  // ==========================================================================
  // Verification
  // ==========================================================================

  verify(id: string, verifiedBy: string): ProductionLog {
    const timestamp = now();

    this.db
      .prepare(
        `UPDATE production_logs
         SET verified_by = ?, verified_at = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(verifiedBy, timestamp, timestamp, id);

    return this.getById(id)!;
  }

  unverify(id: string): ProductionLog {
    const timestamp = now();

    this.db
      .prepare(
        `UPDATE production_logs
         SET verified_by = NULL, verified_at = NULL, updated_at = ?
         WHERE id = ?`
      )
      .run(timestamp, id);

    return this.getById(id)!;
  }

  /**
   * Get unverified production logs for a date range
   */
  getUnverified(factoryId: string, date?: string): ProductionLogWithDetails[] {
    let query = `
      SELECT ${this.columnList},
             p.name as product_name,
             p.sku as product_sku,
             m.name as machine_name,
             m.code as machine_code,
             s.name as shift_name,
             s.code as shift_code,
             e.name as operator_name,
             v.name as verifier_name,
             o.order_number
      FROM production_logs pl
      LEFT JOIN products p ON pl.product_id = p.id
      LEFT JOIN machines m ON pl.machine_id = m.id
      LEFT JOIN shifts s ON pl.shift_id = s.id
      LEFT JOIN employees e ON pl.operator_id = e.id
      LEFT JOIN employees v ON pl.verified_by = v.id
      LEFT JOIN orders o ON pl.order_id = o.id
      WHERE pl.factory_id = ? AND pl.verified_by IS NULL`;

    const params: unknown[] = [factoryId];

    if (date) {
      query += ' AND pl.production_date = ?';
      params.push(date);
    }

    query += ' ORDER BY pl.production_date DESC, pl.created_at DESC';

    return this.db.prepare(query).all(...params) as ProductionLogWithDetails[];
  }
}
