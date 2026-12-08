import { NavLink, Outlet } from 'react-router';
import { atLeast, useAuth } from '../lib/auth';

const NAV = [
  { to: '/', label: 'Bridge', hint: 'Give orders, watch the crew', min: 'crew' as const },
  { to: '/approvals', label: 'Approvals', hint: 'Steps waiting on you', min: 'captain' as const },
  { to: '/raid', label: 'Pirate Raid', hint: 'Live injection red-team', min: 'crew' as const },
  { to: '/log', label: "Captain's Log", hint: 'Tamper-evident audit', min: 'crew' as const },
];

export function Shell() {
  const { user, logout } = useAuth();
  return (
    <div className="flex min-h-full">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-rope bg-hull/60 p-5 md:flex">
        <div className="mb-8 flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-lg bg-brass/15 text-lg ring-1 ring-brass/40">⚓</span>
          <div>
            <div className="font-bold tracking-tight">SafeShip</div>
            <div className="text-xs text-fog">Human-in-the-loop crew</div>
          </div>
        </div>
        <nav className="flex flex-col gap-1">
          {NAV.filter((n) => atLeast(user, n.min)).map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 transition ${isActive ? 'bg-deck ring-1 ring-rope' : 'hover:bg-deck/60'}`
              }
            >
              <div className="text-sm font-medium">{n.label}</div>
              <div className="text-xs text-fog">{n.hint}</div>
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto rounded-lg border border-rope p-3">
          <div className="text-sm font-medium">{user?.name}</div>
          <div className="mb-2 text-xs capitalize text-brass">{user?.role}</div>
          <button className="text-xs text-fog hover:text-foam" onClick={logout}>
            Sign out
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-6 md:p-10">
        <Outlet />
      </main>
    </div>
  );
}
