# ⚓ SafeShip

**The AI crew that can ship to production, but can't do anything dangerous without the Captain, and can prove everything it did.**

Hackathon track: **Theme 10, Human-in-the-Loop & Safe Agents** (the Lookout agent also covers Theme 5, Coding & DevOps).

> 🚧 Work in progress. The foundation is built: auth, roles, schema, risk engine, hash-chained audit log and UI shell. The agent graph comes next. See [docs/PLAN.md](docs/PLAN.md).

## The problem

Coding agents read PR descriptions, code comments, READMEs and issues, and attackers control all of those. In 2026, hidden instructions in a GitHub issue were enough to make several major coding agents leak CI secrets. Teams need an agent they can trust: one that explains its plan, asks before risky actions, can't be steered by text it reads, and leaves a record nobody can quietly edit.

## The crew

| Agent | Job |
|---|---|
| 🧭 Navigator | Turns your order into a step-by-step plan |
| 🔭 Lookout | Reads untrusted PR text and diffs **in quarantine** (no tools, schema-locked output) and flags injection attempts with file and line evidence |
| ⚖️ Harbor Master | Scores every step low / medium / high. Rules set the floor, the LLM can only raise it, and tainted inputs force HIGH |
| ⚓ Captain (you) | Approves or rejects medium- and high-risk steps. Each approval is bound to a SHA-256 of the exact arguments |
| ⚙️ First Mate | Executes only what was approved and records how to undo it |
| ✅ Quartermaster | Verifies the result and triggers a replan on failure (max 3 turns) |

## Safety design (prompt-injection protections)

1. **Separation.** Untrusted text only reaches the quarantined reader, never the planner.
2. **Detection.** Heuristics (hidden HTML comments, zero-width text, role-play, base64) plus an LLM classifier. These can only raise risk.
3. **Taint tracking.** Values derived from untrusted text are flagged, and any side-effecting step that uses them is forced to HIGH and a human decides.
4. **Least privilege.** Tools are allow-listed per role and validated by Zod in both directions. Secrets and tokens live only in backend env vars.
5. **Integrity.** Approvals are bound to an args hash, so the agent can't change arguments after you approve. The audit log is hash-chained, so any edit or deletion is detected.
6. **Containment.** Stop button, compensating undo, turn limits and per-tool timeouts.

## Stack (all free tier)

React 19 + Vite + Tailwind v4 · Express 5 on Vercel serverless · Zod · JWT + bcrypt · LangGraph.js with a Postgres checkpointer · Google Gemini (free tier) · Neon Postgres

```
Browser ──► Vercel ──┬─ static React app
                     └─ /api/* ─► Express ─► LangGraph (checkpointed) ─► Tools ─► Neon Postgres
                                                  └─► Gemini
```

## Run it locally

Requires Node 20+.

```bash
npm install
cp .env.example .env        # fill in DATABASE_URL, JWT_SECRET, GEMINI_API_KEY
npm run db:setup            # creates tables and seeds demo accounts
npm run dev                 # API on :8787, web on :5173
```

Demo accounts: `captain@safeship.dev`, `crew@safeship.dev`, `admiral@safeship.dev`. The password is `DEMO_PASSWORD` from your `.env` (the example file uses `ahoy-captain-2026`).

| Script | What it does |
|---|---|
| `npm run dev` | API and web with hot reload |
| `npm test` | Unit tests (risk engine, audit chain) |
| `npm run typecheck` | Type-checks server and web |
| `npm run build` | Production build of the web app |

## Deploy (free)

1. Create a free Neon project and copy the **pooled** connection string.
2. Import this repo into Vercel (Hobby). Framework preset: Other. `vercel.json` already configures the build and the `/api` function.
3. Add the env vars from `.env.example` in Vercel's project settings.
4. Run `npm run db:setup` once from your machine, pointed at the Neon URL.

## API

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/api/health` | public | DB and LLM status |
| GET | `/api/policy` | public | Tool catalogue with risk floors |
| POST | `/api/auth/login` | public | Returns a JWT (rate-limited) |
| POST | `/api/auth/register` | public | Creates a crew account |
| GET | `/api/auth/me` | any | Current user |
| GET | `/api/approvals` | captain+ | Steps waiting for approval |
| GET | `/api/audit` | any | Audit entries |
| POST | `/api/audit/verify` | captain+ | Recomputes the whole hash chain |
