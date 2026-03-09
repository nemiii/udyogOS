/**
 * Header Component
 */

import React from 'react';
import { useAppStore } from '../../store';
import styles from './Layout.module.css';

// Page titles mapping
const pageTitles: Record<string, string> = {
  dashboard: 'Dashboard',
  production: 'Production',
  orders: 'Orders',
  inventory: 'Inventory',
  products: 'Products',
  machines: 'Machines',
  employees: 'Employees',
  clients: 'Clients',
  reports: 'Reports',
  settings: 'Settings',
};

export function Header() {
  const {
    sidebarOpen,
    setSidebarOpen,
    currentPage,
    pendingSyncCount,
    factory,
  } = useAppStore();

  const handleSync = async () => {
    try {
      await window.api.sync.trigger();
    } catch (error) {
      console.error('Sync failed:', error);
    }
  };

  const getInitials = (name: string): string => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <header className={styles.header}>
      <div className={styles.headerLeft}>
        {/* Sidebar Toggle */}
        <button
          className={styles.toggleBtn}
          onClick={() => setSidebarOpen(!sidebarOpen)}
          title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          {sidebarOpen ? '◀' : '▶'}
        </button>

        {/* Page Title */}
        <h1 className={styles.pageTitle}>
          {pageTitles[currentPage] || 'Dashboard'}
        </h1>
      </div>

      <div className={styles.headerRight}>
        {/* Sync Status */}
        <div
          className={`${styles.syncStatus} ${
            pendingSyncCount > 0 ? styles.pending : ''
          }`}
          onClick={handleSync}
          role="button"
          tabIndex={0}
          title={
            pendingSyncCount > 0
              ? `${pendingSyncCount} changes pending sync`
              : 'All changes synced'
          }
        >
          <span
            className={`${styles.syncDot} ${
              pendingSyncCount > 0 ? styles.pending : ''
            }`}
          />
          {pendingSyncCount > 0 ? `${pendingSyncCount} pending` : 'Synced'}
        </div>

        {/* User Menu */}
        <div className={styles.userMenu}>
          <div className={styles.userAvatar}>
            {factory?.name ? getInitials(factory.name) : 'U'}
          </div>
        </div>
      </div>
    </header>
  );
}
