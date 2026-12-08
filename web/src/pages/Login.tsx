import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router';
import { useAuth } from '../lib/auth';

const DEMO_ACCOUNTS = [
  { email: 'captain@safeship.dev', label: 'Captain', blurb: 'Approves risky steps' },
  { email: 'crew@safeship.dev', label: 'Crew', blurb: 'Gives orders, cannot approve' },
  { email: 'admiral@safeship.dev', label: 'Admiral', blurb: 'Full audit access' },
];

export function Login() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="w-full max-w-md">
        <Link to="/welcome" className="mb-5 inline-flex items-center gap-1.5 text-sm text-fog transition hover:text-foam">
          ← Back
        </Link>
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-brass/15 text-3xl ring-1 ring-brass/40">⚓</div>
          <h1 className="text-3xl font-bold tracking-tight">SafeShip</h1>
          <p className="mt-2 text-fog">The AI crew that ships to production, but never without the Captain.</p>
        </div>

        <form onSubmit={submit} className="panel space-y-4 p-6">
          <label className="block space-y-1.5">
            <span className="text-sm text-fog">Email</span>
            <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm text-fog">Password</span>
            <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <p className="rounded-lg bg-pirate/10 px-3 py-2 text-sm text-pirate">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>
            {busy ? 'Boarding…' : 'Come aboard'}
          </button>
        </form>

        <div className="mt-6">
          <p className="mb-2 text-center text-xs uppercase tracking-wider text-fog">Demo accounts</p>
          <div className="grid grid-cols-3 gap-2">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                className="panel p-3 text-left transition hover:border-brass/50"
                onClick={() => setEmail(a.email)}
              >
                <div className="text-sm font-semibold">{a.label}</div>
                <div className="text-xs text-fog">{a.blurb}</div>
              </button>
            ))}
          </div>
          <p className="mt-2 text-center text-xs text-fog">Fills the email. The demo password is in the README.</p>
        </div>
      </div>
    </div>
  );
}
