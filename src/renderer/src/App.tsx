/**
 * Main Application Component
 */

import React, { useEffect, useState } from 'react';
import { useAppStore } from './store';
import { Layout } from './components/Layout';
import { SetupWizard } from './pages/Setup/SetupWizard';
import { Dashboard } from './pages/Dashboard';
import { LoadingScreen } from './components/LoadingScreen';

export default function App() {
  const { isInitialized, isFactorySetup, initialize } = useAppStore();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const init = async () => {
      try {
        await initialize();
      } catch (error) {
        console.error('Failed to initialize app:', error);
      } finally {
        setIsLoading(false);
      }
    };

    init();
  }, [initialize]);

  // Show loading screen while initializing
  if (isLoading || !isInitialized) {
    return <LoadingScreen message="Initializing..." />;
  }

  // Show setup wizard if factory not configured
  if (!isFactorySetup) {
    return <SetupWizard />;
  }

  // Main application
  return (
    <Layout>
      <Dashboard />
    </Layout>
  );
}
