/**
 * Reports IPC Handlers
 */

import { ipcMain, shell } from 'electron';
import { ReportService } from '../../services/reports';
import type { ReportOptions, ReportResult } from '@shared/types';

let reportService: ReportService | null = null;

function getService(): ReportService {
  if (!reportService) {
    reportService = new ReportService();
  }
  return reportService;
}

export function registerReportHandlers(): void {
  // Generate daily production report
  ipcMain.handle(
    'reports:dailyProduction',
    async (_, date: string, options?: ReportOptions): Promise<ReportResult> => {
      return getService().generateDailyProduction(date, options);
    }
  );

  // Generate monthly summary
  ipcMain.handle(
    'reports:monthlySummary',
    async (
      _,
      year: number,
      month: number,
      options?: ReportOptions
    ): Promise<ReportResult> => {
      return getService().generateMonthlySummary(year, month, options);
    }
  );

  // Generate order status report
  ipcMain.handle(
    'reports:orderStatus',
    async (_, options?: ReportOptions): Promise<ReportResult> => {
      return getService().generateOrderStatus(options);
    }
  );

  // Generate inventory report
  ipcMain.handle(
    'reports:inventory',
    async (_, options?: ReportOptions): Promise<ReportResult> => {
      return getService().generateInventory(options);
    }
  );

  // Generate machine utilization report
  ipcMain.handle(
    'reports:machineUtilization',
    async (
      _,
      startDate: string,
      endDate: string,
      options?: ReportOptions
    ): Promise<ReportResult> => {
      return getService().generateMachineUtilization(
        startDate,
        endDate,
        options
      );
    }
  );

  // Export to PDF
  ipcMain.handle(
    'reports:exportPdf',
    async (_, reportData: ReportResult, filePath: string): Promise<string> => {
      const savedPath = await getService().exportToPdf(reportData, filePath);
      return savedPath;
    }
  );

  // Export to Excel
  ipcMain.handle(
    'reports:exportExcel',
    async (_, reportData: ReportResult, filePath: string): Promise<string> => {
      const savedPath = await getService().exportToExcel(reportData, filePath);
      return savedPath;
    }
  );

  // Open generated report
  ipcMain.handle('reports:open', async (_, filePath: string): Promise<void> => {
    await shell.openPath(filePath);
  });
}
