/**
 * Shared Type Definitions for udyogOS
 *
 * These types are used by both main process and renderer process
 */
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
}
export interface AppInfo {
    name: string;
    version: string;
    platform: string;
    arch: string;
    userDataPath: string;
}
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
export type UpdateFactoryInput = Partial<CreateFactoryInput>;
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
export type OrderStatus = 'pending' | 'confirmed' | 'in_progress' | 'completed' | 'shipped' | 'cancelled';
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
export interface SyncStatus {
    enabled: boolean;
    serverUrl: string | null;
    lastSyncAt: string | null;
    pendingChanges: number;
    isOnline: boolean;
}
export interface SyncResult {
    success: boolean;
    pushed: number;
    pulled: number;
    conflicts: number;
    error?: string;
}
export interface SyncConfig {
    serverUrl: string;
    enabled: boolean;
    autoSync: boolean;
    syncInterval: number;
}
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
//# sourceMappingURL=index.d.ts.map