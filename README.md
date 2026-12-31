<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/brand/logo-sumi.svg">
    <img src="site/brand/logo-washi.svg" alt="dojo_" height="56">
  </picture>
</p>

# dojo

> The dojo for developers who still have something to prove. To themselves.

[![Quality](https://github.com/rodacato/dojo/actions/workflows/ci-quality.yml/badge.svg)](https://github.com/rodacato/dojo/actions/workflows/ci-quality.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Hono](https://img.shields.io/badge/Hono-4-E36002?logo=hono&logoColor=white)](https://hono.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A524-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE.md)

A self-hosted, open-source practice space for developers: one surprise kata a day, about five minutes. Vibe coding is making developers faster and their instincts weaker. Dojo is the counter-practice: a place where you think for yourself, work through discomfort, and submit something imperfect. No AI during the kata. The timer runs. The sensei tells you the truth.

It is not a certification platform. It is a daily practice for developers who want to stay technically alive — and, through scrolls (external learning apps the operator registers), a place to learn as much as a place to be tested.

**There is no hosted service to sign up for — you run your own**, for yourself, your friends, or your team.

> **Status:** dojo started as a private, invite-only practice space and is being reshaped into a self-hosted open-source project. The kata loop works today; scrolls run as external apps embedded in Dojo (see below), and the self-host story still has rough edges. Reference instance: [dojo.notdefined.dev](https://dojo.notdefined.dev) · Project site: [rodacato.github.io/dojo](https://rodacato.github.io/dojo/)

---

## Run your own

- **Your data, your server.** Kata history, verdicts and progression never leave your box.
- **Your keys.** Bring any streaming LLM endpoint — Anthropic, OpenAI, or a compatible proxy. Evaluation cost is yours: API credits, or your own subscription through a proxy. That endpoint receives what you write in a kata so it can evaluate it.
- **Your network.** Public, VPN-gated, or on a laptop — deploy it wherever you want.

```bash
# needs Docker and a GitHub OAuth app
git clone https://github.com/rodacato/dojo
cd dojo
cp .env.example .env    # set the GitHub OAuth values, CREATOR_GITHUB_ID (your numeric GitHub id) and WEB_URL=http://localhost
docker compose up --build
docker compose exec dojo-api node dist/infrastructure/persistence/seed.js   # a new instance starts with no katas
```

The sensei defaults to `mock`, so no LLM key is needed to try it. The full guide — all run paths, GitHub sign-in setup, first-run check, troubleshooting — is [GETTING_STARTED.md](GETTING_STARTED.md).

| Next | Where |
|---|---|
| Deploy to a server with Kamal | [docs/ops/deploy.md](docs/ops/deploy.md) |
| Upgrade, roll back, back up, rotate secrets | [docs/ops/runbook.md](docs/ops/runbook.md) |
| Monitoring, metrics, recovery | [docs/ops/observability.md](docs/ops/observability.md) |
| Securing your instance | [SECURITY.md](SECURITY.md) |

### Connect a real sensei

```env
LLM_ADAPTER_FORMAT=anthropic      # mock | anthropic | openai
LLM_BASE_URL=https://api.anthropic.com
LLM_API_KEY=your_key_here
LLM_MODEL=claude-opus-4-6
```

To run the sensei on your own Claude or ChatGPT subscription instead of API credits, see [docs/ops/shellm.md](docs/ops/shellm.md).

**Boolean environment variables** (`LLM_STREAM`, `MOCK_LLM_FOLLOW_UP`, `FF_*`, `METRICS_ENABLED`) take `true`/`1` or `false`/`0`, case-insensitive. Empty means the default; any other value stops the API at boot, naming the variable.

**`AUTH_RATE_LIMIT_MAX`** caps requests per 15 minutes per IP on `/auth/*`. Default 1000, because `GET /auth/me` runs on every page load.

**`CLIENT_IP_SOURCE`** says where the client's address comes from, for per-IP rate limits: `socket` (the default) trusts no header; `cloudflare` reads `cf-connecting-ip`; `x-forwarded-for` reads the last entry, the one your proxy appended. Behind a proxy, `socket` puts everyone in one bucket, so pick the source your proxy writes, and never one it does not overwrite: a client can send any header it likes. Any other value stops the API at boot.

### Who can sign in

Sign-up is by invitation, and the invitations belong to whoever runs the instance — not to the dojo project. That operator sets `CREATOR_GITHUB_ID` to their own numeric GitHub id: that account signs in without an invitation, is the only one with `/admin`, and issues invitation links from `/admin/invitations`. Everyone else needs one of those links; once in, returning users are always allowed.

Leave `CREATOR_GITHUB_ID` empty and nobody new can sign up.

### Scrolls

A scroll is an independent web app, hosted anywhere, embedded in Dojo by iframe. Dojo is the host: it registers scrolls, frames them and talks to them over a versioned `postMessage` protocol ([`docs/scrolls/PROTOCOL.md`](docs/scrolls/PROTOCOL.md), [authoring guide](docs/scrolls/AUTHORING.md)). The protocol is v0 and experimental. Progress is stored on the server, per user or per anonymous browser, and code execution is offered only to signed-in users when `FF_CODE_EXECUTION_ENABLED` is on (`SCROLL_EXEC_MAX_CONCURRENT` and `SCROLL_EXEC_USER_PER_MINUTE` tune its queue and quota) — follow [epic #116](https://github.com/rodacato/dojo/issues/116).

The creator registers a scroll at `/admin/scrolls` by pasting its `scroll.json`. The scroll's `entry` must be an absolute `https` URL whose origin you have allowed:

`SCROLL_FRAME_ORIGINS` is a list of exact origins (no wildcards, no paths), separated by spaces or commas, for example `SCROLL_FRAME_ORIGINS="https://scrolls.example.com"`. Empty allows none. Both containers read it: the API refuses to register a scroll outside the list, and the web container writes it into the CSP `frame-src` at start, so changing it needs a redeploy. `http://localhost` is accepted outside production for development.

| Endpoint | Access |
|---|---|
| `GET /scrolls` | Published public scrolls; also private ones when signed in |
| `GET /scrolls/:slug` | One scroll. 404 for a draft or unknown slug, 401 for a private one when anonymous |
| `GET /scrolls/:slug/progress` | Your progress and opaque `userRef` for a scroll. Signed in, or anonymous with an `X-Anonymous-Id` header (public scrolls only) |
| `POST /scrolls/:slug/progress` | Record what the scroll's `progress` or `complete` message carries. Same access as above; `state` is capped at 64 KiB and the unit must be in the manifest |
| `POST /scrolls/progress/merge` | Signed in: move the progress of the browser in `X-Anonymous-Id` into your account |
| `POST /scrolls/:slug/execute` | Signed in. Runs `{language, files, stdin?}` for a scroll that declares `run`; 404 if code execution is off, 403 if undeclared, 413/422 over the limits, 429 past `SCROLL_EXEC_USER_PER_MINUTE` |
| `GET /scrolls/execution/status` | Public. `{enabled}`: whether this instance executes code for scrolls |
| `GET /admin/scrolls`, `POST /admin/scrolls` | Creator only: list all, register |
| `PATCH /admin/scrolls/:id`, `DELETE /admin/scrolls/:id` | Creator only: update, delete |

---

## How it works

Once a day the dojo serves you one kata, about five minutes, small enough to answer on a phone. You don't see the topic until it opens — that's the point: you practice the part where you don't know what's coming. Want something specific? **Choose a kata** asks how long you have (5, 10, 20 or 45 minutes), a type and a language, and offers up to three kata to pick from. Either way, a sensei (an LLM with a specific role and 12 years of experience in whatever domain the kata covers) evaluates your work in real time. Not with praise, not with the answer — with honest, specific feedback on what you did and what you missed.

```
Open today's kata (~5 min, topic hidden until it opens)
  — or Choose a kata: time + type + language → pick one of up to three
     ↓
Work through it (timer running, no AI, no autocomplete)
     ↓
Submit → sensei evaluates in real time via WebSocket
     ↓
Verdict: Passed / Passed with notes / Needs work
     ↓
Full analysis + topics to review
```

### Kata types

| Type | Description |
|---|---|
| `code` | Refactor, debug, review, or complete code in a split-panel editor |
| `chat` | Technical roleplay — respond to a scenario as you would in real life |
| `whiteboard` | System design and architecture, answered as a Mermaid diagram in the editor |

**60+ katas** across 10 categories: backend, frontend, architecture, security, DevOps, SQL, design patterns, algorithms, testing, and process. Each kata has 2 sensei variations with distinct evaluation perspectives.

### Honor code

The dojo does not enforce rules technically. It trusts you.

- No AI during the kata — debrief with AI after
- No skipping katas you find uncomfortable
- The timer runs. You submit what you have.

If you cheat yourself here, you cheat yourself everywhere.

---

## Features

| Feature | Description |
|---|---|
| **Scrolls** | External learning apps embedded in Dojo by iframe. The host (registration, frame allow-list, progress, optional code execution) works. What is available depends on the scrolls your operator registers ([#116](https://github.com/rodacato/dojo/issues/116)) |
| **Code execution** | Code kata run in a Piston sandbox — the sensei sees real test results (pass/fail/compile error), not just your code |
| **Interest selection** | Set your level (junior/mid/senior), pick topics of interest, control randomness — the dojo adapts to you |
| **Kata feedback** | Optional, behind one link on the result: time limit, the sensei's review and description clarity, each saved on tap, plus a note of up to 1000 characters — signals feed back into kata quality |
| **Public share** | Share your verdict via `/share/:id` — public page with sensei quote, kata info, and OG image for social previews. It exists only after its owner presses Share, which calls `POST /sessions/:id/share` (sign-in required); until then the page and its image answer 404. `DELETE` on the same path takes it back. The public profile shows the verdict and link of shared results only |
| **Admin** | Aggregated feedback per kata and variation, every rating and note from the last 7, 30 or 90 days at `/admin/feedback`, admin notes, kata versioning, archive lifecycle, invitations |
| **Kata history** | Every closed session at `/history`, by day. `GET /history` takes `page`, `limit`, `outcome` (`all`, `passed`, `passed_with_notes`, `needs_work`, `expired`, `no_evaluation`) and `q` (title search, 120 characters at most); filters apply before pagination, and `recordTotal` counts the whole record |
| **Belts** | Computed rank (white / yellow / green / brown / black) at `/belts`, shown as your dojo: a room holding what you earned, the dated belt record and what the next belt asks for — derived from evaluated kata count, distinct topic clusters touched, active days, and cooldown at previous rank. Any verdict counts, Needs work included; a session that ended without an evaluation does not (see [PRD-031](docs/research/prd-archive/031-belt-progression-rubric.md#the-hard-constraint)) |
| **Milestones** | One-time recognitions earned at specific moments — first kata, polyglot, consistency streaks. Surfaced alongside the belt on `/belts`. Sensei Approved is retired: it rewarded a favorable verdict, so it is no longer earned and shows as Legacy only to those who have it |
| **Practitioner** | A pixel avatar on public profiles and the result receipt, dressed with pieces earned by showing up: practice days, a return after time away, seasons. Any verdict counts. `GET /recognition/practitioner` returns the look, rank and every piece with its progress; `PUT /recognition/practitioner/look` saves a look and rejects a piece not yet earned. Both require sign-in. The public profile (`GET /u/:username`) shows the practitioner with its earned pieces, never progress toward the rest |
| **Settings** | Standing preferences at `/settings`. `GET /preferences` returns them and `PUT /preferences` writes only the fields present in the body, so `email: null` clears the address and an omitted field stays as it was. The browser also saves its IANA `timeZone` there, which decides where a practice day starts; without one, days are UTC. `profilePrivate: true` makes `GET /u/:username` answer 404; results already shared stay public. Both require sign-in |
| **Engawa** | Code playground at `/engawa` — the porch between inside and outside. Run a snippet outside a kata; signed in only, since the sandbox is privileged ([ADR 035](docs/adr/035-playground-requires-sign-in.md)) |
| **Kumite** _(soon)_ | Reserved route for the planned 1v1 sparring feature. Today it renders an honest "coming soon" panel |
| **Error view** | Every unhandled error lands in Postgres and is visible at `/admin/errors` — no external tracker required. Sentry is opt-in ([ADR 017](docs/adr/017-error-reporting-port.md)) |

### Operational endpoints

| Endpoint | Purpose |
|---|---|
| `GET /health` | Liveness |
| `GET /health/piston` | API ↔ Piston reachability |
| `GET /metrics` | Prometheus metrics — off unless `METRICS_ENABLED`, bearer-token guarded |
| `POST /cron/cleanup-errors` | Purge errors older than 30 days — `Authorization: Bearer ${CRON_SECRET}` |

Details in [docs/ops/observability.md](docs/ops/observability.md).

---

## Development

| Layer | Technology |
|---|---|
| Frontend | React + Vite |
| Backend | Hono + Node.js |
| Database | PostgreSQL |
| Realtime | WebSockets (sensei streams token by token) |
| Auth | GitHub OAuth |
| Architecture | DDD + Hexagonal (Ports & Adapters) + Event-Driven |
| LLM | Any compatible streaming endpoint |
| Code execution | Piston (sandboxed, nsjail) |
| Deploy | Docker Compose, or Kamal to any VPS |
| E2E tests | Playwright |

```
dojo/
  apps/
    web/          # React + Vite frontend
    api/          # Hono + Node.js (domain / application / infrastructure)
  packages/
    shared/       # TypeScript types, Zod schemas
  site/           # Static project site (GitHub Pages)
  docker-compose.yml
  turbo.json
```

The fastest path to hacking on it is the Dev Container (`Reopen in Container` → `pnpm dev`).

```bash
pnpm dev                              # Start web + api in watch mode
pnpm build                            # Build all workspaces
pnpm lint                             # Lint all workspaces
pnpm typecheck                        # Type-check all workspaces
pnpm test --filter=api                # Run API unit + integration tests
pnpm --filter=@dojo/e2e test:smoke    # E2E smoke subset (@smoke), what every PR runs
pnpm --filter=@dojo/e2e test          # Full E2E suite
pnpm brand:check                      # Fail if generated brand assets are stale
```

**What runs where.** Every pull request runs lint, typecheck and unit tests plus the `@smoke` E2E subset
(`ci.yml`). The full E2E suite runs nightly when `master` changed, every Monday regardless, on demand
(`ci-e2e-nightly.yml`), and before each release ([RELEASING.md](RELEASING.md)). Checks against a deployed environment run nightly
against production and on demand (`cd-smoke.yml`, `pnpm --filter=@dojo/e2e test:deployed`).

Contributions are welcome — read [CONTRIBUTING.md](CONTRIBUTING.md) first; it says what fits the dojo and what does not.

---

## Documentation

| Document | Purpose |
|---|---|
| [GETTING_STARTED.md](GETTING_STARTED.md) | Run dojo locally — all paths, sign-in setup, troubleshooting |
| [docs/ops/deploy.md](docs/ops/deploy.md) | Deploy runbook — Environment, first setup, promotion, hotfix |
| [docs/ops/observability.md](docs/ops/observability.md) | Error reporting, Prometheus metrics, Piston recovery |
| [SECURITY.md](SECURITY.md) | Vulnerability reporting and self-hosting security |
| [RELEASING.md](RELEASING.md) | How a release is cut |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to contribute |
| [docs/VISION.md](docs/VISION.md) | Why Dojo exists, philosophy, who it's for |
| [docs/ROADMAP.md](docs/ROADMAP.md) | What's shipped, what's next, what's out of scope |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | DDD model, bounded contexts, ports, events |
| [docs/adr/](docs/adr/) | Architecture decision records |
| [design/brand/](design/brand/README.md) | Brand guide: voice, vocabulary, Open Gate logo sources and `pnpm brand:assets` / `brand:check` |
| [docs/WORKFLOW.md](docs/WORKFLOW.md) | Build cycle, testing strategy, definition of done |
| [AGENTS.md](AGENTS.md) | AI agent behavior and working rules |

---

## Related projects

- [Drawhaus](https://drawhaus.notdefined.dev) — Excalidraw-based whiteboard with MCP integration
- [SheLLM](https://github.com/rodacato/SheLLM) — Turn your LLM CLI subscriptions into a compatible REST API

---

## License

[MIT](LICENSE.md)
