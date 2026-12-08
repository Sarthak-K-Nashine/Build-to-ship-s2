import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { RiskBadge, type Risk } from '../components/RiskBadge';

interface Pending {
  id: string;
  run_id: string;
  idx: number;
  tool: string;
  args_json: Record<string, unknown>;
  args_hash: string;
  risk: Risk;
  risk_reasons: string[];
  tainted: boolean;
  goal: string;
  requested_by: string;
}

export function Approvals() {
  const q = useQuery({
    queryKey: ['approvals'],
    queryFn: () => api<{ pending: Pending[] }>('/approvals'),
    refetchInterval: 3000,
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Approvals</h1>
        <p className="text-fog">The crew is paused on these steps. Each approval is bound to the exact arguments shown.</p>
      </header>

      {q.isLoading && <div className="panel p-6 text-fog">Checking the inbox…</div>}
      {q.error && <div className="panel border-pirate/40 p-6 text-pirate">{(q.error as Error).message}</div>}
      {q.data?.pending.length === 0 && (
        <div className="panel p-10 text-center">
          <div className="mb-2 text-3xl">🌊</div>
          <div className="font-semibold">Calm seas</div>
          <div className="text-sm text-fog">Nothing is waiting on you.</div>
        </div>
      )}

      <ul className="space-y-3">
        {q.data?.pending.map((p) => (
          <li key={p.id} className={`panel p-5 ${p.risk === 'high' ? 'border-pirate/40' : ''}`}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <code className="font-mono text-sm text-brass">{p.tool}</code>
              <RiskBadge risk={p.risk} tainted={p.tainted} />
            </div>
            <p className="text-sm text-fog">
              “{p.goal}”, requested by {p.requested_by}
            </p>
            <ul className="mt-2 list-inside list-disc text-sm text-fog">
              {p.risk_reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-abyss p-3 font-mono text-xs">{JSON.stringify(p.args_json, null, 2)}</pre>
            <div className="mt-1 font-mono text-[10px] text-fog/70">args sha256 {p.args_hash?.slice(0, 16)}…</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
