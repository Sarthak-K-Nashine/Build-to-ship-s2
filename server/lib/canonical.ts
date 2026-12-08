import { createHash } from 'node:crypto';

/**
 * Deterministic JSON: object keys sorted at every depth, so the same value
 * always hashes the same no matter how it was built or read back from Postgres.
 */
export function canonicalJSON(value: unknown): string {
  return JSON.stringify(sortDeep(value));
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as object).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = sortDeep(v);
    }
    return out;
  }
  return value;
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** Hash of a tool call's arguments. Approvals are bound to this value. */
export function argsHash(tool: string, args: unknown): string {
  return sha256(canonicalJSON({ tool, args }));
}
