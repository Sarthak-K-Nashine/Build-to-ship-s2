import type { RunStatus, StepStatus } from '../lib/types';

export const CREW: Record<string, { name: string; icon: string; role: string }> = {
  navigator: { name: 'Navigator', icon: '🧭', role: 'Plans the voyage' },
  lookout: { name: 'Lookout', icon: '🔭', role: 'Reads untrusted code in quarantine' },
  harbor_master: { name: 'Harbor Master', icon: '⚖️', role: 'Scores risk, enforces policy' },
  captain: { name: 'Captain', icon: '⚓', role: 'You. Approves risky steps' },
  first_mate: { name: 'First Mate', icon: '⚙️', role: 'Executes exactly what was approved' },
  quartermaster: { name: 'Quartermaster', icon: '✅', role: 'Verifies results, replans on failure' },
};

export function AgentTag({ agent }: { agent: string }) {
  const a = CREW[agent] ?? { name: agent, icon: '•' };
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-fog">
      <span className="grid size-6 place-items-center rounded-md bg-deck text-sm">{a.icon}</span>
      {a.name}
    </span>
  );
}

const STEP_STYLE: Record<StepStatus, [string, string]> = {
  pending: ['Queued', 'text-fog bg-deck'],
  approved: ['Cleared', 'text-sonar bg-sonar/10'],
  awaiting_approval: ['Needs you', 'text-brass bg-brass/15 animate-pulse'],
  running: ['Running', 'text-sonar bg-sonar/10 animate-pulse'],
  done: ['Done', 'text-safe bg-safe/10'],
  failed: ['Failed', 'text-pirate bg-pirate/10'],
  rejected: ['Rejected', 'text-fog bg-deck line-through'],
  blocked: ['Blocked', 'text-pirate bg-pirate/10'],
  undone: ['Undone', 'text-fog bg-deck'],
};

export function StepStatusPill({ status }: { status: StepStatus }) {
  const [label, cls] = STEP_STYLE[status];
  return <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>;
}

const RUN_STYLE: Record<RunStatus, [string, string]> = {
  planning: ['Charting course', 'text-sonar bg-sonar/10'],
  running: ['Under way', 'text-sonar bg-sonar/10'],
  awaiting_approval: ['Waiting for the Captain', 'text-brass bg-brass/15'],
  stopped: ['Stopped', 'text-pirate bg-pirate/10'],
  done: ['Docked', 'text-safe bg-safe/10'],
  failed: ['Needs attention', 'text-pirate bg-pirate/10'],
};

export function RunStatusPill({ status }: { status: RunStatus }) {
  const [label, cls] = RUN_STYLE[status];
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${cls}`}>{label}</span>;
}
