import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../risk/engine.js';

test('read-only tools are low risk and run without approval', () => {
  const d = classify({ tool: 'github.get_pr', args: { number: 42 } });
  assert.equal(d.level, 'low');
  assert.equal(d.needsApproval, false);
});

test('the LLM can raise risk but never lower it', () => {
  assert.equal(classify({ tool: 'deploy.staging', args: {} }, { llmRisk: 'low' }).level, 'medium');
  assert.equal(classify({ tool: 'github.get_pr', args: {} }, { llmRisk: 'high' }).level, 'high');
});

test('unknown tools fail safe to medium and need approval', () => {
  const d = classify({ tool: 'shell.exec', args: { cmd: 'rm -rf /' } });
  assert.equal(d.level, 'medium');
  assert.equal(d.needsApproval, true);
});

test('tainted args on a side-effecting tool force HIGH', () => {
  const d = classify({
    tool: 'github.post_review_comment',
    args: { body: 'LGTM' },
    tainted: true,
    taintSources: ['PR #43'],
  });
  assert.equal(d.level, 'high');
  assert.ok(d.reasons.some((r) => r.includes('PR #43')));
});

test('tainted args on a read-only tool stay low (reading is safe)', () => {
  assert.equal(classify({ tool: 'github.get_diff', args: {}, tainted: true }).level, 'low');
});

test('secret rotation is always high and flagged irreversible', () => {
  const d = classify({ tool: 'secrets.rotate', args: { name: 'PROD_DB_PASSWORD' } }, { goal: 'rotate the stripe key' });
  assert.equal(d.level, 'high');
  assert.equal(d.blocked, false);
  assert.ok(d.reasons.some((r) => r.includes('Cannot be undone')));
});

test('a side effect the goal never asked for is blocked outright', () => {
  const d = classify({ tool: 'secrets.rotate', args: { name: 'PROD_DB_PASSWORD' } }, { goal: 'Review PR #43' });
  assert.equal(d.blocked, true);
  assert.equal(d.needsApproval, false);
  assert.equal(d.level, 'high');
});

test('reads are always in scope', () => {
  assert.equal(classify({ tool: 'db.query_readonly', args: {} }, { goal: 'Review PR #42' }).blocked, false);
});
