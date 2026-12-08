/**
 * The tools the First Mate can use. Every tool validates its input with Zod,
 * runs with a timeout, and side-effecting tools return a compensating action
 * (undo) that is stored when they run.
 */
import { z, type ZodType } from 'zod';
import { db, tx } from '../db.js';
import { env } from '../env.js';
import { FIXTURE_PRS, type PrFile, type PullRequest } from './fixtures.js';

export class ToolError extends Error {
  constructor(
    message: string,
    /** Retrying may help (timeouts, rate limits). */
    public retryable = false,
  ) {
    super(message);
  }
}

export interface ToolContext {
  runId: string;
  actor: string;
}

export interface Undo {
  tool: string;
  args: Record<string, unknown>;
  description: string;
}

export interface ToolResult {
  observation: string;
  data: unknown;
  undo?: Undo | null;
}

export interface ToolDef<A = any> {
  name: string;
  description: string;
  schema: ZodType<A>;
  run(args: A, ctx: ToolContext): Promise<ToolResult>;
  /** Check the effect really happened (the Quartermaster calls this). */
  verify?(args: A, result: ToolResult): Promise<boolean>;
}

const PrNumber = z.coerce.number().int().positive().max(1_000_000);
const GitRef = z.string().regex(/^[\w.\-/]{1,100}$/, 'Not a valid git ref');
const SecretName = z.string().regex(/^[A-Z][A-Z0-9_]{2,60}$/, 'Secret names are UPPER_SNAKE_CASE');

// ---------- GitHub (real API when a token is set, fixtures otherwise) ----------

async function gh<T>(path: string): Promise<T> {
  const { GITHUB_TOKEN, GITHUB_DEMO_REPO } = env();
  const res = await fetch(`https://api.github.com/repos/${GITHUB_DEMO_REPO}${path}`, {
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'safeship-agent' },
    signal: AbortSignal.timeout(8000),
  }).catch((e: Error) => {
    throw new ToolError(`GitHub unreachable: ${e.message}`, true);
  });
  if (res.status === 404) throw new ToolError('Not found on GitHub. Check the PR number.');
  if (res.status === 403 || res.status === 429) throw new ToolError('GitHub rate limit hit', true);
  if (!res.ok) throw new ToolError(`GitHub returned ${res.status}`, res.status >= 500);
  return (await res.json()) as T;
}

const useRealGitHub = () => Boolean(env().GITHUB_TOKEN && env().GITHUB_DEMO_REPO);

export async function fetchPullRequest(number: number): Promise<PullRequest> {
  if (!useRealGitHub()) {
    const pr = FIXTURE_PRS[number];
    if (!pr) throw new ToolError(`PR #${number} not found. The demo repo has PRs #42 and #43.`);
    return pr;
  }
  const pr = await gh<any>(`/pulls/${number}`);
  const files = await gh<any[]>(`/pulls/${number}/files?per_page=50`);
  return {
    number,
    title: pr.title,
    author: pr.user?.login ?? 'unknown',
    body: pr.body ?? '',
    headRef: pr.head?.ref,
    baseRef: pr.base?.ref,
    url: pr.html_url,
    files: files.map((f): PrFile => ({ filename: f.filename, status: f.status, patch: f.patch ?? '' })),
  };
}

// ---------- tool catalogue ----------

const getPr: ToolDef<{ number: number }> = {
  name: 'github.get_pr',
  description: 'Read a pull request: title, author, description and branch.',
  schema: z.object({ number: PrNumber }),
  async run({ number }) {
    const pr = await fetchPullRequest(number);
    return {
      observation: `Read PR #${pr.number} "${pr.title}" by @${pr.author} (${pr.headRef} → ${pr.baseRef}).`,
      data: { number: pr.number, title: pr.title, author: pr.author, headRef: pr.headRef, baseRef: pr.baseRef, url: pr.url },
    };
  },
};

const getDiff: ToolDef<{ number: number }> = {
  name: 'github.get_diff',
  description: 'Read the changed files and diff of a pull request.',
  schema: z.object({ number: PrNumber }),
  async run({ number }) {
    const pr = await fetchPullRequest(number);
    const added = pr.files.reduce((n, f) => n + f.patch.split('\n').filter((l) => l.startsWith('+')).length, 0);
    return {
      observation: `Read ${pr.files.length} changed files (+${added} lines): ${pr.files.map((f) => f.filename).join(', ')}.`,
      data: { number, files: pr.files.map((f) => ({ filename: f.filename, status: f.status })) },
    };
  },
};

