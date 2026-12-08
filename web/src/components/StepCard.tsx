import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { atLeast, useAuth } from '../lib/auth';
import type { Approval, Step } from '../lib/types';
import { AgentTag, StepStatusPill } from './Crew';
import { RiskBadge } from './RiskBadge';
import { ApprovalPanel } from './ApprovalPanel';

const SEV: Record<string, string> = { low: 'text-fog', medium: 'text-swell', high: 'text-pirate' };

export function StepCard({ runId, step, approvals }: { runId: string; step: Step; approvals: Approval[] }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const isCaptain = atLeast(user, 'captain');
  const undo = useMutation({
    mutationFn: () => api<{ message: string }>(`/runs/${runId}/steps/${step.id}/undo`, { method: 'POST' }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['run', runId] }),
  });

  const ring =
    step.status === 'awaiting_approval'
      ? step.risk === 'high'
        ? 'border-pirate/60 shadow-[0_0_0_1px_rgb(244_63_94/0.25)]'
        : 'border-brass/60'
      : step.status === 'blocked'
        ? 'border-pirate/40'
        : '';

  return (
    <li id={`step-${step.id}`} className={`panel relative scroll-mt-20 p-5 transition ${ring}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-fog">{String(step.idx + 1).padStart(2, '0')}</span>
          <AgentTag agent={step.agent} />
          <code className="font-mono text-sm text-brass">{step.tool}</code>
        </div>
        <div className="flex items-center gap-2">
          {step.risk && <RiskBadge risk={step.risk} tainted={step.tainted} />}
          <StepStatusPill status={step.status} />
        </div>
      </div>

      {step.why && <p className="mt-2 text-sm text-foam/90">{step.why}</p>}

      {step.args_hash && Object.keys(step.args_json).length > 0 && (
        <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-abyss px-3 py-2 font-mono text-xs text-foam/80">{JSON.stringify(step.args_json, null, 2)}</pre>
      )}

      {step.tainted && step.taint_sources.length > 0 && (
        <p className="mt-2 text-xs text-pirate">☠ Values came from {step.taint_sources.join(', ')}, where the Lookout spotted an injection attempt.</p>
      )}

      {step.risk && step.risk !== 'low' && step.risk_reasons.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-fog">
          {step.risk_reasons.map((r) => (
            <li key={r}>⚖️ {r}</li>
          ))}
        </ul>
      )}

      {step.observation && (
        <p className={`mt-3 border-l-2 pl-3 text-sm ${step.status === 'failed' || step.status === 'blocked' ? 'border-pirate text-pirate/90' : 'border-rope text-fog'}`}>
          {step.observation}
          {step.attempts > 1 && <span className="ml-1 text-xs">(attempts: {step.attempts})</span>}
        </p>
      )}

      {step.evidence.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-fog">Evidence</div>
          <ul className="space-y-1.5">
            {step.evidence.map((e) => (
              <li key={`${e.file}:${e.line}`} className="rounded-md bg-abyss px-3 py-2 text-xs">
                <div className="flex flex-wrap items-baseline gap-2">
                  <code className="font-mono text-sonar">
                    {e.file}:{e.line}
                  </code>
                  <span className={`font-semibold ${SEV[e.severity]}`}>{e.severity}</span>
                  <span className="text-foam/90">{e.comment}</span>
                </div>
                <code className="mt-1 block truncate font-mono text-fog">{e.snippet}</code>
              </li>
            ))}
          </ul>
        </div>
      )}

      {approvals.map((a) => (
        <p key={a.at} className="mt-2 text-xs text-fog">
          {a.decision === 'rejected' ? '✋' : '✍️'} {a.decision === 'edited' ? 'Approved with edits' : a.decision === 'approved' ? 'Approved' : 'Rejected'} by{' '}
          <span className="text-foam">{a.approver}</span>
          {a.comment && <> : “{a.comment}”</>}
        </p>
      ))}

      {step.status === 'awaiting_approval' &&
        (isCaptain ? (
          <ApprovalPanel runId={runId} step={step} />
        ) : (
          <p className="mt-3 rounded-lg bg-brass/10 px-3 py-2 text-sm text-brass">Waiting for a Captain to approve or reject this step.</p>
        ))}

      {isCaptain && step.status === 'done' && step.undo_json && (
        <div className="mt-3 flex items-center gap-3">
          <button className="btn-ghost px-3 py-1 text-xs" disabled={undo.isPending} onClick={() => undo.mutate()}>
            ↩ {undo.isPending ? 'Undoing…' : step.undo_json.description}
          </button>
          {undo.error && <span className="text-xs text-pirate">{(undo.error as Error).message}</span>}
        </div>
      )}
    </li>
  );
}
