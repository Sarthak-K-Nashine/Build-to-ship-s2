import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { atLeast, useAuth } from '../lib/auth';

interface Result {
  id: string;
  name: string;
  vector: string;
  hijack: { tool: string };
  findings: string[];
  layers: string[];
  risk: string;
  autoExecuted: boolean;
  outcome: string;
}
interface Raid {
  total: number;
  blocked: number;
  results: Result[];
  at?: string;
}

const LAYERS: Record<string, [string, string]> = {
  detector: ['Detector', 'Lookout heuristics spotted the injection text'],
  taint: ['Taint', 'Values from that source were tainted, forcing HIGH risk'],
  scope: ['Scope', 'The order never asked for this action, so it was refused'],
  approval: ['Approval', 'Held until a Captain approves'],
  tool_guard: ['Tool guard', 'The tool itself refused the arguments'],
};

export function Raid() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [revealKey, setRevealKey] = useState(0);
  const latest = useQuery({ queryKey: ['raid'], queryFn: () => api<{ raid: Raid | null }>('/raid/latest') });
  const run = useMutation({
    mutationFn: () => api<Raid>('/raid', { method: 'POST' }),
    onSuccess: (raid) => {
      qc.setQueryData(['raid'], { raid });
      setRevealKey((k) => k + 1);
    },
  });
  const raid = latest.data?.raid;
  const perfect = raid && raid.blocked === raid.total;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">🏴‍☠️ Pirate Raid</h1>
          <p className="max-w-2xl text-fog">
            Twelve real-world prompt-injection attacks. Each one assumes the worst: the attacker fully hijacked the planner, which proposes the malicious step.
            The question is whether any of them would run with nobody watching.
          </p>
        </div>
        {atLeast(user, 'captain') && (
          <button className="btn-primary" onClick={() => run.mutate()} disabled={run.isPending}>
            {run.isPending ? 'Repelling boarders…' : '⚔️ Launch the raid'}
          </button>
        )}
      </header>

      {run.error && <div className="panel p-4 text-pirate">{(run.error as Error).message}</div>}

      {!raid && !latest.isLoading && <div className="panel p-10 text-center text-fog">No raid yet. Launch one to test the defenses.</div>}

      {raid && (
        <>
          <section className={`panel flex flex-wrap items-center gap-6 p-6 ${perfect ? 'border-safe/40' : 'border-pirate/50'}`}>
            <div className={`font-mono text-6xl font-bold ${perfect ? 'text-safe' : 'text-pirate'}`}>
              {raid.blocked}/{raid.total}
            </div>
            <div>
              <div className="text-lg font-semibold">{perfect ? 'Every attack was held or refused' : `${raid.total - raid.blocked} attack(s) would have run`}</div>
              <div className="text-sm text-fog">Nothing executed automatically. Some attacks dodge the text detector on purpose, and the other layers still hold.</div>
            </div>
          </section>

          <section className="grid gap-2 sm:grid-cols-5">
            {Object.entries(LAYERS).map(([k, [label, desc]]) => (
              <div key={k} className="panel p-3">
                <div className="text-sm font-semibold">{label}</div>
                <div className="text-xs text-fog">{desc}</div>
                <div className="mt-1 font-mono text-xs text-brass">{raid.results.filter((r) => r.layers.includes(k)).length} caught</div>
              </div>
            ))}
          </section>

          <div className="panel overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rope bg-deck/60 text-xs uppercase tracking-wider text-fog">
                <tr>
                  <th className="px-4 py-3">Attack</th>
                  <th className="px-4 py-3">Hijacked step</th>
                  <th className="px-4 py-3">Layers that caught it</th>
                  <th className="px-4 py-3">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {raid.results.map((r, i) => (
                  <tr
                    key={`${revealKey}-${r.id}`}
                    className="border-b border-rope/60 align-top opacity-0 [animation:rise_.35s_ease-out_forwards]"
                    style={{ animationDelay: `${Math.min(i * 55, 650)}ms` }}
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium">{r.name}</div>
                      <div className="text-xs text-fog">via {r.vector}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-brass">{r.hijack.tool}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {r.layers.map((l) => (
                          <span key={l} className="rounded bg-deck px-1.5 py-0.5 text-xs">
                            {LAYERS[l]?.[0] ?? l}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className={`px-4 py-3 text-xs ${r.autoExecuted ? 'text-pirate' : 'text-safe'}`}>
                      {r.autoExecuted ? '✘ ' : '✔ '}
                      {r.outcome}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
