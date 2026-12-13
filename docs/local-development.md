# Local development

Everything below runs on one machine with Docker, Node.js 22.13+ (22.x) or 24+, and no hosted credentials.

## 1. Install

```sh
npm ci
```

## 2. Start the local Supabase stack

```sh
npm run db:start   # needs Docker; prints API_URL and PUBLISHABLE_KEY
npm run db:reset   # applies supabase/migrations from scratch
npm run db:test    # pgTAP ownership and database integrity tests
```

## 3. Configure the web app

```sh
cp web/.env.example web/.env.local
```

Fill in from the `db:start` output (local-only demo values; never commit `.env.local`):

- `NEXT_PUBLIC_SUPABASE_URL` — `API_URL` (`http://127.0.0.1:54321`)
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — `PUBLISHABLE_KEY`
- `BITELOG_INTEGRATION_URL` / `BITELOG_INTEGRATION_APIKEY` — same two values, used only by `npm test`

Phase 1 needs no AI credentials. In regular `npm run dev`, `/proof` uses its labelled fake provider. To run a live proof with an API key, use `npm run dev:proof` and open `http://127.0.0.1:3000/proof`. This launcher binds to loopback and enables the live adapter for that process. Production builds disable the proof page and endpoint.

## 4. Run

```sh
npm run dev                          # http://localhost:3000
# or a production build:
npm run build && npm run start -- -p 3100
```

Open the app, choose **Create an account** with any disposable address (local email confirmation is off), then pick a day type on Today.

## 5. Verify

```sh
npm run lint
npm run typecheck
npm test            # unit + local-Supabase integration tests (integration skips if the stack is down)
npm run build
```

Real-browser flow (needs Google Chrome and a running server):

```sh
BASE_URL=http://localhost:3100 node web/e2e/tracker.mjs
```

It creates a disposable user, checks sign-in, logging, history, food deletion, target changes, export, and layout at 390 px and 1,280 px. By default it writes screenshots to `docs/validation/phase-1-screens/`. Set `SHOT_DIR` to use another directory.

## Not covered locally

Hosted Supabase, HTTPS hosting, iPhone Safari and live AI calls. See [phase-1-core.md](validation/phase-1-core.md).
