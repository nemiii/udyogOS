/**
 * Report Service
 *
 * Generates various reports for factory operations
 */

import * as path from 'path';
import * as fs from 'fs';
import { app } from 'electron';
import { getDatabase } from '../database';
import type { ReportOptions, ReportResult } from '@shared/types';

export class ReportService {
  private get db() {
    return getDatabase();
  }

  /**
   * Generate daily production report
   */
  async generateDailyProduction(
    date: string,
    _options?: ReportOptions
  ): Promise<ReportResult> {
    const data = this.db
      .prepare(
        `SELECT
          pl.id,
          pl.production_date,
          p.name as product_name,
          p.sku,
          s.name as shift_name,
          m.name as machine_name,
          e.name as operator_name,
          pl.quantity_produced,
          pl.quantity_rejected,
          pl.quantity_wasted,
          pl.unit,
          pl.downtime_minutes
         FROM production_logs pl
         LEFT JOIN products p ON pl.product_id = p.id
         LEFT JOIN shifts s ON pl.shift_id = s.id
         LEFT JOIN machines m ON pl.machine_id = m.id
         LEFT JOIN employees e ON pl.operator_id = e.id
         WHERE pl.production_date = ?
         ORDER BY s.display_order, pl.created_at`
      )
      .all(date);

    const summary = this.db
      .prepare(
        `SELECT
          COUNT(*) as total_entries,
          COALESCE(SUM(quantity_produced), 0) as total_produced,
          COALESCE(SUM(quantity_rejected), 0) as total_rejected,
          COALESCE(SUM(quantity_wasted), 0) as total_wasted,
          COALESCE(SUM(downtime_minutes), 0) as total_downtime
         FROM production_logs
         WHERE production_date = ?`
      )
      .get(date) as Record<string, number>;

    return {
      title: `Daily Production Report - ${date}`,
      generatedAt: new Date().toISOString(),
      data,
      summary,
    };
  }

  /**
   * Generate monthly summary report
   */
  async generateMonthlySummary(
    year: number,
    month: number,
    _options?: ReportOptions
  ): Promise<ReportResult> {
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    const endDate = `${year}-${String(month).padStart(2, '0')}-31`;

    const data = this.db
      .prepare(
        `SELECT
          production_date,
          COUNT(*) as entries,
          COALESCE(SUM(quantity_produced), 0) as produced,
          COALESCE(SUM(quantity_rejected), 0) as rejected
         FROM production_logs
         WHERE production_date >= ? AND production_date <= ?
         GROUP BY production_date
         ORDER BY production_date`
      )
      .all(startDate, endDate);

    return {
      title: `Monthly Summary - ${year}/${month}`,
      generatedAt: new Date().toISOString(),
      data,
    };
  }

  /**
   * Generate order status report
   */
  async generateOrderStatus(_options?: ReportOptions): Promise<ReportResult> {
    const data = this.db
      .prepare(
        `SELECT
          o.order_number,
          c.name as client_name,
          o.order_date,
          o.expected_date,
          o.status,
          o.priority,
          o.total_amount
         FROM orders o
         LEFT JOIN clients c ON o.client_id = c.id
         WHERE o.is_deleted = 0
         ORDER BY
           CASE o.status
             WHEN 'pending' THEN 1
             WHEN 'confirmed' THEN 2
             WHEN 'in_progress' THEN 3
             ELSE 4
           END,
           o.expected_date`
      )
      .all();

    const summary = this.db
      .prepare(
        `SELECT
          status,
          COUNT(*) as count
         FROM orders
         WHERE is_deleted = 0
         GROUP BY status`
      )
      .all();

    return {
      title: 'Order Status Report',
      generatedAt: new Date().toISOString(),
      data,
      summary: { byStatus: summary },
    };
  }

  /**
   * Generate inventory report
   */
  async generateInventory(_options?: ReportOptions): Promise<ReportResult> {
    const products = this.db
      .prepare(
        `SELECT
          sku, name, category, unit, current_stock, min_stock_level,
          unit_price, current_stock * COALESCE(cost_price, 0) as stock_value,
          CASE WHEN min_stock_level IS NOT NULL AND current_stock <= min_stock_level
               THEN 1 ELSE 0 END as is_low_stock
         FROM products
         WHERE is_deleted = 0 AND is_active = 1
         ORDER BY category, name`
      )
      .all();

    const materials = this.db
      .prepare(
        `SELECT
          sku, name, category, unit, current_stock, min_stock_level,
          unit_cost, current_stock * COALESCE(unit_cost, 0) as stock_value,
          CASE WHEN min_stock_level IS NOT NULL AND current_stock <= min_stock_level
               THEN 1 ELSE 0 END as is_low_stock
         FROM raw_materials
         WHERE is_deleted = 0 AND is_active = 1
         ORDER BY category, name`
      )
      .all();

    return {
      title: 'Inventory Report',
      generatedAt: new Date().toISOString(),
      data: { products, materials },
    };
  }

  /**
   * Generate machine utilization report
   */
  async generateMachineUtilization(
    startDate: string,
    endDate: string,
    _options?: ReportOptions
  ): Promise<ReportResult> {
    const data = this.db
      .prepare(
        `SELECT
          m.code,
          m.name,
          m.type,
          COUNT(pl.id) as total_entries,
          COALESCE(SUM(pl.quantity_produced), 0) as total_produced,
          COALESCE(SUM(pl.downtime_minutes), 0) as total_downtime
         FROM machines m
         LEFT JOIN production_logs pl ON m.id = pl.machine_id
           AND pl.production_date >= ? AND pl.production_date <= ?
         WHERE m.is_deleted = 0 AND m.status = 'active'
         GROUP BY m.id
         ORDER BY total_produced DESC`
      )
      .all(startDate, endDate);

    return {
      title: `Machine Utilization - ${startDate} to ${endDate}`,
      generatedAt: new Date().toISOString(),
      data,
    };
  }

  /**
   * Export report to PDF (stub - implement with pdfkit or similar)
   */
  async exportToPdf(reportData: ReportResult, filePath: string): Promise<string> {
    // TODO: Implement PDF generation using pdfkit or similar library
    const content = JSON.stringify(reportData, null, 2);
    fs.writeFileSync(filePath, content);
    return filePath;
  }

  /**
   * Export report to Excel (stub - implement with exceljs or similar)
   */
  async exportToExcel(reportData: ReportResult, filePath: string): Promise<string> {
    // TODO: Implement Excel generation using exceljs or similar library
    const content = JSON.stringify(reportData, null, 2);
    fs.writeFileSync(filePath, content);
    return filePath;
  }
}
