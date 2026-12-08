import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { atLeast, useAuth } from '../lib/auth';

interface Entry {
  seq: number;
  runId: string | null;
  actor: string;
  eventType: string;
  payload: unknown;
  at: string;
  prevHash: string;
  hash: string;
}

type Verify = { ok: true; checked: number; head: string } | { ok: false; checked: number; brokenAtSeq: number; reason: string };

export function Log() {
  const { user } = useAuth();
  const entries = useQuery({ queryKey: ['audit'], queryFn: () => api<{ entries: Entry[] }>('/audit?limit=200') });
  const verify = useMutation({ mutationFn: () => api<Verify>('/audit/verify', { method: 'POST' }) });
  const broken = verify.data && !verify.data.ok ? verify.data.brokenAtSeq : null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Captain's Log</h1>
          <p className="text-fog">Every plan, approval and action, chained by SHA-256. Change one row and the chain breaks.</p>
        </div>
        {atLeast(user, 'captain') && (
          <button className="btn-ghost" onClick={() => verify.mutate()} disabled={verify.isPending}>
            {verify.isPending ? 'Verifying…' : '🔗 Verify chain'}
          </button>
        )}
      </header>

      {verify.data &&
        (verify.data.ok ? (
          <div className="panel border-safe/40 bg-safe/5 p-4 text-safe">
            ✓ Chain intact: {verify.data.checked} entries verified. Head <code className="font-mono text-xs">{verify.data.head.slice(0, 16)}…</code>
          </div>
        ) : (
          <div className="panel border-pirate/50 bg-pirate/5 p-4 text-pirate">
            ✗ Tampering detected at entry #{verify.data.brokenAtSeq}: {verify.data.reason}
          </div>
        ))}
      {verify.error && <div className="panel p-4 text-pirate">{(verify.error as Error).message}</div>}

      <div className="panel overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-rope bg-deck/60 text-xs uppercase tracking-wider text-fog">
            <tr>
              <th className="px-4 py-3">#</th>
              <th className="px-4 py-3">When</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Event</th>
              <th className="px-4 py-3">Hash</th>
            </tr>
          </thead>
          <tbody>
            {entries.isLoading && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-fog">
                  Reading the log…
                </td>
              </tr>
            )}
            {entries.data?.entries.map((e) => (
              <tr key={e.seq} className={`border-b border-rope/60 ${broken === e.seq ? 'bg-pirate/10' : ''}`}>
                <td className="px-4 py-2.5 font-mono text-xs text-fog">{e.seq}</td>
                <td className="px-4 py-2.5 whitespace-nowrap text-fog">{new Date(e.at).toLocaleString()}</td>
                <td className="px-4 py-2.5">{e.actor}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-sonar">{e.eventType}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-fog" title={e.hash}>
                  {e.hash.slice(0, 12)}…
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
