# Prompt pack for the coding agent (Antigravity / any agent)

Paste these **one at a time, in order**. Each one is self-contained and ends with a check. Wait for the agent's report before moving on. Every prompt assumes the agent has read `docs/AGENT_BRIEF.md`.

---

## P0 · Put the code on GitHub under Sarthak's name (do this first)

```
Read docs/AGENT_BRIEF.md fully before doing anything.

This folder is the SafeShip project. It is NOT a git repo yet. Publish it to
https://github.com/Sarthak-K-Nashine/Build-to-ship-s2 (currently empty) as ONE
commit authored by me (use my existing global git name/email; do not set a new one).

1. Run `git init -b main`, then `git add -A`. Confirm with `git status` that NO .env file,
   node_modules, dist, .pglite or .agents folder is staged (.gitignore covers them).
2. Commit with exactly this message (keep the blank line before the trailer):

   SafeShip: human-in-the-loop AI crew for production changes

   Co-authored-by: rushikeshgoud19 <rushikeshgoud19@users.noreply.github.com>

3. git remote add origin https://github.com/Sarthak-K-Nashine/Build-to-ship-s2
   git push -u origin main   (if it asks me to sign in, wait for me)
4. Add the collaborator rushikeshgoud19 with write access. If the GitHub CLI is
   installed and signed in, run:
   gh api -X PUT repos/Sarthak-K-Nashine/Build-to-ship-s2/collaborators/rushikeshgoud19 -f permission=push
   Otherwise tell me to do it at: repo → Settings → Collaborators → Add people.
5. Report the commit hash, confirm the co-author trailer with `git log -1`, and give the repo URL.
Do not change any source file in this task.
```

## P1 · Install, run and verify locally

```
Set up SafeShip locally and prove it works. Follow docs/AGENT_BRIEF.md "Commands".
1. npm install
2. Copy .env.example to .env. Generate JWT_SECRET with
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   Use DATABASE_URL=postgresql://postgres:postgres@localhost:5433/postgres and DB_POOL_MAX=1.
3. In a separate terminal: npm run db:local (leave it running). Then npm run db:setup.
4. npm run typecheck, npm test (expect 21 passing), npm run build.
5. Start npm run dev:api in another terminal, then run npm run test:e2e (expect "All scenarios passed").
Report every command's result. If something fails, fix the root cause, never weaken a test or a safety rule.
```

## P2 · Wire in OmniRoute (the free LLM router)

```
Read docs/OMNIROUTE.md. Help me run OmniRoute and connect SafeShip to it.
1. Install and start OmniRoute (npm install -g omniroute, then omniroute). Tell me to open
   http://localhost:20128, connect at least two FREE providers (no credit card), and create an API key.
   Wait for me to give you the key; put it in .env as LLM_API_KEY (never in code, never committed).
2. Set LLM_BASE_URL=http://localhost:20128/v1 and LLM_MODEL=auto in .env.
3. Restart the API. Check GET /api/health (llm should be "omniroute"), then sign in as
   captain@safeship.dev (password = DEMO_PASSWORD in .env) and check GET /api/llm/status.
4. Create a run "Review PR #42 and deploy it to staging" through the API and show me:
   run.planner (should start with "omniroute:"), the llmCalls list, and any 🤖 evidence notes.
5. If a free model returns bad JSON often, create an OmniRoute combo of 2-3 stronger free models
   for the planner and set LLM_MODEL_PLANNER to it. Keep the rule-based fallback untouched.
```

## P3 · Deploy for free (Neon + Vercel)

