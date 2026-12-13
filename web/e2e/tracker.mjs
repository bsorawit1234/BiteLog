// Real-browser smoke flow for the Phase 1 tracker.
//
// Drives the running app (default http://localhost:3100) against the LOCAL
// Supabase stack with a disposable test user. Uses system Google Chrome via
// playwright-core, so no browser download is needed.
//
//   npm run build && npm run start -- -p 3100        # in one terminal
//   BASE_URL=http://localhost:3100 node web/e2e/tracker.mjs
//
// Exit code is non-zero on the first failed assertion.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const SHOTS = process.env.SHOT_DIR ?? "docs/validation/phase-1-screens";
mkdirSync(SHOTS, { recursive: true });

const bangkok = (offset = 0) => {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const noon = new Date(`${fmt.format(new Date())}T12:00:00Z`);
  noon.setUTCDate(noon.getUTCDate() + offset);
  return noon.toISOString().slice(0, 10);
};
const today = bangkok(0);
const yesterday = bangkok(-1);

let passed = 0;
function check(name, condition, detail = "") {
  if (!condition) {
    console.error(`FAIL  ${name} ${detail}`);
    throw new Error(`Assertion failed: ${name} ${detail}`);
  }
  passed += 1;
  console.log(`ok    ${name}`);
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const email = `e2e.${Date.now()}@bitelog.test`;

async function newPage(width = 390, height = 844) {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  return { context, page };
}

const text = async (page, selector) =>
  ((await page.locator(selector).first().textContent()) ?? "").trim();
const remaining = (page) => text(page, '[data-testid="kcal-remaining"]');

async function noHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  check(`${label}: no horizontal overflow`, overflow <= 0, `(${overflow}px)`);
}

async function fillFood(page, v) {
  const set = (name, value) =>
    page.locator(`dialog [name="${name}"]`).fill(String(value));
  await set("name", v.name);
  if (v.aliases) await set("aliases", v.aliases);
  await set("amount", v.amount);
  await page.locator('dialog select[name="unit"]').selectOption(v.unit);
  await set("kcal", v.kcal);
  await set("proteinG", v.p);
  await set("carbsG", v.c);
  await set("fatG", v.f);
  if (v.gramsPerServing) await set("gramsPerServing", v.gramsPerServing);
  if (v.gramsPerPiece) await set("gramsPerPiece", v.gramsPerPiece);
  await set("source", v.source);
}

