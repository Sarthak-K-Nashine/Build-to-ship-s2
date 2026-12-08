import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../env.js';
import { HttpError } from '../lib/http.js';

export type Role = 'crew' | 'captain' | 'admiral';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const TOKEN_TTL = '8h';

export function signToken(user: AuthUser): string {
  return jwt.sign({ email: user.email, name: user.name, role: user.role }, env().JWT_SECRET, {
    subject: user.id,
    expiresIn: TOKEN_TTL,
    algorithm: 'HS256',
  });
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return next(new HttpError(401, 'Sign in required'));
  try {
    const p = jwt.verify(token, env().JWT_SECRET, { algorithms: ['HS256'] }) as jwt.JwtPayload;
    req.user = { id: String(p.sub), email: p.email, name: p.name, role: p.role };
    next();
  } catch {
    next(new HttpError(401, 'Session expired, sign in again'));
  }
}

/** Role hierarchy: admiral > captain > crew. */
const RANK: Record<Role, number> = { crew: 0, captain: 1, admiral: 2 };

export function requireRole(min: Role) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, 'Sign in required'));
    if (RANK[req.user.role] < RANK[min]) return next(new HttpError(403, `Requires ${min} rank or higher`));
    next();
  };
}
