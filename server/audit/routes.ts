import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { requireAuth, requireRole } from '../auth/jwt.js';
import { handle } from '../lib/http.js';
import { rowFromDb, verifyChain } from './chain.js';

export const auditRouter = Router();
auditRouter.use(requireAuth);

const ListQuery = z.object({
  runId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

auditRouter.get(
  '/',
  handle(async (req, res) => {
    const q = ListQuery.parse(req.query);
    const { rows } = await db().query(
      `SELECT * FROM audit_log WHERE ($1::uuid IS NULL OR run_id = $1) ORDER BY seq DESC LIMIT $2`,
      [q.runId ?? null, q.limit],
    );
    res.json({ entries: rows.map(rowFromDb) });
  }),
);

/** Recompute every hash from genesis. Captains and up can run it. */
auditRouter.post(
  '/verify',
  requireRole('captain'),
  handle(async (_req, res) => {
    const { rows } = await db().query('SELECT * FROM audit_log ORDER BY seq ASC');
    res.json(verifyChain(rows.map(rowFromDb)));
  }),
);
