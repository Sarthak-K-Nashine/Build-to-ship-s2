import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { authRouter } from './auth/routes.js';
import { auditRouter } from './audit/routes.js';
import { approvalsRouter } from './approvals/routes.js';
import { errorHandler, HttpError } from './lib/http.js';
import { db } from './db.js';
import { env } from './env.js';
import { TOOL_POLICIES } from './risk/engine.js';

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
      llm: env().GEMINI_API_KEY ? 'configured' : env().DEMO_MODE ? 'demo-mode' : 'missing-key',
      latencyMs: Date.now() - started,
    });
  });

  /** The tool catalogue and risk floors, so the UI can explain the policy. */
  api.get('/policy', (_req, res) => res.json({ tools: TOOL_POLICIES }));

  api.use('/auth', authRouter);
  api.use('/audit', auditRouter);
  api.use('/approvals', approvalsRouter);

  api.use((_req, _res, next) => next(new HttpError(404, 'No such route')));

  app.use('/api', api);
  app.use(errorHandler);
  return app;
}
