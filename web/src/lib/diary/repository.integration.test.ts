import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import {
  createFood,
  deleteFood,
  type FoodRow,
  listFoods,
  searchFoods,
  updateFood,
} from "@/lib/foods/repository";
import type { Database } from "@/lib/supabase/database.types";
import {
  getNutritionSettings,
  getTargetProfiles,
  patchSettings,
  updateNutritionSettings,
  updateTargetProfile,
} from "@/lib/targets/repository";
import { getLocalDate, shiftDate } from "./date";
import {
  addEntry,
  deleteEntry,
  editEntry,
  getDay,
  setDayType,
} from "./repository";

/**
 * Integration tests against the local Supabase stack (`npm run db:start`).
 * They exercise the repositories through real GoTrue-issued JWTs and real
 * RLS, exactly like the app does. The suite skips cleanly when
 * BITELOG_INTEGRATION_URL/APIKEY are unset or the stack is unreachable.
 */

const url = process.env.BITELOG_INTEGRATION_URL;
const apiKey = process.env.BITELOG_INTEGRATION_APIKEY;

type Session = {
  client: SupabaseClient<Database>;
  userId: string;
};

async function authFetch(
  path: string,
  body: Record<string, unknown>,
): Promise<{ access_token: string; user: { id: string } }> {
  const response = await fetch(`${url}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: apiKey as string },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok || !payload.access_token) {
    throw new Error(
      `auth request ${path} failed: ${response.status} ${JSON.stringify(payload).slice(0, 200)}`,
    );
  }
  return payload;
}

function sessionClient(accessToken: string): SupabaseClient<Database> {
  return createClient(url as string, apiKey as string, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function signUp(email: string): Promise<Session> {
  const session = await authFetch("/auth/v1/signup", {
    email,
    password: "test-password-123",
  });
  return {
    client: sessionClient(session.access_token),
    userId: session.user.id,
  };
}

async function signIn(email: string): Promise<Session> {
  const session = await authFetch("/auth/v1/token?grant_type=password", {
    email,
    password: "test-password-123",
  });
  return {
    client: sessionClient(session.access_token),
    userId: session.user.id,
  };
}

const runId = Date.now();
const aliceEmail = `alice.${runId}@bitelog.test`;
const bobEmail = `bob.${runId}@bitelog.test`;

const today = getLocalDate(new Date());
const yesterday = shiftDate(today, -1);
const otherDay = shiftDate(today, -5);

const riceBasis = {
  name: "Cooked white rice",
  aliases: ["ข้าวสุก", "ข้าว", "rice"],
  weightState: "cooked" as const,
  basis: { amount: 100, unit: "g" as const },
  nutrients: { kcal: 130, proteinG: 2.5, carbsG: 28.5, fatG: 0.5 },
  gramsPerServing: 150,
  source: "Test fixture (integration)",
};

describe.runIf(Boolean(url && apiKey))(
  "diary/foods/targets repositories (local Supabase integration)",
  () => {
    let reachable = false;
    let alice: Session;
    let bob: Session;
    let rice: FoodRow;

    beforeAll(async () => {
      try {
        const health = await fetch(`${url}/auth/v1/health`, {
          headers: { apikey: apiKey as string },
        });
        reachable = health.ok;
      } catch {
        reachable = false;
      }
      if (!reachable) {
        console.warn(
          "[integration] local Supabase stack not reachable — skipping. Start it with: npm run db:start",
        );
        return;
      }
      alice = await signUp(aliceEmail);
      bob = await signUp(bobEmail);
      const created = await createFood(alice.client, alice.userId, riceBasis);
      if (!created.ok)
        throw new Error(`rice fixture create failed: ${created.error}`);
      rice = created.data;
    }, 30_000);

    beforeEach((context) => {
      if (!reachable) context.skip();
    });

    test("defaults are provisioned once on first use", async () => {
      const profiles = await getTargetProfiles(alice.client, alice.userId);
      expect(profiles.training.kcal_target).toBe(2250);
      expect(profiles.training.protein_target_g).toBe(153);
      expect(profiles.training.carbs_target_g).toBe(287);
      expect(profiles.training.fat_target_g).toBe(53);
      expect(profiles.rest.kcal_target).toBe(2049);
      expect(profiles.rest.carbs_target_g).toBe(240);

      const settings = await getNutritionSettings(alice.client, alice.userId);
      expect(settings.estimated_bmr_kcal).toBe(1800);
      expect(settings.baseline_steps).toBe(4000);
    });

    test("entries require a selected day type first", async () => {
      const result = await addEntry(alice.client, alice.userId, {
        kind: "manual",
        date: today,
        mealCategory: "Lunch",
        manual: {
          name: "Test snack",
          basis: { amount: 1, unit: "serving" },
          nutrients: { kcal: 100, proteinG: 1, carbsG: 1, fatG: 1 },
          source: "Test",
        },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe("day-type-required");
    });

    test("setDayType snapshots the current profile; reselecting applies edits", async () => {
      const first = await setDayType(
        alice.client,
        alice.userId,
        today,
        "training",
      );
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.data.dayType).toBe("training");
      expect(first.data.targets?.kcal).toBe(2250);

      // Profile edits do not rewrite existing snapshots, and a calorie-only
      // update leaves all macro fields intact.
      const kcalOnly = await updateTargetProfile(
        alice.client,
        alice.userId,
        "training",
        {
          kcal: 2300,
        },
      );
      expect(kcalOnly.ok).toBe(true);
      const afterKcalOnly = await getTargetProfiles(alice.client, alice.userId);
      expect(afterKcalOnly.training.kcal_target).toBe(2300);
      expect(afterKcalOnly.training.protein_target_g).toBe(153);
      expect(afterKcalOnly.training.carbs_target_g).toBe(287);
      expect(afterKcalOnly.training.fat_target_g).toBe(53);
      const unchanged = await getDay(alice.client, alice.userId, today);
      expect(unchanged.targets?.kcal).toBe(2250);

      // Explicitly reselecting the day type applies the current profile.
      const reapplied = await setDayType(
        alice.client,
        alice.userId,
        today,
        "training",
      );
      expect(reapplied.ok).toBe(true);
      if (reapplied.ok) expect(reapplied.data.targets?.kcal).toBe(2300);

      // Restore the default for later assertions.
      await updateTargetProfile(alice.client, alice.userId, "training", {
        kcal: 2250,
      });
      await setDayType(alice.client, alice.userId, today, "training");

      // Switching to rest changes 2250 -> 2049 and preserves intake.
      await addEntry(alice.client, alice.userId, {
        kind: "food",
        date: today,
        mealCategory: "Lunch",
        foodId: rice.id,
        quantity: { amount: 200, unit: "g" },
      });
      const before = await getDay(alice.client, alice.userId, today);
      const rest = await setDayType(alice.client, alice.userId, today, "rest");
      expect(rest.ok).toBe(true);
      if (!rest.ok) return;
      expect(rest.data.targets?.kcal).toBe(2049);
      expect(rest.data.consumed.kcal).toBe(before.consumed.kcal);
      expect(rest.data.entries).toHaveLength(before.entries.length);
      // Back to training for the snapshot tests.
      await setDayType(alice.client, alice.userId, today, "training");
    });

    test("entry snapshots: catalog edits never change history (rice fixture)", async () => {
      // Save 200 g -> 260 kcal.
      const added = await addEntry(alice.client, alice.userId, {
        kind: "food",
        date: yesterday,
        mealCategory: "Lunch",
        foodId: rice.id,
        quantity: { amount: 200, unit: "g" },
      });
      // yesterday has no day type yet -> refused.
      expect(added.ok).toBe(false);

      await setDayType(alice.client, alice.userId, yesterday, "training");
      const second = await addEntry(alice.client, alice.userId, {
        kind: "food",
        date: yesterday,
        mealCategory: "Lunch",
        foodId: rice.id,
        quantity: { amount: 200, unit: "g" },
      });
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.data.kcal_total).toBe(260);
      expect(second.data.kcal_per_basis).toBe(130);
      expect(second.data.basis_amount).toBe(100);
      expect(second.data.basis_unit).toBe("g");
      expect(second.data.source).toBe(riceBasis.source);
      expect(second.data.food_id).toBe(rice.id);

      // Edit the catalog to 150 kcal per 100 g.
      const edited = await updateFood(alice.client, alice.userId, rice.id, {
        ...riceBasis,
        nutrients: { kcal: 150, proteinG: 2.5, carbsG: 28.5, fatG: 0.5 },
      });
      expect(edited.ok).toBe(true);

      // The existing entry still shows 260 kcal.
      const day = await getDay(alice.client, alice.userId, yesterday);
      const existing = day.entries.find((entry) => entry.id === second.data.id);
      expect(existing?.kcal_total).toBe(260);

      // A quantity-only edit to 100 g scales the STORED basis -> 130 kcal.
      const quantityEdit = await editEntry(
        alice.client,
        alice.userId,
        second.data.id,
        { kind: "quantity", quantity: { amount: 100, unit: "g" } },
      );
      expect(quantityEdit.ok).toBe(true);
      if (quantityEdit.ok) expect(quantityEdit.data.kcal_total).toBe(130);

      // A NEW 100 g entry uses the updated catalog -> 150 kcal.
      const fresh = await addEntry(alice.client, alice.userId, {
        kind: "food",
        date: yesterday,
        mealCategory: "Dinner",
        foodId: rice.id,
        quantity: { amount: 100, unit: "g" },
      });
      expect(fresh.ok).toBe(true);
      if (fresh.ok) expect(fresh.data.kcal_total).toBe(150);

      // Restore the catalog for later runs of this scenario.
      await updateFood(alice.client, alice.userId, rice.id, riceBasis);
    });

    test("manual entries store the explicit basis and source", async () => {
      await setDayType(alice.client, alice.userId, otherDay, "rest");
      const manual = await addEntry(alice.client, alice.userId, {
        kind: "manual",
        date: otherDay,
        mealCategory: "Dinner",
        manual: {
          name: "Street pad krapow",
          basis: { amount: 1, unit: "serving" },
          nutrients: { kcal: 550, proteinG: 25, carbsG: 60, fatG: 22 },
          source: "User estimate",
        },
      });
      expect(manual.ok).toBe(true);
      if (!manual.ok) return;
      expect(manual.data.food_id).toBeNull();
      expect(manual.data.kcal_total).toBe(550);
      expect(manual.data.source).toBe("User estimate");
      expect(manual.data.quantity_amount).toBe(1);
    });

    test("over-target days keep signed remaining values (-51 kcal)", async () => {
      // otherDay is a rest day (2049 kcal target).
      const filler = await addEntry(alice.client, alice.userId, {
        kind: "manual",
        date: otherDay,
        mealCategory: "Snack",
        manual: {
          name: "Measured filler",
          basis: { amount: 1, unit: "serving" },
          nutrients: { kcal: 1600, proteinG: 0, carbsG: 0, fatG: 0 },
          source: "Test",
        },
      });
      expect(filler.ok).toBe(true);
      const day = await getDay(alice.client, alice.userId, otherDay);
      // 550 + 1600 = 2150 consumed vs 2049 -> over by 101; assert sign only
      // plus the exact configured example via remaining arithmetic.
      expect(day.consumed.kcal).toBeCloseTo(2150, 6);
      expect(day.remaining?.kcal).toBeCloseTo(2049 - 2150, 6);
      expect(day.remaining?.kcal).toBeLessThan(0);

      // The configured 2100-vs-2049 example:
      const exactDay = shiftDate(today, -6);
      await setDayType(alice.client, alice.userId, exactDay, "rest");
      await addEntry(alice.client, alice.userId, {
        kind: "manual",
        date: exactDay,
        mealCategory: "Lunch",
        manual: {
          name: "Exactly 2100 kcal",
          basis: { amount: 1, unit: "serving" },
          nutrients: { kcal: 2100, proteinG: 100, carbsG: 200, fatG: 40 },
          source: "Test",
        },
      });
      const exact = await getDay(alice.client, alice.userId, exactDay);
      expect(exact.remaining?.kcal).toBeCloseTo(-51, 6);
    });

    test("writing to a selected past date lands on that date after midnight", async () => {
      // The repository uses the caller-provided date, never the server clock.
      const day = await getDay(alice.client, alice.userId, yesterday);
      expect(day.date).toBe(yesterday);
      expect(day.entries.length).toBeGreaterThan(0);
      const todayView = await getDay(alice.client, alice.userId, today);
      const yesterdayIds = new Set(day.entries.map((entry) => entry.id));
      for (const entry of todayView.entries) {
        expect(yesterdayIds.has(entry.id)).toBe(false);
      }
    });

    test("delete removes the entry and totals refresh", async () => {
      const day = await getDay(alice.client, alice.userId, otherDay);
      const target = day.entries[day.entries.length - 1];
      expect(target).toBeDefined();
      if (!target) return;
      const before = day.consumed.kcal;
      const removed = await deleteEntry(alice.client, alice.userId, target.id);
      expect(removed.ok).toBe(true);
      const after = await getDay(alice.client, alice.userId, otherDay);
      expect(
        after.entries.find((entry) => entry.id === target.id),
      ).toBeUndefined();
      expect(after.consumed.kcal).toBeCloseTo(before - target.kcal_total, 6);
      // Deleting twice is a safe, reported failure (retry consistency).
      const again = await deleteEntry(alice.client, alice.userId, target.id);
      expect(again.ok).toBe(false);
    });

    test("owner B cannot see or touch owner A's data", async () => {
      const aliceDay = await getDay(alice.client, alice.userId, yesterday);
      expect(aliceDay.entries.length).toBeGreaterThan(0);

      const bobDay = await getDay(bob.client, bob.userId, yesterday);
      expect(bobDay.entries).toHaveLength(0);
      expect(bobDay.dayType).toBeNull();

      const aliceEntry = aliceDay.entries[0];
      if (!aliceEntry) throw new Error("expected alice to have an entry");
      const bobEdit = await editEntry(bob.client, bob.userId, aliceEntry.id, {
        kind: "quantity",
        quantity: { amount: 1, unit: "g" },
      });
      expect(bobEdit.ok).toBe(false);

      const bobDelete = await deleteEntry(
        bob.client,
        bob.userId,
        aliceEntry.id,
      );
      expect(bobDelete.ok).toBe(false);

      // Cross-owner food references are rejected even with a valid food ID.
      await setDayType(bob.client, bob.userId, yesterday, "training");
      const bobAdd = await addEntry(bob.client, bob.userId, {
        kind: "food",
        date: yesterday,
        mealCategory: "Lunch",
        foodId: rice.id,
        quantity: { amount: 100, unit: "g" },
      });
      expect(bobAdd.ok).toBe(false);

      const bobFoods = await listFoods(bob.client, bob.userId);
      expect(bobFoods.find((food) => food.id === rice.id)).toBeUndefined();

      // Alice's entry survived untouched.
      const after = await getDay(alice.client, alice.userId, yesterday);
      const survivor = after.entries.find(
        (entry) => entry.id === aliceEntry.id,
      );
      expect(survivor?.kcal_total).toBe(aliceEntry.kcal_total);
    });

    test("signing in twice keeps one settings row and profiles with edits intact", async () => {
      const update = await updateNutritionSettings(alice.client, alice.userId, {
        estimatedBmrKcal: 1750,
      });
      expect(update.ok).toBe(true);

      const secondSession = await signIn(aliceEmail);
      expect(secondSession.userId).toBe(alice.userId);

      const settings = await getNutritionSettings(
        secondSession.client,
        secondSession.userId,
      );
      expect(settings.estimated_bmr_kcal).toBe(1750);

      const profiles = await getTargetProfiles(
        secondSession.client,
        secondSession.userId,
      );
      expect(Object.keys(profiles)).toHaveLength(2);
    });

    test("food search matches Thai and English names and aliases", async () => {
      const foods = await listFoods(alice.client, alice.userId);
      expect(searchFoods(foods, "ข้าว").map((food) => food.id)).toContain(
        rice.id,
      );
      expect(searchFoods(foods, "rice").map((food) => food.id)).toContain(
        rice.id,
      );
      expect(
        searchFoods(foods, "Cooked WHITE").map((food) => food.id),
      ).toContain(rice.id);
      expect(searchFoods(foods, "pizza")).toHaveLength(0);
      expect(searchFoods(foods, "")).toHaveLength(foods.length);
    });

    test("a calorie-only target update leaves every macro target intact", async () => {
      const before = (await getTargetProfiles(alice.client, alice.userId)).rest;
      const update = await updateTargetProfile(
        alice.client,
        alice.userId,
        "rest",
        { kcal: 1999 },
      );
      expect(update.ok).toBe(true);
      const after = (await getTargetProfiles(alice.client, alice.userId)).rest;
      expect(after.kcal_target).toBe(1999);
      expect(after.protein_target_g).toBe(before.protein_target_g);
      expect(after.carbs_target_g).toBe(before.carbs_target_g);
      expect(after.fat_target_g).toBe(before.fat_target_g);
      await updateTargetProfile(alice.client, alice.userId, "rest", {
        kcal: before.kcal_target,
      });
    });

    test("quantity edit keeps working in the unit the entry was logged in", async () => {
      const date = shiftDate(today, -9);
      await setDayType(alice.client, alice.userId, date, "rest");
      // 1 serving = 150 g of rice -> 195 kcal (basis is grams).
      const added = await addEntry(alice.client, alice.userId, {
        kind: "food",
        date,
        mealCategory: "Dinner",
        foodId: rice.id,
        quantity: { amount: 1, unit: "serving" },
      });
      expect(added.ok).toBe(true);
      if (!added.ok) return;
      expect(added.data.kcal_total).toBeCloseTo(195);

      const servings = await editEntry(
        alice.client,
        alice.userId,
        added.data.id,
        {
          kind: "quantity",
          quantity: { amount: 2, unit: "serving" },
        },
      );
      expect(servings.ok).toBe(true);
      if (servings.ok) expect(servings.data.kcal_total).toBeCloseTo(390);

      const grams = await editEntry(alice.client, alice.userId, added.data.id, {
        kind: "quantity",
        quantity: { amount: 100, unit: "g" },
      });
      expect(grams.ok).toBe(true);
      if (grams.ok) expect(grams.data.kcal_total).toBeCloseTo(130);

      const piece = await editEntry(alice.client, alice.userId, added.data.id, {
        kind: "quantity",
        quantity: { amount: 1, unit: "piece" },
      });
      expect(piece.ok).toBe(false);
    });

    test("unit conversion snapshots survive serving -> g -> serving round-trip and later catalog edits", async () => {
      const date = shiftDate(today, -10);
      await setDayType(alice.client, alice.userId, date, "training");
      // Log 1 serving (150 g) -> 195 kcal with grams_per_serving=150 snapshotted.
      const added = await addEntry(alice.client, alice.userId, {
        kind: "food",
        date,
        mealCategory: "Lunch",
        foodId: rice.id,
        quantity: { amount: 1, unit: "serving" },
      });
      expect(added.ok).toBe(true);
      if (!added.ok) return;
      expect(added.data.grams_per_serving).toBe(150);
      expect(added.data.entry_kind).toBe("food");
      expect(added.data.kcal_total).toBeCloseTo(195);

      // Mutate the live catalog to 200 g/serving and 150 kcal/100 g.
      const catalogEdit = await updateFood(
        alice.client,
        alice.userId,
        rice.id,
        {
          ...riceBasis,
          gramsPerServing: 200,
          nutrients: { kcal: 150, proteinG: 2.5, carbsG: 28.5, fatG: 0.5 },
        },
      );
      expect(catalogEdit.ok).toBe(true);

      // Round-trip: serving -> 100 g -> 2 serving. Stored snapshot (150 g/serving, 130 kcal/100 g) must hold.
      const inGrams = await editEntry(
        alice.client,
        alice.userId,
        added.data.id,
        {
          kind: "quantity",
          quantity: { amount: 100, unit: "g" },
        },
      );
      expect(inGrams.ok).toBe(true);
      if (!inGrams.ok) return;
      expect(inGrams.data.kcal_total).toBeCloseTo(130);
      expect(inGrams.data.grams_per_serving).toBe(150);

      const backToServing = await editEntry(
        alice.client,
        alice.userId,
        added.data.id,
        {
          kind: "quantity",
          quantity: { amount: 2, unit: "serving" },
        },
      );
      expect(backToServing.ok).toBe(true);
      if (!backToServing.ok) return;
      expect(backToServing.data.kcal_total).toBeCloseTo(390);
      expect(backToServing.data.grams_per_serving).toBe(150);

      await updateFood(alice.client, alice.userId, rice.id, riceBasis);
    });

    test("deleting a referenced food clears only food_id and preserves history and quantity edits", async () => {
      const date = shiftDate(today, -11);
      await setDayType(alice.client, alice.userId, date, "rest");

      const disposable = await createFood(alice.client, alice.userId, {
        name: "Disposable chicken breast",
        weightState: "cooked",
        basis: { amount: 100, unit: "g" },
        nutrients: { kcal: 165, proteinG: 31, carbsG: 0, fatG: 3.6 },
        gramsPerServing: 120,
        source: "Test fixture",
      });
      expect(disposable.ok).toBe(true);
      if (!disposable.ok) return;

      const logged = await addEntry(alice.client, alice.userId, {
        kind: "food",
        date,
        mealCategory: "Dinner",
        foodId: disposable.data.id,
        quantity: { amount: 1, unit: "serving" },
      });
      expect(logged.ok).toBe(true);
      if (!logged.ok) return;
      expect(logged.data.kcal_total).toBeCloseTo(198);

      const deleted = await deleteFood(
        alice.client,
        alice.userId,
        disposable.data.id,
      );
      expect(deleted.ok).toBe(true);

      // Historical row and totals survive with food_id = null and entry_kind = 'food'.
      const day = await getDay(alice.client, alice.userId, date);
      const preserved = day.entries.find((e) => e.id === logged.data.id);
      expect(preserved).toBeDefined();
      expect(preserved?.food_id).toBeNull();
      expect(preserved?.entry_kind).toBe("food");
      expect(preserved?.grams_per_serving).toBe(120);
      expect(preserved?.kcal_total).toBeCloseTo(198);
      expect(day.consumed.kcal).toBeCloseTo(198);

      // Quantity and unit editing still works against the saved snapshot after deletion.
      const rescaled = await editEntry(
        alice.client,
        alice.userId,
        logged.data.id,
        {
          kind: "quantity",
          quantity: { amount: 200, unit: "g" },
        },
      );
      expect(rescaled.ok).toBe(true);
      if (!rescaled.ok) return;
      expect(rescaled.data.kcal_total).toBeCloseTo(330);
      expect(rescaled.data.food_id).toBeNull();
      expect(rescaled.data.entry_kind).toBe("food");

      const backToServing = await editEntry(
        alice.client,
        alice.userId,
        logged.data.id,
        {
          kind: "quantity",
          quantity: { amount: 2, unit: "serving" },
        },
      );
      expect(backToServing.ok).toBe(true);
      if (backToServing.ok) {
        expect(backToServing.data.kcal_total).toBeCloseTo(396);
      }
    });

    test("atomic settings patch validates and rolls back rejected patches and preserves concurrent disjoint edits", async () => {
      const profilesBefore = await getTargetProfiles(
        alice.client,
        alice.userId,
      );
      const settingsBefore = await getNutritionSettings(
        alice.client,
        alice.userId,
      );

      // Client-side + repository validation rejects fractional baselineSteps before writing.
      const rejected = await patchSettings(alice.client, {
        training: { kcal: 2450 },
        rest: { kcal: 1950 },
        settings: { baselineSteps: 4000.5 },
      });
      expect(rejected.ok).toBe(false);

      // Direct RPC call with invalid field also rolls back training/rest atomically in Postgres.
      const rpcRejected = await alice.client.rpc("patch_user_settings", {
        p_training: { kcal: 2450 },
        p_rest: { kcal: 1950 },
        p_settings: { baselineSteps: 4000.5 },
      });
      expect(rpcRejected.error).not.toBeNull();

      const profilesAfterReject = await getTargetProfiles(
        alice.client,
        alice.userId,
      );
      const settingsAfterReject = await getNutritionSettings(
        alice.client,
        alice.userId,
      );
      expect(profilesAfterReject.training.kcal_target).toBe(
        profilesBefore.training.kcal_target,
      );
      expect(profilesAfterReject.rest.kcal_target).toBe(
        profilesBefore.rest.kcal_target,
      );
      expect(settingsAfterReject.baseline_steps).toBe(
        settingsBefore.baseline_steps,
      );

      // Stale / concurrent disjoint patches preserve each other's changes.
      const tabA = await patchSettings(alice.client, {
        rest: { kcal: 1980 },
      });
      expect(tabA.ok).toBe(true);

      const tabB = await patchSettings(alice.client, {
        training: { kcal: 2310 },
        rest: { proteinG: 162 },
        settings: { baselineSteps: 5200 },
      });
      expect(tabB.ok).toBe(true);
      if (!tabB.ok) return;
      expect(tabB.data.training.kcal_target).toBe(2310);
      expect(tabB.data.rest.kcal_target).toBe(1980);
      expect(tabB.data.rest.protein_target_g).toBe(162);
      expect(tabB.data.settings.baseline_steps).toBe(5200);
      expect(tabB.data.settings.estimated_bmr_kcal).toBe(
        settingsBefore.estimated_bmr_kcal,
      );

      // Bob's patch is scoped to Bob and never touches Alice.
      const bobPatch = await patchSettings(bob.client, {
        training: { kcal: 2600 },
      });
      expect(bobPatch.ok).toBe(true);
      const aliceStill = await getTargetProfiles(alice.client, alice.userId);
      expect(aliceStill.training.kcal_target).toBe(2310);

      // Restore Alice's values.
      await patchSettings(alice.client, {
        training: { kcal: profilesBefore.training.kcal_target },
        rest: {
          kcal: profilesBefore.rest.kcal_target,
          proteinG: profilesBefore.rest.protein_target_g,
        },
        settings: { baselineSteps: settingsBefore.baseline_steps },
      });
    });

    test("unset days have no diary_days row and incomplete target snapshots are rejected", async () => {
      const unsetDate = shiftDate(today, -12);
      const { data: unsetRow } = await alice.client
        .from("diary_days")
        .select("*")
        .eq("owner_id", alice.userId)
        .eq("day", unsetDate)
        .maybeSingle();
      expect(unsetRow).toBeNull();

      // Raw insert missing target snapshot columns must fail with NOT NULL (23502).
      const { error } = await alice.client.from("diary_days").insert({
        owner_id: alice.userId,
        day: unsetDate,
      } as unknown as Database["public"]["Tables"]["diary_days"]["Insert"]);
      expect(error).not.toBeNull();
      expect(error?.code).toBe("23502");
    });
  },
);
