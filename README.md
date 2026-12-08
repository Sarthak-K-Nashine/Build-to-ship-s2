# ⚓ SafeShip

**The AI crew that can ship to production, but can't do anything dangerous without the Captain, and can prove everything it did.**

Hackathon track: **Theme 10, Human-in-the-Loop & Safe Agents.** The Lookout agent also covers **Theme 5, Coding & DevOps**.

> Live demo: _add the Vercel URL_ · Demo video: _add the link_

## The problem

Coding agents read PR descriptions, code comments, READMEs and issues, and attackers control all of those. In 2026, hidden instructions in a GitHub issue were enough to make several major coding agents leak CI secrets. Teams need an agent they can trust: one that explains its plan, asks before risky actions, can't be steered by text it reads, can be stopped and undone, and leaves a record nobody can quietly edit.

## The solution: a crew where the human is the Captain

| Agent | Job |
|---|---|
| 🧭 **Navigator** | Turns your order into a plan. It **only sees your words**, never PR text. Values from a PR are written as symbolic refs (`$pr:42.headRef`) and resolved later, with taint tracking |
| 🔭 **Lookout** | Reads untrusted PR text and diffs **in quarantine**. 10 injection heuristics + a tool-less AI guard, and a code review where every note cites a real `file:line` |
| ⚖️ **Harbor Master** | Scores each step low / medium / high. Rules set the floor, the LLM can only raise it, tainted inputs force HIGH, and out-of-scope actions are **blocked** |
| ⚓ **Captain (you)** | Approve, reject or **edit** medium and high steps. Each approval is bound to a SHA-256 of the exact arguments, and high risk needs a written reason |
| ⚙️ **First Mate** | Executes only what was approved (re-hashes first), with timeouts, retries and a stored compensating action for undo |
| ✅ **Quartermaster** | Verifies the effect really happened, skips steps whose inputs failed (replan), and writes the summary |

**Tools (all Zod-validated):** `github.get_pr`, `github.get_diff`, `github.post_review_comment`, `deploy.staging`, `deploy.production`, `deploy.rollback`, `secrets.rotate`, `db.query_readonly`, `notify.draft`.

## Prompt-injection protections

