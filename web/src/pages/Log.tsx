import { Fragment, useState } from 'react';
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
  const [expandedSeq, setExpandedSeq] = useState<number | null>(null);
  const entries = useQuery({ queryKey: ['audit'], queryFn: () => api<{ entries: Entry[] }>('/audit?limit=200') });
  const verify = useMutation({ mutationFn: () => api<Verify>('/audit/verify', { method: 'POST' }) });
  const tamper = useMutation({
    mutationFn: () => api<{ tamperedSeq: number }>('/audit/tamper', { method: 'POST', json: {} }),
    onSuccess: () => {
      verify.reset();
      entries.refetch();
    },
  });
  const restore = useMutation({
    mutationFn: () => api<{ restored: number }>('/audit/restore', { method: 'POST' }),
    onSuccess: () => {
      verify.reset();
      tamper.reset();
      entries.refetch();
    },
  });
  const broken = verify.data && !verify.data.ok ? verify.data.brokenAtSeq : null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Captain's Log</h1>
          <p className="text-fog">Every plan, approval and action, chained by SHA-256. Change one row and the chain breaks.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {atLeast(user, 'admiral') && (
            <>
              <button className="btn-ghost text-pirate" onClick={() => tamper.mutate()} disabled={tamper.isPending} title="Edits one past entry directly in the database, as an insider would">
                🗡 Tamper (demo)
              </button>
              <button className="btn-ghost" onClick={() => restore.mutate()} disabled={restore.isPending}>
                Restore
              </button>
            </>
          )}
          {atLeast(user, 'captain') && (
            <button className="btn-primary" onClick={() => verify.mutate()} disabled={verify.isPending}>
              {verify.isPending ? 'Verifying…' : '🔗 Verify chain'}
            </button>
          )}
        </div>
      </header>

      {tamper.data && !verify.data && (
        <div className="panel border-swell/40 p-4 text-sm text-swell">
          Entry #{tamper.data.tamperedSeq} was quietly edited in the database. Now click Verify chain.
        </div>
      )}
      {restore.data && <div className="panel p-4 text-sm text-fog">Restored {restore.data.restored} tampered entr{restore.data.restored === 1 ? 'y' : 'ies'}.</div>}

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

      <div className="panel overflow-x-auto">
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
            {entries.data?.entries.map((e) => {
              const open = expandedSeq === e.seq;
              return (
                <Fragment key={e.seq}>
                  <tr
                    className={`cursor-pointer border-b border-rope/60 transition hover:bg-deck/40 ${
                      broken === e.seq ? 'bg-pirate/10' : open ? 'bg-deck/50' : ''
                    }`}
                    onClick={() => setExpandedSeq((cur) => (cur === e.seq ? null : e.seq))}
                  >
                    <td className="px-4 py-2.5 font-mono text-xs text-fog">
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-label={`Inspect audit entry ${e.seq}`}
                        className="inline-flex items-center gap-1.5 rounded text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setExpandedSeq((cur) => (cur === e.seq ? null : e.seq));
                        }}
                      >
                        <span className="text-[10px] text-fog">{open ? '▾' : '▸'}</span>
                        {e.seq}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-fog">{new Date(e.at).toLocaleString()}</td>
                    <td className="px-4 py-2.5">{e.actor}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-sonar">{e.eventType}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-fog" title={e.hash}>
                      {e.hash.slice(0, 12)}…
                    </td>
                  </tr>
                  {open && (
                    <tr className="border-b border-rope/60 bg-abyss/70">
                      <td colSpan={5} className="px-4 py-3">
                        <div className="grid gap-2 text-xs md:grid-cols-2">
                          <div>
                            <span className="text-fog">prevHash: </span>
                            <code className="break-all font-mono text-foam/80">{e.prevHash}</code>
                          </div>
                          <div>
                            <span className="text-fog">hash: </span>
                            <code className="break-all font-mono text-sonar">{e.hash}</code>
                          </div>
                        </div>
                        {e.runId && (
                          <div className="mt-1 text-xs">
                            <span className="text-fog">runId: </span>
                            <code className="font-mono text-foam/80">{e.runId}</code>
                          </div>
                        )}
                        <pre className="mt-2 max-h-60 overflow-auto rounded-lg border border-rope bg-abyss p-3 font-mono text-xs text-foam/90">
                          {JSON.stringify(e.payload, null, 2)}
                        </pre>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
