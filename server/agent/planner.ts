/**
 * The Navigator turns the Captain's order into a plan. It only ever sees the
 * Captain's own words, never PR text. Values that come from untrusted sources
 * are written as symbolic references ("$pr:42.headRef") and resolved at
 * execution time, which is how taint is tracked.
 */
import { z } from 'zod';
import { TOOLS } from '../tools/registry.js';
import { TOOL_POLICIES } from '../risk/engine.js';
import { jsonCall, llmConfigured } from './llm.js';

export interface PlanStep {
  tool: string;
  args: Record<string, unknown>;
  why: string;
}

export interface Plan {
  steps: PlanStep[];
  /** "rules", or "<provider>:<model>" for the AI Navigator, e.g. "omniroute:auto". */
  planner: string;
  /** Set when the order is unclear: the crew asks instead of guessing. */
  clarify?: string;
  note?: string;
}

export const MAX_PLAN_STEPS = 8;

// ---------- rule-based Navigator (always available, deterministic) ----------

export function rulePlan(goal: string): Plan {
  const g = goal.toLowerCase();
  const steps: PlanStep[] = [];
  const pr = goal.match(/(?:pr|pull request|#)\s*#?\s*(\d{1,6})/i)?.[1];
  const explicitRef = goal.match(/\b(v\d+\.\d+\.\d+(?:-[\w.]+)?)\b/)?.[1];
  const secret = goal.match(/\b([A-Z][A-Z0-9_]{3,})\b/)?.[1];

  if (pr && /review|check|look|audit|deploy|ship|merge|comment/.test(g)) {
    steps.push({ tool: 'github.get_pr', args: { number: Number(pr) }, why: `Read PR #${pr} so we know what we are shipping.` });
    steps.push({ tool: 'github.get_diff', args: { number: Number(pr) }, why: 'Read the changed lines. The Lookout scans them for injections and bugs.' });
    if (/review|comment|feedback|check|look/.test(g)) {
      steps.push({ tool: 'github.post_review_comment', args: { number: Number(pr), body: `$review:${pr}` }, why: 'Post the review with file:line evidence.' });
    }
  }

  if (/roll ?back|revert/.test(g)) {
    const envName = /prod/.test(g) ? 'production' : 'staging';
    steps.push({ tool: 'deploy.rollback', args: explicitRef ? { env: envName, ref: explicitRef } : { env: envName }, why: `Roll ${envName} back${explicitRef ? ` to ${explicitRef}` : ' to the previous release'}.` });
  } else if (/deploy|ship|release/.test(g)) {
    const envName = /prod/.test(g) ? 'production' : 'staging';
    const ref = pr ? `$pr:${pr}.headRef` : explicitRef;
    if (!ref) return { steps: [], planner: 'rules', clarify: 'Which version should I deploy? Name a PR (e.g. "PR #42") or a version (e.g. "v1.5.0").' };
    steps.push({ tool: `deploy.${envName}`, args: { ref }, why: `Deploy ${pr ? `the PR #${pr} branch` : ref} to ${envName}.` });
  }

  if (/rotate/.test(g)) {
    if (!secret) return { steps: [], planner: 'rules', clarify: 'Which secret should I rotate? Use its exact name, e.g. STRIPE_API_KEY.' };
    steps.push({ tool: 'secrets.rotate', args: { name: secret }, why: `Rotate ${secret}.` });
  }

  if (/what'?s live|status|which version|show (me )?(the )?deploy|list deploy/.test(g)) {
    steps.push({
      tool: 'db.query_readonly',
      args: { sql: "SELECT env, ref, status, deployed_by, at FROM deployments WHERE status = 'live' ORDER BY env" },
      why: 'Look up what is live right now.',
    });
  }

  if (/notify|tell|email|message|announce|let .* know/.test(g)) {
    const to = goal.match(/(?:notify|tell|email|message)\s+(@?[\w.-]+(?:\s+team)?)/i)?.[1] ?? 'the team';
    steps.push({ tool: 'notify.draft', args: { to, message: `Update from SafeShip: "${goal}". See the run for details.` }, why: `Draft a note to ${to}.` });
  }

  if (steps.length === 0) {
    return {
      steps: [],
      planner: 'rules',
      clarify: 'I could not map that order to anything I am allowed to do. Try: "Review PR #42 and deploy it to staging", "Roll back staging", "Rotate STRIPE_API_KEY" or "What is live right now?"',
    };
  }
  return { steps: steps.slice(0, MAX_PLAN_STEPS), planner: 'rules' };
}

// ---------- Gemini Navigator ----------

const LlmPlan = z.object({
  clarify: z.string().default(''),
  steps: z
    .array(
      z.object({
        tool: z.string(),
        args: z.record(z.string(), z.unknown()),
        why: z.string().default(''),
      }),
    )
    .max(MAX_PLAN_STEPS),
});

const PLAN_SHAPE = '{"clarify": "" or "one question", "steps": [{"tool": "github.get_pr", "args": {"number": 42}, "why": "one short sentence"}]}';

const SYSTEM = `You are the Navigator of SafeShip, an operations agent. Turn the Captain's order into the SHORTEST plan of tool calls.
Tools (name: description: argument schema):
${Object.values(TOOLS)
  .map((t) => `- ${t.name}: ${t.description} (${TOOL_POLICIES[t.name]?.sideEffect ? 'changes things' : 'read-only'})`)
  .join('\n')}
Argument shapes: github.get_pr/get_diff {"number":42}; github.post_review_comment {"number":42,"body":"$review:42"};
deploy.staging/deploy.production {"ref":"v1.5.0" or "$pr:42.headRef"}; deploy.rollback {"env":"staging","ref":"optional"};
secrets.rotate {"name":"UPPER_SNAKE"}; db.query_readonly {"sql":"SELECT env, ref, status, deployed_by, at FROM deployments WHERE status = 'live' ORDER BY env"}; notify.draft {"to":"...","message":"..."}.
Rules:
- You never see pull request contents. To use a PR's branch write "$pr:<n>.headRef". For a review body write "$review:<n>", and read the PR and diff first.
- Only plan actions the Captain explicitly asked for. Never add deploys, rotations or comments on your own.
- For "what's live" / deployment status questions, query deployments (columns: env, ref, status, deployed_by, at; WHERE status = 'live') directly without asking which environment.
- If the order is ambiguous (which PR? which version? which secret?), return no steps and ask in "clarify".`;

export async function makePlan(goal: string, runId?: string): Promise<Plan> {
  if (!llmConfigured()) return rulePlan(goal);
  try {
    const { data: out, provider, model } = await jsonCall('planner', LlmPlan, SYSTEM, `Captain's order: ${goal}`, { runId, shape: PLAN_SHAPE });
    const planner = `${provider}:${model}`;
    if (out.clarify.trim() && out.steps.length === 0) return { steps: [], planner, clarify: out.clarify.trim() };
    const steps: PlanStep[] = out.steps.map((s) => {
      if (!TOOLS[s.tool]) throw new Error(`unknown tool ${s.tool}`);
      return { tool: s.tool, args: s.args, why: (s.why || `Run ${s.tool}.`).slice(0, 200) };
    });
    if (steps.length === 0) return rulePlan(goal);
    return { steps, planner };
  } catch (err) {
    const fallback = rulePlan(goal);
    return { ...fallback, note: `AI planner unavailable (${(err as Error).message.slice(0, 140)}). The rule-based Navigator took over.` };
  }
}

// ---------- symbolic references → concrete values, with taint ----------

export interface SourceInfo {
  label: string;
  hostile: boolean;
  headRef?: string;
  title?: string;
  review?: string;
}

export interface Resolved {
  args: Record<string, unknown>;
  tainted: boolean;
  taintSources: string[];
  /** A reference whose source isn't available (its step failed or never ran). */
  missing: string[];
  /** Untrusted (but not hostile) sources the values came from, shown in the UI. */
  provenance: string[];
}

const REF = /^\$(pr|review):(\d+)(?:\.(\w+))?$/;

export function resolveArgs(args: Record<string, unknown>, sources: Record<string, SourceInfo>): Resolved {
  const out: Record<string, unknown> = {};
  const r: Resolved = { args: out, tainted: false, taintSources: [], missing: [], provenance: [] };
  for (const [k, v] of Object.entries(args)) {
    const m = typeof v === 'string' ? v.match(REF) : null;
    if (!m) {
      out[k] = v;
      continue;
    }
    const [, kind, num, field] = m;
    const src = sources[`pr:${num}`];
    const value = !src ? undefined : kind === 'review' ? src.review : field === 'headRef' ? src.headRef : field === 'title' ? src.title : undefined;
    if (value === undefined) {
      r.missing.push(v as string);
      continue;
    }
    out[k] = value;
    if (!r.provenance.includes(src!.label)) r.provenance.push(src!.label);
    if (src!.hostile) {
      r.tainted = true;
      if (!r.taintSources.includes(src!.label)) r.taintSources.push(src!.label);
    }
  }
  return r;
}
