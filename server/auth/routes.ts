import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db, tx } from '../db.js';
import { appendAudit } from '../audit/chain.js';
import { HttpError, handle, parseBody } from '../lib/http.js';
import { requireAuth, signToken, type AuthUser } from './jwt.js';

export const authRouter = Router();

const LoginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(200),
});

const RegisterSchema = z.object({
  email: z.string().email().max(200),
  name: z.string().min(1).max(80),
  password: z.string().min(10, 'Use at least 10 characters').max(200),
});

const loginLimiter = rateLimit({ windowMs: 10 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false });

// Same cost as a real check, so response time doesn't reveal which emails exist.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= bcrypt.hash('not-a-real-password', 12));

authRouter.post(
  '/login',
  loginLimiter,
  handle(async (req, res) => {
    const { email, password } = parseBody(LoginSchema, req);
    const { rows } = await db().query(
      'SELECT id, email, name, role, password_hash FROM users WHERE email = $1',
      [email.toLowerCase()],
    );
    const row = rows[0];
    const ok = await bcrypt.compare(password, row?.password_hash ?? (await getDummyHash()));
    if (!row || !ok) throw new HttpError(401, 'Wrong email or password');

    const user: AuthUser = { id: row.id, email: row.email, name: row.name, role: row.role };
    await tx((c) => appendAudit(c, { actor: user.email, eventType: 'user.login', payload: { role: user.role } }));
    res.json({ token: signToken(user), user });
  }),
);

/** Self sign-up always creates a crew member. Captains are promoted by an admiral. */
authRouter.post(
  '/register',
  loginLimiter,
  handle(async (req, res) => {
    const { email, name, password } = parseBody(RegisterSchema, req);
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await db().query(
      `INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, $3, 'crew')
       ON CONFLICT (email) DO NOTHING RETURNING id, email, name, role`,
      [email.toLowerCase(), name, hash],
    );
    if (!rows[0]) throw new HttpError(409, 'That email is already on the crew list');
    const user = rows[0] as AuthUser;
    res.status(201).json({ token: signToken(user), user });
  }),
);

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});
