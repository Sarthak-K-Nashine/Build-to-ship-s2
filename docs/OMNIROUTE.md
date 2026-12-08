# OmniRoute: the free LLM router behind SafeShip

SafeShip sends every AI call through **[OmniRoute](https://github.com/diegosouzapw/OmniRoute)**. OmniRoute is a free, MIT-licensed gateway you host yourself. It exposes **one OpenAI-compatible endpoint** in front of many LLM providers, a lot of them with free tiers, and switches to another provider when one fails or runs out of quota.

```
Navigator (planner) ─┐
AI guard (classifier) ├─► OmniRoute  /v1/chat/completions ─► free provider A ─(quota hit)─► provider B …
AI reviewer ─────────┘        │
                              └─(router down)─► Gemini direct (free tier) ─(down)─► rule-based crew
```

The crew never needs the AI to be safe. Every role has a deterministic fallback, and every call (role, provider, model, latency, ok/failed) is logged to `llm_calls` and shown on the run page.

## 1. Run OmniRoute locally (free, no card)

```bash
npm install -g omniroute
omniroute            # dashboard + API on http://localhost:20128
```

1. Open http://localhost:20128 and connect two or three providers that have free tiers (Gemini via AI Studio, Groq, OpenRouter free models, and others). The more you connect, the more fallback you get.
2. **Dashboard → API Keys** creates an OmniRoute key.
3. Optional: create a **combo** (a named fallback chain), for example `safeship-smart` for planning and `safeship-fast` for classification:
   ```bash
   omniroute combo create safeship-fast --strategy fill-first --models "groq/llama-3.1-8b-instant,gemini/gemini-2.5-flash"
   ```
   Check `omniroute --help` for the exact syntax of your version.

## 2. Point SafeShip at it (`.env`)

```env
LLM_BASE_URL=http://localhost:20128/v1
LLM_API_KEY=<key from Dashboard → API Keys>
LLM_MODEL=auto                 # or a combo name, or provider/model
LLM_MODEL_PLANNER=             # optional per-role override, e.g. safeship-smart
LLM_MODEL_GUARD=               # e.g. safeship-fast
LLM_MODEL_REVIEWER=
LLM_TIMEOUT_MS=20000
GEMINI_API_KEY=                # optional second line of defense if OmniRoute is down
```

To check it, start the API and open `GET /api/llm/status` (signed in). It shows the provider chain per role and the last 24 hours of call stats. `GET /api/health` reports `llm: "omniroute"`.

## 3. Test without any provider

```bash
npm run mock:router            # fake OmniRoute on :20129 (replies in OpenAI format)
LLM_BASE_URL=http://localhost:20129/v1 npm run dev:api
E2E_EXPECT_ROUTER=1 npm run test:e2e
```

## 4. Using it from the deployed app (Vercel)

Vercel functions can't reach `localhost`. Pick one:

| Option | Cost | How |
|---|---|---|
| **Cloudflare quick tunnel** (recommended for the demo) | Free, no account | Run OmniRoute on a laptop, then `cloudflared tunnel --url http://localhost:20128` and set `LLM_BASE_URL=https://<random>.trycloudflare.com/v1` in Vercel. Keep the laptop on during judging. |
| OmniRoute on a server you already have | Free if you have one | Run it with Docker or npm, set `LLM_BASE_URL` to its public URL, and keep the API key secret. |
| No router in production | Free | Leave `LLM_BASE_URL` empty and set `GEMINI_API_KEY`. The app uses Gemini directly, with the same logging and fallbacks. |

**Security:** OmniRoute holds provider keys, so never expose it without its API key. `LLM_API_KEY` lives only in backend env vars. The browser never talks to the router.

## How the integration works (for the README / judges)

- `server/agent/llm.ts`: the provider chain (OmniRoute via `ChatOpenAI` with a custom `baseURL`, then Gemini via `ChatGoogleGenerativeAI`). `jsonCall()` asks for JSON, extracts it even from chatty or fenced replies, validates it with Zod, does one repair retry, then moves to the next provider.
- `server/agent/planner.ts`: the Navigator. It sees only the Captain's words, never PR text. It writes symbolic refs (`$pr:42.headRef`) that are resolved later with taint tracking.
- `server/agent/llm.ts → llmInjectionCheck`: the quarantined guard. No tools, verdict only, and it can only raise risk.
- `server/agent/reviewer.ts`: the AI code reviewer. It reads the untrusted diff and must cite real changed lines. Notes pointing at lines that don't exist are dropped.