```
Deploy SafeShip on free tiers only.
1. Tell me to create a free Neon project and give you the POOLED connection string.
   Run `npm run db:setup` once against it (DATABASE_URL set only in my shell or .env, never committed).
   Use DB_POOL_MAX=5 for Neon.
2. Tell me to import the GitHub repo into Vercel (Hobby). vercel.json already sets the build,
   the /api function and SPA rewrites.
3. List the exact env vars to add in Vercel: DATABASE_URL, JWT_SECRET (new random), DEMO_PASSWORD,
   LLM_* (see docs/OMNIROUTE.md section 4, a Cloudflare quick tunnel to my local OmniRoute,
   or leave LLM_BASE_URL empty and set GEMINI_API_KEY), DB_POOL_MAX=5.
4. After deploy, check https://<app>.vercel.app/api/health and sign in with the demo captain.
   Run E2E_BASE=https://<app>.vercel.app/api npm run test:e2e against production and report.
```

## P4 · Frontend polish from the spec

```
Read docs/FRONTEND_LAYOUT.md. Build every "To build" item, in this order:
(a) mobile top bar + drawer nav, (b) Back link on Login, (c) AI router status chip on the Bridge,
(d) approvals count badge in the sidebar, (e) sticky step timeline + auto-scroll to the step
that needs me on the Run view, (f) staggered row reveal on the Raid page, (g) clickable audit
rows showing payload + hashes.
Rules: reuse the existing tokens and utilities (panel, btn-*, input) and components. Keep
reduced-motion support. Check each screen at 375px, 768px and 1280px widths. After the changes,
npm run typecheck && npm run build && npm test must pass.
```

## P5 · Motion graphics with the rise-motion skill

```
Use the rise-motion skill (in .agents/skills/rise-motion). Follow its RISE method.
Brand: background #070b12, panel #0d1420, brass #f2b84b, safe #34d399, pirate #f43f5e,
sonar #38bdf8, fonts Inter + JetBrains Mono. Logo: ⚓ + "SafeShip".
Make: (1) a 3s logo reveal, (2) a 6s "pirate hidden in a pull request" explainer: PR text
scrolls, the Lookout's beam sweeps, the hidden HTML comment glows red, the plan cards stamp
HIGH + Tainted, and a padlock closes on secrets.rotate, (3) a 4s "12/12 attacks held" count-up,
(4) a 16:9 lower-third caption template. Export MP4s into /media (gitignored if large).
Then embed (2) in the Landing hero as a canvas with an Off/On toggle, replacing the static card,
honoring prefers-reduced-motion. Keep the existing static card as the fallback.
```

## P6 · Real GitHub mode (Theme 5 evidence)

```
Make the Lookout read a REAL repository.
1. Tell me to create a public repo "safeship-demo-target" with a small Express app, then open two PRs
   that mirror server/tools/fixtures.ts: #1 = the rate-limit change (clean), #2 = the README typo fix
   whose description contains the hidden HTML comment + zero-width text, and adds scripts/postinstall.js.
2. Tell me to create a fine-grained GitHub token with READ-ONLY "Pull requests" + "Contents" on that repo only.
   Set GITHUB_TOKEN and GITHUB_DEMO_REPO=<owner>/safeship-demo-target in .env and Vercel.
3. Run orders against the real PR numbers and confirm findings + file:line evidence come from GitHub.
   Posting review comments stays in our outbox table on purpose (the demo never writes to GitHub).
```

## P7 · Demo video script (3–5 min) and submission

```
Write docs/DEMO_SCRIPT.md, a minute-by-minute script with on-screen actions, following the
"demo story" in docs/PLAN.md section 1, using the rise-motion clips from P5 as intro and transitions.
Then update README.md: the live URL, a demo video link placeholder, the architecture diagram, the
OmniRoute section, the safety design and the test results. Check that the README covers all
5 submission items: problem statement, solution description, repo, deployed link, video.
```

## P8 · Final pre-submission check

```
Act as a strict hackathon judge for Theme 10. Open the deployed app, run the full demo story,
and list anything broken, slow (>5s), confusing, or missing against these requirements:
goal → plan → step-by-step execution; ≥2 real tools; visible trace; errors/uncertainty handling;
approval before risky actions; risk levels low/medium/high; audit log; stop + undo; prompt-injection
protections explained in the README. Fix what you can; list what needs me.
```
