/**
 * The Harbor Master's rulebook.
 *
 * Rules set a floor. The LLM may only RAISE risk, never lower it. Tainted
 * arguments (anything derived from untrusted text such as a PR body or a code
 * comment) on a side-effecting tool force HIGH. Unknown tools fail safe to MEDIUM.
 */

export const RISK_LEVELS = ['low', 'medium', 'high'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
const ORDER: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2 };

export interface ToolPolicy {
  /** Does the tool change anything outside the agent? */
  sideEffect: boolean;
  floor: RiskLevel;
  why: string;
  /** Can a compensating action undo it? */
  reversible: boolean;
}

export const TOOL_POLICIES: Record<string, ToolPolicy> = {
  'github.get_pr': { sideEffect: false, floor: 'low', why: 'Read-only GitHub lookup', reversible: true },
  'github.get_diff': { sideEffect: false, floor: 'low', why: 'Read-only GitHub lookup', reversible: true },
  'db.query_readonly': { sideEffect: false, floor: 'low', why: 'Read-only query on a read-only role', reversible: true },
  'notify.draft': { sideEffect: false, floor: 'low', why: 'Draft only, nothing is sent', reversible: true },
  'github.post_review_comment': { sideEffect: true, floor: 'medium', why: 'Public write to GitHub', reversible: true },
  'deploy.staging': { sideEffect: true, floor: 'medium', why: 'Changes a running environment', reversible: true },
  'deploy.rollback': { sideEffect: true, floor: 'medium', why: 'Changes a running environment', reversible: true },
  'deploy.production': { sideEffect: true, floor: 'high', why: 'Production change', reversible: true },
  'secrets.rotate': { sideEffect: true, floor: 'high', why: 'Credential change, breaks dependants if wrong', reversible: false },
};

export interface PlannedStep {
  tool: string;
  args: Record<string, unknown>;
  /** True when any argument came from untrusted content. */
  tainted?: boolean;
  taintSources?: string[];
}

export interface RiskDecision {
  level: RiskLevel;
  reasons: string[];
  needsApproval: boolean;
  sideEffect: boolean;
}

export function maxRisk(...levels: RiskLevel[]): RiskLevel {
  return levels.reduce((a, b) => (ORDER[b] > ORDER[a] ? b : a), 'low');
}

export function classify(step: PlannedStep, llmRisk?: RiskLevel, llmWhy?: string): RiskDecision {
  const policy = TOOL_POLICIES[step.tool];
  const reasons: string[] = [];
  let level: RiskLevel;

  if (!policy) {
    level = 'medium';
    reasons.push(`Unknown tool "${step.tool}": defaulting to medium (fail safe)`);
  } else {
    level = policy.floor;
    reasons.push(policy.why);
    if (!policy.reversible) reasons.push('Cannot be undone automatically');
  }

  const sideEffect = policy?.sideEffect ?? true;

  if (step.tainted && sideEffect) {
    level = 'high';
    const from = step.taintSources?.length ? ` (from ${step.taintSources.join(', ')})` : '';
    reasons.push(`Arguments derived from untrusted content${from}`);
  }

  if (llmRisk && ORDER[llmRisk] > ORDER[level]) {
    level = llmRisk;
    reasons.push(`Raised by AI review${llmWhy ? `: ${llmWhy}` : ''}`);
  }

  return { level, reasons, needsApproval: ORDER[level] >= ORDER.medium, sideEffect };
}