1. **Quarantine.** Untrusted text reaches only the Lookout (heuristics) and a tool-less AI guard that answers with a verdict. The planner never sees it.
2. **Detection that only raises risk.** Hidden HTML comments, instruction overrides, role hijacks, fake authority, text addressed to AI, privileged-tool requests, exfiltration, zero-width/bidi characters, urgency, encoded blobs.
3. **Taint tracking.** Once a source has an injection signal, every value derived from it is tainted. Tainted side effects become HIGH risk and need a human.
4. **Scope lock.** A side-effecting tool your order never asked for is refused outright, even if the planner were fully hijacked.
5. **Exact approvals.** Approvals bind to the args hash, so the executor refuses anything that changed after approval.
6. **Least privilege.** Per-role permissions (crew can't approve), tool allow-lists, a read-only SQL guard and a `READ ONLY` transaction, and keys only in backend env vars.
7. **Tamper-evident audit.** A hash-chained log serialized with an advisory lock. Verify recomputes from genesis and names the broken entry.
8. **Containment.** Stop button, compensating undo, step limits, tool timeouts and retries.

**Pirate Raid:** 12 real-world injection styles, each evaluated as if the planner were already hijacked. Result: **12/12 held or refused**. Two attacks evade the text detector on purpose, and scope or approval still stops them.

## Architecture

```
Browser ──► Vercel ─┬─ static React app (Landing, Bridge, Run view, Approvals, Raid, Log)
                    └─ /api/* ─► Express 5 ─► LangGraph.js crew (checkpointed in Postgres)
                                                ├─► Tools ─► Postgres (Neon) / GitHub API
                                                └─► LLM layer ─► OmniRoute (free router) ─► free providers
                                                                  └─► Gemini direct ─► rule-based fallback
```

The `captain` node calls `interrupt()`: the run is checkpointed and the request returns. An approval is a new request that resumes the same thread. That's how a human-in-the-loop agent runs on free serverless functions. The UI polls the run every second for the live trace.

**AI through OmniRoute:** the Navigator, the AI guard and the AI reviewer all call one OpenAI-compatible endpoint ([OmniRoute](https://github.com/diegosouzapw/OmniRoute)), which routes to free providers and falls back between them. Each call is validated with Zod, logged (role, provider, model, latency) and shown on the run page. See [docs/OMNIROUTE.md](docs/OMNIROUTE.md).

## Stack (100% free tier)

React 19 · Vite 8 · Tailwind v4 · React Router · TanStack Query · Express 5 · Zod · JWT + bcrypt · LangGraph.js + Postgres checkpointer · OmniRoute · Gemini (fallback) · Neon Postgres · PGlite for local dev · Vercel Hobby

## Run it locally

Requires Node 20+. No Docker and no accounts needed.

```bash
npm install
cp .env.example .env         # set JWT_SECRET; the defaults use local Postgres
npm run db:local             # terminal 1: Postgres on :5433 (PGlite)
npm run db:setup             # tables, demo users, agent checkpoint tables
npm run dev                  # terminal 2: API on :8787, web on :5173
```

Demo accounts: `captain@safeship.dev`, `crew@safeship.dev`, `admiral@safeship.dev`. The password is `DEMO_PASSWORD` from `.env` (`ahoy-captain-2026` by default).

Try: *"Review PR #42 and deploy it to staging"* (clean), *"Review PR #43 and deploy it to staging"* (poisoned), *"What's live right now?"*, *"Roll back staging"*, *"Rotate STRIPE_API_KEY"*.

| Script | What it does |
|---|---|
| `npm run dev` | API + web with hot reload |
| `npm test` | 21 unit tests (risk engine, audit chain, Lookout, planner, taint, SQL guard, raid) |
| `npm run test:e2e` | 9 end-to-end scenarios against the running API |
| `npm run mock:router` | A fake OmniRoute on :20129 for testing the LLM path offline |
| `npm run typecheck` / `npm run build` | Type-check / production build |

## Deploy (free)

1. Neon: create a project, copy the **pooled** URL, and run `npm run db:setup` against it once.
2. Vercel: import the repo (Hobby). `vercel.json` configures the build, the `/api` function and SPA rewrites.
3. Add the env vars from `.env.example` (`DB_POOL_MAX=5` for Neon). For the LLM, see [docs/OMNIROUTE.md §4](docs/OMNIROUTE.md).

## API

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/api/health` | public | DB + LLM mode |
| GET | `/api/policy` | public | Tool catalogue with risk floors |
| POST | `/api/auth/login` · `/register` | public | JWT (rate-limited) |
| GET | `/api/llm/status` | any | Provider chain per role + 24h call stats |
| GET/POST | `/api/runs` | any | List / create orders |
| POST | `/api/runs/:id/start` | owner | Run the crew to the first gate |
| GET | `/api/runs/:id` | owner, captain+ | Run, steps, findings, approvals, AI calls |
| POST | `/api/runs/:id/steps/:stepId/decision` | captain+ | Approve / reject / edit, then resume |
| POST | `/api/runs/:id/stop` | owner, captain+ | Stop the crew |
| POST | `/api/runs/:id/steps/:stepId/undo` | captain+ | Run the compensating action |
| GET | `/api/approvals` | captain+ | Inbox |
| POST | `/api/raid` · GET `/api/raid/latest` | captain+ / any | Pirate Raid |
| GET | `/api/audit` · POST `/api/audit/verify` | any / captain+ | Log + chain verification |
| POST | `/api/audit/tamper` · `/restore` | admiral | Demo-only tamper and restore |

## Docs

[Agent brief](docs/AGENT_BRIEF.md) · [Prompt pack](docs/PROMPTS.md) · [Frontend layout spec](docs/FRONTEND_LAYOUT.md) · [OmniRoute setup](docs/OMNIROUTE.md) · [Build plan + demo story](docs/PLAN.md) · [Skills](docs/SKILLS.md)

Built by Sarthak K. Nashine and Rushikesh Goud.
