# BiteLog Web Implementation Plan

> **For agentic workers:** Use `superpowers:executing-plans` to implement this plan task by task. Track progress using the checkboxes and record verification at each phase gate.

**Goal:** Ship a personal, mobile-first nutrition tracker and use measured evidence to decide when AI text and photo logging are ready for daily use.

**Architecture:** One Next.js application owns the user interface, authentication integration, diary operations, and AI endpoints. Pure TypeScript modules validate portions, match food references, and calculate nutrients. Supabase stores confirmed data from Phase 1. A server-side provider adapter handles AI requests and returns validated candidates for review.

**Tech stack:** Next.js App Router, TypeScript, Tailwind CSS, Zod, Vitest, npm, Supabase Postgres and Auth, and the OpenAI TypeScript SDK when the API fallback is used.

**Spec:** [BiteLog Web MVP](../specs/2026-12-13-bitelog-web-design.md) · [Prototype v1](../../design/bitelog-ios27-prototype.html)

## Delivery milestones

| Milestone | Working outcome | Exit evidence |
| --- | --- | --- |
| Phase 0 — AI proof of concept | A local page accepts Thai or English text or a meal photo and returns editable food candidates and calculated totals. | Record the officially supported integration tested, successful live responses, corrections required, latency, and cost. Decide independently whether to advance text and photos. |
| Phase 1 — Core tracker | An owner can sign in on iPhone Safari, log meals manually, reuse saved foods, and review accurate history. | Complete the manual flow on the hosted mobile web app with AI credentials absent. Pass database ownership and history tests. |
| Phase 2 — AI-assisted logging | The validated input modes create drafts that the owner can edit and confirm. Coach can answer using confirmed nutrition data. | Verify review, atomic confirmation, repeat submissions, accurate balances, and cost tracking through real mobile sessions. |

Phase 3 covers body progress, nutrition trends, and activity allowance experiments. Phase 4 covers workout tracking. Both get separate implementation plans after the nutrition milestones.

## Shared rules and implementation decisions

- Use `YYYY-MM-DD` in `Asia/Bangkok` for diary dates. Carry the selected date through navigation and write operations, including when logging from Foods. Use timestamps for creation and modification metadata.
- Start training days at **2,250 kcal, 153 g protein, 287 g carbs, and 53 g fat**. Start rest days at **2,049 kcal, 153 g protein, 240 g carbs, and 53 g fat**. Reference TDEE starts at 2,250/2,049 kcal, baseline steps at 4,000 per day, and estimated BMR at 1,800 kcal. Keep the target values and reference values independently editable.
- Keep calculation precision through scaling and summing. Round at rendering and clamp progress indicators to 0–100%. A negative remaining value is shown as the amount over target.
- Preserve food and target snapshots for history. Selecting or changing a day type applies the current profile for that type. Editing a profile applies to dates as targets are selected or reselected.
- Treat prototype nutrition values as test fixtures. Owner-created references specify their source, such as an actual package label or a documented user estimate.
- Use the prototype's English UI labels and Thai/English food inputs. The mobile layout uses one content column, a bottom nav that respects the safe area, and a sheet for manual logging. Desktop uses a sidebar. Display consumed and remaining figures as text beside the calorie ring and macro bars.
- Use the signed-in owner's Supabase session for application data. Keep provider credentials server-side and out of public environment variables. Phase 0 runs locally. Phase 2 verifies the owner session and request limits before making a billable call.

## Planned file map

| Location | Responsibility |
| --- | --- |
| `web/src/app/layout.tsx`, `web/src/app/globals.css`, `web/src/components/app-nav.tsx` | App shell, responsive navigation, and design tokens |
| `web/src/lib/nutrition/{types,calculate,match,fixtures}.ts` | Domain types, deterministic arithmetic, matching, and PoC-only food references |
| `web/src/lib/ai/{schema,provider,openai,usage}.ts` | Structured output contract, provider adapter, and usage accounting |
| `web/src/app/proof/page.tsx`, `web/src/features/proof/meal-review.tsx`, `web/src/app/api/proof/analyze/route.ts` | Local PoC and editable review flow |
| `supabase/migrations/`, `supabase/tests/` | SQL schema and ownership tests |
| `web/src/lib/supabase/server.ts`, `web/src/lib/diary/{date,repository}.ts` | User-scoped database access, diary dates, and mutations |
| `web/src/app/{page.tsx,diary/page.tsx,foods/page.tsx,settings/page.tsx}`, `web/src/features/diary/` | Core tracker routes and food entry/editing controls |
| `web/src/app/log/page.tsx`, `web/src/app/api/meals/analyze/route.ts`, `web/src/lib/diary/confirm-meal.ts` | Authenticated AI logging and batch confirmation |
| `web/src/app/coach/page.tsx`, `web/src/lib/coach/context.ts` | Coach and read-only nutrition context |
| `docs/validation/phase-0-ai.md` | Integration evidence, benchmark results, and release decisions |

