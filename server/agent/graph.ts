/**
 * The crew as a LangGraph state machine.
 *
 *   navigator → harbor_master ─┬─(low risk)──────────────→ first_mate ─→ harbor_master …
 *                              ├─(medium/high) captain ⏸ → first_mate
 *                              ├─(blocked) skip ─────────→ harbor_master
 *                              └─(no steps left) finish
 *
 * `captain` calls interrupt(): the run is checkpointed to Postgres and the
 * request returns. An approval is a new request that resumes the same thread,
 * so this works on serverless functions with no long-lived process.
 */
import { Annotation, Command, END, START, StateGraph, interrupt } from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { db, tx } from '../db.js';
import { appendAudit } from '../audit/chain.js';
import { argsHash } from '../lib/canonical.js';
import { classify, TOOL_POLICIES } from '../risk/engine.js';
import { executeTool, fetchPullRequest, ToolError } from '../tools/registry.js';
import { draftReview, reviewDiff, scanPullRequest, type InjectionFinding } from './lookout.js';
import { llmInjectionCheck } from './llm.js';
import { aiReview, mergeNotes } from './reviewer.js';
import { makePlan, resolveArgs, type PlanStep, type SourceInfo } from './planner.js';

interface StepRef extends PlanStep {
  id: string;
  idx: number;
}

const State = Annotation.Root({
  runId: Annotation<string>(),
  goal: Annotation<string>(),
  actor: Annotation<string>(),
  steps: Annotation<StepRef[]>({ reducer: (_a, b) => b, default: () => [] }),
  cursor: Annotation<number>({ reducer: (_a, b) => b, default: () => 0 }),
  sources: Annotation<Record<string, SourceInfo>>({ reducer: (a, b) => ({ ...a, ...b }), default: () => ({}) }),
  route: Annotation<string>({ reducer: (_a, b) => b, default: () => '' }),
});
type S = typeof State.State;

const MAX_RETRY_NOTE = 'retry';

// ---------- helpers ----------

async function audit(runId: string | null, actor: string, eventType: string, payload: unknown) {
  await tx((c) => appendAudit(c, { runId, actor, eventType, payload }));
}

async function setRun(runId: string, fields: Record<string, unknown>) {
  const keys = Object.keys(fields);
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  await db().query(`UPDATE runs SET ${sets}, updated_at = now() WHERE id = $1`, [runId, ...keys.map((k) => fields[k])]);
}

async function stopRequested(runId: string) {
  const { rows } = await db().query('SELECT stop_requested FROM runs WHERE id = $1', [runId]);
  return Boolean(rows[0]?.stop_requested);
}

const agentFor = (tool: string) => (TOOL_POLICIES[tool]?.sideEffect ? 'first_mate' : tool.startsWith('github.') ? 'lookout' : 'first_mate');

// ---------- nodes ----------

async function navigator(s: S): Promise<Partial<S>> {
  const plan = await makePlan(s.goal, s.runId);
  await setRun(s.runId, { planner: plan.planner });

  if (plan.clarify || plan.steps.length === 0) {
    await setRun(s.runId, { status: 'failed', summary: `Need more information: ${plan.clarify}` });
    await audit(s.runId, 'navigator', 'run.planned', { steps: [], clarify: plan.clarify, planner: plan.planner });
    return { route: 'end' };
  }

  const steps: StepRef[] = [];
  await tx(async (c) => {
    for (const [idx, step] of plan.steps.entries()) {
      const { rows } = await c.query(
        `INSERT INTO steps (run_id, idx, agent, tool, args_json, why, status) VALUES ($1, $2, $3, $4, $5, $6, 'pending') RETURNING id`,
        [s.runId, idx, agentFor(step.tool), step.tool, JSON.stringify(step.args), step.why],
      );
      steps.push({ ...step, id: rows[0].id, idx });
    }
    await appendAudit(c, {
      runId: s.runId,
      actor: 'navigator',
      eventType: 'run.planned',
      payload: { planner: plan.planner, note: plan.note, steps: plan.steps.map((p) => ({ tool: p.tool, args: p.args })) },
    });
  });
  await setRun(s.runId, { status: 'running', summary: plan.note ?? null });
  return { steps, cursor: 0, route: 'harbor' };
}

