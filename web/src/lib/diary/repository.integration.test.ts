import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import {
  createFood,
  type FoodRow,
  listFoods,
  searchFoods,
  updateFood,
} from "@/lib/foods/repository";
import type { Database } from "@/lib/supabase/database.types";
import {
  getNutritionSettings,
  getTargetProfiles,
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
  },
);
