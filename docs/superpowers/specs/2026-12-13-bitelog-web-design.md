# BiteLog Web MVP

[Prototype v1](../../design/bitelog-ios27-prototype.html) · [Original concept](../../design/bitelog-ui-prototype.html)

## Product

BiteLog is a personal nutrition tracker designed for iPhone Safari, with a responsive desktop layout for reviewing history and editing saved foods. The first usable release lets one person log meals and see what remains against their training or rest day targets. Once AI extraction is proven, the user can describe or photograph a meal, correct the suggested items and portions, then confirm the meal. Confirmed diary entries and the personal food library supply the data for totals and coaching.

## Screens and interactions

| Screen | What the user can do |
| --- | --- |
| Today | See consumed, target, and remaining calories and macros, choose a date and day type, and use **Log food** beside the daily summary. Show how much the user is over when applicable. |
| Diary | Review individual dates and totals. Add, edit, or delete entries on the selected date. |
| Foods | Search Thai and English names and aliases. Add or correct food references, then choose a quantity before logging one. |
| Settings | Edit calorie and macro targets independently for each day type and maintain reference TDEE, BMR, and baseline steps. |
| Coach | In Phase 2, ask about remaining targets, food choices, and recent trends using actual diary data. |

Use the prototype's near-black background `#10120f`, cards `#191d18`, lime accent `#c6f477`, circular calorie indicator, and horizontal macro bars. On mobile, use one content column, bottom navigation, and a food-entry sheet that can be used one-handed. On desktop, use the prototype's sidebar. Show numeric values and text labels alongside progress indicators. The initial UI follows the prototype's English labels and supports Thai and English food names, aliases, and meal descriptions. **Scan a meal** and **Coach** appear as working actions when their Phase 2 features ship.

## Data and business rules

- A food reference specifies the name, optional brand, aliases, nutrient basis, preparation, raw or cooked weight state where relevant, and data source. The app supports grams, pieces, and servings. Unit conversions require a known relationship for that food.
- Each diary entry preserves the confirmed name, quantity, unit, nutrient basis, source, and calculated totals. Updating a saved food affects new entries. Editing the quantity of a historical entry uses its saved nutrient basis unless the user explicitly chooses a new one.
- Diary dates follow the `Asia/Bangkok` calendar. The user selects training or rest for each new day, and the chosen target profile is copied to that day. Selecting a different day type changes the day's targets and preserves the meal entries. Profile edits apply to newly selected targets.
- The displayed daily balance uses the configured calorie target. Reference TDEE, estimated BMR, and baseline steps are editable reference values. Revisit the additional allowance of 50% of estimated activity above baseline in Phase 3, once there is a defined source for the estimate.
- AI extracts candidate foods, brands, preparation, and quantities. TypeScript validates the results, matches references, and calculates calories and macros. The user confirms before saving, and photo-derived quantities remain labelled as estimates.

| Initial value | Training day | Rest day |
| --- | ---: | ---: |
| Calorie target | 2,250 kcal | 2,049 kcal |
| Protein target | 153 g | 153 g |
| Carbohydrate target | 287 g | 240 g |
| Fat target | 53 g | 53 g |
| Reference TDEE | 2,250 kcal | 2,049 kcal |
| Baseline steps | 4,000 | 4,000 |

Estimated BMR starts at 1,800 kcal. Calorie and macronutrient targets remain independently editable.

## Architecture and delivery

Use one Next.js App Router application with TypeScript, Tailwind CSS, and Zod. Add Supabase Postgres, email authentication, and owner-scoped Row Level Security for the hosted tracker. Use a small server-side AI adapter so provider selection stays outside diary and nutrition logic.

1. **Phase 0 — AI proof of concept.** Validate supported access and test Thai text, English text, and photos. Measure quality, corrections, latency, and cost per usable meal.
2. **Phase 1 — Core tracker.** Deliver the hosted mobile web app, manual logging, food library, independent training/rest targets, and persistent diary history. Manual flows work without AI credentials.
3. **Phase 2 — AI-assisted logging and coaching.** Release the input modes that pass validation, require review before saving, and add a coach grounded in confirmed entries, targets, and references.
4. **Phase 3 — Body progress.** Add weight, measurements, progress photos, nutrition trends, and activity allowance experiments. Target changes suggested by AI require user approval.
5. **Phase 4 — Workouts.** Add workout logging and coaching after the nutrition workflow is in use.

Revisit CSV/JSON export and backup/restore after the diary is usable. Keep the prototype available as a visual reference while building the production flows.
