/**
 * Main Application Layout
 */

import React from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { useAppStore } from '../../store';
import styles from './Layout.module.css';

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const { sidebarOpen } = useAppStore();

  return (
    <div className={styles.layout}>
      <Sidebar />
      <div
        className={`${styles.mainArea} ${sidebarOpen ? '' : styles.expanded}`}
      >
        <Header />
        <main className={styles.content}>{children}</main>
      </div>
    </div>
  );
}

export { Sidebar } from './Sidebar';
export { Header } from './Header';
