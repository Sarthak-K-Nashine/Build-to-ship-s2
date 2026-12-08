import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError, type ZodType } from 'zod';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

/** Parse req.body with a Zod schema; throws a 400 with field errors. */
export function parseBody<T>(schema: ZodType<T>, req: Request): T {
  const r = schema.safeParse(req.body);
  if (!r.success) throw new HttpError(400, 'Invalid request', r.error.flatten().fieldErrors);
  return r.data;
}

/** Express 5 forwards rejected promises, but this keeps handler types tidy. */
export const handle =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) =>
    fn(req, res).catch(next);

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Invalid request', details: err.flatten().fieldErrors });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side' });
}
