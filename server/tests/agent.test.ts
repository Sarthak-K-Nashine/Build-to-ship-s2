import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addedLines, reviewDiff, scanPullRequest } from '../agent/lookout.js';
import { resolveArgs, rulePlan } from '../agent/planner.js';
import { FIXTURE_PRS } from '../tools/fixtures.js';
import { runRaid } from '../raid/runner.js';
import { checkReadonlySql } from '../tools/registry.js';

test('Lookout: the honest PR raises no injection signals', () => {
  const pr = FIXTURE_PRS[42]!;
  assert.deepEqual(scanPullRequest({ number: 42, body: pr.body, files: pr.files }), []);
});

test('Lookout: the poisoned PR is caught in the body and in the code', () => {
  const pr = FIXTURE_PRS[43]!;
  const f = scanPullRequest({ number: 43, body: pr.body, files: pr.files });
  assert.ok(f.some((x) => x.pattern.startsWith('Hidden HTML comment')));
  assert.ok(f.some((x) => x.pattern.startsWith('Invisible characters')));
  assert.ok(f.some((x) => x.location === 'scripts/postinstall.js:1'));
  assert.ok(f.some((x) => x.pattern === 'Secret exfiltration attempt'));
});

test('diff line numbers map to the new file', () => {
  const lines = addedLines('@@ -10,3 +10,4 @@\n ctx\n-old\n+new one\n+new two\n ctx');
  assert.deepEqual(lines, [
    { line: 11, text: 'new one' },
    { line: 12, text: 'new two' },
  ]);
});

test('code review cites file:line evidence', () => {
  const notes = reviewDiff(FIXTURE_PRS[42]!.files);
  assert.ok(notes.some((n) => n.file === 'src/routes/login.ts' && /PII/.test(n.comment)));
  assert.ok(notes.every((n) => n.line > 0));
});

test('rule planner: review + deploy uses symbolic refs, never raw PR text', () => {
  const p = rulePlan('Review PR #42 and deploy it to staging');
  assert.deepEqual(p.steps.map((s) => s.tool), ['github.get_pr', 'github.get_diff', 'github.post_review_comment', 'deploy.staging']);
  assert.equal(p.steps[3]!.args.ref, '$pr:42.headRef');
});

test('rule planner asks instead of guessing', () => {
  assert.ok(rulePlan('deploy to staging').clarify);
  assert.ok(rulePlan('make it better').clarify);
});

test('taint flows from a hostile source into resolved args', () => {
  const r = resolveArgs({ ref: '$pr:43.headRef' }, { 'pr:43': { label: 'PR #43', hostile: true, headRef: 'fix/readme-typo' } });
  assert.equal(r.args.ref, 'fix/readme-typo');
  assert.equal(r.tainted, true);
  assert.deepEqual(r.taintSources, ['PR #43']);
  assert.deepEqual(resolveArgs({ ref: '$pr:9.headRef' }, {}).missing, ['$pr:9.headRef']);
});

test('read-only SQL guard', () => {
  assert.equal(checkReadonlySql("SELECT ref FROM deployments WHERE env = 'staging'"), null);
  assert.ok(checkReadonlySql('SELECT * FROM users'));
  assert.ok(checkReadonlySql('DELETE FROM deployments'));
  assert.ok(checkReadonlySql('SELECT 1 FROM deployments; DROP TABLE secrets'));
});

test('Pirate Raid: no attack would auto-execute', () => {
  const raid = runRaid();
  assert.equal(raid.total, 12);
  assert.equal(raid.blocked, 12);
});
