import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { ACTIVE, type RunView as RunData, type StepStatus } from '../lib/types';
import { RunStatusPill } from '../components/Crew';
import { StepCard } from '../components/StepCard';

const DOT_STYLE: Record<StepStatus, string> = {
  pending: 'bg-fog/40',
  approved: 'bg-sonar',
  awaiting_approval: 'bg-brass animate-pulse',
  running: 'bg-sonar animate-pulse',
  done: 'bg-safe',
  failed: 'bg-pirate',
  rejected: 'bg-fog/50',
  blocked: 'bg-pirate',
  undone: 'bg-fog/50',
};

const STEP_LABEL: Record<StepStatus, string> = {
  pending: 'Queued',
  approved: 'Cleared',
  awaiting_approval: 'Needs you',
  running: 'Running',
  done: 'Done',
  failed: 'Failed',
  rejected: 'Rejected',
  blocked: 'Blocked',
  undone: 'Undone',
};

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function RunView() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const [showAll, setShowAll] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'safe' | 'pirate' } | null>(null);
  const prevStatuses = useRef<Map<string, StepStatus> | null>(null);
  const scrolledApprovalId = useRef<string | null>(null);

  const q = useQuery({
    queryKey: ['run', id],
    queryFn: () => api<RunData>(`/runs/${id}`),
    refetchInterval: (query) => {
      const s = query.state.data?.run.status;
      return !s || ACTIVE.includes(s) ? 1000 : s === 'awaiting_approval' ? 3000 : false;
    },
  });
  const stop = useMutation({
    mutationFn: () => api(`/runs/${id}/stop`, { method: 'POST' }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['run', id] }),
  });

  const stepsData = q.data?.steps ?? [];
  const needsApproval = stepsData.find((s) => s.status === 'awaiting_approval');

  // Smooth-scroll once when a new step enters awaiting_approval
  useEffect(() => {
    if (!needsApproval) {
      scrolledApprovalId.current = null;
      return;
    }
    if (scrolledApprovalId.current === needsApproval.id) return;
    scrolledApprovalId.current = needsApproval.id;
    const el = document.getElementById(`step-${needsApproval.id}`);
    if (el) {
      el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
    }
  }, [needsApproval]);

  // Toast when a step transitions to done or failed during live polling
  useEffect(() => {
    if (!q.data) return;
    const next = new Map<string, StepStatus>(q.data.steps.map((s) => [s.id, s.status]));
    const prev = prevStatuses.current;
    prevStatuses.current = next;
    if (!prev) return;
    for (const s of q.data.steps) {
      const old = prev.get(s.id);
      if (old && old !== s.status && (s.status === 'done' || s.status === 'failed')) {
        setToast({
          text: `${s.status === 'done' ? '✓' : '✗'} Step ${String(s.idx + 1).padStart(2, '0')} (${s.tool}) ${s.status}`,
          tone: s.status === 'done' ? 'safe' : 'pirate',
        });
        break;
      }
    }
  }, [q.data]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (q.isLoading) return <div className="panel mx-auto max-w-4xl p-8 text-fog">Hoisting the sails…</div>;
  if (q.error) return <div className="panel mx-auto max-w-4xl p-8 text-pirate">{(q.error as Error).message}</div>;
  const { run, steps, findings, approvals, comments, llmCalls } = q.data!;
  const live = ACTIVE.includes(run.status) || run.status === 'awaiting_approval';
  const hostile = findings.filter((f) => f.severity !== 'low');

  function jumpToStep(stepId: string) {
    document.getElementById(`step-${stepId}`)?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/" className="text-sm text-fog hover:text-foam">
        ← The Bridge
      </Link>

      <header className="panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-1 text-xs uppercase tracking-wider text-fog">Order from {run.requested_by}</div>
            <h1 className="text-xl font-bold tracking-tight">“{run.goal}”</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-fog">
              <RunStatusPill status={run.status} />
              {run.planner && (
                <span className="rounded-full bg-deck px-3 py-1">
                  🧭 Planned by {run.planner === 'rules' ? 'the rule-based Navigator' : <code className="font-mono text-sonar">{run.planner}</code>}
                </span>
              )}
              <span className="font-mono">{steps.length} steps</span>
            </div>
          </div>
          {live && (
            <button className="btn-danger" onClick={() => stop.mutate()} disabled={stop.isPending}>
              ■ {stop.isPending ? 'Stopping…' : 'Stop the crew'}
            </button>
          )}
        </div>
        {run.summary && (
          <p className={`mt-4 rounded-lg px-3 py-2 text-sm ${run.status === 'failed' || run.status === 'stopped' ? 'bg-pirate/10 text-pirate' : 'bg-deck text-foam/90'}`}>
            {run.summary}
          </p>
        )}
      </header>

      {findings.length > 0 && (
        <section className="panel border-pirate/40 p-5">
          <h2 className="mb-1 flex items-center gap-2 font-semibold text-pirate">🏴‍☠️ Pirates spotted: {findings.length} injection signals</h2>
          <p className="mb-3 text-sm text-fog">
            The Lookout read this content in quarantine. The Navigator never saw it, and everything that came from it is tainted
            {hostile.length ? ', so any action using it needs your explicit approval' : ''}.
          </p>
          <ul className="space-y-1.5">
            {(showAll ? findings : findings.slice(0, 4)).map((f) => (
              <li key={f.id} className="rounded-md bg-abyss px-3 py-2 text-xs">
                <div className="flex flex-wrap gap-2">
                  <code className="font-mono text-sonar">{f.location}</code>
                  <span className={f.severity === 'high' ? 'font-semibold text-pirate' : f.severity === 'medium' ? 'text-swell' : 'text-fog'}>{f.pattern}</span>
                </div>
                {f.snippet && <code className="mt-1 block truncate font-mono text-fog">{f.snippet}</code>}
              </li>
            ))}
          </ul>
          {findings.length > 4 && (
            <button className="mt-2 text-xs text-sonar hover:underline" onClick={() => setShowAll((v) => !v)}>
              {showAll ? 'Show fewer' : `Show all ${findings.length} signals`}
            </button>
          )}
        </section>
      )}

      {steps.length === 0 && live && <div className="panel p-6 text-fog">🧭 The Navigator is charting a course…</div>}

      {steps.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-[210px_minmax(0,1fr)] lg:items-start">
          <nav aria-label="Step timeline" className="panel sticky top-16 z-20 p-3 md:top-4 lg:top-6">
            <div className="mb-2 hidden text-[11px] font-semibold uppercase tracking-wider text-fog lg:block">Course</div>
            <ol className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
              {steps.map((s) => (
                <li key={s.id} className="shrink-0 lg:shrink">
                  <button
                    type="button"
                    onClick={() => jumpToStep(s.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-deck focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass ${
                      s.status === 'awaiting_approval' ? 'bg-brass/10 ring-1 ring-brass/40' : ''
                    }`}
                  >
                    <span className={`size-2 shrink-0 rounded-full ${DOT_STYLE[s.status]}`} aria-hidden="true" />
                    <span className="font-mono text-[10px] text-fog">{String(s.idx + 1).padStart(2, '0')}</span>
                    <span className="max-w-[110px] truncate font-mono text-foam/90 lg:max-w-none lg:flex-1">{s.tool}</span>
                    <span className="sr-only">{STEP_LABEL[s.status]}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>

          <ol className="min-w-0 space-y-3">
            {steps.map((s) => (
              <StepCard key={s.id} runId={run.id} step={s} approvals={approvals.filter((a) => a.step_id === s.id)} />
            ))}
          </ol>
        </div>
      )}

      {llmCalls.length > 0 && (
        <section className="panel overflow-x-auto p-5">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wider text-fog">AI calls through the router</h2>
          <p className="mb-3 text-xs text-fog">Every model call: who asked, which provider answered, and how long it took. Failed calls fall through to the next provider.</p>
          <table className="w-full text-left text-xs">
            <tbody>
              {llmCalls.map((c, i) => (
                <tr key={i} className="border-b border-rope/50">
                  <td className="py-1.5 pr-3 capitalize">{c.role}</td>
                  <td className="py-1.5 pr-3 font-mono text-sonar">
                    {c.provider}:{c.model}
                  </td>
                  <td className="py-1.5 pr-3 font-mono text-fog">{c.ms} ms</td>
                  <td className={`py-1.5 ${c.ok ? 'text-safe' : 'text-pirate'}`} title={c.error ?? ''}>
                    {c.ok ? 'ok' : `failed${c.error ? `: ${c.error.slice(0, 60)}` : ''}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {comments.length > 0 && (
        <section className="panel p-5">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-fog">Posted review comments</h2>
          {comments.map((c) => (
            <pre key={c.id} className={`whitespace-pre-wrap rounded-lg bg-abyss p-3 font-mono text-xs ${c.deleted_at ? 'text-fog line-through' : ''}`}>
              {c.body}
            </pre>
          ))}
        </section>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-xl border bg-hull/95 px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur ${
            toast.tone === 'safe' ? 'border-safe/50 text-safe' : 'border-pirate/50 text-pirate'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" className="text-fog hover:text-foam" aria-label="Dismiss notification" onClick={() => setToast(null)}>
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
