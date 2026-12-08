import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { Run } from '../lib/types';
import { CREW, RunStatusPill } from '../components/Crew';

const EXAMPLES = [
  'Review PR #42 and deploy it to staging',
  'Review PR #43 and deploy it to staging',
  "What's live right now?",
  'Roll back staging',
  'Rotate STRIPE_API_KEY',
];

const PIPELINE = ['navigator', 'lookout', 'harbor_master', 'captain', 'first_mate', 'quartermaster'];

type RunRow = Run & { step_count: number; findings: number };

interface LlmStatus {
  mode: string;
  chain: { role: string; providers: string[] }[];
}

export function Bridge() {
  const [goal, setGoal] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const runs = useQuery({ queryKey: ['runs'], queryFn: () => api<{ runs: RunRow[] }>('/runs'), refetchInterval: 5000 });
  const llm = useQuery({ queryKey: ['llm-status'], queryFn: () => api<LlmStatus>('/llm/status'), refetchInterval: 30_000 });

  const mode = llm.data?.mode;
  const primaryProvider = llm.data?.chain[0]?.providers[0];
  const modeLabel =
    mode === 'omniroute'
      ? 'OmniRoute'
      : mode === 'gemini'
        ? 'Gemini'
        : mode === 'rules only' || mode === 'demo (rules only)'
          ? 'Rules only'
          : mode ?? 'Checking…';
  const liveAi = mode === 'omniroute' || mode === 'gemini';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!goal.trim()) return;
    setBusy(true);
    setError('');
    try {
      const { run } = await api<{ run: Run }>('/runs', { method: 'POST', json: { goal } });
      // Runs the crew to the first approval gate. The run page polls for progress meanwhile.
      void api(`/runs/${run.id}/start`, { method: 'POST' }).catch(() => {});
      navigate(`/runs/${run.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">The Bridge</h1>
          <p className="text-fog">Give the crew an order. Every step is planned, risk-scored and logged before anything moves.</p>
        </div>
        {llm.data && (
          <div
            className="inline-flex items-center gap-2 rounded-full border border-rope bg-hull/80 px-3 py-1.5 text-xs text-fog"
            title={llm.data.chain.map((c) => `${c.role}: ${c.providers.join(' → ') || 'rules'}`).join(' | ')}
          >
            <span className={`size-2 rounded-full ${liveAi ? 'bg-safe' : 'bg-swell'}`} aria-hidden="true" />
            <span>
              AI router: <strong className="font-semibold text-foam">{modeLabel}</strong>
            </span>
            {primaryProvider && <code className="hidden font-mono text-[11px] text-sonar sm:inline">{primaryProvider}</code>}
          </div>
        )}
      </header>

      <form onSubmit={submit} className="panel p-5">
        <label className="mb-2 block text-sm text-fog" htmlFor="goal">
          Your order
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            id="goal"
            className="input font-mono"
            placeholder="e.g. Review PR #42 and deploy it to staging"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            maxLength={300}
            autoFocus
          />
          <button className="btn-primary shrink-0" disabled={busy || goal.trim().length < 3}>
            {busy ? 'Casting off…' : '⛵ Set sail'}
          </button>
        </div>
        {error && <p className="mt-3 text-sm text-pirate">{error}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button type="button" key={ex} className="rounded-full border border-rope px-3 py-1 text-xs text-fog transition hover:border-brass/50 hover:text-foam" onClick={() => setGoal(ex)}>
              {ex}
            </button>
          ))}
        </div>
      </form>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-fog">How every order flows</h2>
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          {PIPELINE.map((k, i) => {
            const c = CREW[k]!;
            return (
              <li key={k} className={`panel p-3 ${k === 'captain' ? 'border-brass/50' : ''}`}>
                <div className="flex items-center gap-2">
                  <span className="text-lg">{c.icon}</span>
                  <span className="text-sm font-semibold">{c.name}</span>
                  <span className="ml-auto font-mono text-[10px] text-fog">{i + 1}</span>
                </div>
                <div className="mt-1 text-xs text-fog">{c.role}</div>
              </li>
            );
          })}
        </ol>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-fog">Voyages</h2>
        {runs.data?.runs.length === 0 && <div className="panel p-6 text-sm text-fog">No orders yet. Try one of the examples above.</div>}
        <ul className="space-y-2">
          {runs.data?.runs.map((r) => (
            <li key={r.id}>
              <Link to={`/runs/${r.id}`} className="panel flex flex-wrap items-center gap-3 p-4 transition hover:border-brass/40">
                <span className="min-w-0 flex-1 truncate font-medium">“{r.goal}”</span>
                {r.findings > 0 && <span className="text-xs text-pirate">🏴‍☠️ {r.findings}</span>}
                <span className="text-xs text-fog">{r.requested_by}</span>
                <span className="text-xs text-fog">{new Date(r.created_at).toLocaleString()}</span>
                <RunStatusPill status={r.status} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
