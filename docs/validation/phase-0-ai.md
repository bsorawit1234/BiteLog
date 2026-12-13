# Phase 0 — AI proof of concept: validation record

Date of record: 2026-12-13 · Repository: BiteLog, branch `feat/phase-1-core-tracker`
Scope: Task 2 and Task 3 exit evidence. Live-provider checks require credentials the
implementation environment does not have; every such check is listed as **blocked** below
rather than reported as passed.

## 1. Officially supported integration (Task 2, access verification)

### ChatGPT plan sharing ("Sign in with ChatGPT")

| Check | Status | Evidence |
| --- | --- | --- |
| Can this app use ChatGPT plan sharing today? | **Unsupported** | Plan sharing works only in *participating* apps/sites that implement Sign in with ChatGPT. OpenAI "launched with a limited set of partners"; commercial integrations require an interest form and open-source tools use separate developer docs ([Using your ChatGPT plan in other apps and sites](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites), "For interested developers"). BiteLog is not a participating app. |
| Owner account eligibility for plan sharing in participating apps | **Unverified** | Requires the owner's ChatGPT account (Go/Plus/Pro/Business). No account access in this environment. |
| Application onboarding / deployment eligibility | **Unsupported for now** | Same article: partner interest form (`openai.com/form/sign-in-with-chatgpt-interest/`) or open-source SIWC docs (`developers.openai.com/siwc`) — an owner decision, not something this branch can complete. |
| Do not share API keys / assume plan access | Followed | The app never assumes plan sharing; it uses the API path below or a local fake. Help article: "Do not share passwords, API keys, access or refresh tokens". |

### API credits benefit (tracked separately from any subscription)

| Check | Status | Evidence |
| --- | --- | --- |
| Eligibility of the owner's subscription | **Unverified** | Only Pro 100/200/500 and eligible Business workspaces qualify; Plus does not. Requires the owner's account ([API credits benefit](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions)). |
| Grant tracked separately from subscription | **Supported by design** | "ChatGPT and API billing remain separate… API credits are associated with an API organization" ([Managing billing](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform)). BiteLog's usage accounting (§4) records per-attempt API usage independently of any subscription. |
| Grants/expiration | Noted | Monthly grants expire at the end of the billing cycle; unused credits do not roll over. 429 `credit_balance_exhausted` maps to the adapter's retryable error path. |

### Official OpenAI API (chosen path)

| Check | Status | Evidence |
| --- | --- | --- |
| Integration implemented | **Supported** | `web/src/lib/ai/openai.ts` uses the official `openai` npm SDK v7, the Responses API with `zodTextFormat` Structured Outputs, and `reasoning.effort: "low"`. It captures usage before validating output, disables SDK retries, and handles refusal, incomplete results, timeouts, and API errors. The server reads the key only for the loopback launcher. |
| Text and image input | **Implemented, live-unverified** | Text and `input_image` data-URL parts per the Responses image guide; JPEG/PNG/WebP, ≤3 MiB, longest side ≤1,600 px (browser resize with server-side magic-byte verification). |
| Structured responses | **Implemented, live-unverified** | Schema in `web/src/lib/ai/schema.ts`; contract tests in `schema.test.ts` cover multi-item output, null quantities, unsupported units, invalid numbers, invalid provider responses. |
| Low-reasoning option | **Implemented, live-unverified** | `reasoning: { effort: "low" }`. |
| Models available to the account | **Unverified** | Default `OPENAI_MODEL=gpt-6-luna` — the cheapest current model with vision, reasoning and structured outputs ($0.10/$0.50 per MTok input/output, list price 2026-12-13). Actual availability must be confirmed against the owner's API organization. |
| Quotas / rate limits | **Unverified** | Organization-specific; adapter surfaces 429 as a retryable `timeout`-kind error. |
| Live API request executed | **Blocked** | No `OPENAI_API_KEY` exists in this environment and none may be assumed. No billed request was made. |

## 2. Fake-provider validation (measured, this environment)

The extraction cases below were verified with tests and HTTP requests against the local proof. Run `npm run dev` to use the fake provider. Production builds return 404 for the proof page and analysis endpoint.

| Case | Result |
| --- | --- |
| `ข้าวสุก 200 กรัม ไข่ 3 ฟอง` (Thai) | 2 rows: Cooked white rice `200 g` **matched** (260 kcal, 5/57/1), Eggs `3 piece` **matched**. Verified over HTTP and in `route.test.ts` / `fake-provider.test.ts`. |
| `200 grams of cooked rice and three eggs` (English) | Identical two rows with the same quantities — verified over HTTP. |
| Provider timeout / refusal / malformed | Route returns 502 with `{ok:false, error:{kind}}`; UI keeps the original input visible and editable, offers retry, and a successful retry **replaces** rows (component test asserts exactly one row per item after error → retry → re-analyze). |
| Photo: valid PNG (magic bytes) | Accepted, candidates flagged "Estimated from photo", hidden-ingredient (oil) clarification present. |
| Photo: invalid file / oversized (>3 MiB) / MIME mismatch / unsupported type | 400 validation errors with actionable messages (including iPhone HEIC guidance). |
| Unknown food / missing quantity / unsupported unit | Rows remain `needs-review` with reasons; no nutrients fabricated. |

The fake provider labels every response `provider: "fake", model: "fake-local-v1"`. The review screen identifies the fake provider whenever live calls are disabled.

