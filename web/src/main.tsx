import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, atLeast, useAuth, type Role } from './lib/auth';
import { Shell } from './components/Shell';
import { Login } from './pages/Login';
import { Landing } from './pages/Landing';
import { Bridge } from './pages/Bridge';
import { Approvals } from './pages/Approvals';
import { Log } from './pages/Log';
import { Raid } from './pages/Raid';
import { RunView } from './pages/RunView';
import './styles.css';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

function Guard({ min = 'crew', children }: { min?: Role; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="grid min-h-full place-items-center text-fog">Raising the anchor…</div>;
  if (!user) return <Navigate to="/welcome" replace />;
  if (!atLeast(user, min)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/welcome" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route
              element={
                <Guard>
                  <Shell />
                </Guard>
              }
            >
              <Route index element={<Bridge />} />
              <Route path="approvals" element={<Guard min="captain"><Approvals /></Guard>} />
              <Route path="log" element={<Log />} />
              <Route path="raid" element={<Raid />} />
              <Route path="runs/:id" element={<RunView />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
