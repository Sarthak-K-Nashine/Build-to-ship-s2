import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { authRouter } from './auth/routes.js';
import { auditRouter } from './audit/routes.js';
import { approvalsRouter } from './approvals/routes.js';
import { raidRouter, runsRouter } from './runs/routes.js';
import { errorHandler, HttpError } from './lib/http.js';
import { db } from './db.js';
import { env } from './env.js';
import { TOOL_POLICIES } from './risk/engine.js';
import { llmStatus } from './agent/llm.js';
import { requireAuth } from './auth/jwt.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Vercel's proxy: correct client IP for rate limiting
  app.use(helmet());
  if (env().CORS_ORIGIN) app.use(cors({ origin: env().CORS_ORIGIN.split(',') }));
  app.use(express.json({ limit: '200kb' }));

  const api = express.Router();

  api.get('/health', async (_req, res) => {
    const started = Date.now();
    let dbOk = false;
    try {
      await db().query('SELECT 1');
      dbOk = true;
    } catch {
      /* reported below */
    }
    res.status(dbOk ? 200 : 503).json({
      ok: dbOk,
      db: dbOk ? 'up' : 'down',
      llm: llmStatus().mode,
      latencyMs: Date.now() - started,
    });
  });

  /** Which LLM each crew role uses (OmniRoute first, then Gemini, then rules) plus recent call stats. */
  api.get('/llm/status', requireAuth, async (_req, res, next) => {
    try {
      const { rows } = await db().query(
        `SELECT provider, model, role, count(*)::int AS calls, count(*) FILTER (WHERE ok)::int AS ok, round(avg(ms))::int AS avg_ms
           FROM llm_calls WHERE at > now() - interval '24 hours' GROUP BY provider, model, role ORDER BY calls DESC`,
      );
      res.json({ ...llmStatus(), last24h: rows });
    } catch (err) {
      next(err);
    }
  });

  /** The tool catalogue and risk floors, so the UI can explain the policy. */
  api.get('/policy', (_req, res) => res.json({ tools: TOOL_POLICIES }));

  api.use('/auth', authRouter);
  api.use('/audit', auditRouter);
  api.use('/approvals', approvalsRouter);
  api.use('/runs', runsRouter);
  api.use('/raid', raidRouter);

  api.use((_req, _res, next) => next(new HttpError(404, 'No such route')));

  app.use('/api', api);
  app.use(errorHandler);
  return app;
}