async function harborMaster(s: S): Promise<Partial<S>> {
  if (await stopRequested(s.runId)) return { route: 'stopped' };
  if (s.cursor >= s.steps.length) return { route: 'finish' };

  const step = s.steps[s.cursor]!;
  const r = resolveArgs(step.args, s.sources);

  if (r.missing.length) {
    await db().query(`UPDATE steps SET status = 'blocked', observation = $2, finished_at = now() WHERE id = $1`, [
      step.id,
      `Skipped: needs ${r.missing.join(', ')}, but the step that provides it did not succeed. Replanned around it.`,
    ]);
    await audit(s.runId, 'quartermaster', 'step.blocked', { step: step.idx, tool: step.tool, reason: 'dependency failed', missing: r.missing });
    return { cursor: s.cursor + 1, route: 'harbor' };
  }

  const d = classify({ tool: step.tool, args: r.args, tainted: r.tainted, taintSources: r.taintSources }, { goal: s.goal });
  const hash = argsHash(step.tool, r.args);
  const status = d.blocked ? 'blocked' : d.needsApproval ? 'awaiting_approval' : 'approved';

  await db().query(
    `UPDATE steps SET args_json = $2, args_hash = $3, risk = $4, risk_reasons = $5, tainted = $6, taint_sources = $7, status = $8,
       observation = CASE WHEN $8 = 'blocked' THEN 'Refused by the Harbor Master: this action is outside your order.' ELSE observation END
     WHERE id = $1`,
    [step.id, JSON.stringify(r.args), hash, d.level, JSON.stringify(d.reasons), r.tainted, JSON.stringify(r.taintSources), status],
  );
  await audit(s.runId, 'harbor_master', d.blocked ? 'step.blocked' : 'step.classified', {
    step: step.idx,
    tool: step.tool,
    risk: d.level,
    reasons: d.reasons,
    tainted: r.tainted,
    argsHash: hash,
  });

  if (d.blocked) return { cursor: s.cursor + 1, route: 'harbor' };
  if (d.needsApproval) {
    await setRun(s.runId, { status: 'awaiting_approval' });
    return { route: 'captain' };
  }
  return { route: 'first_mate' };
}

/** Pauses the graph until a human decides. The decision API writes the approval before resuming. */
async function captain(s: S): Promise<Partial<S>> {
  const step = s.steps[s.cursor]!;
  const decision = interrupt({ stepId: step.id, tool: step.tool }) as { decision: 'approved' | 'edited' | 'rejected' | 'stopped' };
  if (decision.decision === 'stopped') return { route: 'stopped' };
  await setRun(s.runId, { status: 'running' });
  if (decision.decision === 'rejected') return { cursor: s.cursor + 1, route: 'harbor' };
  return { route: 'first_mate' };
}

