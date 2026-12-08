import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { Step } from '../lib/types';

export function ApprovalPanel({ runId, step }: { runId: string; step: Step }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [argsText, setArgsText] = useState(JSON.stringify(step.args_json, null, 2));
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const high = step.risk === 'high';

  const decide = useMutation({
    mutationFn: (decision: 'approve' | 'reject') => {
      let args: unknown;
      if (decision === 'approve' && editing) {
        try {
          args = JSON.parse(argsText);
        } catch {
          throw new Error('The edited arguments are not valid JSON.');
        }
      }
      return api(`/runs/${runId}/steps/${step.id}/decision`, { method: 'POST', json: { decision, args, comment: comment.trim() || undefined } });
    },
    onMutate: () => setError(''),
    onError: (e: Error) => setError(e.message),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['run', runId] });
      qc.invalidateQueries({ queryKey: ['approvals'] });
    },
  });

  return (
    <div className={`mt-4 rounded-lg border p-4 ${high ? 'border-pirate/50 bg-pirate/5' : 'border-brass/40 bg-brass/5'}`}>
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <span>⚓</span>
        {high ? 'High risk: the crew will not move without you, and you need to give a reason.' : 'Your call, Captain.'}
      </div>

      {editing && (
        <label className="mb-3 block">
          <span className="mb-1 block text-xs text-fog">Edit the arguments. They are re-checked, and the approval binds to the new version.</span>
          <textarea className="input min-h-24 font-mono text-xs" value={argsText} onChange={(e) => setArgsText(e.target.value)} spellCheck={false} />
        </label>
      )}

      <input
        className="input mb-3"
        placeholder={high ? 'Reason (required for high risk)' : 'Comment (optional)'}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={500}
      />

      {error && <p className="mb-3 rounded-md bg-pirate/10 px-3 py-2 text-sm text-pirate">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={decide.isPending || (high && !comment.trim())} onClick={() => decide.mutate('approve')}>
          {decide.isPending ? 'Sending…' : editing ? 'Approve edited version' : 'Approve'}
        </button>
        <button className="btn-danger" disabled={decide.isPending} onClick={() => decide.mutate('reject')}>
          Reject
        </button>
        <button className="btn-ghost" disabled={decide.isPending} onClick={() => setEditing((v) => !v)}>
          {editing ? 'Cancel edit' : 'Edit arguments'}
        </button>
      </div>
      <p className="mt-2 font-mono text-[10px] text-fog/70">Approval is bound to args sha256 {step.args_hash?.slice(0, 16)}…</p>
    </div>
  );
}
