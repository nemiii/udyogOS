/**
 * Global Application Store (Zustand)
 */

import { create } from 'zustand';
import type { Factory, AppInfo, SyncStatus } from '@shared/types';

// ============================================================================
// Types
// ============================================================================

interface AppState {
  // Initialization state
  isInitialized: boolean;
  isFactorySetup: boolean;
  factory: Factory | null;
  appInfo: AppInfo | null;

  // UI state
  sidebarOpen: boolean;
  currentPage: string;
  isLoading: boolean;
  error: string | null;

  // Sync state
  syncStatus: SyncStatus | null;
  pendingSyncCount: number;

  // Actions
  initialize: () => Promise<void>;
  setFactory: (factory: Factory) => void;
  setSidebarOpen: (open: boolean) => void;
  setCurrentPage: (page: string) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  updateSyncStatus: () => Promise<void>;
  clearError: () => void;
}

// ============================================================================
// Store
// ============================================================================

export const useAppStore = create<AppState>((set, get) => ({
  // Initial state
  isInitialized: false,
  isFactorySetup: false,
  factory: null,
  appInfo: null,
  sidebarOpen: true,
  currentPage: 'dashboard',
  isLoading: false,
  error: null,
  syncStatus: null,
  pendingSyncCount: 0,

  // Initialize app
  initialize: async () => {
    try {
      // Check if running in Electron with preload
      if (!window.api) {
        throw new Error('Not running in Electron environment. Please start the app using electron.');
      }

      // Get app info
      const appInfo = await window.api.app.getInfo();

      // Check if factory is setup
      const isSetup = await window.api.factory.isSetup();

      let factory: Factory | null = null;
      if (isSetup) {
        factory = await window.api.factory.get();
      }

      // Get sync status
      const syncStatus = await window.api.sync.getStatus();
      const pendingSyncCount = await window.api.sync.getPendingCount();

      set({
        isInitialized: true,
        isFactorySetup: isSetup,
        factory,
        appInfo,
        syncStatus,
        pendingSyncCount,
      });
    } catch (error) {
      console.error('Failed to initialize:', error);
      set({
        isInitialized: true,
        error: 'Failed to initialize application',
      });
    }
  },

  // Set factory (after setup)
  setFactory: (factory: Factory) => {
    set({ factory, isFactorySetup: true });
  },

  // UI actions
  setSidebarOpen: (open: boolean) => {
    set({ sidebarOpen: open });
  },

  setCurrentPage: (page: string) => {
    set({ currentPage: page });
  },

  setLoading: (loading: boolean) => {
    set({ isLoading: loading });
  },

  setError: (error: string | null) => {
    set({ error });
  },

  clearError: () => {
    set({ error: null });
  },

  // Sync actions
  updateSyncStatus: async () => {
    try {
      const syncStatus = await window.api.sync.getStatus();
      const pendingSyncCount = await window.api.sync.getPendingCount();
      set({ syncStatus, pendingSyncCount });
    } catch (error) {
      console.error('Failed to update sync status:', error);
    }
  },
}));

// ============================================================================
// Typed API Declaration
// ============================================================================

import type { ElectronAPI } from '../../../main/preload';

declare global {
  interface Window {
    api: ElectronAPI;
  }
}