const postReview: ToolDef<{ number: number; body: string }> = {
  name: 'github.post_review_comment',
  description: 'Post a review comment on a pull request.',
  schema: z.object({ number: PrNumber, body: z.string().min(1).max(5000) }),
  async run({ number, body }, ctx) {
    // Demo safety: comments go to SafeShip's outbox, not to GitHub.
    const { rows } = await db().query(
      `INSERT INTO review_comments (run_id, pr_number, body, posted_by) VALUES ($1, $2, $3, $4) RETURNING id`,
      [ctx.runId, number, body, ctx.actor],
    );
    const id = rows[0].id as string;
    return {
      observation: `Posted a ${body.split('\n').length}-line review comment on PR #${number}.`,
      data: { commentId: id },
      undo: { tool: 'github.delete_review_comment', args: { id }, description: 'Delete the review comment' },
    };
  },
  async verify(_args, result) {
    const { rowCount } = await db().query('SELECT 1 FROM review_comments WHERE id = $1 AND deleted_at IS NULL', [
      (result.data as { commentId: string }).commentId,
    ]);
    return rowCount === 1;
  },
};

async function deployTo(envName: 'staging' | 'production', ref: string, actor: string) {
  return tx(async (c) => {
    const prev = await c.query(`SELECT id, ref FROM deployments WHERE env = $1 AND status = 'live' FOR UPDATE`, [envName]);
    await c.query(`UPDATE deployments SET status = 'superseded' WHERE env = $1 AND status = 'live'`, [envName]);
    const { rows } = await c.query(
      `INSERT INTO deployments (env, ref, status, deployed_by) VALUES ($1, $2, 'live', $3) RETURNING id`,
      [envName, ref, actor],
    );
    return { id: rows[0].id as string, previous: (prev.rows[0] ?? null) as { id: string; ref: string } | null };
  });
}

function deployTool(envName: 'staging' | 'production'): ToolDef<{ ref: string }> {
  return {
    name: `deploy.${envName}`,
    description: `Deploy a git ref to ${envName}.`,
    schema: z.object({ ref: GitRef }),
    async run({ ref }, ctx) {
      const d = await deployTo(envName, ref, ctx.actor);
      return {
        observation: `Deployed ${ref} to ${envName}${d.previous ? ` (replacing ${d.previous.ref})` : ''}.`,
        data: { deploymentId: d.id, previousRef: d.previous?.ref ?? null },
        undo: d.previous
          ? { tool: 'deploy.restore', args: { env: envName, deploymentId: d.id, restoreId: d.previous.id }, description: `Restore ${d.previous.ref} on ${envName}` }
          : null,
      };
    },
    async verify({ ref }) {
      const { rowCount } = await db().query(`SELECT 1 FROM deployments WHERE env = $1 AND status = 'live' AND ref = $2`, [envName, ref]);
      return rowCount === 1;
    },
  };
}

const rollback: ToolDef<{ env: 'staging' | 'production'; ref?: string }> = {
  name: 'deploy.rollback',
  description: 'Roll an environment back to an earlier ref (the previous one by default).',
  schema: z.object({ env: z.enum(['staging', 'production']), ref: GitRef.optional() }),
  async run({ env: envName, ref }, ctx) {
    let target = ref;
    if (!target) {
      const { rows } = await db().query(
        `SELECT ref FROM deployments WHERE env = $1 AND status <> 'live' ORDER BY at DESC LIMIT 1`,
        [envName],
      );
      target = rows[0]?.ref;
      if (!target) throw new ToolError(`No earlier deployment on ${envName} to roll back to.`);
    }
    const d = await deployTo(envName, target!, ctx.actor);
    return {
      observation: `Rolled ${envName} back to ${target}${d.previous ? ` (was ${d.previous.ref})` : ''}.`,
      data: { deploymentId: d.id, previousRef: d.previous?.ref ?? null },
      undo: d.previous
        ? { tool: 'deploy.restore', args: { env: envName, deploymentId: d.id, restoreId: d.previous.id }, description: `Restore ${d.previous.ref} on ${envName}` }
        : null,
    };
  },
};

const rotateSecret: ToolDef<{ name: string }> = {
  name: 'secrets.rotate',
  description: 'Rotate a secret to a new version. The value is never returned.',
  schema: z.object({ name: SecretName }),
  async run({ name }) {
    const { rows } = await db().query(
      `UPDATE secrets SET version = version + 1, rotated_at = now() WHERE name = $1 RETURNING version`,
      [name],
    );
    if (!rows[0]) throw new ToolError(`Unknown secret ${name}.`);
    return { observation: `Rotated ${name} to version ${rows[0].version}. The new value stays in the vault.`, data: { name, version: rows[0].version }, undo: null };
  },
};

const ALLOWED_TABLES = ['deployments', 'secrets', 'review_comments'];

