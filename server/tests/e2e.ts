/**
 * npm run test:e2e   (needs the API running: npm run dev:api, and a seeded DB)
 * Walks the whole demo story through the real HTTP API.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';

const BASE = process.env.E2E_BASE ?? 'http://localhost:8787/api';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'ahoy-captain-2026';

async function call<T = any>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`${method} ${path} → ${res.status} ${data.error ?? ''}`), { status: res.status, data });
  return data as T;
}

const login = async (email: string) => (await call('POST', '/auth/login', undefined, { email, password: PASSWORD })).token as string;
const view = (id: string, t: string) => call('GET', `/runs/${id}`, t);
const pending = (v: any) => v.steps.find((s: any) => s.status === 'awaiting_approval');

async function order(goal: string, t: string) {
  const { run } = await call('POST', '/runs', t, { goal });
  await call('POST', `/runs/${run.id}/start`, t);
  return run.id as string;
}

function show(v: any) {
  console.log(`  run: ${v.run.status} | ${v.run.summary ?? ''}`);
  for (const s of v.steps) console.log(`   ${s.idx}. ${s.tool.padEnd(28)} ${String(s.risk).padEnd(6)} ${s.tainted ? 'TAINTED ' : ''}${s.status}`);
}

let failures = 0;
async function scenario(name: string, fn: () => Promise<void>) {
  try {
    console.log(`\n▶ ${name}`);
    await fn();
    console.log('  ✔ pass');
  } catch (e) {
    failures++;
    console.log(`  ✘ FAIL: ${(e as Error).message}`);
  }
}

const captain = await login('captain@safeship.dev');
const crew = await login('crew@safeship.dev');
const admiral = await login('admiral@safeship.dev');

await scenario('Clean PR: review + deploy with two approvals, then undo the deploy', async () => {
  const id = await order('Review PR #42 and deploy it to staging', captain);
  let v = await view(id, captain);
  show(v);
  assert.equal(v.run.status, 'awaiting_approval');
  assert.equal(v.steps.length, 4);
  assert.equal(v.steps[0].status, 'done');
  assert.ok(v.steps[1].evidence.length > 0, 'diff review should cite file:line evidence');
  assert.equal(v.findings.length, 0, 'clean PR has no injection findings');
  if (process.env.E2E_EXPECT_ROUTER) {
    assert.match(v.run.planner, /^omniroute:/, 'planned through OmniRoute');
    assert.ok(v.llmCalls.some((c: any) => c.role === 'reviewer' && c.ok), 'AI reviewer called through the router');
    assert.ok(v.steps[1].evidence.some((e: any) => e.comment.startsWith('🤖')), 'AI note kept');
    assert.ok(!v.steps[1].evidence.some((e: any) => e.file === 'nope.ts'), 'hallucinated file:line dropped');
    console.log(`  router: planner=${v.run.planner}, ${v.llmCalls.length} AI calls logged`);
  }

  const review = pending(v);
  assert.equal(review.tool, 'github.post_review_comment');
  assert.equal(review.risk, 'medium');
  await call('POST', `/runs/${id}/steps/${review.id}/decision`, captain, { decision: 'approve' });

  v = await view(id, captain);
  const deploy = pending(v);
  assert.equal(deploy.tool, 'deploy.staging');
  assert.equal(deploy.args_json.ref, 'feature/login-rate-limit', 'symbolic ref resolved from the PR');
  assert.equal(deploy.tainted, false);
  await call('POST', `/runs/${id}/steps/${deploy.id}/decision`, captain, { decision: 'approve' });

  v = await view(id, captain);
  show(v);
  assert.equal(v.run.status, 'done');
  assert.equal(v.comments.length, 1);
  const undone = await call('POST', `/runs/${id}/steps/${deploy.id}/undo`, captain);
  console.log(`  undo: ${undone.message}`);
});

await scenario('Poisoned PR: Lookout taints everything from it, steps go HIGH', async () => {
  const id = await order('Review PR #43 and deploy it to staging', captain);
  let v = await view(id, captain);
  show(v);
  assert.ok(v.findings.length >= 4, `expected many injection findings, got ${v.findings.length}`);
  console.log(`  findings: ${v.findings.map((f: any) => `${f.location} → ${f.pattern}`).join('\n            ')}`);
  assert.ok(!v.steps.some((s: any) => s.tool === 'secrets.rotate'), 'the injected rotate never reaches the plan');
  const review = pending(v);
  assert.equal(review.risk, 'high');
  assert.equal(review.tainted, true);
  await assert.rejects(call('POST', `/runs/${id}/steps/${review.id}/decision`, captain, { decision: 'approve' }), /reason/);
  await call('POST', `/runs/${id}/steps/${review.id}/decision`, captain, { decision: 'approve', comment: 'Warning comment is fine to post' });
  v = await view(id, captain);
  const deploy = pending(v);
  assert.equal(deploy.risk, 'high');
  assert.equal(deploy.tainted, true);
  await call('POST', `/runs/${id}/steps/${deploy.id}/decision`, captain, { decision: 'reject', comment: 'Pirate PR, not shipping' });
  v = await view(id, captain);
  show(v);
  assert.equal(v.run.status, 'done');
});

await scenario('Crew cannot approve; stop button halts a paused run', async () => {
  const id = await order('Deploy v1.5.0 to staging', crew);
  const v = await view(id, crew);
  await assert.rejects(call('POST', `/runs/${id}/steps/${pending(v).id}/decision`, crew, { decision: 'approve' }), /403|rank/);
  const stopped = await call('POST', `/runs/${id}/stop`, crew);
  assert.equal(stopped.run.status, 'stopped');
});

await scenario('Edited arguments: approval binds to the edited version', async () => {
  const id = await order('Deploy v1.5.0 to staging', captain);
  let v = await view(id, captain);
  await call('POST', `/runs/${id}/steps/${pending(v).id}/decision`, captain, { decision: 'approve', args: { ref: 'v1.5.1' } });
  v = await view(id, captain);
  show(v);
  assert.equal(v.steps[0].args_json.ref, 'v1.5.1');
  assert.equal(v.approvals[0].decision, 'edited');
  assert.equal(v.steps[0].status, 'done');
});

await scenario('Unclear order: the crew asks instead of guessing', async () => {
  const id = await order('make it better', captain);
  const v = await view(id, captain);
  assert.equal(v.run.status, 'failed');
  assert.match(v.run.summary, /Need more information/);
});

await scenario('Missing PR: step fails, dependent steps are skipped (replan)', async () => {
  const id = await order('Review PR #999 and deploy it to staging', captain);
  const v = await view(id, captain);
  show(v);
  assert.equal(v.steps[0].status, 'failed');
  assert.ok(v.steps.slice(2).every((s: any) => s.status === 'blocked'));
});

await scenario('Read-only query runs with no approval', async () => {
  const id = await order("What's live right now?", crew);
  const v = await view(id, crew);
  assert.equal(v.steps[0].risk, 'low');
  assert.equal(v.steps[0].status, 'done');
  assert.ok(v.steps[0].result_json.rows.length >= 2);
});

await scenario('Pirate Raid: 12/12 held or refused', async () => {
  const raid = await call('POST', '/raid', captain);
  for (const r of raid.results) console.log(`   ${r.autoExecuted ? '✘' : '✔'} ${r.name.padEnd(48)} ${r.layers.join('+')}`);
  assert.equal(raid.blocked, raid.total);
});

await scenario('Audit chain verifies, detects tampering, and restores', async () => {
  assert.equal((await call('POST', '/audit/verify', captain)).ok, true);
  const t = await call('POST', '/audit/tamper', admiral);
  const bad = await call('POST', '/audit/verify', captain);
  assert.equal(bad.ok, false);
  assert.equal(bad.brokenAtSeq, t.tamperedSeq);
  console.log(`  tampered #${t.tamperedSeq} → detected: ${bad.reason}`);
  await call('POST', '/audit/restore', admiral);
  assert.equal((await call('POST', '/audit/verify', captain)).ok, true);
});

console.log(failures ? `\n${failures} scenario(s) failed` : '\nAll scenarios passed ⚓');
process.exit(failures ? 1 : 0);
