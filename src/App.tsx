import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell } from './components/AppShell';
import { OverviewPage } from './pages/OverviewPage';
import { HostsPage } from './pages/HostsPage';
import { TrafficExplorerPage } from './pages/TrafficExplorerPage';
import { DataSourcesPage } from './pages/DataSourcesPage';

const ProtocolsPage = lazy(() => import('./pages/ProtocolsPage'));
const CommunicationMapPage = lazy(() => import('./pages/CommunicationMapPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));

function RouteFallback() {
  return (
    <main className="p-page-margin">
      <div className="border border-light-border dark:border-dark-border rounded-md bg-light-surface dark:bg-dark-surface p-gutter-lg font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
        Loading view...
      </div>
    </main>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<OverviewPage />} />
          <Route path="hosts" element={<HostsPage />} />
          <Route
            path="protocols"
            element={
              <Suspense fallback={<RouteFallback />}>
                <ProtocolsPage />
              </Suspense>
            }
          />
          <Route path="explorer" element={<TrafficExplorerPage />} />
          <Route
            path="map"
            element={
              <Suspense fallback={<RouteFallback />}>
                <CommunicationMapPage />
              </Suspense>
            }
          />
          <Route path="sources" element={<DataSourcesPage />} />
          <Route
            path="reports"
            element={
              <Suspense fallback={<RouteFallback />}>
                <ReportsPage />
              </Suspense>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
