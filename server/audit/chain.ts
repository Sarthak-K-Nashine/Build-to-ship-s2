import type pg from 'pg';
import { canonicalJSON, sha256 } from '../lib/canonical.js';

export const GENESIS_HASH = '0'.repeat(64);
/** Arbitrary constant key: every audit append serializes on this advisory lock. */
const AUDIT_LOCK_KEY = 74_2026;

export type AuditEventType =
  | 'user.login'
  | 'run.created'
  | 'run.planned'
  | 'run.stopped'
  | 'run.finished'
  | 'step.classified'
  | 'step.blocked'
  | 'step.approved'
  | 'step.rejected'
  | 'step.executed'
  | 'step.failed'
  | 'step.undone'
  | 'injection.detected'
  | 'raid.finished';

export interface AuditEvent {
  seq: number;
  runId: string | null;
  actor: string;
  eventType: AuditEventType | string;
  payload: unknown;
  at: string; // ISO timestamp, part of the hashed content
}

export interface AuditRow extends AuditEvent {
  prevHash: string;
  hash: string;
}

/** hash_n = sha256(hash_{n-1} || canonical(event_n)) */
export function computeHash(prevHash: string, event: AuditEvent): string {
  return sha256(prevHash + canonicalJSON(event));
}

export type VerifyResult =
  | { ok: true; checked: number; head: string }
  | { ok: false; checked: number; brokenAtSeq: number; reason: string };

/** Recompute the whole chain. Pure, so it is unit-tested without a database. */
export function verifyChain(rows: AuditRow[]): VerifyResult {
  let prev = GENESIS_HASH;
  let expectedSeq = 1;
  for (const row of rows) {
    if (row.seq !== expectedSeq) {
      return { ok: false, checked: expectedSeq - 1, brokenAtSeq: row.seq, reason: `Missing entry: expected seq ${expectedSeq}` };
    }
    if (row.prevHash !== prev) {
      return { ok: false, checked: expectedSeq - 1, brokenAtSeq: row.seq, reason: 'prev_hash does not match the previous entry' };
    }
    const { prevHash: _p, hash, ...event } = row;
    if (computeHash(prev, event) !== hash) {
      return { ok: false, checked: expectedSeq - 1, brokenAtSeq: row.seq, reason: 'Entry content was modified after it was written' };
    }
    prev = hash;
    expectedSeq++;
  }
  return { ok: true, checked: rows.length, head: prev };
}

/**
 * Append one event. Must run inside a transaction: the advisory lock is held
 * until commit, so concurrent runs can never fork the chain.
 */
export async function appendAudit(
  client: pg.PoolClient,
  input: { runId?: string | null; actor: string; eventType: AuditEventType | string; payload?: unknown },
): Promise<AuditRow> {
  await client.query('SELECT pg_advisory_xact_lock($1)', [AUDIT_LOCK_KEY]);
  const last = await client.query<{ seq: string; hash: string }>(
    'SELECT seq, hash FROM audit_log ORDER BY seq DESC LIMIT 1',
  );
  const prevHash = last.rows[0]?.hash ?? GENESIS_HASH;
  const event: AuditEvent = {
    seq: Number(last.rows[0]?.seq ?? 0) + 1,
    runId: input.runId ?? null,
    actor: input.actor,
    eventType: input.eventType,
    payload: input.payload ?? {},
    at: new Date().toISOString(),
  };
  const hash = computeHash(prevHash, event);
  await client.query(
    `INSERT INTO audit_log (seq, run_id, actor, event_type, payload_json, at, prev_hash, hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [event.seq, event.runId, event.actor, event.eventType, JSON.stringify(event.payload), event.at, prevHash, hash],
  );
  return { ...event, prevHash, hash };
}

export function rowFromDb(r: {
  seq: string | number;
  run_id: string | null;
  actor: string;
  event_type: string;
  payload_json: unknown;
  at: Date | string;
  prev_hash: string;
  hash: string;
}): AuditRow {
  return {
    seq: Number(r.seq),
    runId: r.run_id,
    actor: r.actor,
    eventType: r.event_type,
    payload: r.payload_json,
    at: r.at instanceof Date ? r.at.toISOString() : new Date(r.at).toISOString(),
    prevHash: r.prev_hash,
    hash: r.hash,
  };
}