try {
  // 1 — signed-out users are redirected, API is closed.
  {
    const { context, page } = await newPage();
    for (const path of ["/", "/diary", "/foods", "/settings"]) {
      await page.goto(`${BASE}${path}`);
      check(
        `signed out ${path} -> /login`,
        new URL(page.url()).pathname === "/login",
      );
    }
    const api = await page.request.get(`${BASE}/api/export?all=1`, {
      maxRedirects: 0,
    });
    check(
      "signed-out export returns 401",
      api.status() === 401,
      `(status ${api.status()})`,
    );
    await context.close();
  }

  // 2 — sign up a disposable owner on a phone viewport.
  const { context, page } = await newPage(390, 844);
  await page.goto(`${BASE}/login`);
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.waitForURL(`${BASE}/`);
  check("signed up and landed on Today", true);

  // 3 — unset day: prompt, log disabled; pick Rest day.
  check(
    "Log food disabled until a day type is chosen",
    await page.getByRole("button", { name: "Log food" }).isDisabled(),
  );
  check(
    "no-target state is explained",
    (await page.getByText("Set a day type").count()) > 0,
  );
  await page.getByLabel("Day type").selectOption("rest");
  await page.getByText("2,049", { exact: false }).first().waitFor();
  check("rest day snapshots 2,049 kcal", (await remaining(page)) === "2,049");
  await page.screenshot({ path: `${SHOTS}/today-390.png`, fullPage: true });
  await noHorizontalOverflow(page, "Today 390px");
  check(
    "primary action visible without scrolling at 390px",
    await page.getByRole("button", { name: "Log food" }).isVisible(),
  );

  // 4 — Foods: create saved foods.
  await page.getByRole("link", { name: "Foods" }).last().click();
  await page.waitForURL(/\/foods/);
  await page.getByRole("button", { name: "Add food" }).click();
  await fillFood(page, {
    name: "Cooked white rice",
    aliases: "ข้าวสุก, rice",
    amount: 100,
    unit: "g",
    kcal: 130,
    p: 2.5,
    c: 28.5,
    f: 0.5,
    gramsPerServing: 150,
    source: "Test fixture (e2e)",
  });
  await page.getByRole("button", { name: "Save food" }).click();
  await page.getByRole("button", { name: /Cooked white rice/ }).waitFor();
  check("saved food created", true);
  await page.getByRole("button", { name: "Add food" }).click();
  await fillFood(page, {
    name: "Eggs",
    aliases: "ไข่",
    amount: 1,
    unit: "piece",
    kcal: 80,
    p: 7,
    c: 0.33,
    f: 5.67,
    gramsPerPiece: 50,
    source: "Test fixture (e2e)",
  });
  await page.getByRole("button", { name: "Save food" }).click();
  await page.getByRole("button", { name: /Eggs/ }).waitFor();

  // Thai search.
  await page.getByPlaceholder("Search foods").fill("ข้าว");
  check(
    "Thai alias search finds rice",
    (await page.getByRole("button", { name: /Cooked white rice/ }).count()) ===
      1,
  );
  check(
    "Thai alias search hides eggs",
    (await page.getByRole("button", { name: /Eggs/ }).count()) === 0,
  );
  await page.getByPlaceholder("Search foods").fill("");

  // 5 — validation keeps submitted values visible.
  await page.getByRole("button", { name: "Add food" }).click();
  await page.locator('dialog [name="name"]').fill("No source food");
  await page.locator('dialog [name="kcal"]').fill("10");
  await page.locator('dialog [name="proteinG"]').fill("1");
  await page.locator('dialog [name="carbsG"]').fill("1");
  await page.locator('dialog [name="fatG"]').fill("1");
  await page.getByRole("button", { name: "Save food" }).click();
  await page.locator("dialog .error:not(:empty)").waitFor();
  check(
    "failed save keeps submitted values",
    (await page.locator('dialog [name="name"]').inputValue()) ===
      "No source food",
  );
  await page.keyboard.press("Escape");

  // 6 — log from Foods onto YESTERDAY (no day type yet -> helpful error).
  await page.getByRole("button", { name: /Cooked white rice/ }).click();
  await page.getByRole("button", { name: "Log", exact: true }).click();
  await page.locator('dialog [name="date"]').fill(yesterday);
  await page.locator('dialog [name="amount"]').fill("200");
  const preview = await text(page, "dialog .sheet-totals");
  check(
    "live preview shows 260 kcal for 200 g",
    preview.includes("260"),
    preview,
  );
  await page.getByRole("button", { name: "Add to diary" }).click();
  await page.locator("dialog .error:not(:empty)").waitFor();
  const dayTypeError = await text(page, "dialog .error");
  check(
    "selected date without day type is refused with guidance",
    /day type/i.test(dayTypeError),
    dayTypeError,
  );
  check(
    "quantity stays visible after the error",
    (await page.locator('dialog [name="amount"]').inputValue()) === "200",
  );

  // Follow the in-sheet link from Foods to Diary and verify the sheet releases
  // body.sheet-open on unmount so mobile scrolling is never locked.
  await page.locator("dialog .error a").click();
  await page.waitForURL(new RegExp(`/diary\\?date=${yesterday}`));
  const scrollState = await page.evaluate(() => ({
    hasSheetOpen: document.body.classList.contains("sheet-open"),
    overflow: getComputedStyle(document.body).overflow,
  }));
  check(
    "navigating from Foods sheet to Diary clears body scroll lock",
    !scrollState.hasSheetOpen && scrollState.overflow !== "hidden",
    JSON.stringify(scrollState),
  );

  // Set yesterday as a training day, then log again from Foods.
  await page.getByLabel("Day type").selectOption("training");
  await page.getByText("2,250", { exact: false }).first().waitFor();
  await page.goto(`${BASE}/foods?date=${yesterday}`);
  await page.getByRole("button", { name: /Cooked white rice/ }).click();
  await page.getByRole("button", { name: "Log", exact: true }).click();
  check(
    "Foods log date defaults to the carried date",
    (await page.locator('dialog [name="date"]').inputValue()) === yesterday,
  );
  await page.locator('dialog [name="amount"]').fill("200");
  await page.getByRole("button", { name: "Add to diary" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.goto(`${BASE}/diary?date=${yesterday}`);
  check(
    "entry landed on yesterday, not today",
    (await remaining(page)) === "1,990",
    await remaining(page),
  );
  await page.goto(`${BASE}/diary`);
  check(
    "today unaffected by the yesterday write",
    (await page.getByText("No meals logged for this day.").count()) === 1,
  );

  // 7 — Today: log saved food from the sheet, edit, manual one-off.
  await page.goto(`${BASE}/`);
  await page.getByRole("button", { name: "Log food" }).click();
  await page.getByPlaceholder("Search Thai or English").fill("ข้าว");
  await page
    .locator("dialog")
    .getByRole("button", { name: /Cooked white rice/ })
    .click();
  await page.locator('dialog [name="amount"]').fill("200");
  await page.locator('dialog select[name="meal"]').selectOption("Dinner");
  await page.getByRole("button", { name: "Add to diary" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.getByText("260").first().waitFor();
  check(
    "Today remaining after 260 kcal rice",
    (await remaining(page)) === "1,789",
    await remaining(page),
  );
  check(
    "focus returned to the Log food trigger",
    await page.evaluate(
      () => document.activeElement?.textContent?.includes("Log food") ?? false,
    ),
  );

  // Edit quantity 200 g -> 100 g via the row.
  await page.getByRole("button", { name: /Cooked white rice/ }).click();
  await page.locator('dialog [name="amount"]').fill("100");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="kcal-remaining"]')?.textContent ===
      "1,919",
  );
  check(
    "quantity edit 200 g -> 100 g gives 130 kcal",
    (await remaining(page)) === "1,919",
  );

  // Manual one-off entry.
  await page.getByRole("button", { name: "Log food" }).click();
  await page.getByRole("button", { name: "Enter food manually" }).click();
  await page.locator('dialog [name="name"]').fill("Street noodles");
  await page.locator('dialog [name="amount"]').fill("1");
  await page.locator('dialog select[name="unit"]').selectOption("serving");
  await page.locator('dialog [name="kcal"]').fill("450");
  await page.locator('dialog [name="proteinG"]').fill("20");
  await page.locator('dialog [name="carbsG"]').fill("60");
  await page.locator('dialog [name="fatG"]').fill("12");
  await page.getByRole("button", { name: "Add to diary" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="kcal-remaining"]')?.textContent ===
      "1,469",
  );
  check(
    "one-off manual entry counted (1,919 - 450)",
    (await remaining(page)) === "1,469",
  );

  // Manual quantity-only edit scales saved basis (1 -> 2 servings = 900 kcal).
  await page.getByRole("button", { name: /Street noodles/ }).click();
  await page.locator('dialog [name="amount"]').fill("2");
  const scaledManualPreview = await text(page, "dialog .sheet-totals");
  check(
    "manual quantity-only edit previews scaled totals (900 kcal)",
    scaledManualPreview.includes("900"),
    scaledManualPreview,
  );
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="kcal-remaining"]')?.textContent ===
      "1,019",
  );
  check(
    "manual quantity-only edit scales saved basis (1,919 - 900)",
    (await remaining(page)) === "1,019",
  );

  // Explicit nutrition replacement restores 1 serving / 450 kcal.
  await page.getByRole("button", { name: /Street noodles/ }).click();
  await page.getByRole("button", { name: "Edit nutrition values" }).click();
  await page.locator('dialog [name="amount"]').fill("1");
  await page.locator('dialog [name="kcal"]').fill("450");
  await page.locator('dialog [name="proteinG"]').fill("20");
  await page.locator('dialog [name="carbsG"]').fill("60");
  await page.locator('dialog [name="fatG"]').fill("12");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="kcal-remaining"]')?.textContent ===
      "1,469",
  );
  check(
    "explicit manual nutrition edit replaces basis (back to 1,469)",
    (await remaining(page)) === "1,469",
  );

  // 8 — day type switch preserves intake and changes target.
  await page.getByLabel("Day type").selectOption("training");
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="kcal-remaining"]')?.textContent ===
      "1,670",
  );
  check(
    "rest -> training moves target 2,049 -> 2,250, intake kept (580 kcal)",
    (await remaining(page)) === "1,670",
  );
  await page.getByLabel("Day type").selectOption("rest");
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="kcal-remaining"]')?.textContent ===
      "1,469",
  );

  // 9 — snapshots: edit catalog to 150 kcal/100 g and 200 g/serving; existing entry stays 130.
  await page.goto(`${BASE}/foods`);
  await page.getByRole("button", { name: /Cooked white rice/ }).click();
  await page.getByRole("button", { name: "Edit food" }).click();
  await page.locator('dialog [name="kcal"]').fill("150");
  await page.locator('dialog [name="gramsPerServing"]').fill("200");
  await page.getByRole("button", { name: "Save food" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.goto(`${BASE}/`);
  check(
    "existing entry keeps its 130 kcal snapshot",
    (await remaining(page)) === "1,469",
  );
  await page.getByRole("button", { name: "Log food" }).click();
  await page
    .locator("dialog")
    .getByRole("button", { name: /Cooked white rice/ })
    .click();
  await page.locator('dialog [name="amount"]').fill("100");
  const newPreview = await text(page, "dialog .sheet-totals");
  check(
    "new 100 g entry uses the edited catalog (150 kcal)",
    newPreview.includes("150"),
    newPreview,
  );
  await page.getByRole("button", { name: "Add to diary" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="kcal-remaining"]')?.textContent ===
      "1,319",
  );

  // 10 — over target.
  await page.getByRole("button", { name: "Log food" }).click();
  await page.getByRole("button", { name: "Enter food manually" }).click();
  await page.locator('dialog [name="name"]').fill("Feast");
  await page.locator('dialog [name="amount"]').fill("1");
  await page.locator('dialog [name="kcal"]').fill("1370");
  await page.locator('dialog [name="proteinG"]').fill("0");
  await page.locator('dialog [name="carbsG"]').fill("0");
  await page.locator('dialog [name="fatG"]').fill("0");
  await page.getByRole("button", { name: "Add to diary" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.getByText("kcal over").waitFor();
  check("over-target renders 51 kcal over", (await remaining(page)) === "51");
  await page.screenshot({
    path: `${SHOTS}/today-over-390.png`,
    fullPage: true,
  });

  // 11 — Diary: grouped by meal, same totals as Today; delete an entry.
  await page.goto(`${BASE}/diary`);
  check(
    "Diary shows the same remaining as Today",
    (await remaining(page)) === "51",
  );
  check(
    "Diary groups by meal category",
    (await page.getByRole("region", { name: "Dinner" }).count()) === 1,
  );
  await page.getByRole("button", { name: /Feast/ }).click();
  await page.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("button", { name: "Confirm remove" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="kcal-remaining"]')?.textContent ===
      "1,319",
  );
  check(
    "deleted entry removed from totals",
    (await remaining(page)) === "1,319",
  );
  await page.waitForFunction(() =>
    document.activeElement?.textContent?.includes("Log food"),
  );
  check("focus lands on Log food after deleting a row", true);

  // 12 — date navigation + refresh persistence + unit round-trip after catalog edits.
  await page.getByRole("link", { name: "Previous day" }).click();
  await page.waitForURL(new RegExp(`date=${yesterday}`));
  const nextDayHref = await page
    .getByRole("link", { name: "Next day" })
    .getAttribute("href");
  check(
    "Next day link explicitly encodes resolved date (safe across Bangkok midnight)",
    nextDayHref === `/diary?date=${today}`,
    String(nextDayHref),
  );
  check(
    "Previous day shows yesterday's entry",
    (await remaining(page)) === "1,990",
  );

  // Unit round-trip on yesterday's rice entry (snapshotted at 130 kcal/100 g, 150 g/serving
  // BEFORE the catalog was edited to 150 kcal/100 g, 200 g/serving): g -> serving -> g -> serving.
  await page.getByRole("button", { name: /Cooked white rice/ }).click();
  await page.locator('dialog select[name="unit"]').selectOption("serving");
  await page.locator('dialog [name="amount"]').fill("1");
  const servingPreview = await text(page, "dialog .sheet-totals");
  check(
    "historical entry retains snapshotted 150 g/serving (195 kcal) after catalog change",
    servingPreview.includes("195"),
    servingPreview,
  );
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="kcal-remaining"]')?.textContent ===
      "2,055",
  );
  await page.getByRole("button", { name: /Cooked white rice/ }).click();
  await page.locator('dialog select[name="unit"]').selectOption("g");
  await page.locator('dialog [name="amount"]').fill("200");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="kcal-remaining"]')?.textContent ===
      "1,990",
  );
  await page.getByRole("button", { name: /Cooked white rice/ }).click();
  await page.locator('dialog select[name="unit"]').selectOption("serving");
  await page.locator('dialog [name="amount"]').fill("1");
  const roundTripPreview = await text(page, "dialog .sheet-totals");
  check(
    "serving -> g -> serving round-trip preserves 195 kcal snapshot",
    roundTripPreview.includes("195"),
    roundTripPreview,
  );
  await page.keyboard.press("Escape");

  await page.reload();
  check("persists across refresh", (await remaining(page)) === "1,990");
  await page.getByRole("link", { name: "Foods" }).last().click();
  await page.waitForURL(new RegExp(`/foods\\?date=${yesterday}`));
  check("selected date is carried into Foods", true);

  // 13 — export.
  const csv = await page.request.get(
    `${BASE}/api/export?date=${yesterday}&format=csv`,
  );
  const csvBody = await csv.text();
  check(
    "CSV export returns owner's entry",
    csv.status() === 200 &&
      csvBody.includes("Cooked white rice") &&
      csvBody.includes(yesterday),
  );
  const json = await page.request.get(`${BASE}/api/export?all=1&format=json`);
  check("JSON export returns all entries", (await json.json()).length >= 3);

  // 13b — deleting a referenced food preserves historical entry, totals, and quantity editor.
  await page.getByRole("button", { name: /Cooked white rice/ }).click();
  await page.getByRole("button", { name: "Edit food" }).click();
  await page.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("button", { name: "Confirm remove" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page
    .getByRole("button", { name: /Cooked white rice/ })
    .waitFor({ state: "detached" });
  check(
    "referenced food deleted cleanly",
    (await page.getByRole("button", { name: /Cooked white rice/ }).count()) ===
      0,
  );
  await page.goto(`${BASE}/diary?date=${yesterday}`);
  check(
    "historical entry and totals survive live food deletion",
    (await remaining(page)) === "1,990",
  );
  await page.getByRole("button", { name: /Cooked white rice/ }).click();
  check(
    "deleted-food entry keeps the quantity editor",
    (await page.locator("dialog h2").textContent())?.trim() === "Edit entry",
  );
  await page.locator('dialog [name="amount"]').fill("100");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="kcal-remaining"]')?.textContent ===
      "2,120",
  );
  check(
    "deleted-food entry scales saved basis cleanly (2,250 - 130)",
    (await remaining(page)) === "2,120",
  );

  // 14 — Settings: validation rejects fractional steps before writing; calorie edit leaves macros alone.
  await page.goto(`${BASE}/settings`);
  await page.locator('[name="training.kcal"]').fill("2400");
  await page.locator('[name="baselineSteps"]').fill("4000.5");
  await page.getByRole("button", { name: "Save settings" }).click();
  await page.locator(".error:not(:empty)").waitFor();
  check(
    "fractional baselineSteps rejected and inputs stay visible",
    (await page.locator('[name="training.kcal"]').inputValue()) === "2400" &&
      (await page.locator('[name="baselineSteps"]').inputValue()) === "4000.5",
  );
  await page.reload();
  check(
    "rejected settings patch persisted nothing",
    (await page.locator('[name="training.kcal"]').inputValue()) === "2250" &&
      (await page.locator('[name="baselineSteps"]').inputValue()) === "4000",
  );

  const macroBefore = await page.locator('[name="rest.proteinG"]').inputValue();
  await page.locator('[name="rest.kcal"]').fill("1999");
  await page.getByRole("button", { name: "Save settings" }).click();
  await page.getByText("Settings saved").first().waitFor({ state: "attached" });
  await page.reload();
  check(
    "rest kcal saved",
    (await page.locator('[name="rest.kcal"]').inputValue()) === "1999",
  );
  check(
    "macro targets untouched by calorie edit",
    (await page.locator('[name="rest.proteinG"]').inputValue()) === macroBefore,
  );
  check(
    "training profile untouched",
    (await page.locator('[name="training.kcal"]').inputValue()) === "2250",
  );
  await page.goto(`${BASE}/`);
  check(
    "today's existing snapshot not rewritten by profile edit",
    (await remaining(page)) === "1,319",
  );
  await page.getByRole("button", { name: "Apply current targets" }).click();
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="kcal-remaining"]')?.textContent ===
      "1,269",
  );
  check(
    "Apply current targets updates selected rest day in one write (1,999)",
    (await remaining(page)) === "1,269",
  );
  check(
    "Apply current targets hides once snapshot matches current profile",
    (await page
      .getByRole("button", { name: "Apply current targets" })
      .count()) === 0,
  );

  // 15 — responsive + keyboard checks.
  for (const path of ["/", "/diary", "/foods", "/settings"]) {
    await page.goto(`${BASE}${path}`);
    await noHorizontalOverflow(page, `${path} 390px`);
  }
  await page.setViewportSize({ width: 390, height: 360 }); // phone with keyboard open
  await page.goto(`${BASE}/`);
  await page.getByRole("button", { name: "Log food" }).click();
  await page.getByRole("button", { name: "Enter food manually" }).click();
  const submit = page.getByRole("button", { name: "Add to diary" });
  await submit.scrollIntoViewIfNeeded();
  check(
    "entry fields and submit reachable in a 360px-tall viewport",
    await submit.isVisible(),
  );
  await page.keyboard.press("Escape");
  check(
    "Escape closes the sheet",
    (await page.locator("dialog[open]").count()) === 0,
  );

  await page.setViewportSize({ width: 1280, height: 800 });
  for (const path of ["/", "/diary", "/foods", "/settings"]) {
    await page.goto(`${BASE}${path}`);
    await noHorizontalOverflow(page, `${path} 1280px`);
  }
  await page.goto(`${BASE}/`);
  check(
    "desktop sidebar visible",
    await page.locator("aside.rail").isVisible(),
  );
  check(
    "mobile dock hidden on desktop",
    !(await page.locator("nav.dock").isVisible()),
  );
  await page.screenshot({ path: `${SHOTS}/today-1280.png`, fullPage: true });
  await page.goto(`${BASE}/foods`);
  await page.screenshot({ path: `${SHOTS}/foods-1280.png`, fullPage: true });

  // 16 — sign out.
  await page.goto(`${BASE}/settings`);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(/\/login/);
  await page.goto(`${BASE}/diary`);
  check(
    "after sign out, Diary redirects to /login",
    new URL(page.url()).pathname === "/login",
  );
  await context.close();

  console.log(`\nAll ${passed} browser checks passed for ${email}`);
} finally {
  await browser.close();
}