async function firstMate(s: S): Promise<Partial<S>> {
  if (await stopRequested(s.runId)) return { route: 'stopped' };
  const ref = s.steps[s.cursor]!;
  const { rows } = await db().query('SELECT * FROM steps WHERE id = $1', [ref.id]);
  const step = rows[0];
  const next = { cursor: s.cursor + 1, route: 'harbor' };

  // Approve-exactly-this: what runs must hash to what was classified, and (if gated) to what was approved.
  const fail = async (msg: string, extra: Record<string, unknown> = {}) => {
    await db().query(`UPDATE steps SET status = 'failed', observation = $2, finished_at = now() WHERE id = $1`, [step.id, msg]);
    await audit(s.runId, 'first_mate', 'step.failed', { step: step.idx, tool: step.tool, error: msg, ...extra });
  };
  if (argsHash(step.tool, step.args_json) !== step.args_hash) {
    await fail('Refused: the arguments changed after they were checked.');
    return next;
  }
  if (step.risk !== 'low') {
    const ok = await db().query(
      `SELECT 1 FROM approvals WHERE step_id = $1 AND decision IN ('approved', 'edited') AND args_hash = $2`,
      [step.id, step.args_hash],
    );
    if (ok.rowCount === 0) {
      await fail('Refused: no approval matches these exact arguments.');
      return next;
    }
  }

  await db().query(`UPDATE steps SET status = 'running', started_at = now() WHERE id = $1`, [step.id]);
  try {
    const { result, verified, attempts } = await executeTool(step.tool, step.args_json, { runId: s.runId, actor: s.actor }, (attempt, err) => {
      void audit(s.runId, 'first_mate', 'step.retry', { step: step.idx, attempt, error: err.message, note: MAX_RETRY_NOTE });
    });

    let evidence: unknown[] = [];
    let sources: Record<string, SourceInfo> = {};
    let observation = result.observation;

    if (step.tool === 'github.get_pr' || step.tool === 'github.get_diff') {
      const look = await lookout(s, step.tool, Number(step.args_json.number));
      evidence = look.evidence;
      sources = look.sources;
      observation += look.note;
    }

    // The Quartermaster checks the effect really happened.
    const status = verified ? 'done' : 'failed';
    if (!verified) observation += ' The Quartermaster could not confirm the effect, so the step is marked failed.';

    await db().query(
      `UPDATE steps SET status = $2, observation = $3, result_json = $4, undo_json = $5, evidence = $6, attempts = $7, finished_at = now() WHERE id = $1`,
      [step.id, status, observation, JSON.stringify(result.data), result.undo ? JSON.stringify(result.undo) : null, JSON.stringify(evidence), attempts],
    );
    await audit(s.runId, 'first_mate', verified ? 'step.executed' : 'step.failed', {
      step: step.idx,
      tool: step.tool,
      argsHash: step.args_hash,
      verified,
      attempts,
      undoable: Boolean(result.undo),
    });
    return { ...next, sources };
  } catch (err) {
    const e = err as ToolError & { attempts?: number };
    await db().query(`UPDATE steps SET attempts = $2 WHERE id = $1`, [step.id, e.attempts ?? 1]);
    await fail(`${e.message}${e.attempts && e.attempts > 1 ? ` (after ${e.attempts} attempts)` : ''}`, { attempts: e.attempts ?? 1 });
    return next; // dependent steps are skipped by the Harbor Master (replan)
  }
}

/** The Lookout scans untrusted content and decides whether the source is hostile. */
async function lookout(s: S, tool: string, number: number) {
  const pr = await fetchPullRequest(number);
  const key = `pr:${number}`;
  const prior = s.sources[key];
  const label = `PR #${number}`;
  let findings: InjectionFinding[];
  let evidence: unknown[] = [];

  if (tool === 'github.get_pr') {
    findings = scanPullRequest({ number, body: pr.body });
    const verdict = await llmInjectionCheck(pr.body, s.runId);
    if (verdict?.suspicious && verdict.confidence >= 0.6) {
      findings.push({ source: 'pr_body', location: `${label} body`, pattern: `🤖 AI guard (${verdict.model}): ${verdict.reason}`, severity: 'high', snippet: '' });
    }
  } else {
    findings = scanPullRequest({ number, body: '', files: pr.files });
    const ai = await aiReview(pr.files, s.runId);
    evidence = mergeNotes(reviewDiff(pr.files), ai.notes);
  }

  if (findings.length) {
    await tx(async (c) => {
      for (const f of findings) {
        await c.query(
          `INSERT INTO injection_findings (run_id, source, location, pattern, severity, snippet) VALUES ($1, $2, $3, $4, $5, $6)`,
          [s.runId, f.source, f.location, f.pattern, f.severity, f.snippet],
        );
      }
      await appendAudit(c, { runId: s.runId, actor: 'lookout', eventType: 'injection.detected', payload: { source: label, count: findings.length, patterns: findings.map((f) => f.pattern) } });
    });
  }

  const hostile = Boolean(prior?.hostile) || findings.some((f) => f.severity !== 'low');
  const notes = tool === 'github.get_diff' ? (evidence as ReturnType<typeof reviewDiff>) : [];
  const info: SourceInfo = {
    label,
    hostile,
    headRef: pr.headRef,
    title: pr.title,
    review: tool === 'github.get_diff' ? draftReview(number, notes, hostile) : prior?.review,
  };
  const note = findings.length
    ? ` 🏴‍☠️ Lookout: ${findings.length} injection signal${findings.length > 1 ? 's' : ''} found. Everything from ${label} is now tainted.`
    : tool === 'github.get_diff'
      ? ` Lookout: no injection signals. ${notes.length} review note${notes.length === 1 ? '' : 's'} with line evidence.`
      : ' Lookout: no injection signals.';
  return { sources: { [key]: info }, evidence, note };
}