## Phase 0 — AI proof of concept

### Task 1 — Set up the app and the nutrition engine

**Files:** `web/package.json`, `web/src/lib/nutrition/{types,calculate,fixtures}.ts`, `web/src/lib/nutrition/calculate.test.ts`.

**Interfaces:** `Nutrients = { kcal, proteinG, carbsG, fatG }`, with four finite, non-negative numbers. `Quantity = { amount: number; unit: 'g' | 'piece' | 'serving' }`, with `amount` positive and finite. `FoodReference` has `name`, `aliases`, optional `brand`, `weightState: 'raw' | 'cooked' | 'not-applicable'`, optional `preparation`, `basis: Quantity`, `nutrients: Nutrients`, optional `gramsPerServing` and `gramsPerPiece`, and `source`.

- [x] Scaffold `web/` with TypeScript, Tailwind, Biome, App Router, and `src/`. Verify the default route starts locally and `npm run lint`, `npm run typecheck`, and `npm run build` pass before adding features.
- [x] Add Vitest to `web/` and set its `test` script to `vitest run` when adding the first calculation tests.
- [x] Write tests for `calculateNutrition(food: FoodReference, quantity: Quantity): Nutrients | null`. A cooked-rice fixture at **130 kcal, 2.5 g P, 28.5 g C, 0.5 g F per 100 g** must give **260 kcal, 5 g P, 57 g C, 1 g F at 200 g**. A 20 g portion of a food with a known 40 g serving must use half the serving values. Zero, negative amounts, `NaN`, and unsupported conversions must fail validation or yield `null`.
- [x] Run `npm test --workspace web -- calculate` and observe the missing calculation failure. Implement scaling by `requestedAmountInBasisUnit / basis.amount`. Use stored weight conversions only where the food reference supplies them. Never treat a piece or serving as a universal weight.
- [x] Implement `summarize(entries: Nutrients[], target: Nutrients)` with `consumed` and signed `remaining`. Test an empty diary, fractional portions, and **2,100 consumed against 2,049 target → −51 kcal remaining**. Keep the signed value in data so the UI can render **51 kcal over**.
- [x] Add fixtures for cooked rice, eggs, raw and cooked pangasius, and a BAAM soy protein example, with Thai and English aliases and `source` identifying test data. Run `npm test --workspace web` and `npm run lint` and confirm both pass.

### Task 2 — Verify access and build the text extraction path

**Files:** `web/.env.example`, `web/src/lib/ai/{schema,provider,openai}.ts`, `web/src/lib/nutrition/{match,match.test}.ts`, `web/src/app/api/proof/analyze/route.ts`, `web/src/app/proof/page.tsx`, `web/src/features/proof/meal-review.tsx`, `docs/validation/phase-0-ai.md`.

**Interfaces:** `MealProvider.analyze(input: MealInput): Promise<{ items: ExtractedItem[]; usage: ProviderUsage }>`. `MealInput` is either `{ kind: 'text'; text: string }` or `{ kind: 'image'; mimeType: string; bytes: Uint8Array }`. `ExtractedItem` requires `name` and allows `null` for `brand`, `weightState`, `preparation`, `quantity`, and `clarification`. `ProviderUsage` records provider, model, elapsed milliseconds, and nullable input, cached input, and output token counts. The route returns one review candidate per extracted item with a status of `matched` or `needs-review` and calculated nutrients only when a known food and a compatible quantity are available.

