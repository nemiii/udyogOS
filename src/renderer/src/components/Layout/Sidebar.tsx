/**
 * Sidebar Navigation Component
 */

import React from 'react';
import { useAppStore } from '../../store';
import styles from './Layout.module.css';

// Navigation items configuration
const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: '📊' },
  { id: 'production', label: 'Production', icon: '🏭' },
  { id: 'orders', label: 'Orders', icon: '📦' },
  { id: 'inventory', label: 'Inventory', icon: '📋' },
  { id: 'products', label: 'Products', icon: '🏷️' },
  { id: 'machines', label: 'Machines', icon: '⚙️' },
  { id: 'employees', label: 'Employees', icon: '👥' },
  { id: 'clients', label: 'Clients', icon: '🤝' },
  { id: 'reports', label: 'Reports', icon: '📈' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
];

export function Sidebar() {
  const { sidebarOpen, currentPage, setCurrentPage, factory } = useAppStore();

  return (
    <aside className={`${styles.sidebar} ${sidebarOpen ? '' : styles.collapsed}`}>
      {/* Header with Logo */}
      <div className={styles.sidebarHeader}>
        <div className={styles.logo}>U</div>
        <span className={styles.brandName}>
          {factory?.name || 'udyogOS'}
        </span>
      </div>

      {/* Navigation */}
      <nav className={styles.nav}>
        {navItems.map((item) => (
          <div
            key={item.id}
            className={`${styles.navItem} ${
              currentPage === item.id ? styles.active : ''
            }`}
            onClick={() => setCurrentPage(item.id)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                setCurrentPage(item.id);
              }
            }}
          >
            <span className={styles.navIcon}>{item.icon}</span>
            <span className={styles.navLabel}>{item.label}</span>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className={styles.sidebarFooter}>
        <div className={styles.navItem}>
          <span className={styles.navIcon}>❓</span>
          <span className={styles.navLabel}>Help</span>
        </div>
      </div>
    </aside>
  );
}