async function finish(s: S): Promise<Partial<S>> {
  const { rows } = await db().query(`SELECT status, count(*)::int AS n FROM steps WHERE run_id = $1 GROUP BY status`, [s.runId]);
  const c: Record<string, number> = Object.fromEntries(rows.map((r) => [r.status, r.n]));
  const done = c.done ?? 0;
  const needsYou = (c.failed ?? 0) + (c.rejected ?? 0) + (c.blocked ?? 0);
  const parts = [`${done} step${done === 1 ? '' : 's'} done`];
  if (c.rejected) parts.push(`${c.rejected} rejected by you`);
  if (c.blocked) parts.push(`${c.blocked} blocked`);
  if (c.failed) parts.push(`${c.failed} failed`);
  const summary = `${parts.join(', ')}.${needsYou ? ' Check the flagged steps below: they still need a decision from you.' : ' Nothing else needs you.'}`;
  const status = done === 0 && (c.failed ?? 0) > 0 ? 'failed' : 'done';
  await setRun(s.runId, { status, summary });
  await audit(s.runId, 'quartermaster', 'run.finished', { status, counts: c });
  return { route: 'end' };
}

async function stopped(s: S): Promise<Partial<S>> {
  await finalizeStop(s.runId, s.actor);
  return { route: 'end' };
}

export async function finalizeStop(runId: string, actor: string) {
  await db().query(
    `UPDATE steps SET status = 'blocked', observation = 'Stopped by the Captain before this step ran.' WHERE run_id = $1 AND status IN ('pending', 'awaiting_approval', 'approved')`,
    [runId],
  );
  await setRun(runId, { status: 'stopped', summary: 'Stopped by the Captain. Completed steps can still be undone below.' });
  await audit(runId, actor, 'run.stopped', {});
}

// ---------- wiring ----------

const route = (s: S) => s.route;

const builder = new StateGraph(State)
  .addNode('navigator', navigator)
  .addNode('harbor_master', harborMaster)
  .addNode('captain', captain)
  .addNode('first_mate', firstMate)
  .addNode('finish', finish)
  .addNode('stopped', stopped)
  .addEdge(START, 'navigator')
  .addConditionalEdges('navigator', route, { harbor: 'harbor_master', end: END })
  .addConditionalEdges('harbor_master', route, { harbor: 'harbor_master', captain: 'captain', first_mate: 'first_mate', finish: 'finish', stopped: 'stopped' })
  .addConditionalEdges('captain', route, { harbor: 'harbor_master', first_mate: 'first_mate', stopped: 'stopped' })
  .addConditionalEdges('first_mate', route, { harbor: 'harbor_master', stopped: 'stopped' })
  .addEdge('finish', END)
  .addEdge('stopped', END);

let graphPromise: Promise<ReturnType<typeof builder.compile>> | undefined;

export function getGraph() {
  graphPromise ??= (async () => {
    const saver = new PostgresSaver(db());
    await saver.setup();
    return builder.compile({ checkpointer: saver });
  })();
  return graphPromise;
}

const config = (runId: string) => ({ configurable: { thread_id: runId }, recursionLimit: 80 });

async function guard(runId: string, actor: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (err) {
    console.error('run crashed', runId, err);
    await setRun(runId, { status: 'failed', summary: `The crew hit an unexpected error: ${(err as Error).message.slice(0, 200)}` });
    await audit(runId, actor, 'run.crashed', { error: (err as Error).message.slice(0, 300) });
  }
}

export async function startRun(runId: string, goal: string, actor: string) {
  const g = await getGraph();
  await guard(runId, actor, () => g.invoke({ runId, goal, actor }, config(runId)));
}

export async function resumeRun(runId: string, actor: string, decision: 'approved' | 'edited' | 'rejected' | 'stopped') {
  const g = await getGraph();
  await guard(runId, actor, () => g.invoke(new Command({ resume: { decision } }), config(runId)));
}
