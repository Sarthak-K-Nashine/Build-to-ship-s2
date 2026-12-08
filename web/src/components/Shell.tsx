import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { atLeast, useAuth } from '../lib/auth';

const NAV = [
  { to: '/', label: 'Bridge', hint: 'Give orders, watch the crew', min: 'crew' as const },
  { to: '/approvals', label: 'Approvals', hint: 'Steps waiting on you', min: 'captain' as const },
  { to: '/raid', label: 'Pirate Raid', hint: 'Live injection red-team', min: 'crew' as const },
  { to: '/log', label: "Captain's Log", hint: 'Tamper-evident audit', min: 'crew' as const },
];

function NavList({ pendingCount, onNavigate }: { pendingCount: number; onNavigate?: () => void }) {
  const { user } = useAuth();
  return (
    <nav className="flex flex-col gap-1" aria-label="Main navigation">
      {NAV.filter((n) => atLeast(user, n.min)).map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center justify-between gap-2 rounded-lg px-3 py-2 transition ${isActive ? 'bg-deck ring-1 ring-rope' : 'hover:bg-deck/60'}`
          }
        >
          <div>
            <div className="text-sm font-medium">{n.label}</div>
            <div className="text-xs text-fog">{n.hint}</div>
          </div>
          {n.to === '/approvals' && pendingCount > 0 && (
            <span
              className="rounded-full bg-brass/20 px-2 py-0.5 font-mono text-xs font-semibold text-brass ring-1 ring-brass/40"
              aria-label={`${pendingCount} pending approvals`}
            >
              {pendingCount}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

export function Shell() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const canApprove = atLeast(user, 'captain');

  const approvals = useQuery({
    queryKey: ['approvals'],
    queryFn: () => api<{ pending: unknown[] }>('/approvals'),
    enabled: canApprove,
    refetchInterval: 5000,
  });
  const pendingCount = canApprove ? approvals.data?.pending.length ?? 0 : 0;

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  return (
    <div className="flex min-h-full flex-col md:flex-row">
      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-rope bg-hull/95 px-4 py-3 backdrop-blur md:hidden">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-brass/15 text-base ring-1 ring-brass/40">⚓</span>
          <span className="font-bold tracking-tight">SafeShip</span>
        </Link>
        <div className="flex items-center gap-2">
          {pendingCount > 0 && (
            <Link
              to="/approvals"
              className="rounded-full bg-brass/20 px-2.5 py-1 font-mono text-xs font-semibold text-brass ring-1 ring-brass/40"
              aria-label={`${pendingCount} pending approvals`}
            >
              {pendingCount} waiting
            </Link>
          )}
          <button
            type="button"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-rope bg-deck/70 text-foam hover:border-brass/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setDrawerOpen((v) => !v)}
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              {drawerOpen ? (
                <>
                  <path d="M6 6l12 12" />
                  <path d="M18 6L6 18" />
                </>
              ) : (
                <>
                  <path d="M4 7h16" />
                  <path d="M4 12h16" />
                  <path d="M4 17h16" />
                </>
              )}
            </svg>
          </button>
        </div>
      </header>

      {/* Mobile slide-over drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <button
            type="button"
            className="fixed inset-0 bg-abyss/80 backdrop-blur-xs"
            aria-label="Close navigation backdrop"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            id="mobile-nav-drawer"
            className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-rope bg-hull p-5 shadow-2xl"
          >
            <div className="mb-6 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-lg bg-brass/15 text-lg ring-1 ring-brass/40">⚓</span>
                <div>
                  <div className="font-bold tracking-tight">SafeShip</div>
                  <div className="text-xs text-fog">Human-in-the-loop crew</div>
                </div>
              </div>
              <button
                type="button"
                className="rounded-lg p-1.5 text-fog hover:bg-deck hover:text-foam"
                aria-label="Close navigation menu"
                onClick={() => setDrawerOpen(false)}
              >
                ✕
              </button>
            </div>
            <NavList pendingCount={pendingCount} onNavigate={() => setDrawerOpen(false)} />
            <div className="mt-auto rounded-lg border border-rope p-3">
              <div className="text-sm font-medium">{user?.name}</div>
              <div className="mb-2 text-xs capitalize text-brass">{user?.role}</div>
              <button className="text-xs text-fog hover:text-foam" onClick={logout}>
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-rope bg-hull/60 p-5 md:flex">
        <div className="mb-8 flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-lg bg-brass/15 text-lg ring-1 ring-brass/40">⚓</span>
          <div>
            <div className="font-bold tracking-tight">SafeShip</div>
            <div className="text-xs text-fog">Human-in-the-loop crew</div>
          </div>
        </div>
        <NavList pendingCount={pendingCount} />
        <div className="mt-auto rounded-lg border border-rope p-3">
          <div className="text-sm font-medium">{user?.name}</div>
          <div className="mb-2 text-xs capitalize text-brass">{user?.role}</div>
          <button className="text-xs text-fog hover:text-foam" onClick={logout}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 p-4 sm:p-6 md:p-10">
        <Outlet />
      </main>
    </div>
  );
}
