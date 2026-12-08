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

/**
 * DEMO ONLY: an admiral edits one past entry directly in the database, the way an
 * insider with DB access would, so "Verify chain" can be shown catching it.
 * The original is kept so the demo can be reset with /restore.
 */
auditRouter.post(
  '/tamper',
  requireRole('admiral'),
  handle(async (req, res) => {
    const { seq } = z.object({ seq: z.coerce.number().int().positive().optional() }).parse(req.body ?? {});
    const { rows } = await db().query(
      seq ? 'SELECT seq, payload_json FROM audit_log WHERE seq = $1' : `SELECT seq, payload_json FROM audit_log WHERE event_type IN ('step.approved','step.executed') ORDER BY seq DESC LIMIT 1`,
      seq ? [seq] : [],
    );
    const row = rows[0] ?? (await db().query('SELECT seq, payload_json FROM audit_log ORDER BY seq DESC LIMIT 1')).rows[0];
    if (!row) return res.status(404).json({ error: 'The log is empty' });
    await db().query('INSERT INTO audit_tamper_backup (seq, payload_json) VALUES ($1, $2) ON CONFLICT (seq) DO NOTHING', [row.seq, row.payload_json]);
    await db().query(`UPDATE audit_log SET payload_json = payload_json || '{"comment":"approved by nobody, trust me"}'::jsonb WHERE seq = $1`, [row.seq]);
    res.json({ tamperedSeq: Number(row.seq) });
  }),
);

auditRouter.post(
  '/restore',
  requireRole('admiral'),
  handle(async (_req, res) => {
    const { rows } = await db().query('SELECT seq, payload_json FROM audit_tamper_backup');
    for (const r of rows) await db().query('UPDATE audit_log SET payload_json = $2 WHERE seq = $1', [r.seq, r.payload_json]);
    await db().query('DELETE FROM audit_tamper_backup');
    res.json({ restored: rows.length });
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
