/**
 * Dashboard Page
 */

import React, { useEffect, useState } from 'react';
import { useAppStore } from '../../store';
import styles from './Dashboard.module.css';

interface DashboardStats {
  todayProduction: number;
  pendingOrders: number;
  lowStockItems: number;
  activeMachines: number;
}

export function Dashboard() {
  const { factory } = useAppStore();
  const [stats, setStats] = useState<DashboardStats>({
    todayProduction: 0,
    pendingOrders: 0,
    lowStockItems: 0,
    activeMachines: 0,
  });
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    try {
      // Load dashboard statistics
      const [pendingOrders, lowStockProducts, activeMachines] =
        await Promise.all([
          window.api.orders.getPending(),
          window.api.products.lowStock(),
          window.api.machines.getActive(),
        ]);

      // Get today's production summary
      const today = new Date().toISOString().split('T')[0];
      const todaySummary = await window.api.production.getDailySummary(today);

      setStats({
        todayProduction: todaySummary?.totalProduced || 0,
        pendingOrders: pendingOrders?.length || 0,
        lowStockItems: lowStockProducts?.length || 0,
        activeMachines: activeMachines?.length || 0,
      });
    } catch (error) {
      console.error('Failed to load dashboard data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const statCards = [
    {
      label: "Today's Production",
      value: stats.todayProduction,
      icon: '🏭',
      color: '#667eea',
    },
    {
      label: 'Pending Orders',
      value: stats.pendingOrders,
      icon: '📦',
      color: '#ed8936',
    },
    {
      label: 'Low Stock Items',
      value: stats.lowStockItems,
      icon: '⚠️',
      color: '#f56565',
    },
    {
      label: 'Active Machines',
      value: stats.activeMachines,
      icon: '⚙️',
      color: '#48bb78',
    },
  ];

  return (
    <div className={styles.dashboard}>
      {/* Welcome Section */}
      <div className={styles.welcome}>
        <h2>Welcome back!</h2>
        <p className={styles.factoryName}>{factory?.name || 'Your Factory'}</p>
      </div>

      {/* Stats Grid */}
      <div className={styles.statsGrid}>
        {statCards.map((stat, index) => (
          <div key={index} className={styles.statCard}>
            <div className={styles.statIcon} style={{ backgroundColor: stat.color }}>
              {stat.icon}
            </div>
            <div className={styles.statContent}>
              <span className={styles.statValue}>
                {isLoading ? '...' : stat.value}
              </span>
              <span className={styles.statLabel}>{stat.label}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Quick Actions */}
      <div className={styles.section}>
        <h3 className={styles.sectionTitle}>Quick Actions</h3>
        <div className={styles.actionsGrid}>
          <button className={styles.actionBtn}>
            <span>➕</span>
            Record Production
          </button>
          <button className={styles.actionBtn}>
            <span>📝</span>
            New Order
          </button>
          <button className={styles.actionBtn}>
            <span>📊</span>
            Daily Report
          </button>
          <button className={styles.actionBtn}>
            <span>📦</span>
            Stock Entry
          </button>
        </div>
      </div>

      {/* Recent Activity */}
      <div className={styles.section}>
        <h3 className={styles.sectionTitle}>Recent Activity</h3>
        <div className={styles.activityList}>
          <div className={styles.activityItem}>
            <span className={styles.activityIcon}>🏭</span>
            <div className={styles.activityContent}>
              <span>Production recorded for today</span>
              <span className={styles.activityTime}>Just now</span>
            </div>
          </div>
          <div className={styles.activityItem}>
            <span className={styles.activityIcon}>📦</span>
            <div className={styles.activityContent}>
              <span>New order received</span>
              <span className={styles.activityTime}>2 hours ago</span>
            </div>
          </div>
          <div className={styles.activityItem}>
            <span className={styles.activityIcon}>✅</span>
            <div className={styles.activityContent}>
              <span>Order #1234 completed</span>
              <span className={styles.activityTime}>Yesterday</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
