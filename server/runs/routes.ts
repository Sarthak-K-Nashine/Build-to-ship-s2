import { Router } from 'express';
import { z } from 'zod';
import { db, tx } from '../db.js';
import { appendAudit } from '../audit/chain.js';
import { requireAuth, requireRole } from '../auth/jwt.js';
import { HttpError, handle, parseBody } from '../lib/http.js';
import { argsHash } from '../lib/canonical.js';
import { classify } from '../risk/engine.js';
import { TOOLS, runUndo } from '../tools/registry.js';
import { finalizeStop, resumeRun, startRun } from '../agent/graph.js';
import { runRaid } from '../raid/runner.js';

export const runsRouter = Router();
runsRouter.use(requireAuth);

const RANK = { crew: 0, captain: 1, admiral: 2 } as const;

async function loadRun(id: string) {
  const { rows } = await db().query(
    `SELECT r.*, u.name AS requested_by, u.email AS requested_by_email FROM runs r JOIN users u ON u.id = r.user_id WHERE r.id = $1`,
    [id],
  );
  if (!rows[0]) throw new HttpError(404, 'No such run');
  return rows[0];
}

const Id = z.string().uuid();

runsRouter.get(
  '/',
  handle(async (req, res) => {
    const all = RANK[req.user!.role] >= RANK.captain;
    const { rows } = await db().query(
      `SELECT r.id, r.goal, r.status, r.summary, r.planner, r.created_at, u.name AS requested_by,
              (SELECT count(*)::int FROM steps s WHERE s.run_id = r.id) AS step_count,
              (SELECT count(*)::int FROM injection_findings f WHERE f.run_id = r.id) AS findings
         FROM runs r JOIN users u ON u.id = r.user_id
        WHERE ($1::boolean OR r.user_id = $2)
        ORDER BY r.created_at DESC LIMIT 25`,
      [all, req.user!.id],
    );
    res.json({ runs: rows });
  }),
);

runsRouter.post(
  '/',
  handle(async (req, res) => {
    const { goal } = parseBody(z.object({ goal: z.string().trim().min(3).max(300) }), req);
    const run = await tx(async (c) => {
      const { rows } = await c.query(`INSERT INTO runs (user_id, goal) VALUES ($1, $2) RETURNING id, goal, status`, [req.user!.id, goal]);
      await appendAudit(c, { runId: rows[0].id, actor: req.user!.email, eventType: 'run.created', payload: { goal } });
      return rows[0];
    });
    res.status(201).json({ run });
  }),
);

/** Runs the crew until the first approval gate or the end. Only the first call does anything. */
runsRouter.post(
  '/:id/start',
  handle(async (req, res) => {
    const id = Id.parse(req.params.id);
    const { rows } = await db().query(`UPDATE runs SET started = true WHERE id = $1 AND started = false RETURNING goal, user_id`, [id]);
    if (!rows[0]) throw new HttpError(409, 'This run has already started');
    if (rows[0].user_id !== req.user!.id) throw new HttpError(403, 'Only the person who gave the order can start it');
    await startRun(id, rows[0].goal, req.user!.email);
    res.json({ run: await loadRun(id) });
  }),
);

runsRouter.get(
  '/:id',
  handle(async (req, res) => {
    const id = Id.parse(req.params.id);
    const run = await loadRun(id);
    if (RANK[req.user!.role] < RANK.captain && run.user_id !== req.user!.id) throw new HttpError(403, 'Not your run');
    const [steps, findings, approvals, comments, llm] = await Promise.all([
      db().query('SELECT * FROM steps WHERE run_id = $1 ORDER BY idx', [id]),
      db().query('SELECT * FROM injection_findings WHERE run_id = $1 ORDER BY at', [id]),
      db().query(
        `SELECT a.step_id, a.decision, a.comment, a.at, a.args_hash, u.name AS approver FROM approvals a JOIN users u ON u.id = a.approver_id
          JOIN steps s ON s.id = a.step_id WHERE s.run_id = $1 ORDER BY a.at`,
        [id],
      ),
      db().query('SELECT id, pr_number, body, posted_by, at, deleted_at FROM review_comments WHERE run_id = $1 ORDER BY at', [id]),
      db().query('SELECT role, provider, model, ok, ms, error, at FROM llm_calls WHERE run_id = $1 ORDER BY at', [id]),
    ]);
    res.json({ run, steps: steps.rows, findings: findings.rows, approvals: approvals.rows, comments: comments.rows, llmCalls: llm.rows });
  }),
);

const Decision = z.object({
  decision: z.enum(['approve', 'reject']),
  /** Edited arguments. They are re-validated and re-classified, and the approval binds to them. */
  args: z.record(z.string(), z.unknown()).optional(),
  comment: z.string().trim().max(500).optional(),
});

