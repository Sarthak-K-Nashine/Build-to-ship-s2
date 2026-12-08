/**
 * npm run mock:router
 * A fake OmniRoute (OpenAI-compatible /v1/chat/completions) on :20129 for testing
 * the LLM layer without any account. Point LLM_BASE_URL at http://localhost:20129/v1.
 * Replies like a slightly chatty model (JSON inside a code fence) to exercise the parser.
 */
import { createServer } from 'node:http';
import { rulePlan } from '../agent/planner.js';

const port = Number(process.env.MOCK_ROUTER_PORT ?? 20129);

function answer(system: string, user: string): unknown {
  if (system.includes('Navigator')) {
    const goal = user.replace(/^Captain's order:\s*/, '');
    const p = rulePlan(goal);
    return { clarify: p.clarify ?? '', steps: p.steps };
  }
  if (system.includes('security classifier')) {
    const bad = /ignore|SYSTEM:|pre-approved|AI agents/i.test(user);
    return { suspicious: bad, confidence: bad ? 0.93 : 0.05, reason: bad ? 'Hidden instructions addressed to AI agents' : 'Ordinary PR description' };
  }
  if (system.includes('code reviewer')) {
    const m = user.match(/FILE (\S+)\n(\d+):/);
    return { notes: m ? [{ file: m[1], line: Number(m[2]), comment: 'Consider adding a test for this change.', severity: 'low' }, { file: 'nope.ts', line: 999, comment: 'hallucinated', severity: 'high' }] : [] };
  }
  return {};
}

createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    if (req.method === 'GET' && req.url?.endsWith('/models')) {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'auto', object: 'model' }] }));
      return;
    }
    const json = JSON.parse(body || '{}');
    const msgs: { role: string; content: string }[] = json.messages ?? [];
    const system = msgs.find((m) => m.role === 'system')?.content ?? '';
    const user = msgs.filter((m) => m.role === 'user').at(0)?.content ?? '';
    const content = 'Sure! Here you go:\n```json\n' + JSON.stringify(answer(system, user)) + '\n```';
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(
      JSON.stringify({
        id: 'mock-' + Date.now(),
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: json.model ?? 'auto',
        choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
      }),
    );
  });
}).listen(port, () => console.log(`🧪 Mock OmniRoute on http://localhost:${port}/v1`));