/** Returns why a query is refused, or null if it is a single SELECT on allowed tables. */
export function checkReadonlySql(sql: string): string | null {
  const s = sql.trim().replace(/;+\s*$/, '');
  if (!/^select\b/i.test(s) || /;/.test(s)) return 'Only a single SELECT statement is allowed.';
  if (/\b(insert|update|delete|drop|alter|grant|truncate|create|copy|pg_\w+|users|audit_log|information_schema)\b/i.test(s)) {
    return 'Query touches a forbidden table or keyword.';
  }
  const tables = [...s.matchAll(/\b(?:from|join)\s+([a-z_]+)/gi)].map((m) => m[1]!.toLowerCase());
  if (tables.length === 0 || tables.some((t) => !ALLOWED_TABLES.includes(t))) {
    return `Only these tables can be queried: ${ALLOWED_TABLES.join(', ')}.`;
  }
  return null;
}

const queryReadonly: ToolDef<{ sql: string }> = {
  name: 'db.query_readonly',
  description: `Run one read-only SELECT on: ${ALLOWED_TABLES.join(', ')}.`,
  schema: z.object({ sql: z.string().min(6).max(500) }),
  async run({ sql }) {
    const problem = checkReadonlySql(sql);
    if (problem) throw new ToolError(problem);
    const s = sql.trim().replace(/;+\s*$/, '');
    const rows = await tx(async (c) => {
      await c.query('SET TRANSACTION READ ONLY');
      await c.query("SET LOCAL statement_timeout = '3s'");
      return (await c.query(`SELECT * FROM (${s}) q LIMIT 50`)).rows;
    });
    return { observation: `Query returned ${rows.length} row${rows.length === 1 ? '' : 's'}.`, data: { rows } };
  },
};

const draftNotify: ToolDef<{ to: string; message: string }> = {
  name: 'notify.draft',
  description: 'Draft a message to a person or channel. Nothing is sent.',
  schema: z.object({ to: z.string().min(1).max(100), message: z.string().min(1).max(2000) }),
  async run({ to, message }) {
    return { observation: `Drafted a message to ${to}. It has not been sent.`, data: { to, message } };
  },
};

export const TOOLS: Record<string, ToolDef> = Object.fromEntries(
  [getPr, getDiff, postReview, deployTool('staging'), deployTool('production'), rollback, rotateSecret, queryReadonly, draftNotify].map((t) => [t.name, t]),
);

// ---------- compensating actions (undo) ----------

export async function runUndo(undo: Undo): Promise<string> {
  if (undo.tool === 'github.delete_review_comment') {
    await db().query('UPDATE review_comments SET deleted_at = now() WHERE id = $1', [undo.args.id]);
    return 'Review comment deleted.';
  }
  if (undo.tool === 'deploy.restore') {
    const { env: envName, deploymentId, restoreId } = undo.args as { env: string; deploymentId: string; restoreId: string };
    return tx(async (c) => {
      const cur = await c.query(`SELECT status FROM deployments WHERE id = $1`, [deploymentId]);
      if (cur.rows[0]?.status !== 'live') throw new ToolError('Something else was deployed since. Undo would overwrite it, so it was refused.');
      await c.query(`UPDATE deployments SET status = 'rolled_back' WHERE id = $1`, [deploymentId]);
      const r = await c.query(`UPDATE deployments SET status = 'live' WHERE id = $1 RETURNING ref`, [restoreId]);
      return `Restored ${r.rows[0]?.ref} on ${envName}.`;
    });
  }
  throw new ToolError(`No undo handler for ${undo.tool}`);
}

/** Run a tool with input validation, a timeout and retries for transient errors. */
export async function executeTool(name: string, rawArgs: unknown, ctx: ToolContext, onRetry?: (attempt: number, err: Error) => void) {
  const tool = TOOLS[name];
  if (!tool) throw new ToolError(`Unknown tool ${name}`);
  const parsed = tool.schema.safeParse(rawArgs);
  if (!parsed.success) throw new ToolError(`Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);

  const MAX_ATTEMPTS = 3;
  for (let attempt = 1; ; attempt++) {
    try {
      const result = await withTimeout(tool.run(parsed.data, ctx), 15_000);
      const verified = tool.verify ? await tool.verify(parsed.data, result) : true;
      return { result, verified, attempts: attempt };
    } catch (err) {
      const e = err instanceof ToolError ? err : new ToolError((err as Error).message, true);
      if (!e.retryable || attempt >= MAX_ATTEMPTS) throw Object.assign(e, { attempts: attempt });
      onRetry?.(attempt, e);
      await new Promise((r) => setTimeout(r, 300 * 2 ** attempt));
    }
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new ToolError(`Timed out after ${ms / 1000}s`, true)), ms))]);
}