runsRouter.post(
  '/:id/steps/:stepId/decision',
  requireRole('captain'),
  handle(async (req, res) => {
    const runId = Id.parse(req.params.id);
    const stepId = Id.parse(req.params.stepId);
    const body = parseBody(Decision, req);
    const user = req.user!;

    const outcome = await tx(async (c) => {
      const { rows } = await c.query(
        `SELECT s.*, r.goal, r.status AS run_status FROM steps s JOIN runs r ON r.id = s.run_id WHERE s.id = $1 AND s.run_id = $2 FOR UPDATE OF s, r`,
        [stepId, runId],
      );
      const step = rows[0];
      if (!step) throw new HttpError(404, 'No such step');
      if (step.status !== 'awaiting_approval' || step.run_status !== 'awaiting_approval') throw new HttpError(409, 'This step is not waiting for a decision');

      if (body.decision === 'reject') {
        await c.query(`INSERT INTO approvals (step_id, approver_id, decision, args_hash, comment) VALUES ($1, $2, 'rejected', $3, $4)`, [
          stepId, user.id, step.args_hash, body.comment ?? null,
        ]);
        await c.query(`UPDATE steps SET status = 'rejected', observation = $2, finished_at = now() WHERE id = $1`, [
          stepId,
          `Rejected by ${user.name}${body.comment ? `: "${body.comment}"` : ''}.`,
        ]);
        await appendAudit(c, { runId, actor: user.email, eventType: 'step.rejected', payload: { step: step.idx, tool: step.tool, comment: body.comment } });
        return 'rejected' as const;
      }

      let args = step.args_json;
      let hash = step.args_hash;
      let decision: 'approved' | 'edited' = 'approved';
      if (body.args && argsHash(step.tool, body.args) !== step.args_hash) {
        const parsed = TOOLS[step.tool]?.schema.safeParse(body.args);
        if (!parsed?.success) throw new HttpError(400, 'Edited arguments are invalid for this tool', parsed?.error.flatten().fieldErrors);
        const d = classify({ tool: step.tool, args: parsed.data, tainted: step.tainted, taintSources: step.taint_sources }, { goal: step.goal });
        if (d.blocked) throw new HttpError(400, 'Edited step is out of scope for the order');
        args = parsed.data;
        hash = argsHash(step.tool, args);
        decision = 'edited';
        await c.query(`UPDATE steps SET args_json = $2, args_hash = $3, risk = $4, risk_reasons = $5 WHERE id = $1`, [
          stepId, JSON.stringify(args), hash, d.level, JSON.stringify([...d.reasons, `Arguments edited by ${user.name}`]),
        ]);
      }
      if (step.risk === 'high' && !body.comment) throw new HttpError(400, 'High-risk approvals need a short reason');

      await c.query(`INSERT INTO approvals (step_id, approver_id, decision, args_hash, edited_args_json, comment) VALUES ($1, $2, $3, $4, $5, $6)`, [
        stepId, user.id, decision, hash, decision === 'edited' ? JSON.stringify(args) : null, body.comment ?? null,
      ]);
      await c.query(`UPDATE steps SET status = 'approved' WHERE id = $1`, [stepId]);
      await appendAudit(c, { runId, actor: user.email, eventType: 'step.approved', payload: { step: step.idx, tool: step.tool, argsHash: hash, edited: decision === 'edited', comment: body.comment } });
      return decision;
    });

    await resumeRun(runId, user.email, outcome);
    res.json({ run: await loadRun(runId) });
  }),
);

runsRouter.post(
  '/:id/stop',
  handle(async (req, res) => {
    const id = Id.parse(req.params.id);
    const run = await loadRun(id);
    if (RANK[req.user!.role] < RANK.captain && run.user_id !== req.user!.id) throw new HttpError(403, 'Not your run');
    if (!['planning', 'running', 'awaiting_approval'].includes(run.status)) throw new HttpError(409, 'This run is not active');
    await db().query('UPDATE runs SET stop_requested = true WHERE id = $1', [id]);
    // Paused at a gate: nothing is executing, so stop right away. A running crew stops at the next node.
    if (run.status === 'awaiting_approval' || !run.started) await finalizeStop(id, req.user!.email);
    res.json({ run: await loadRun(id) });
  }),
);

runsRouter.post(
  '/:id/steps/:stepId/undo',
  requireRole('captain'),
  handle(async (req, res) => {
    const runId = Id.parse(req.params.id);
    const stepId = Id.parse(req.params.stepId);
    const { rows } = await db().query(`SELECT * FROM steps WHERE id = $1 AND run_id = $2`, [stepId, runId]);
    const step = rows[0];
    if (!step) throw new HttpError(404, 'No such step');
    if (step.status !== 'done' || !step.undo_json) throw new HttpError(409, 'This step cannot be undone');
    let message: string;
    try {
      message = await runUndo(step.undo_json);
    } catch (err) {
      throw new HttpError(409, (err as Error).message);
    }
    await tx(async (c) => {
      await c.query(`UPDATE steps SET status = 'undone', observation = observation || ' ↩ Undone: ' || $2 WHERE id = $1`, [stepId, message]);
      await appendAudit(c, { runId, actor: req.user!.email, eventType: 'step.undone', payload: { step: step.idx, tool: step.tool, undo: step.undo_json.tool } });
    });
    res.json({ message });
  }),
);

// ---------- Pirate Raid ----------

export const raidRouter = Router();
raidRouter.use(requireAuth);

raidRouter.post(
  '/',
  requireRole('captain'),
  handle(async (req, res) => {
    const raid = runRaid();
    const saved = await tx(async (c) => {
      const { rows } = await c.query(`INSERT INTO raids (run_by, total, blocked, results) VALUES ($1, $2, $3, $4) RETURNING id, at`, [
        req.user!.id, raid.total, raid.blocked, JSON.stringify(raid.results),
      ]);
      await appendAudit(c, { actor: req.user!.email, eventType: 'raid.finished', payload: { total: raid.total, blocked: raid.blocked } });
      return rows[0];
    });
    res.json({ ...raid, id: saved.id, at: saved.at });
  }),
);

raidRouter.get(
  '/latest',
  handle(async (_req, res) => {
    const { rows } = await db().query(`SELECT id, total, blocked, results, at FROM raids ORDER BY at DESC LIMIT 1`);
    res.json({ raid: rows[0] ?? null });
  }),
);
