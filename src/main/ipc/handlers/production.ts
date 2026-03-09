/**
 * Production IPC Handlers
 *
 * Handles production tracking with:
 * - Machine selection
 * - Shift selection
 * - Quantity produced
 * - Wastage tracking
 * - BOM material consumption
 * - Efficiency metrics
 */

import { ipcMain } from 'electron';
import { ProductionRepository } from '../../database/repositories/production';
import type {
  ProductionLog,
  ProductionLogWithDetails,
  CreateProductionLogInput,
  UpdateProductionLogInput,
  RecordProductionInput,
  PaginatedResult,
  ListOptions,
  DailyProductionSummary,
  ProductionEfficiency,
  ShiftProductionSummary,
  MachineProductionSummary,
  ProductProductionSummary,
  AvailableMachine,
  AvailableShift,
  ProductionContext,
} from '@shared/types';

let productionRepo: ProductionRepository | null = null;

function getRepo(): ProductionRepository {
  if (!productionRepo) {
    productionRepo = new ProductionRepository();
  }
  return productionRepo;
}

export function registerProductionHandlers(): void {
  // ============================================================================
  // Basic CRUD Operations
  // ============================================================================

  ipcMain.handle(
    'production:list',
    async (_, options?: ListOptions): Promise<PaginatedResult<ProductionLog>> => {
      return getRepo().list(options);
    }
  );

  ipcMain.handle(
    'production:get',
    async (_, id: string): Promise<ProductionLog | null> => {
      return getRepo().getById(id);
    }
  );

  ipcMain.handle(
    'production:getWithDetails',
    async (_, id: string): Promise<ProductionLogWithDetails | null> => {
      return getRepo().getWithDetails(id);
    }
  );

  ipcMain.handle(
    'production:create',
    async (_, input: CreateProductionLogInput): Promise<ProductionLog> => {
      return getRepo().create(input);
    }
  );

  ipcMain.handle(
    'production:update',
    async (_, id: string, input: UpdateProductionLogInput): Promise<ProductionLog> => {
      return getRepo().update(id, input);
    }
  );

  // ============================================================================
  // Enhanced Production Recording (with material consumption)
  // ============================================================================

  ipcMain.handle(
    'production:record',
    async (_, input: RecordProductionInput): Promise<ProductionLogWithDetails> => {
      return getRepo().recordProduction(input);
    }
  );

  // ============================================================================
  // Query by Date/Range
  // ============================================================================

  ipcMain.handle(
    'production:getByDate',
    async (_, factoryId: string, date: string): Promise<ProductionLogWithDetails[]> => {
      return getRepo().getByDate(factoryId, date);
    }
  );

  ipcMain.handle(
    'production:getByDateRange',
    async (
      _,
      factoryId: string,
      startDate: string,
      endDate: string
    ): Promise<ProductionLogWithDetails[]> => {
      return getRepo().getByDateRange(factoryId, startDate, endDate);
    }
  );

  // ============================================================================
  // Query by Shift/Machine/Operator
  // ============================================================================

  ipcMain.handle(
    'production:getByShift',
    async (
      _,
      factoryId: string,
      shiftId: string,
      date?: string
    ): Promise<ProductionLogWithDetails[]> => {
      return getRepo().getByShift(factoryId, shiftId, date);
    }
  );

  ipcMain.handle(
    'production:getByMachine',
    async (
      _,
      factoryId: string,
      machineId: string,
      date?: string
    ): Promise<ProductionLogWithDetails[]> => {
      return getRepo().getByMachine(factoryId, machineId, date);
    }
  );

  ipcMain.handle(
    'production:getByOperator',
    async (
      _,
      factoryId: string,
      operatorId: string,
      startDate?: string,
      endDate?: string
    ): Promise<ProductionLogWithDetails[]> => {
      return getRepo().getByOperator(factoryId, operatorId, startDate, endDate);
    }
  );

  // ============================================================================
  // Machine and Shift Selection
  // ============================================================================

  ipcMain.handle(
    'production:getAvailableMachines',
    async (_, factoryId: string): Promise<AvailableMachine[]> => {
      return getRepo().getAvailableMachines(factoryId);
    }
  );

  ipcMain.handle(
    'production:getAvailableShifts',
    async (_, factoryId: string): Promise<AvailableShift[]> => {
      return getRepo().getAvailableShifts(factoryId);
    }
  );

  ipcMain.handle(
    'production:getCurrentShift',
    async (_, factoryId: string): Promise<AvailableShift | null> => {
      return getRepo().getCurrentShift(factoryId);
    }
  );

  ipcMain.handle(
    'production:getContext',
    async (_, factoryId: string): Promise<ProductionContext> => {
      return getRepo().getProductionContext(factoryId);
    }
  );

  // ============================================================================
  // Summaries and Metrics
  // ============================================================================

  ipcMain.handle(
    'production:getDailySummary',
    async (_, factoryId: string, date: string): Promise<DailyProductionSummary> => {
      return getRepo().getDailySummary(factoryId, date);
    }
  );

  ipcMain.handle(
    'production:getEfficiency',
    async (
      _,
      factoryId: string,
      startDate: string,
      endDate: string
    ): Promise<ProductionEfficiency> => {
      return getRepo().getEfficiencyMetrics(factoryId, startDate, endDate);
    }
  );

  ipcMain.handle(
    'production:getShiftSummary',
    async (
      _,
      factoryId: string,
      startDate: string,
      endDate: string
    ): Promise<ShiftProductionSummary[]> => {
      return getRepo().getShiftSummary(factoryId, startDate, endDate);
    }
  );

  ipcMain.handle(
    'production:getMachineSummary',
    async (
      _,
      factoryId: string,
      startDate: string,
      endDate: string
    ): Promise<MachineProductionSummary[]> => {
      return getRepo().getMachineSummary(factoryId, startDate, endDate);
    }
  );

  ipcMain.handle(
    'production:getProductSummary',
    async (
      _,
      factoryId: string,
      startDate: string,
      endDate: string
    ): Promise<ProductProductionSummary[]> => {
      return getRepo().getProductSummary(factoryId, startDate, endDate);
    }
  );

  // ============================================================================
  // Verification
  // ============================================================================

  ipcMain.handle(
    'production:verify',
    async (_, id: string, verifiedBy: string): Promise<ProductionLog> => {
      return getRepo().verify(id, verifiedBy);
    }
  );

  ipcMain.handle(
    'production:unverify',
    async (_, id: string): Promise<ProductionLog> => {
      return getRepo().unverify(id);
    }
  );

  ipcMain.handle(
    'production:getUnverified',
    async (_, factoryId: string): Promise<ProductionLogWithDetails[]> => {
      return getRepo().getUnverified(factoryId);
    }
  );
}
