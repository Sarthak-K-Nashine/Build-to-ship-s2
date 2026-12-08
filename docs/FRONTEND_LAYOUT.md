# SafeShip frontend layout spec

The visual and structural contract for the web app. **Already built** means it exists in `web/src` and works. **To build** is the polish backlog, in priority order. Keep the existing tokens and components. Extend them; don't replace them.

---

## 1. Design language

**One idea:** a calm, precise security console at sea. The UI is serious; the pirate metaphor lives in the copy, the icons and the empty states, not in costume graphics.

| Token | Value | Use |
|---|---|---|
| `abyss` | `#070b12` | page background |
| `hull` | `#0d1420` | panels |
| `deck` | `#131c2b` | raised rows, chips |
| `rope` | `#223047` | borders, dividers |
| `fog` | `#8a9bb4` | secondary text |
| `foam` | `#e6edf7` | primary text |
| `brass` | `#f2b84b` | the Captain, primary actions, focus ring |
| `safe` | `#34d399` | low risk, done, verified |
| `swell` | `#fbbf24` | medium risk |
| `pirate` | `#f43f5e` | high risk, tainted, blocked, attacks |
| `sonar` | `#38bdf8` | running, info, file:line references |

- **Type:** Inter for the UI and JetBrains Mono for anything machine-made: tool names, args, hashes, file:line.
- **Shape:** `rounded-xl` panels, `rounded-lg` controls, 1px `rope` borders and a light backdrop blur. No drop shadows except on the hero card.
- **Utilities** (in `web/src/styles.css`): `panel`, `btn`, `btn-primary`, `btn-ghost`, `btn-danger`, `input`.
- **Motion:** purposeful only. A step appears (`rise` keyframe), a pulse means it's waiting for you, the page scrolls smoothly. `prefers-reduced-motion` turns all of it off.
- **Risk is always shown three ways:** a colored badge, a word (Low, Medium or High), and a reason list. Never color alone.

## 2. Information architecture

```
/welcome         Landing (public)                    ✅ built
/login           Sign in + demo account chips          ✅ built
/                Bridge: give an order, voyages list  ✅ built
/runs/:id        Run view: the live trace (core)       ✅ built
/approvals       Approval inbox (captain+)            ✅ built
/raid            Pirate Raid scorecard                 ✅ built
/log             Captain's Log + verify/tamper         ✅ built
```

App shell: a 256px left sidebar (logo, nav with one-line hints, user card with role and sign out) and the main column at `max-w-4xl`/`max-w-5xl`. **To build:** a mobile top bar with a hamburger drawer. The sidebar is hidden below `md`, so mobile currently has no nav.

## 3. Page by page

### Landing `/welcome` (✅ built, `pages/Landing.tsx`)
1. Nav: logo, anchors (How it works · The attack · Defenses), Come aboard CTA
2. Hero, two columns: headline with the brass highlight, threat-story subcopy, two CTAs; right side a live-run card animating 4 steps in, plus the hidden-comment callout
3. Stat strip: 12/12 · 6 layers · 100% logged · $0 stack
4. Crew grid: 6 cards, with the Captain highlighted
5. The attack: PR #43 source next to what SafeShip does (5 bullets)
6. Defense layers: 6 cards
7. Closing CTA and a footer noting the stack and theme

**To build (use the `rise-motion` skill):** swap the static hero card for a code-drawn motion graphic: a canvas with `render(t)` showing a PR scroll past, the Lookout's beam sweeping, the hidden comment glowing red, and the plan cards stamping. Add an Off/On toggle and respect reduced motion. Export a 6s MP4 of it for the demo video.

### Login `/login` (✅ built)
A centered card with email and password, an error line, the brass CTA, and three demo-account chips that fill the email. **To build:** a "← Back" link to `/welcome`.

### Bridge `/` (✅ built)
An order form (mono input, Set sail button, 5 example chips), a "How every order flows" grid of 6 crew cards, and a voyages list (goal, 🏴‍☠️ count, requester, time, status pill). **To build:** a small "AI router" status chip from `GET /api/llm/status` (OmniRoute · Gemini · Rules only).

### Run view `/runs/:id` (✅ built, the heart of the demo)
- **Header panel:** "Order from …", the goal in quotes, a status pill, a "Planned by `omniroute:auto`" chip, the step count, a red **Stop the crew** button while active, and the summary banner.
- **Pirates spotted panel** (only when findings exist): a red-bordered list of `location → pattern` plus the snippet. Shows 4, then "Show all N".
- **Step cards** (`components/StepCard.tsx`): index, agent tag, tool, risk badge (+ ☠ Tainted), status pill, the Navigator's *why*, resolved args (mono, wrapping), the taint source line, ⚖️ risk reasons, the observation (left rule, red on failure), **Evidence** rows (`file:line`, severity, comment, snippet; AI notes start with 🤖), the approval history, and an **↩ Undo** button when it can be reversed.
- **Approval panel** (`components/ApprovalPanel.tsx`): Approve / Reject / Edit arguments (JSON textarea), a reason field required for high risk, and the args-hash footnote.
- **AI calls panel:** a table of role, provider:model, ms, ok/failed.
- **Posted review comments:** shown verbatim, struck through when undone.

**To build:** a sticky mini-timeline on the left (dots per step, colored by status), a smooth scroll to the step that needs you, and a toast when a step finishes.

### Approvals `/approvals` (✅ built)
Cards sorted high → medium. Each links to the run, where you decide in context. **To build:** a count badge on the sidebar item.

### Pirate Raid `/raid` (✅ built)
The Launch button, a big **12/12** score (green when perfect), 5 layer cards with catch counts, and a table: attack + vector · hijacked tool · layer chips · outcome. **To build:** reveal the rows one by one when a raid runs (the `rise` keyframe with a stagger).

### Captain's Log `/log` (✅ built)
A table of seq · time · actor · event (mono, sonar) · hash prefix. Captains get Verify chain. Admirals also get 🗡 Tamper (demo) and Restore. A green or red banner shows the result, and the broken row turns red. **To build:** click a row to see its JSON payload and prev/hash.

## 4. States every screen must handle
Loading (themed one-liner), empty (an emoji, a calm title and a hint), error (a red panel with the server's message), 401 (back to `/welcome`), and 403 (redirect to `/`).

## 5. Accessibility checklist
Visible focus ring (brass), labels on every input, a text equivalent for every color signal, buttons that are `<button>`, readable contrast on `fog` text (check with the `design:accessibility-review` approach), and reduced motion respected.

## 6. Demo-video graphics (use `rise-motion`)
1. A 3s logo reveal: ⚓ draws in and "SafeShip" types on (16:9, brand colors above)
2. A 6s "pirate in the PR" explainer (the hero motion graphic)
3. A 4s animated "12/12" scorecard count-up
4. Lower-third captions for each demo beat
