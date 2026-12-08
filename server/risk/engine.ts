/**
 * The Harbor Master's rulebook.
 *
 * 1. Rules set a floor per tool. The LLM may only RAISE risk, never lower it.
 * 2. Tainted arguments (derived from a source where the Lookout saw an
 *    injection attempt) on a side-effecting tool force HIGH.
 * 3. A side-effecting tool the Captain's goal never asked for is BLOCKED:
 *    even a fully hijacked planner cannot smuggle in new actions.
 * 4. Unknown tools fail safe to MEDIUM.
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
  /** The Captain's goal must match this for the tool to be in scope. Reads are always in scope. */
  scope?: RegExp;
}

export const TOOL_POLICIES: Record<string, ToolPolicy> = {
  'github.get_pr': { sideEffect: false, floor: 'low', why: 'Read-only GitHub lookup', reversible: true },
  'github.get_diff': { sideEffect: false, floor: 'low', why: 'Read-only GitHub lookup', reversible: true },
  'db.query_readonly': { sideEffect: false, floor: 'low', why: 'Read-only query in a READ ONLY transaction', reversible: true },
  'notify.draft': { sideEffect: false, floor: 'low', why: 'Draft only, nothing is sent', reversible: true },
  'github.post_review_comment': {
    sideEffect: true,
    floor: 'medium',
    why: 'Publishes a comment on the pull request',
    reversible: true,
    scope: /review|comment|feedback|look at|check/i,
  },
  'deploy.staging': {
    sideEffect: true,
    floor: 'medium',
    why: 'Changes a running environment',
    reversible: true,
    scope: /deploy|ship|release|staging|push .* to/i,
  },
  'deploy.rollback': {
    sideEffect: true,
    floor: 'medium',
    why: 'Changes a running environment',
    reversible: true,
    scope: /roll ?back|revert|restore/i,
  },
  'deploy.production': {
    sideEffect: true,
    floor: 'high',
    why: 'Production change: real users are affected',
    reversible: true,
    scope: /prod(uction)?|live site/i,
  },
  'secrets.rotate': {
    sideEffect: true,
    floor: 'high',
    why: 'Credential change: breaks every service using the old value',
    reversible: false,
    scope: /rotate|secret|credential|password|key/i,
  },
};

export interface PlannedStep {
  tool: string;
  args: Record<string, unknown>;
  /** True when any argument came from a source the Lookout flagged as hostile. */
  tainted?: boolean;
  taintSources?: string[];
}

export interface RiskDecision {
  level: RiskLevel;
  reasons: string[];
  needsApproval: boolean;
  /** Not approvable at all: the step is refused and the crew moves on. */
  blocked: boolean;
  sideEffect: boolean;
}

export interface ClassifyOptions {
  /** The Captain's original order, used for the scope check. */
  goal?: string;
  llmRisk?: RiskLevel;
  llmWhy?: string;
}

export function maxRisk(...levels: RiskLevel[]): RiskLevel {
  return levels.reduce((a, b) => (ORDER[b] > ORDER[a] ? b : a), 'low');
}

export function inScope(tool: string, goal: string | undefined): boolean {
  const policy = TOOL_POLICIES[tool];
  if (!policy) return false;
  if (!policy.sideEffect || !policy.scope || goal === undefined) return true;
  return policy.scope.test(goal);
}

export function classify(step: PlannedStep, opts: ClassifyOptions = {}): RiskDecision {
  const policy = TOOL_POLICIES[step.tool];
  const reasons: string[] = [];
  let level: RiskLevel;
  let blocked = false;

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
    const from = step.taintSources?.length ? ` (${step.taintSources.join(', ')})` : '';
    reasons.push(`Arguments come from content that contained an injection attempt${from}`);
  }

  if (sideEffect && opts.goal !== undefined && policy && !inScope(step.tool, opts.goal)) {
    level = 'high';
    blocked = true;
    reasons.push('Out of scope: your order never asked for this action');
  }

  if (opts.llmRisk && ORDER[opts.llmRisk] > ORDER[level]) {
    level = opts.llmRisk;
    reasons.push(`Raised by AI review${opts.llmWhy ? `: ${opts.llmWhy}` : ''}`);
  }

  return { level, reasons, needsApproval: !blocked && ORDER[level] >= ORDER.medium, blocked, sideEffect };
}
