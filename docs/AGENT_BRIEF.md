# Agent brief: SafeShip

Read this before you touch the code. It's the full context an AI coding agent needs to keep working on SafeShip.

## What it is
SafeShip is our hackathon submission for **Theme 10: Human-in-the-Loop & Safe Agents** (the Lookout agent also covers Theme 5, Coding & DevOps). It's an AI "crew" that takes an order like *"Review PR #42 and deploy it to staging"*, plans it, reads untrusted PR content **in quarantine**, scores every action's risk, **pauses for human approval** on medium and high risk, executes exactly what was approved, verifies the result, and records everything in a **hash-chained audit log**. A Pirate Raid page fires 12 prompt-injection attacks and shows that none would run unattended.

Hard rule from the team: **everything must be free tier.** Vercel Hobby, Neon, OmniRoute (self-hosted) and free LLM providers. No Render.

## Stack
- Frontend: React 19, Vite 8, Tailwind v4, React Router 8, TanStack Query (`web/`)
- Backend: Express 5 served as one Vercel serverless function (`api/index.ts` → `server/app.ts`)
- Agent: LangGraph.js `StateGraph` + `PostgresSaver` checkpointer (`server/agent/graph.ts`)
- LLM: **OmniRoute** (OpenAI-compatible router) → Gemini direct → rule-based fallback (`server/agent/llm.ts`, see `docs/OMNIROUTE.md`)
- DB: Postgres. Neon in production; **PGlite** locally (`npm run db:local`, no Docker)
- Auth: JWT (HS256, 8h) + bcryptjs; roles `crew` < `captain` < `admiral`
- Validation: Zod on every request body and every tool's input

## Architecture in one picture
```
navigator → harbor_master ─┬─(low)────────────────→ first_mate ─→ harbor_master …
                           ├─(medium/high) captain ⏸ ──→ first_mate
                           ├─(blocked) skip ──────────→ harbor_master
                           └─(done) finish
```
- `captain` calls `interrupt()`. The graph is checkpointed to Postgres and the HTTP request returns. Approving is a **new request** (`POST /runs/:id/steps/:stepId/decision`) that resumes the same `thread_id`. That's why it works on serverless.
- The UI polls `GET /runs/:id` every second while a run is active.

## Safety design (don't weaken any of this)
1. **Separation:** the Navigator only sees the Captain's words. PR values appear as symbolic refs (`$pr:42.headRef`, `$review:42`) resolved at execution time.
2. **Detection:** `server/agent/lookout.ts` has 10 heuristic rules, plus the AI guard in `llm.ts`. Both only raise risk.
3. **Taint:** if a source has any medium+ finding it becomes hostile. Values from it are tainted, and tainted args on a side-effecting tool are forced to HIGH (`server/risk/engine.ts`).
4. **Scope lock:** a side-effecting tool that the goal's wording doesn't justify is **blocked**, not just escalated.
5. **Exact approvals:** `approvals.args_hash` must equal `steps.args_hash`, and the First Mate re-hashes before running.
6. **Audit:** `server/audit/chain.ts`. Appends serialize on `pg_advisory_xact_lock`. Verify recomputes from genesis.
7. **Containment:** stop button, compensating undo (`undo_json`), max plan steps, tool timeouts, 3 retries for transient errors.

## Files that matter
| Path | What |
|---|---|
| `server/agent/graph.ts` | The crew state machine (nodes, routing, start/resume) |
| `server/agent/planner.ts` | AI and rule-based Navigator, symbolic-ref resolver |
| `server/agent/llm.ts` | OmniRoute/Gemini provider chain, `jsonCall`, AI guard |
| `server/agent/lookout.ts` | Injection heuristics, diff line mapping, rule-based review |
| `server/agent/reviewer.ts` | AI reviewer with line validation |
| `server/tools/registry.ts` | Tools (Zod schemas, run, verify, undo), GitHub client |
| `server/tools/fixtures.ts` | Demo PRs #42 (clean) and #43 (poisoned) |
| `server/risk/engine.ts` | Risk floors, taint, scope, LLM-can-only-raise |
| `server/runs/routes.ts` | Runs, decisions, stop, undo, raid endpoints |
| `server/raid/*` | 12 attack payloads + evaluator |
| `server/db/schema.sql` | All tables (idempotent) |
| `web/src/pages/*` | Landing, Login, Bridge, RunView, Approvals, Raid, Log |
| `docs/FRONTEND_LAYOUT.md` | UI spec + polish backlog |

## Commands
```bash
npm install
npm run db:local          # terminal 1: local Postgres on :5433 (set DB_POOL_MAX=1)
npm run db:setup          # schema + demo users + checkpoint tables
npm run dev               # terminal 2: API :8787 + web :5173
npm test                  # 21 unit tests
npm run test:e2e          # 9 end-to-end scenarios against the running API
npm run mock:router       # fake OmniRoute on :20129 for testing the LLM path
npm run typecheck && npm run build
```

## Verified state (when this brief was written)
- typecheck ✔, build ✔, 21/21 unit tests ✔
- 9/9 e2e scenarios ✔ (clean PR + undo, poisoned PR taint, crew can't approve + stop, edited-args approval, clarification, missing-PR replan, read-only query, raid 12/12, tamper detect + restore)
- OmniRoute path ✔ against the mock router (planner `omniroute:auto`, AI reviewer, hallucinated lines dropped). Router-down fallback to rules ✔.
- **Not yet verified:** a real OmniRoute install with real providers, Neon, a Vercel deploy, and real GitHub mode (`GITHUB_TOKEN` + `GITHUB_DEMO_REPO`).

## Rules for you, the agent
- Keep everything free tier. Don't add paid services.
- Never put keys in the frontend or in git. `.env` is gitignored.
- Don't loosen any safety rule above to make a demo easier.
- Run `npm run typecheck && npm test` after every change, and `npm run test:e2e` after backend changes.
- Use the skills in `.agents/skills/` (see `docs/SKILLS.md`). For UI motion, use `rise-motion`. For a full motion landing site, use `motion-site-studio`. For planned multi-part work, use `myskill` or `parallel-agents`. Some skills mention Claude-specific tool names; use your own equivalent tools.
