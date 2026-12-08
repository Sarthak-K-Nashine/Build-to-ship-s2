import type { Risk } from '../components/RiskBadge';

export type RunStatus = 'planning' | 'awaiting_approval' | 'running' | 'stopped' | 'done' | 'failed';
export type StepStatus = 'pending' | 'blocked' | 'awaiting_approval' | 'approved' | 'rejected' | 'running' | 'done' | 'failed' | 'undone';

export interface Run {
  id: string;
  goal: string;
  status: RunStatus;
  summary: string | null;
  /** "rules" or "<provider>:<model>", e.g. "omniroute:auto" */
  planner: string | null;
  started: boolean;
  user_id: string;
  requested_by: string;
  created_at: string;
}

export interface Evidence {
  file: string;
  line: number;
  snippet: string;
  comment: string;
  severity: Risk;
}

export interface Step {
  id: string;
  idx: number;
  agent: string;
  tool: string;
  why: string | null;
  args_json: Record<string, unknown>;
  args_hash: string | null;
  risk: Risk | null;
  risk_reasons: string[];
  tainted: boolean;
  taint_sources: string[];
  evidence: Evidence[];
  status: StepStatus;
  observation: string | null;
  result_json: unknown;
  undo_json: { description: string } | null;
  attempts: number;
}

export interface Finding {
  id: string;
  source: string;
  location: string;
  pattern: string;
  severity: Risk;
  snippet: string | null;
}

export interface Approval {
  step_id: string;
  decision: 'approved' | 'edited' | 'rejected';
  comment: string | null;
  approver: string;
  at: string;
}

export interface RunView {
  run: Run;
  steps: Step[];
  findings: Finding[];
  approvals: Approval[];
  comments: { id: string; pr_number: number; body: string; posted_by: string; deleted_at: string | null }[];
  llmCalls: LlmCall[];
}

export interface LlmCall {
  role: 'planner' | 'guard' | 'reviewer';
  provider: string;
  model: string;
  ok: boolean;
  ms: number;
  error: string | null;
  at: string;
}

export const ACTIVE: RunStatus[] = ['planning', 'running'];
