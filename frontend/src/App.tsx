import React, { useEffect, useRef } from 'react';
import { useApp } from './state/AppContext';
import { AppLockOverlay } from './components/layout/AppLockOverlay';
import { HeaderBar } from './components/layout/HeaderBar';
import { Sidebar } from './components/layout/Sidebar';
import { RightDrawer } from './components/layout/RightDrawer';
import { ToastBar } from './components/layout/ToastBar';
import { ModalsRoot } from './components/modals/ModalsRoot';
import { DashboardPage } from './pages/DashboardPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { KompasPage } from './pages/KompasPage';
import { JournalPage } from './pages/JournalPage';
import { SchedulePage } from './pages/SchedulePage';
import { ComicsPage } from './pages/ComicsPage';
import { CareerPage } from './pages/CareerPage';
import { HealthPage } from './pages/HealthPage';
import { PrayersPage } from './pages/PrayersPage';
import { WishlistPage } from './pages/WishlistPage';
import { TasksPage } from './pages/TasksPage';

export const App: React.FC = () => {
  const { isLocked, currentView } = useApp();
  const workspaceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = workspaceRef.current as (HTMLDivElement & { inert: boolean }) | null;
    if (el) {
      el.inert = isLocked;
    }
  }, [isLocked]);

  return (
    <>
      <AppLockOverlay />
      <div
        ref={workspaceRef}
        id="workspace-blur"
        className={isLocked ? 'blurred' : ''}
      >
        <div id="app">
          <HeaderBar />
          <Sidebar />
          <main id="main-col">
            {currentView === 'dashboard' && <DashboardPage />}
            {currentView === 'analytics' && <AnalyticsPage />}
            {currentView === 'compass' && <KompasPage />}
            {currentView === 'journal' && <JournalPage />}
            {currentView === 'schedule' && <SchedulePage />}
            {currentView === 'comics' && <ComicsPage />}
            {currentView === 'career' && <CareerPage />}
            {currentView === 'health' && <HealthPage />}
            {currentView === 'prayers' && <PrayersPage />}
            {currentView === 'wishlist' && <WishlistPage />}
            {currentView === 'bank' && <TasksPage />}
          </main>
          <RightDrawer />
          <ModalsRoot />
        </div>
      </div>
      <ToastBar />
    </>
  );
};

export default App;
