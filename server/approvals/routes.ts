import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requireRole } from '../auth/jwt.js';
import { handle } from '../lib/http.js';

/**
 * Approval inbox. Listing is wired now; approve/reject land with the agent
 * graph, because a decision has to resume the paused LangGraph thread.
 */
export const approvalsRouter = Router();
approvalsRouter.use(requireAuth, requireRole('captain'));

approvalsRouter.get(
  '/',
  handle(async (_req, res) => {
    const { rows } = await db().query(
      `SELECT s.id, s.run_id, s.idx, s.agent, s.tool, s.args_json, s.args_hash, s.risk, s.risk_reasons,
              s.tainted, s.taint_sources, s.evidence, r.goal, u.name AS requested_by, r.created_at
         FROM steps s
         JOIN runs r ON r.id = s.run_id
         JOIN users u ON u.id = r.user_id
        WHERE s.status = 'awaiting_approval'
        ORDER BY CASE s.risk WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, r.created_at`,
    );
    res.json({ pending: rows });
  }),
);