- [x] Document whether the owner's account and this app can use an officially supported ChatGPT plan-sharing integration. Check application onboarding, deployment eligibility, the models actually available to the account, text and image input, structured responses, low-reasoning options, quotas, and applicable terms. Record supported, unsupported, or unverified with evidence for each. Use the official API when plan sharing is unavailable or unverified and API access is configured. Track any API grant separately from the subscription. [Using a ChatGPT plan in other apps](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites) · [API credits eligibility](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions) · [ChatGPT and API billing](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform) — recorded in `docs/validation/phase-0-ai.md` §1.
- [x] Test `matchFood(item: ExtractedItem, foods: FoodReference[])`. Matching Thai and English aliases must resolve to the same reference. A named brand must never silently resolve to another brand. When raw and cooked options both match a fish name with an unspecified weight state, expect `needs-review`. Run `npm test --workspace web -- match` to see those cases fail before implementation.
- [x] Implement exact normalized name and alias matching with brand and weight-state filters. Preserve Thai characters and distinguish `raw` from `cooked`. Resolve automatically only when the rules leave one valid reference. Preserve all unidentified items for review.
- [x] Add a Zod schema and tests for multi-item output, null quantities, unsupported units, invalid numbers, and invalid provider responses. Implement structured-output requests in the server-only adapter. Configure `OPENAI_API_KEY` and `OPENAI_MODEL` locally and choose a supported low-cost model after testing availability. Track supported cached-input counts when the provider returns them. [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses) — `gpt-6-luna` chosen from the current public catalog; live account availability unverified (no key), see validation doc.
- [x] Implement `POST /api/proof/analyze` for JSON `{ kind: 'text', text }`. On `/proof`, keep the original input visible, display item, quantity, and resolution status, let the owner choose or replace the food reference, and recalculate after corrections. Use one shared review component for text and the photo path in Task 3.
- [x] Test with a fake provider for timeout, refusal, and malformed results. The form must remain editable and offer a retry without duplicate rows. When official access is configured, send `ข้าวสุก 200 กรัม ไข่ 3 ฟอง` and `200 grams of cooked rice and three eggs`. Expect two rows with cooked rice at `200 g` and eggs at `3 piece`, then capture the provider, model, schema result, and usage in the validation report. — both sentences verified against the fake provider (HTTP + tests); live capture blocked without credentials, see validation doc §3.

### Task 3 — Add photo input and measure both modes

**Files:** `web/src/app/api/proof/analyze/route.ts`, `web/src/features/proof/meal-review.tsx`, `web/src/lib/ai/{usage,usage.test}.ts`, `docs/validation/phase-0-ai.md`.