## 3. Live benchmark matrix — **BLOCKED (no credentials, no device)**

The plan requires ≥4 Thai text meals, ≥4 English text meals, and ≥4 photos with known
portions, executed against the live API. This cannot be honestly reported without an
`OPENAI_API_KEY` (or activated API credits) and, for the photo path, an iPhone Safari
session. The matrix below is the recording sheet to fill in once access exists; keep
private photos and meal data outside the repository.

| # | Mode | Input (description) | Reference items/portions | Draft items | Missed/extra | Clarifications | Manual changes | Latency ms | Tokens in/cached/out | Est. cost (all attempts) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | text-th | ข้าวสุก 200 กรัม ไข่ 3 ฟอง | rice 200 g; eggs 3 pc | pending | pending | pending | pending | pending | pending | pending |
| T2 | text-th | Thai packaged food (label photo values known) | pending owner input | pending | pending | pending | pending | pending | pending | pending |
| T3 | text-th | Explicit brand item (e.g. BAAM soy 40 g) | soy 40 g | pending | pending | pending | pending | pending | pending | pending |
| T4 | text-th | Mixed dish, under-specified quantity | pending owner input | pending | pending | pending | pending | pending | pending | pending |
| E1 | text-en | 200 grams of cooked rice and three eggs | rice 200 g; eggs 3 pc | pending | pending | pending | pending | pending | pending | pending |
| E2 | text-en | Grilled pangasius 150 g with jasmine rice 1 serving | fish 150 g; rice 150 g | pending | pending | pending | pending | pending | pending | pending |
| E3 | text-en | BAAM soy protein shake, one scoop | soy 40 g | pending | pending | pending | pending | pending | pending | pending |
| E4 | text-en | Mixed plate, ambiguous portions | pending owner input | pending | pending | pending | pending | pending | pending | pending |
| P1 | photo | Rice + eggs plate, known portions | pending | pending | pending | pending | pending | pending | pending | pending |
| P2 | photo | Thai packaged food with visible label | pending | pending | pending | pending | pending | pending | pending | pending |
| P3 | photo | Mixed dishes with hidden oil/sauce | pending | pending | pending | pending | pending | pending | pending | pending |
| P4 | photo | Under-specified portion (no scale reference) | pending | pending | pending | pending | pending | pending | pending | pending |

iPhone Safari photo selection (including the undecodable-photo path) is also **blocked**
here: no physical iOS device is attached to this environment. The browser-side fallback
(send original file when `createImageBitmap` fails; server re-validates bytes) is
implemented and unit-tested, but the real Safari behavior must be confirmed on device.

## 4. Usage measurement and cost model

- `summarizeUsage(attempts, priceSchedule)` (`web/src/lib/ai/usage.ts`, tested): records
  per-attempt provider, model, status, latency, input/cached-input/output tokens; adds
  **all attributable attempt costs of one meal** (initial + retries) to the same summary;
  treats unavailable usage as **unknown, never zero** (`tokens.unknown`,
  `costComplete=false`); token-derived estimates are kept separate from billing totals.
- Dated pricing assumptions (`PRICE_SCHEDULE_2026_12_13`, USD per 1M tokens, standard
  speed, from the public price list): `gpt-6-luna` 0.10 in / 0.01 cached / 0.50 out;
  `gpt-6.1-terra` 1.00 / 0.05 / 5.00; `gpt-5.4-mini` 0.75 / 0.075 / 4.50.
- Indicative monthly estimate (token-derived, **not** measured live): a text meal of
  ~1,500 input + ~200 output tokens on `gpt-6-luna` costs ≈ $0.00025; at 3 analyzed
  meals/day ≈ **$0.02–0.03/month** if every attempt succeeds first try. Photos add image
  tokens (≈1,000–2,000 input tokens per 1,600 px image) and typically more corrections;
  a realistic bound with retries is still under **$0.50/month** on Luna. These numbers
  must be replaced with measured values from the matrix in §3 before any `go` decision.

## 5. Release decisions

| Input mode | Decision | Rationale |
| --- | --- | --- |
| Text extraction | **Blocked — cannot decide (`defer` until live runs)** | A `go` requires an officially supported *live* path, usable reviewed results, visible uncertainty, and measured time and spend. Implementation, schema validation, matching, review UI and failure handling are complete and tested; the live checks (§1 last row, §3) need the owner's API key/credits. |
| Photo extraction | **Blocked — cannot decide (`defer` until live runs)** | Same as text, plus the iPhone Safari photo path is untested on a real device. |
| Phase 1 (manual tracker) | **Proceed** | Per the plan: "If access is missing, record the blocked live checks and retain the working fake-provider flow. Phase 1 can proceed with manual logging independently." Phase 1 screens make **zero** model requests. |

### What the owner must provide to unblock

1. An OpenAI API key (or activated API credits under an eligible Pro/Business
   subscription) placed in the git-ignored `web/.env.local` as `OPENAI_API_KEY`. Run `npm run dev:proof` and open `http://127.0.0.1:3000/proof`.
2. Confirmation that `gpt-6-luna` (or the chosen `OPENAI_MODEL`) is available to that
   API organization, plus its rate limits.
3. An iPhone Safari session with real meal photos for the P1–P4 rows and the
   undecodable-photo path.
4. Expected meals/day to convert §4 into an owner-acceptable monthly spend figure.
