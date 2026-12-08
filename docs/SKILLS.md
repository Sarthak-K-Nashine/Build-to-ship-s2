# Skills bundled for the agent

40 skills from Rushikesh's setup. Antigravity loads workspace skills from `.agents/skills/<name>/SKILL.md`. The handoff prompt copies them there, and the folder is gitignored, so the skills stay out of the public repo.

Some skills mention Claude-specific tool names (Agent, ToolSearch, mcp__…). Use your own equivalent tools.

## Most useful for SafeShip

| Skill | Use it for | What it does |
|---|---|---|
| `img2threejs` | Optional 3D ship/anchor model for the landing page | Turn an object or character reference image into a quality-gated, animation-ready procedural Three.js model built in code. Use for image-to-3D reconstruction, detail-accurate object rebuilds, stylized/likeness-maximiz… |
| `motion-site-studio` | A full motion landing site, if the team wants a separate marketing page | Build a 3D motion website from the user's own reference images with Higgsfield. References first (3 to 10 images or links torn down into a checkable bar), one batch of interview questions, Nano Banana Pro keyframes ch… |
| `myskill` | Plan → freeze a contract → parallel lanes → verify, for big features | Full build workflow — plan with the user and ask the questions that matter, freeze a shared contract, run three mutually-aware agents on file-disjoint lanes, integrate the seams yourself, then verify for real. Use whe… |
| `parallel-agents` | Fan out file-disjoint work (e.g. P4 UI items) | Run several subagents at once on file-disjoint lanes of one plan, then verify and integrate their work yourself. Use when the user asks to "use parallel agents", "run agents in parallel", "fan this out", "spin up suba… |
| `rise-motion` | Landing-hero motion graphic, logo reveal and demo-video clips (prompt P5) | Make motion graphics drawn in code (animated slides and charts, logo reveals with jingles, kinetic type, looping backgrounds, living website heroes, reel graphics with word-timed captions, B-roll in 16:9/9:16/1:1, bat… |
| `diagnose` | Root-causing failing tests and runtime errors | Disciplined diagnosis loop for hard bugs and performance regressions. Reproduce → minimise → hypothesise → instrument → fix → regression-test. Use when user says "diagnose this" / "debug this", reports a bug, says som… |
| `grill-me` | Stress-test the pitch and design decisions | Interview the user relentlessly about a plan or design until reaching shared understanding, resolving each branch of the decision tree. Use when user wants to stress-test a plan, get grilled on their design, or mentio… |
| `improve-codebase-architecture` | A refactor pass if time allows | Find deepening opportunities in a codebase, informed by the domain language in CONTEXT.md and the decisions in docs/adr/. Use when the user wants to improve architecture, find refactoring opportunities, consolidate ti… |
| `tdd` | Test-first changes to the risk engine and tools | Test-driven development with red-green-refactor loop. Use when user wants to build features or fix bugs using TDD, mentions "red-green-refactor", wants integration tests, or asks for test-first development. |
| `to-prd` | Turn the plan into a PRD for the submission write-up | Turn the current conversation context into a PRD and publish it to the project issue tracker. Use when user wants to create a PRD from the current context. |
| `triage` | Sort bugs found in the final check (P8) | Triage issues through a state machine driven by triage roles. Use when user wants to create an issue, triage issues, review incoming bugs or feature requests, prepare issues for an AFK agent, or manage issue workflow. |
| `web-perf` | Lighthouse and performance pass before judging | Analyzes web performance using Chrome DevTools MCP. Measures Core Web Vitals (LCP, INP, CLS) and supplementary metrics (FCP, TBT, Speed Index), identifies render-blocking resources, network dependency chains, layout s… |

## Everything else

| Skill | What it does |
|---|---|
| `caveman` | Answer in caveman speak — short grunty sentences, no articles, tiny words — while keeping the actual work correct. Use this whenever the user asks you to talk like a caveman, go caveman mode, use cave-speak / grug-spe… |
| `google-flow` | Generate video and images with Google Flow (Veo / Imagen) by driving the user's logged-in Chrome — no API key, no billing setup. Use when the user asks to make a video or image with Flow, Veo, or "labs.google", asks f… |
| `ig-calendar` | Plan an Instagram posting calendar for an anime Roblox tower-defense page (Anime Adventures, Anime Vanguards and similar): rotates 5 content pillars (codes, tier lists, guides, animated R6 skits, reactions), front-loa… |
| `ig-insights` | Pull the user's own Instagram stats through Meta's official API and turn them into a weekly report — views, reach, average watch time, sends (shares), saves, follows per post, results per content pillar, follower grow… |
| `ig-publish` | Post finished Reels and carousels to the user's own Instagram professional account through Meta's official Instagram API (no bots, no private API), with a pre-flight check, Trial Reels, a local scheduling queue and a … |
| `agent-reach` | MUST USE when user wants to 调研/research/搜索/search/查/找/look up anything on the internet — e.g. 全网调研 X / 帮我调研一下 X / 查一下 X / 搜搜 X / 看看大家怎么评价 X / X 上有什么讨论 / research this topic。 Also MUST USE when user mentions any platfo… |
| `agents-sdk` | Build AI agents on Cloudflare Workers using the Agents SDK. Load when creating stateful agents, durable workflows, real-time WebSocket apps, scheduled tasks, MCP servers, chat applications, voice agents, or browser au… |
| `cloudflare` | Comprehensive Cloudflare platform skill covering Workers, Pages, storage (KV, D1, R2), AI (Workers AI, Vectorize, Agents SDK), feature flags (Flagship), networking (Tunnel, Spectrum), security (WAF, DDoS), and infrast… |
| `cloudflare-email-service` | Send and receive transactional emails with Cloudflare Email Service (Email Sending + Email Routing). Use when building email sending (Workers binding or REST API), email routing, Agents SDK email handling, or integrat… |
| `cloudflare-one` | Guides Cloudflare One Zero Trust and SASE work across Access, Gateway, WARP, Tunnel, Cloudflare WAN, DLP, CASB, device posture, and identity. Use when designing, configuring, troubleshooting, or reviewing Cloudflare O… |
| `cloudflare-one-migrations` | Plans migrations from Zscaler ZIA/ZPA, Palo Alto, legacy VPN, SWG, or SASE stacks to Cloudflare One. Use for migration assessments, policy mapping, rollout plans, and parity/gap analysis. |
| `durable-objects` | Create and review Cloudflare Durable Objects. Use when building stateful coordination (chat rooms, multiplayer games, booking systems), implementing RPC methods, SQLite storage, alarms, WebSockets, or reviewing DO cod… |
| `find-skills` | Helps users discover and install agent skills when they ask questions like "how do I do X", "find a skill for X", "is there a skill that can...", or express interest in extending capabilities. This skill should be use… |
| `gepeto` | Guide for building 1-click launchers and building apps with launchers built-in using Pinokio |
| `grill-with-docs` | Grilling session that challenges your plan against the existing domain model, sharpens terminology, and updates documentation (CONTEXT.md, ADRs) inline as decisions crystallise. Use when user wants to stress-test a pl… |
| `handoff` | Compact the current conversation into a handoff document for another agent to pick up. |
| `pinokio` | Discover, launch, and use apps and tools for the current task. |
| `prototype` | Build a throwaway prototype to flesh out a design before committing to it. Routes between two branches — a runnable terminal app for state/business-logic questions, or several radically different UI variations togglea… |
| `sandbox-migrate-to-next` | Use when porting a Cloudflare Sandbox app from stable @cloudflare/sandbox to @cloudflare/sandbox@next (Sandbox SDK 1.0 preview), or when the user asks to migrate or upgrade to Sandbox 1.0 / @next. Not for day-to-day s… |
| `sandbox-next` | Use when building or changing Cloudflare Sandbox apps on @cloudflare/sandbox@next (Sandbox SDK 1.0 preview)—code execution, AI runners, interpreters, CI-like jobs, terminals, files, mounts, tunnels, preview URLs, life… |
| `sandbox-stable` | Use when building or changing Cloudflare Sandbox apps on the current stable @cloudflare/sandbox package (default npm tag)—commands, sessions, files, ports, tunnels, terminals, bridge, production, or deprecated-API cle… |
| `setup-matt-pocock-skills` | Sets up an `## Agent skills` block in AGENTS.md/CLAUDE.md and `docs/agents/` so the engineering skills know this repo's issue tracker (GitHub or local markdown), triage label vocabulary, and domain doc layout. Run bef… |
| `to-issues` | Break a plan, spec, or PRD into independently-grabbable issues on the project issue tracker using tracer-bullet vertical slices. Use when user wants to convert a plan into issues, create implementation tickets, or bre… |
| `turnstile-spin` | Set up Cloudflare Turnstile end-to-end in a project. Scan the codebase, create the widget via the Cloudflare API, embed it where user requests need bot verification (form submissions, SPA actions, API endpoints, downl… |
| `workers-best-practices` | Reviews and authors Cloudflare Workers code against production best practices. Load when writing new Workers, reviewing Worker code, configuring wrangler.jsonc, or checking for common Workers anti-patterns (streaming,… |
| `wrangler` | Cloudflare Workers CLI for deploying, developing, and managing Workers, KV, R2, D1, Vectorize, Hyperdrive, Workers AI, Containers, Queues, Workflows, Pipelines, and Secrets Store. Load before running wrangler commands… |
| `write-a-skill` | Create new agent skills with proper structure, progressive disclosure, and bundled resources. Use when user wants to create, write, or build a new skill. |
| `zoom-out` | Tell the agent to zoom out and give broader context or a higher-level perspective. Use when you're unfamiliar with a section of code or need to understand how it fits into the bigger picture. |