- [ ] Add photo selection and preview to `/proof`. Where the browser can decode the image, resize the longest side to at most **1,600 px**. Cap the uploaded file at **3 MiB** and verify the encoded format on the server. Accept JPEG, PNG, and WebP. Test photo selection on iPhone Safari, including the path where the browser cannot decode or convert a phone photo. Retain the current form and show how to choose a supported file. [OpenAI image inputs](https://developers.openai.com/api/docs/guides/images-vision?api-mode=responses) — implemented and unit-tested (resize, caps, HEIC guidance, undecodable fallback); **on-device iPhone Safari check blocked** in this environment.
- [x] Accept `multipart/form-data` in the analysis route and invoke the same provider with an image input. Show **Estimated from photo**, let the user correct portions, and flag hidden ingredients such as cooking oil and sauces for review where relevant. Run fixture tests for an invalid file, oversized file, and ambiguous serving.
- [x] Implement `summarizeUsage(attempts, priceSchedule)` and test a meal with an initial request and a retry. Record input, cached input when available, and output tokens, model, status, and latency. Add all attributable attempt costs to the same meal. Treat unavailable usage as unknown. Record the dated pricing assumptions and keep token-derived estimates separate from any totals observed in billing. [OpenAI API pricing](https://openai.com/api/pricing/)
- [ ] Benchmark at least four Thai text meals, four English text meals, and four photos with known portions. Include cooked rice plus eggs, Thai packaged food, an explicit brand, mixed dishes, and an under-specified quantity. For each case, record the reference items and portions, the draft, missed or extra items, clarifications, manual changes, latency, and total estimated cost across attempts. Keep private photos and meal data outside the repository. **Blocked: no live API credentials and no iPhone device in this environment — recording sheet prepared in `docs/validation/phase-0-ai.md` §3.**
- [x] In `docs/validation/phase-0-ai.md`, summarize item recognition and portion accuracy separately, identify recurring corrections, and estimate monthly cost using the owner's expected meals per day. Record `go`, `iterate`, or `defer` separately for text and photos. A `go` needs an officially supported live path, usable reviewed results, visible uncertainty, and measured time and spend acceptable to the owner. If access is missing, record the blocked live checks and retain the working fake-provider flow. Phase 1 can proceed with manual logging independently. — access is missing; blocked live checks recorded, fake-provider flow retained, decisions deferred pending live runs.

## Phase 1 — Core tracker and persistent diary

### Task 4 — Add private Supabase storage and authentication

**Files:** `supabase/migrations/`, `supabase/tests/`, `web/src/lib/supabase/server.ts`, `web/src/app/login/page.tsx`.

| Table | Fields and constraints that determine behavior |
| --- | --- |
| `target_profiles` | Key `(owner_id, day_type)`. Stores calorie and macro targets and `reference_tdee_kcal`. |
| `nutrition_settings` | Key `owner_id`. Stores editable estimated BMR and baseline steps. |
| `foods` | ID, owner, name, brand, aliases, weight state, preparation, base quantity and unit, optional weight conversions, nutrient values, and source. |
| `diary_days` | Key `(owner_id, date)`. Stores selected day type and the target snapshot applied to that day. |
| `diary_entries` | ID, owner, diary date, meal category, optional source food ID, stored nutrient basis and source, confirmed quantity/unit, and calculated totals. |

- [x] Create migrations with database checks for positive quantities, allowed units and day types, and non-negative nutrient values. Use owner-qualified foreign keys so entries point to their owner's day and their owner's food reference, when one exists. Create the default profiles and settings on first use without overwriting existing values on later sign-ins.
- [x] Configure Supabase email sign-in for the owner in the hosted app and use a cookie-backed server session. Apply RLS to every personal table for read and write operations. Use disposable accounts locally to test ownership isolation. [Supabase Auth for Next.js](https://supabase.com/docs/guides/auth/quickstarts/nextjs) · [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) — cookie session and RLS verified locally; the hosted-project configuration is **not done** (no hosted project).
- [x] Add database tests proving that an unauthenticated session cannot access diary data, owner B cannot read or mutate owner A's rows, and cross-owner day or food references are rejected even when an insert supplies a valid foreign ID.
- [x] Reset the local database from migrations and run `supabase test db`. Sign in twice as the same test owner and verify there is one settings row and one target profile per day type with user edits intact.

### Task 5 — Implement dated diary, food library, and target rules

**Files:** `web/src/lib/diary/{date,repository}.ts`, `web/src/lib/diary/{date,repository}.test.ts`, `web/src/lib/foods/repository.ts`, `web/src/lib/targets/repository.ts`.

**Interfaces:** `getLocalDate(now: Date, timeZone = 'Asia/Bangkok'): string`, `getDay(date)`, `setDayType(date, dayType)`, `addEntry(input)`, `editEntry(id, input)`, and `deleteEntry(id)`. A manual entry accepts either a saved food reference and a quantity or an explicitly entered nutrient basis and quantity. The server returns the saved row and the UI uses fresh totals.

- [x] Test date parsing and the local-day boundary. `2026-12-12T17:05:00Z` must yield `2026-12-13` in Bangkok. Reject impossible dates such as `2026-02-30`. Verify that adding a food from Yesterday writes to Yesterday even if the request occurs after midnight.
- [x] Implement `getDay` and `setDayType`. Opening an unset date displays a prompt to select a day type before the first entry is saved. Selecting a type snapshots the current profile. A switch from training to rest must change **2,250 → 2,049 kcal** while preserving the existing intake total. Updating a profile must leave prior day snapshots intact until a day type is explicitly reapplied.
- [x] Implement food search by Thai or English name and alias, plus create and edit forms for brand, basis, weight state, preparation, and source. Return distinct references for raw and cooked variants. Validate unit relationships and servings in the shared TypeScript module.
- [x] Implement add, edit, and delete with the signed-in session. Calculate with the selected reference on add and copy the basis and source onto the entry. Quantity-only edits scale the saved basis. A user who corrects an entry's reference or manually supplied values explicitly replaces the stored basis. Keep submitted values visible when a write fails.
- [x] Test the snapshot using the rice fixture. Save **200 g → 260 kcal**, then edit the catalog to **150 kcal per 100 g**. The existing entry still shows **260 kcal**. A quantity edit to **100 g** on that entry gives **130 kcal**, and a new **100 g** entry gives **150 kcal**. Run `npm test --workspace web` and restart the app to verify that the entries persist.

### Task 6 — Build the mobile-first screens and release the tracker

**Files:** `web/src/app/{layout.tsx,globals.css,page.tsx,diary/page.tsx,foods/page.tsx,settings/page.tsx}`, `web/src/components/app-nav.tsx`, `web/src/features/diary/`.

- [x] Build the app shell using the prototype palette and card style. Use bottom navigation for Today, Diary, Foods, and Settings on mobile, with a sidebar on desktop. Give controls readable focus states and labels, and ensure the mobile sheet can be dismissed and returns focus to its trigger.
- [x] Build Today with date controls, a visible training/rest selector, calorie ring, macro bars, **Log food**, and the day's items. Show consumed, target, and remaining values for all four metrics. Test empty, under-target, and over-target states, including **51 kcal over** for the configured example.
- [x] Build Diary with date navigation, meal categories, a daily total, and add/edit/delete controls. Preserve the selected date when opening or closing the entry sheet. Refresh Today and Diary from saved server data so both show the same totals after each mutation.
- [x] Build Foods with search, a create/edit form, and a **Log** action. The logging form shows the food's nutrient basis and source and asks for quantity, meal category, and the date to write to. Provide a manual one-off entry path directly from Diary and Today.
- [x] Build Settings for the two profile targets, reference TDEE, baseline steps, and estimated BMR. Explain within the UI that calorie targets and macro targets are edited independently. Test that setting a calorie target leaves all macro fields intact.
- [x] Run `npm test --workspace web`, `npm run lint`, and `npm run build`. At **390 px** and **1,280 px**, verify that the layout has no horizontal overflow, the primary action is visible, and entry fields remain reachable when a phone keyboard is open.
- [ ] Deploy the Next.js server on HTTPS and connect it to the owner's Supabase project. On iPhone Safari, sign in, add a saved food, edit its portion, switch day type, navigate to yesterday, refresh, and delete a test entry. Verify that an unsigned session is redirected to sign-in and repeat the manual flow with no OpenAI key configured. — **not done**: no hosted Supabase/HTTPS host available; locally verified instead (see `docs/validation/phase-1-core.md`).

## Phase 2 — AI-assisted logging and coach

### Task 7 — Connect reviewed AI drafts to the diary

**Files:** `web/src/app/log/page.tsx`, `web/src/app/api/meals/analyze/route.ts`, `web/src/lib/diary/confirm-meal.ts`, a Supabase migration for atomic confirmation, and confirmation tests.

- [ ] Enable the input modes that passed Phase 0. Reuse the review component and the structured schema behind an authenticated endpoint. Permit local matching for known items with explicit quantities, then call the provider only for extraction or ambiguity that requires it. Carry the selected diary date and meal category through the review.
- [ ] Resolve each candidate to an owned food reference or a user-supplied one-off nutrient basis. Let the owner update units, portions, or preparation and remove incorrect items. Require unresolved rows to be corrected or removed before confirmation. Display photo-derived values as estimates throughout review.
- [ ] Implement `confirmMeal({ requestId, date, mealCategory, items })` as an owner-scoped transaction. Revalidate quantities and references and recompute nutrients server-side. Record the request ID with the successful result to make a same-owner retry return the original meal. Reject any attempt to reuse the same ID for a different payload.
- [ ] Write tests that prove requesting an analysis creates zero diary entries, a malformed item rolls back the whole batch, retrying the same confirmation yields one meal, and the new totals agree with manual entry for equivalent inputs. Verify the phase's real input modes on iPhone Safari.

### Task 8 — Add a grounded coach and operational checks

**Files:** `web/src/app/coach/page.tsx`, `web/src/lib/coach/context.ts`, usage persistence migration and tests, `docs/validation/phase-0-ai.md` for baseline comparison.

- [ ] Build a read-only context query that takes the owner's selected date or explicit history range. Include only applicable target snapshots, confirmed entries, and relevant food references. Return an empty-history result when the date range has no entries.
- [ ] Answer requests such as **How many calories do I have left?** and **How much protein do I still need?** from the shared totals. Pass the same calculated figures to the model for meal suggestions or more complex questions. Use program-calculated aggregates for weekly comparisons and indicate missing days.
- [ ] Keep a small per-owner usage record for model, input mode, timing, tokens, and estimated cost. Gate paid requests behind authentication and a configurable request limit. Keep meal photos out of persistent storage for this first release. Display a useful failure message and keep manual logging available if AI is unavailable.
- [ ] Test coach responses for an empty diary, a date with no target, an over-target day, and missing history days. Check that a simple remaining-target question performs no AI call and that coach suggestions perform no diary or target writes.
- [ ] Run the core and AI checks again on a hosted iPhone session. Compare corrections, latency, and estimated cost per confirmed meal with Phase 0. Record the release decision for each input mode independently.

## Open decisions and when they are needed

| Decision | Resolve by | Evidence needed |
| --- | --- | --- |
| Supported AI integration and model | Phase 0 live runs | Application and account access, supported inputs, schema behavior, quota, and actual usage |
| Acceptable recognition and monthly spend | Phase 0 exit | Real meals, correction effort, cost per confirmed meal, and the owner's usage expectations |
| Hosting provider and owner account details | Phase 1 deployment | HTTPS URL and authenticated access from the owner's iPhone |
| Trusted nutrition references | When adding real foods | Product label, documented reference, or user-provided estimate for each food basis |
| Backup/restore format and activity allowance | After the core diary is in use | Recovery needs and an agreed source for additional activity energy |
