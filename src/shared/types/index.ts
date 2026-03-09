/**
 * Shared Type Definitions for udyogOS
 *
 * These types are used by both main process and renderer process
 */

// ============================================================================
// Common Types
// ============================================================================

export interface PaginatedResult<T> {
  items: T[];
  pagination: {
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export interface ListOptions {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  search?: string;
  filters?: Record<string, unknown>;
  factoryId?: string;
}

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
  arch: string;
  userDataPath: string;
}

// ============================================================================
// Factory Types
// ============================================================================

export interface Factory {
  id: string;
  name: string;
  industry_type: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  logo_path: string | null;
  currency_code: string;
  date_format: string;
  fiscal_year_start: string;
  created_at: string;
  updated_at: string;
}

export interface CreateFactoryInput {
  name: string;
  industry_type?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  phone?: string;
  email?: string;
  gstin?: string;
  currency_code?: string;
  date_format?: string;
  fiscal_year_start?: string;
}

export interface UpdateFactoryInput extends Partial<CreateFactoryInput> {
  logo_path?: string;
}

// ============================================================================
// Product Types
// ============================================================================

export interface Product {
  id: string;
  factory_id: string;
  sku: string;
  name: string;
  description: string | null;
  category: string | null;
  unit: string;
  unit_price: number | null;
  cost_price: number | null;
  min_stock_level: number | null;
  current_stock: number;
  hsn_code: string | null;
  is_active: number;
  is_deleted: number;
  created_at: string;
  updated_at: string;
}

export interface CreateProductInput {
  factory_id: string;
  sku: string;
  name: string;
  description?: string;
  category?: string;
  unit?: string;
  unit_price?: number;
  cost_price?: number;
  min_stock_level?: number;
  current_stock?: number;
  hsn_code?: string;
  is_active?: boolean;
}

export interface UpdateProductInput {
  sku?: string;
  name?: string;
  description?: string;
  category?: string;
  unit?: string;
  unit_price?: number;
  cost_price?: number;
  min_stock_level?: number;
  hsn_code?: string;
  is_active?: boolean;
}

// ============================================================================
// Machine Types
// ============================================================================

export interface Machine {
  id: string;
  factory_id: string;
  code: string;
  name: string;
  type: string | null;
  manufacturer: string | null;
  model: string | null;
  serial_number: string | null;
  location: string | null;
  capacity_per_hour: number | null;
  capacity_unit: string | null;
  status: 'active' | 'maintenance' | 'retired';
  purchase_date: string | null;
  notes: string | null;
  is_deleted: number;
  created_at: string;
  updated_at: string;
}

export interface CreateMachineInput {
  factory_id: string;
  code: string;
  name: string;
  type?: string;
  manufacturer?: string;
  model?: string;
  serial_number?: string;
  location?: string;
  capacity_per_hour?: number;
  capacity_unit?: string;
  status?: 'active' | 'maintenance' | 'retired';
  purchase_date?: string;
  notes?: string;
}

export interface UpdateMachineInput {
  code?: string;
  name?: string;
  type?: string;
  manufacturer?: string;
  model?: string;
  serial_number?: string;
  location?: string;
  capacity_per_hour?: number;
  capacity_unit?: string;
  status?: 'active' | 'maintenance' | 'retired';
  purchase_date?: string;
  notes?: string;
}

// ============================================================================
// Employee Types
// ============================================================================

export type EmployeeRole = 'operator' | 'supervisor' | 'admin' | 'manager';
export type EmployeeStatus = 'active' | 'inactive' | 'terminated';

export interface Employee {
  id: string;
  factory_id: string;
  employee_code: string;
  name: string;
  phone: string | null;
  role: EmployeeRole;
  department: string | null;
  join_date: string | null;
  hourly_rate: number | null;
  status: EmployeeStatus;
  can_login: number;
  notes: string | null;
  is_deleted: number;
  created_at: string;
  updated_at: string;
}

export interface CreateEmployeeInput {
  factory_id: string;
  employee_code: string;
  name: string;
  phone?: string;
  role?: EmployeeRole;
  department?: string;
  join_date?: string;
  hourly_rate?: number;
  status?: EmployeeStatus;
  can_login?: boolean;
  notes?: string;
}

export interface UpdateEmployeeInput {
  employee_code?: string;
  name?: string;
  phone?: string;
  role?: EmployeeRole;
  department?: string;
  join_date?: string;
  hourly_rate?: number;
  status?: EmployeeStatus;
  can_login?: boolean;
  notes?: string;
}

// ============================================================================
// Production Types
// ============================================================================

export interface ProductionLog {
  id: string;
  factory_id: string;
  production_date: string;
  shift_id: string;
  machine_id: string | null;
  product_id: string;
  operator_id: string | null;
  quantity_produced: number;
  quantity_rejected: number;
  quantity_wasted: number;
  unit: string;
  order_id: string | null;
  start_time: string | null;
  end_time: string | null;
  downtime_minutes: number;
  downtime_reason: string | null;
  notes: string | null;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateProductionLogInput {
  factory_id: string;
  production_date: string;
  shift_id: string;
  machine_id?: string;
  product_id: string;
  operator_id?: string;
  quantity_produced: number;
  quantity_rejected?: number;
  quantity_wasted?: number;
  unit: string;
  order_id?: string;
  start_time?: string;
  end_time?: string;
  downtime_minutes?: number;
  downtime_reason?: string;
  notes?: string;
}

export interface UpdateProductionLogInput {
  production_date?: string;
  shift_id?: string;
  machine_id?: string;
  product_id?: string;
  operator_id?: string;
  quantity_produced?: number;
  quantity_rejected?: number;
  quantity_wasted?: number;
  unit?: string;
  order_id?: string;
  start_time?: string;
  end_time?: string;
  downtime_minutes?: number;
  downtime_reason?: string;
  notes?: string;
}

export interface DailyProductionSummary {
  totalEntries: number;
  totalProduced: number;
  totalRejected: number;
  totalWasted: number;
  totalDowntime: number;
}

// Production log with related entity details
export interface ProductionLogWithDetails extends ProductionLog {
  product_name: string;
  product_sku: string;
  machine_name: string | null;
  machine_code: string | null;
  shift_name: string;
  shift_code: string;
  operator_name: string | null;
  verifier_name: string | null;
  order_number: string | null;
}

// Wastage breakdown by type
export type WastageType =
  | 'defect'
  | 'scrap'
  | 'trimming'
  | 'setup'
  | 'material_defect'
  | 'machine_error'
  | 'operator_error'
  | 'other';

export interface WastageEntry {
  type: WastageType;
  quantity: number;
  reason?: string;
}

// Input for recording production with material consumption
export interface RecordProductionInput {
  factory_id: string;
  production_date: string;
  shift_id: string;
  machine_id: string;
  product_id: string;
  operator_id?: string;
  quantity_produced: number;
  quantity_rejected?: number;
  wastage_entries?: WastageEntry[];
  unit: string;
  order_id?: string;
  start_time?: string;
  end_time?: string;
  downtime_minutes?: number;
  downtime_reason?: string;
  notes?: string;
  consume_materials?: boolean; // Whether to consume BOM materials
  bom_id?: string; // Specific BOM to use (optional, uses active BOM if not specified)
}

// Production efficiency metrics
export interface ProductionEfficiency {
  total_produced: number;
  total_rejected: number;
  total_wasted: number;
  good_output: number;
  yield_percentage: number; // (good output / total) * 100
  rejection_rate: number; // (rejected / total) * 100
  wastage_rate: number; // (wasted / total) * 100
  oee: number; // Overall Equipment Effectiveness
  downtime_percentage: number;
}

// Summary of production by shift
export interface ShiftProductionSummary {
  shift_id: string;
  shift_name: string;
  shift_code: string;
  total_entries: number;
  total_produced: number;
  total_rejected: number;
  total_wasted: number;
  total_downtime: number;
  efficiency: number;
}

// Summary of production by machine
export interface MachineProductionSummary {
  machine_id: string;
  machine_name: string;
  machine_code: string;
  total_entries: number;
  total_produced: number;
  total_rejected: number;
  total_wasted: number;
  total_downtime: number;
  efficiency: number;
  utilization: number;
}

// Summary of production by product
export interface ProductProductionSummary {
  product_id: string;
  product_name: string;
  product_sku: string;
  total_produced: number;
  total_rejected: number;
  total_wasted: number;
  good_output: number;
  average_efficiency: number;
}

// Available machine for production selection
export interface AvailableMachine {
  id: string;
  code: string;
  name: string;
  type: string | null;
  location: string | null;
  capacity_per_hour: number | null;
  capacity_unit: string | null;
  status: string;
  current_operator: string | null;
  current_product: string | null;
}

// Available shift for selection
export interface AvailableShift {
  id: string;
  code: string;
  name: string;
  start_time: string;
  end_time: string;
  is_current: boolean;
  is_overnight: boolean;
}

// Production context for starting a production entry
export interface ProductionContext {
  available_machines: AvailableMachine[];
  available_shifts: AvailableShift[];
  current_shift: AvailableShift | null;
  recent_products: Array<{ id: string; sku: string; name: string; unit: string }>;
}

// ============================================================================
// Order Types
// ============================================================================

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'shipped'
  | 'cancelled';

export type OrderPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface Order {
  id: string;
  factory_id: string;
  order_number: string;
  client_id: string;
  order_date: string;
  expected_date: string | null;
  status: OrderStatus;
  priority: OrderPriority;
  total_amount: number | null;
  notes: string | null;
  completed_date: string | null;
  shipped_date: string | null;
  created_by: string | null;
  is_deleted: number;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  quantity_ordered: number;
  quantity_produced: number;
  quantity_shipped: number;
  unit: string;
  unit_price: number | null;
  line_total: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderWithItems extends Order {
  items: OrderItem[];
}

export interface CreateOrderInput {
  factory_id: string;
  client_id: string;
  order_date: string;
  expected_date?: string;
  status?: OrderStatus;
  priority?: OrderPriority;
  total_amount?: number;
  notes?: string;
  created_by?: string;
  items?: CreateOrderItemInput[];
}

export interface CreateOrderItemInput {
  product_id: string;
  quantity_ordered: number;
  unit: string;
  unit_price?: number;
  line_total?: number;
  notes?: string;
}

export interface UpdateOrderInput {
  expected_date?: string;
  status?: OrderStatus;
  priority?: OrderPriority;
  total_amount?: number;
  notes?: string;
  completed_date?: string;
  shipped_date?: string;
}

// ============================================================================
// Sync Types
// ============================================================================

export type SyncState =
  | 'idle'
  | 'syncing'
  | 'paused'
  | 'error'
  | 'offline'
  | 'conflict';

export interface SyncStatus {
  enabled: boolean;
  serverUrl: string | null;
  lastSyncAt: string | null;
  pendingChanges: number;
  isOnline: boolean;
  state: SyncState;
  currentPhase?: 'push' | 'pull' | 'resolve';
  progress?: SyncProgress;
  lastError?: SyncError;
}

export interface SyncProgress {
  phase: 'push' | 'pull' | 'resolve';
  current: number;
  total: number;
  entityType?: string;
}

export interface SyncResult {
  success: boolean;
  pushed: number;
  pulled: number;
  conflicts: number;
  error?: string;
  duration: number;
  retryCount: number;
  partialSync: boolean;
  checkpoint?: SyncCheckpoint;
}

export interface SyncConfig {
  serverUrl: string;
  enabled: boolean;
  autoSync: boolean;
  syncInterval: number;
  // Retry settings
  maxRetries: number;
  baseRetryDelay: number;
  maxRetryDelay: number;
  // Batch settings
  batchSize: number;
  // Timeout settings
  requestTimeout: number;
  syncTimeout: number;
}

export interface SyncError {
  code: SyncErrorCode;
  message: string;
  phase: 'push' | 'pull' | 'resolve' | 'network' | 'unknown';
  timestamp: string;
  retryable: boolean;
  details?: Record<string, unknown>;
}

export type SyncErrorCode =
  | 'NETWORK_UNAVAILABLE'
  | 'SERVER_UNREACHABLE'
  | 'AUTH_FAILED'
  | 'TIMEOUT'
  | 'CONFLICT_UNRESOLVED'
  | 'INVALID_RESPONSE'
  | 'QUOTA_EXCEEDED'
  | 'VERSION_MISMATCH'
  | 'PARTIAL_FAILURE'
  | 'UNKNOWN';

export interface SyncCheckpoint {
  id: string;
  phase: 'push' | 'pull';
  entityType: string;
  lastEventId: string | null;
  lastSequence: number;
  timestamp: string;
  state: Record<string, unknown>;
}

export interface SyncEvent {
  id: string;
  sequenceNum: number;
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  entityType: string;
  entityId: string;
  dataBefore: unknown | null;
  dataAfter: unknown | null;
  changedFields: string[] | null;
  deviceId: string;
  clientTimestamp: string;
  serverTimestamp: string | null;
  syncStatus: 'pending' | 'synced' | 'conflict' | 'rejected';
  vectorClock: Record<string, number>;
}

export interface SyncConflict {
  id: string;
  eventId: string;
  conflictType: 'update_update' | 'update_delete' | 'delete_update';
  entityType: string;
  entityId: string;
  localData: unknown;
  remoteData: unknown;
  localTimestamp: string;
  remoteTimestamp: string;
  localDeviceId: string;
  remoteDeviceId: string;
  resolution?: 'local_wins' | 'remote_wins' | 'merged' | 'manual';
  resolvedData?: unknown;
  resolvedAt?: string;
}

// ============================================================================
// Report Types
// ============================================================================

export interface ReportOptions {
  format?: 'pdf' | 'excel';
  includeCharts?: boolean;
}

export interface ReportResult {
  title: string;
  generatedAt: string;
  data: unknown;
  summary?: Record<string, unknown>;
}

// ============================================================================
// Raw Material Types
// ============================================================================

export interface RawMaterial {
  id: string;
  factory_id: string;
  sku: string;
  name: string;
  description: string | null;
  category: string | null;
  unit: string;
  unit_cost: number | null;
  current_stock: number;
  min_stock_level: number | null;
  lead_time_days: number | null;
  supplier_name: string | null;
  supplier_contact: string | null;
  is_active: number;
  is_deleted: number;
  created_at: string;
  updated_at: string;
}

export interface CreateRawMaterialInput {
  factory_id: string;
  sku: string;
  name: string;
  description?: string;
  category?: string;
  unit?: string;
  unit_cost?: number;
  current_stock?: number;
  min_stock_level?: number;
  lead_time_days?: number;
  supplier_name?: string;
  supplier_contact?: string;
  is_active?: boolean;
}

export interface UpdateRawMaterialInput {
  sku?: string;
  name?: string;
  description?: string;
  category?: string;
  unit?: string;
  unit_cost?: number;
  min_stock_level?: number;
  lead_time_days?: number;
  supplier_name?: string;
  supplier_contact?: string;
  is_active?: boolean;
}

// ============================================================================
// Bill of Materials (BOM) Types
// ============================================================================

export interface BOM {
  id: string;
  factory_id: string;
  product_id: string;
  name: string;
  version: string;
  description: string | null;
  status: 'draft' | 'active' | 'obsolete';
  effective_date: string | null;
  expiry_date: string | null;
  yield_quantity: number;
  yield_unit: string;
  notes: string | null;
  is_deleted: number;
  created_at: string;
  updated_at: string;
  // Joined fields
  product_name?: string;
  product_sku?: string;
}

export interface CreateBOMInput {
  factory_id: string;
  product_id: string;
  name: string;
  version?: string;
  description?: string;
  status?: 'draft' | 'active' | 'obsolete';
  effective_date?: string;
  expiry_date?: string;
  yield_quantity?: number;
  yield_unit?: string;
  notes?: string;
}

export interface UpdateBOMInput {
  name?: string;
  version?: string;
  description?: string;
  status?: 'draft' | 'active' | 'obsolete';
  effective_date?: string;
  expiry_date?: string;
  yield_quantity?: number;
  yield_unit?: string;
  notes?: string;
}

export interface BOMItem {
  id: string;
  bom_id: string;
  item_type: 'raw_material' | 'product';
  item_id: string;
  quantity: number;
  unit: string;
  waste_percentage: number;
  is_optional: number;
  notes: string | null;
  sequence: number;
  created_at: string;
  updated_at: string;
  // Joined fields
  item_name?: string;
  item_code?: string;
  item_unit_price?: number;
}

export interface CreateBOMItemInput {
  bom_id: string;
  item_type: 'raw_material' | 'product';
  item_id: string;
  quantity: number;
  unit?: string;
  waste_percentage?: number;
  is_optional?: boolean;
  notes?: string;
  sequence?: number;
}

export interface UpdateBOMItemInput {
  quantity?: number;
  unit?: string;
  waste_percentage?: number;
  is_optional?: boolean;
  notes?: string;
  sequence?: number;
}

export interface BOMWithItems extends BOM {
  items: BOMItem[];
  total_material_cost?: number;
}

// ============================================================================
// Inventory Transaction Types
// ============================================================================

export type StockTransactionType =
  | 'stock_in'
  | 'stock_out'
  | 'adjustment'
  | 'transfer'
  | 'production_consume'
  | 'production_output'
  | 'purchase'
  | 'sale'
  | 'return'
  | 'scrap'
  | 'initial';

export interface StockTransaction {
  id: string;
  factory_id: string;
  transaction_type: StockTransactionType;
  item_type: 'product' | 'raw_material';
  item_id: string;
  quantity: number;
  unit: string;
  unit_price: number | null;
  total_value: number | null;
  stock_before: number;
  stock_after: number;
  reference_type: string | null;
  reference_id: string | null;
  batch_number: string | null;
  location_from: string | null;
  location_to: string | null;
  reason: string | null;
  notes: string | null;
  performed_by: string | null;
  performed_at: string;
  created_at: string;
  // Joined fields
  item_name?: string;
  item_code?: string;
  performer_name?: string;
}

export interface StockInInput {
  factory_id: string;
  item_type: 'product' | 'raw_material';
  item_id: string;
  quantity: number;
  unit_price?: number;
  batch_number?: string;
  location?: string;
  reference_type?: string;
  reference_id?: string;
  reason?: string;
  notes?: string;
  performed_by?: string;
}

export interface StockOutInput {
  factory_id: string;
  item_type: 'product' | 'raw_material';
  item_id: string;
  quantity: number;
  unit_price?: number;
  batch_number?: string;
  location?: string;
  reference_type?: string;
  reference_id?: string;
  reason?: string;
  notes?: string;
  performed_by?: string;
}

export interface StockAdjustmentInput {
  factory_id: string;
  item_type: 'product' | 'raw_material';
  item_id: string;
  new_quantity: number;
  reason: string;
  notes?: string;
  performed_by?: string;
}

export interface StockTransferInput {
  factory_id: string;
  item_type: 'product' | 'raw_material';
  item_id: string;
  quantity: number;
  location_from: string;
  location_to: string;
  notes?: string;
  performed_by?: string;
}

export interface ProductionConsumeInput {
  factory_id: string;
  production_log_id: string;
  bom_id: string;
  quantity_produced: number;
  performed_by?: string;
}

export interface StockLevel {
  item_type: 'product' | 'raw_material';
  item_id: string;
  item_code: string;
  item_name: string;
  unit: string;
  current_stock: number;
  min_stock_level: number | null;
  max_stock_level: number | null;
  reorder_point: number | null;
  stock_value: number | null;
  status: 'ok' | 'low' | 'critical' | 'overstocked';
}

export interface InventorySummary {
  total_products: number;
  total_raw_materials: number;
  total_stock_value: number;
  low_stock_items: number;
  critical_stock_items: number;
  overstocked_items: number;
  recent_transactions: StockTransaction[];
}
