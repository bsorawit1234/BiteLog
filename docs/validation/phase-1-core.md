# Phase 1 — core tracker validation

Date: 2026-12-14 (Asia/Bangkok). Branch `feat/phase-1-core-tracker`. Everything below ran locally against the Docker Supabase stack (`supabase_db_BiteLog` et al.) with disposable `@bitelog.test` users. No hosted Supabase, Vercel or OpenAI credentials were configured or used.

## What ships

Today, Diary, Foods and Settings use the owner's Supabase cookie session. Signed-out page requests redirect to `/login`, and signed-out `/api/export` requests return HTTP 401.

- **Today / Diary** — Bangkok date stepper carried in `?date=`, training/rest selector (snapshots the current profile), calorie ring, macro bars, consumed/target/remaining as text, `51 kcal over` state, entries grouped by meal on Diary.
- **Log food sheet** — search saved foods (Thai/English name or alias), quantity/unit/meal with live totals from the same engine the server uses, or **Enter food manually** for a one-off entry. Edit quantity/meal (scales the entry's own saved basis) and remove (two-step confirm).
- **Foods** — search, add/edit with brand, aliases, weight state, preparation, basis, per-food unit conversions and required source; **Log** writes to a chosen date.
- **Settings** — both target profiles, reference TDEE, estimated BMR, baseline steps, and a note that calorie and macro targets are independent; sign-out; CSV/JSON export (`/api/export?date=` or `?all=1`).
- Design tokens, rail/dock layout, sheet and focus behaviour follow prototype v1.

Behaviour fix found while building: editing the quantity of an entry logged in a non-basis unit (e.g. "1 serving" of a gram-based food) used to fail. `lib/diary/entry-math.ts` now rescales from the entry's own snapshot (covered by unit and integration tests).

## Automated results (verified after a local database reset)

| Check | Result |
| --- | --- |
| `npm ci` | 0 vulnerabilities |
| `npm run lint` (Biome) | 79 files, no issues |
| `npm run typecheck` | pass |
| `npm test` | 20 files, **123 tests pass**, including a legacy conversion upgrade fixture, a delayed Settings save, and a 1,001-row export |
| `npm run build` | compiled; production returns HTTP 404 for the proof page and GET, HEAD, OPTIONS, and POST on its API |
| `npm run db:reset` + `npm run db:test` | migrations apply; pgTAP 28/28 pass |
| `node web/e2e/tracker.mjs` (Chrome, headless) | **70/70 checks pass** |

## Browser flows verified (`web/e2e/tracker.mjs`)

- Signed-out redirects for `/`, `/diary`, `/foods`, and `/settings`. Export returns HTTP 401.
- Sign-up; unset day disables **Log food** and explains why; Rest day snapshot shows 2,049.
- Create saved foods (rice with a 150 g serving, eggs by piece); Thai alias search (`ข้าว`) finds rice only; invalid food keeps typed values.
- Log from Foods to **yesterday**: refused with guidance while that date has no day type; after setting it, the entry lands on yesterday (1,990 kcal left of 2,250) and Today stays empty.
- Log 200 g rice → preview and saved 260 kcal; edit to 100 g → 130 kcal; manual one-off 450 kcal; rest → training moves 2,049 → 2,250 with intake preserved.
- Catalog edit to 150 kcal/100 g: the existing entry keeps 130 kcal, a new 100 g entry is 150 kcal, and a historical serving converts to grams and back at the snapshotted conversion. Deleting that saved food preserves the historical entry and its quantity editor.
- The legacy upgrade test runs the backfill on older snapshots using a rolled-back fixture. It verifies serving-to-gram recovery, gram-to-piece recovery, and retention of the saved unit when the conversion is indeterminate.
- Over target: ring shows **51 kcal over**. Diary and Today agree. Delete removes the entry and moves focus to **Log food**. Sheet focus returns to its trigger.
- Previous-day navigation, refresh persistence, date carried into Foods, CSV and JSON export.
- Settings: fractional baseline steps are rejected without writing the target edits. Changing rest calories to 1,999 leaves untouched fields and today's snapshot intact. **Apply current targets** updates that snapshot in one action. A delayed-save component test verifies that the fields are locked until the write finishes.
- Layout: no horizontal overflow on all four screens at 390 px and 1,280 px; sidebar on desktop, dock on mobile; **Log food** visible at 390 px; manual form reachable in a 360 px-tall viewport; Escape closes the sheet; sign-out returns to `/login`.

Screenshots: [today 390](phase-1-screens/today-390.png), [over target 390](phase-1-screens/today-over-390.png), [today 1,280](phase-1-screens/today-1280.png), [foods 1,280](phase-1-screens/foods-1280.png).

## Remaining gaps (not done, not claimed)

- **Hosted deploy.** No Supabase project, HTTPS host or Vercel account was available. The plan's final Task 6 step (hosted iPhone Safari run: sign in, add food, edit portion, switch day type, yesterday, refresh, delete, unsigned redirect) is **not done**. Sign-up on a hosted project may require email confirmation; the login form handles that state but it was not exercised.
- **iPhone Safari / real keyboard.** Testing used desktop Chrome at phone viewport sizes. Safari safe-area, dynamic toolbar and the on-screen keyboard were simulated only by a short viewport.
- **No-OpenAI-key repeat on hosted.** Locally `OPENAI_API_KEY` is unset for every Phase 1 flow and nothing in Phase 1 calls a provider, but this was not repeated on a hosted deployment.
- **Live AI.** Phase 0 live checks are deferred pending credentials (see [phase-0-ai.md](phase-0-ai.md)). The loopback development proof was verified with its fake provider. Phase 2 covers AI logging and coaching in the tracker.
- **Accessibility audit.** Labels, focus return, `aria-live` notices and keyboard dismissal were implemented and spot-checked; no screen-reader or automated axe pass was run.
- **Export** covers entries only (single date or all), not foods/targets, and there is no import/restore.
- Seed foods are test fixtures with "Test fixture" sources; real foods need real label sources.
