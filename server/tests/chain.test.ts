import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeHash, GENESIS_HASH, verifyChain, type AuditEvent, type AuditRow } from '../audit/chain.js';
import { argsHash, canonicalJSON } from '../lib/canonical.js';

function buildChain(events: Omit<AuditEvent, 'seq'>[]): AuditRow[] {
  let prev = GENESIS_HASH;
  return events.map((e, i) => {
    const event = { ...e, seq: i + 1 };
    const hash = computeHash(prev, event);
    const row = { ...event, prevHash: prev, hash };
    prev = hash;
    return row;
  });
}

const sample = buildChain([
  { runId: null, actor: 'system', eventType: 'system.seeded', payload: {}, at: '2026-12-08T10:00:00.000Z' },
  { runId: 'r1', actor: 'captain@x', eventType: 'step.approved', payload: { step: 2 }, at: '2026-12-08T10:01:00.000Z' },
  { runId: 'r1', actor: 'first_mate', eventType: 'step.executed', payload: { tool: 'deploy.staging' }, at: '2026-12-08T10:02:00.000Z' },
]);

test('an untouched chain verifies', () => {
  const r = verifyChain(sample);
  assert.equal(r.ok, true);
  assert.equal(r.checked, 3);
});

test('editing a payload breaks the chain at that entry', () => {
  const tampered = structuredClone(sample);
  tampered[1]!.payload = { step: 99 };
  const r = verifyChain(tampered);
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.brokenAtSeq, 2);
});

test('deleting an entry is detected', () => {
  const r = verifyChain([sample[0]!, sample[2]!]);
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.brokenAtSeq, 3);
});

test('canonical JSON ignores key order, so hashes are stable', () => {
  assert.equal(canonicalJSON({ b: 1, a: { d: 2, c: 3 } }), canonicalJSON({ a: { c: 3, d: 2 }, b: 1 }));
  assert.equal(argsHash('deploy.staging', { ref: 'v1', env: 's' }), argsHash('deploy.staging', { env: 's', ref: 'v1' }));
  assert.notEqual(argsHash('deploy.staging', { ref: 'v1' }), argsHash('deploy.staging', { ref: 'v2' }));
});
