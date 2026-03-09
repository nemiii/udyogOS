/**
 * Preload Script
 *
 * This script runs before the renderer process loads.
 * It exposes a safe API to the renderer via contextBridge.
 */

import { contextBridge, ipcRenderer } from 'electron';

// ============================================================================
// Type-safe IPC API
// ============================================================================

const api = {
  // ===========================================================================
  // App
  // ===========================================================================
  app: {
    getInfo: () => ipcRenderer.invoke('app:getInfo'),
  },

  // ===========================================================================
  // Dialogs
  // ===========================================================================
  dialog: {
    showMessage: (options: Electron.MessageBoxOptions) =>
      ipcRenderer.invoke('dialog:showMessage', options),
    showOpen: (options: Electron.OpenDialogOptions) =>
      ipcRenderer.invoke('dialog:showOpen', options),
    showSave: (options: Electron.SaveDialogOptions) =>
      ipcRenderer.invoke('dialog:showSave', options),
  },

  // ===========================================================================
  // Shell
  // ===========================================================================
  shell: {
    openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
    showItemInFolder: (path: string) =>
      ipcRenderer.invoke('shell:showItemInFolder', path),
  },

  // ===========================================================================
  // Factory
  // ===========================================================================
  factory: {
    get: () => ipcRenderer.invoke('factory:get'),
    create: (input: unknown) => ipcRenderer.invoke('factory:create', input),
    update: (id: string, input: unknown) =>
      ipcRenderer.invoke('factory:update', id, input),
    isSetup: () => ipcRenderer.invoke('factory:isSetup'),
  },

  // ===========================================================================
  // Products
  // ===========================================================================
  products: {
    list: (options?: unknown) => ipcRenderer.invoke('products:list', options),
    get: (id: string) => ipcRenderer.invoke('products:get', id),
    create: (input: unknown) => ipcRenderer.invoke('products:create', input),
    update: (id: string, input: unknown) =>
      ipcRenderer.invoke('products:update', id, input),
    delete: (id: string) => ipcRenderer.invoke('products:delete', id),
    search: (query: string) => ipcRenderer.invoke('products:search', query),
    lowStock: () => ipcRenderer.invoke('products:lowStock'),
  },

  // ===========================================================================
  // Machines
  // ===========================================================================
  machines: {
    list: (options?: unknown) => ipcRenderer.invoke('machines:list', options),
    get: (id: string) => ipcRenderer.invoke('machines:get', id),
    create: (input: unknown) => ipcRenderer.invoke('machines:create', input),
    update: (id: string, input: unknown) =>
      ipcRenderer.invoke('machines:update', id, input),
    delete: (id: string) => ipcRenderer.invoke('machines:delete', id),
    getActive: () => ipcRenderer.invoke('machines:getActive'),
  },

  // ===========================================================================
  // Employees
  // ===========================================================================
  employees: {
    list: (options?: unknown) => ipcRenderer.invoke('employees:list', options),
    get: (id: string) => ipcRenderer.invoke('employees:get', id),
    create: (input: unknown) => ipcRenderer.invoke('employees:create', input),
    update: (id: string, input: unknown) =>
      ipcRenderer.invoke('employees:update', id, input),
    delete: (id: string) => ipcRenderer.invoke('employees:delete', id),
    getActive: () => ipcRenderer.invoke('employees:getActive'),
    getByRole: (role: string) => ipcRenderer.invoke('employees:getByRole', role),
  },

  // ===========================================================================
  // Production
  // ===========================================================================
  production: {
    list: (options?: unknown) => ipcRenderer.invoke('production:list', options),
    get: (id: string) => ipcRenderer.invoke('production:get', id),
    create: (input: unknown) => ipcRenderer.invoke('production:create', input),
    update: (id: string, input: unknown) =>
      ipcRenderer.invoke('production:update', id, input),
    getByDate: (date: string) => ipcRenderer.invoke('production:getByDate', date),
    getByDateRange: (startDate: string, endDate: string) =>
      ipcRenderer.invoke('production:getByDateRange', startDate, endDate),
    getDailySummary: (date: string) =>
      ipcRenderer.invoke('production:getDailySummary', date),
    verify: (id: string, verifiedBy: string) =>
      ipcRenderer.invoke('production:verify', id, verifiedBy),
  },

  // ===========================================================================
  // Orders
  // ===========================================================================
  orders: {
    list: (options?: unknown) => ipcRenderer.invoke('orders:list', options),
    get: (id: string) => ipcRenderer.invoke('orders:get', id),
    create: (input: unknown) => ipcRenderer.invoke('orders:create', input),
    update: (id: string, input: unknown) =>
      ipcRenderer.invoke('orders:update', id, input),
    updateStatus: (id: string, status: string) =>
      ipcRenderer.invoke('orders:updateStatus', id, status),
    delete: (id: string) => ipcRenderer.invoke('orders:delete', id),
    getPending: () => ipcRenderer.invoke('orders:getPending'),
    getByClient: (clientId: string) =>
      ipcRenderer.invoke('orders:getByClient', clientId),
    getOverdue: () => ipcRenderer.invoke('orders:getOverdue'),
  },

  // ===========================================================================
  // Reports
  // ===========================================================================
  reports: {
    dailyProduction: (date: string, options?: unknown) =>
      ipcRenderer.invoke('reports:dailyProduction', date, options),
    monthlySummary: (year: number, month: number, options?: unknown) =>
      ipcRenderer.invoke('reports:monthlySummary', year, month, options),
    orderStatus: (options?: unknown) =>
      ipcRenderer.invoke('reports:orderStatus', options),
    inventory: (options?: unknown) =>
      ipcRenderer.invoke('reports:inventory', options),
    machineUtilization: (
      startDate: string,
      endDate: string,
      options?: unknown
    ) =>
      ipcRenderer.invoke(
        'reports:machineUtilization',
        startDate,
        endDate,
        options
      ),
    exportPdf: (reportData: unknown, filePath: string) =>
      ipcRenderer.invoke('reports:exportPdf', reportData, filePath),
    exportExcel: (reportData: unknown, filePath: string) =>
      ipcRenderer.invoke('reports:exportExcel', reportData, filePath),
    open: (filePath: string) => ipcRenderer.invoke('reports:open', filePath),
  },

  // ===========================================================================
  // Sync
  // ===========================================================================
  sync: {
    getStatus: () => ipcRenderer.invoke('sync:getStatus'),
    trigger: () => ipcRenderer.invoke('sync:trigger'),
    configure: (config: unknown) => ipcRenderer.invoke('sync:configure', config),
    getPendingCount: () => ipcRenderer.invoke('sync:getPendingCount'),
    createBackup: () => ipcRenderer.invoke('sync:createBackup'),
    listBackups: () => ipcRenderer.invoke('sync:listBackups'),
    restoreBackup: (backupPath: string) =>
      ipcRenderer.invoke('sync:restoreBackup', backupPath),
    checkConnection: (serverUrl: string) =>
      ipcRenderer.invoke('sync:checkConnection', serverUrl),
  },

  // ===========================================================================
  // Event Listeners
  // ===========================================================================
  on: {
    migrationProgress: (
      callback: (data: {
        current: number;
        total: number;
        name: string;
      }) => void
    ) => {
      const subscription = (_event: Electron.IpcRendererEvent, data: unknown) =>
        callback(data as { current: number; total: number; name: string });
      ipcRenderer.on('migration-progress', subscription);
      return () => {
        ipcRenderer.removeListener('migration-progress', subscription);
      };
    },
    syncStatusChanged: (callback: (status: unknown) => void) => {
      const subscription = (_event: Electron.IpcRendererEvent, data: unknown) =>
        callback(data);
      ipcRenderer.on('sync-status-changed', subscription);
      return () => {
        ipcRenderer.removeListener('sync-status-changed', subscription);
      };
    },
  },
};

// ============================================================================
// Expose API to Renderer
// ============================================================================

contextBridge.exposeInMainWorld('api', api);

// ============================================================================
// Type Declaration for Renderer
// ============================================================================

export type ElectronAPI = typeof api;
