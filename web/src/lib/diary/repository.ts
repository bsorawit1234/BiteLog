import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { type FoodRow, foodRowToReference } from "@/lib/foods/repository";
import { calculateNutrition, summarize } from "@/lib/nutrition/calculate";
import {
  type DayTargets,
  dayTypeSchema,
  type MealCategory,
  mealCategorySchema,
  type Nutrients,
  nutrientsSchema,
  type Quantity,
  type QuantityUnit,
  quantitySchema,
  weightStateSchema,
} from "@/lib/nutrition/types";
import type { Database } from "@/lib/supabase/database.types";
import { assertDateKey } from "./date";

/**
 * Dated diary operations.
 *
 * Snapshot rules (from the plan): selecting or changing a day type applies the
 * *current* profile for that type to the day. Entries store their own nutrient
 * basis and source, so later catalog edits never change historical totals, and
 * a quantity-only edit rescales the stored basis. Replacing the reference or
 * supplying manual values explicitly replaces the stored basis.
 */

export type DayRow = Database["public"]["Tables"]["diary_days"]["Row"];
export type EntryRow = Database["public"]["Tables"]["diary_entries"]["Row"];
export type EntryInsert =
  Database["public"]["Tables"]["diary_entries"]["Insert"];

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string };

export type DayView = {
  date: string;
  dayType: "training" | "rest" | null;
  /** The target snapshot stored on the day, or null before a day type is set. */
  targets: DayTargets | null;
  targetSnapshotAt: string | null;
  entries: EntryRow[];
  consumed: Nutrients;
  /** Signed remaining values; null when no day type/target snapshot exists. */
  remaining: Nutrients | null;
};

type Client = SupabaseClient<Database>;

/* ------------------------------------------------------------------ input */

const manualBasisSchema = z.object({
  name: z.string().trim().min(1, "Enter a food name."),
  brand: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((value) => value || null),
  weightState: weightStateSchema.optional().nullable(),
  basis: quantitySchema,
  nutrients: nutrientsSchema,
  source: z.string().trim().min(1).default("Manual entry"),
});

export const addEntrySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("food"),
    date: z.string(),
    mealCategory: mealCategorySchema,
    foodId: z.string().uuid(),
    quantity: quantitySchema,
  }),
  z.object({
    kind: z.literal("manual"),
    date: z.string(),
    mealCategory: mealCategorySchema,
    manual: manualBasisSchema,
    /** Defaults to the manual basis quantity when omitted. */
    quantity: quantitySchema.optional(),
  }),
]);
export type AddEntryInput = z.input<typeof addEntrySchema>;

export const editEntrySchema = z.discriminatedUnion("kind", [
  /** Quantity-only edit: scales the stored basis. */
  z.object({
    kind: z.literal("quantity"),
    quantity: quantitySchema,
    mealCategory: mealCategorySchema.optional(),
  }),
  /** Replacing the reference explicitly replaces the stored basis. */
  z.object({
    kind: z.literal("food"),
    foodId: z.string().uuid(),
    quantity: quantitySchema,
    mealCategory: mealCategorySchema.optional(),
  }),
  /** Manually supplied values explicitly replace the stored basis. */
  z.object({
    kind: z.literal("manual"),
    manual: manualBasisSchema,
    quantity: quantitySchema.optional(),
    mealCategory: mealCategorySchema.optional(),
  }),
  z.object({
    kind: z.literal("meal"),
    mealCategory: mealCategorySchema,
  }),
]);
export type EditEntryInput = z.input<typeof editEntrySchema>;

/* ------------------------------------------------------------------ reads */

function entryNutrients(entry: EntryRow): Nutrients {
  return {
    kcal: entry.kcal_total,
    proteinG: entry.protein_g_total,
    carbsG: entry.carbs_g_total,
    fatG: entry.fat_g_total,
  };
}

function dayTargets(row: DayRow): DayTargets | null {
  if (
    row.day_type === null ||
    row.kcal_target === null ||
    row.protein_target_g === null ||
    row.carbs_target_g === null ||
    row.fat_target_g === null ||
    row.reference_tdee_kcal === null
  ) {
    return null;
  }
  return {
    kcal: row.kcal_target,
    proteinG: row.protein_target_g,
    carbsG: row.carbs_target_g,
    fatG: row.fat_target_g,
    referenceTdeeKcal: row.reference_tdee_kcal,
  };
}

/** Load one Bangkok-local day: its snapshot, entries, and current totals. */
export async function getDay(
  client: Client,
  userId: string,
  date: string,
): Promise<DayView> {
  assertDateKey(date);
  const [dayResult, entriesResult] = await Promise.all([
    client
      .from("diary_days")
      .select("*")
      .eq("owner_id", userId)
      .eq("day", date)
      .maybeSingle(),
    client
      .from("diary_entries")
      .select("*")
      .eq("owner_id", userId)
      .eq("day", date)
      .order("created_at", { ascending: true }),
  ]);
  if (dayResult.error) {
    throw new Error(`Failed to load day: ${dayResult.error.message}`);
  }
  if (entriesResult.error) {
    throw new Error(`Failed to load entries: ${entriesResult.error.message}`);
  }

  const entries = entriesResult.data ?? [];
  const targets = dayResult.data ? dayTargets(dayResult.data) : null;
  const consumed = summarize(
    entries.map(entryNutrients),
    targets ?? { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  ).consumed;
  const remaining = targets
    ? summarize(entries.map(entryNutrients), {
        kcal: targets.kcal,
        proteinG: targets.proteinG,
        carbsG: targets.carbsG,
        fatG: targets.fatG,
      }).remaining
    : null;

  return {
    date,
    dayType: dayResult.data?.day_type ?? null,
    targets,
    targetSnapshotAt: dayResult.data?.target_snapshot_at ?? null,
    entries,
    consumed,
    remaining,
  };
}

/* --------------------------------------------------------------- day type */

/**
 * Select (or reselect) a day type: snapshots the CURRENT profile for that
 * type onto the day. Existing entries and their totals are preserved. Prior
 * snapshots on other days are untouched — profile edits apply only when a day
 * type is (re)selected.
 */
export async function setDayType(
  client: Client,
  userId: string,
  date: string,
  dayType: unknown,
): Promise<ActionResult<DayView>> {
  assertDateKey(date);
  const parsedType = dayTypeSchema.safeParse(dayType);
  if (!parsedType.success) {
    return { ok: false, error: "Choose either a training or a rest day." };
  }

  const { data: profile, error: profileError } = await client
    .from("target_profiles")
    .select("*")
    .eq("owner_id", userId)
    .eq("day_type", parsedType.data)
    .maybeSingle();
  if (profileError) {
    return {
      ok: false,
      error: `Failed to load targets: ${profileError.message}`,
    };
  }
  if (!profile) {
    return {
      ok: false,
      error:
        "Target profile is missing. Sign in again to re-provision defaults.",
      code: "profile-missing",
    };
  }

  const { error } = await client.from("diary_days").upsert(
    {
      owner_id: userId,
      day: date,
      day_type: parsedType.data,
      kcal_target: profile.kcal_target,
      protein_target_g: profile.protein_target_g,
      carbs_target_g: profile.carbs_target_g,
      fat_target_g: profile.fat_target_g,
      reference_tdee_kcal: profile.reference_tdee_kcal,
      target_snapshot_at: new Date().toISOString(),
    },
    { onConflict: "owner_id,day" },
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: await getDay(client, userId, date) };
}

/* ---------------------------------------------------------------- entries */

async function ensureDayReady(
  client: Client,
  userId: string,
  date: string,
): Promise<ActionResult<DayRow>> {
  const { data, error } = await client
    .from("diary_days")
    .select("*")
    .eq("owner_id", userId)
    .eq("day", date)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data || data.day_type === null) {
    return {
      ok: false,
      error: "Choose a day type (training or rest) before logging food.",
      code: "day-type-required",
    };
  }
  return { ok: true, data };
}

function totalsFrom(
  basis: { amount: number; unit: QuantityUnit; nutrients: Nutrients },
  quantity: Quantity,
): Nutrients | null {
  return calculateNutrition(
    {
      name: "basis",
      aliases: [],
      weightState: "not-applicable",
      basis: { amount: basis.amount, unit: basis.unit },
      nutrients: basis.nutrients,
      source: "internal",
    },
    quantity,
  );
}

/** Add an entry from a saved food reference or an explicit manual basis. */
export async function addEntry(
  client: Client,
  userId: string,
  input: AddEntryInput,
): Promise<ActionResult<EntryRow>> {
  const parsed = addEntrySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid entry.",
    };
  }
  const entry = parsed.data;
  assertDateKey(entry.date);

  // The date comes from the UI's selected day, so logging "yesterday" after
  // midnight still writes to yesterday.
  const day = await ensureDayReady(client, userId, entry.date);
  if (!day.ok) return day;

  let insert: EntryInsert;
  if (entry.kind === "food") {
    const { data: foodRow, error } = await client
      .from("foods")
      .select("*")
      .eq("owner_id", userId)
      .eq("id", entry.foodId)
      .maybeSingle();
    if (error) return { ok: false, error: error.message };
    if (!foodRow) {
      return { ok: false, error: "Food not found.", code: "not-found" };
    }
    const build = buildFromFood(foodRow, entry.quantity, entry.mealCategory);
    if (!build.ok) return build;
    insert = { owner_id: userId, day: entry.date, ...build.data };
  } else {
    const quantity = entry.quantity ?? entry.manual.basis;
    const build = buildFromManual(entry.manual, quantity, entry.mealCategory);
    if (!build.ok) return build;
    insert = { owner_id: userId, day: entry.date, ...build.data };
  }

  const { data, error } = await client
    .from("diary_entries")
    .insert(insert)
    .select()
    .single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, data };
}

function buildFromFood(
  foodRow: FoodRow,
  quantity: Quantity,
  mealCategory: MealCategory,
): ActionResult<Omit<EntryInsert, "owner_id" | "day">> {
  const reference = foodRowToReference(foodRow);
  const totals = calculateNutrition(reference, quantity);
  if (!totals) {
    return {
      ok: false,
      error:
        "This quantity is not compatible with the food's stored unit conversions.",
      code: "incompatible-quantity",
    };
  }
  return {
    ok: true,
    data: {
      meal_category: mealCategory,
      food_id: foodRow.id,
      name: foodRow.name,
      brand: foodRow.brand,
      weight_state: foodRow.weight_state,
      basis_amount: foodRow.basis_amount,
      basis_unit: foodRow.basis_unit,
      kcal_per_basis: foodRow.kcal_per_basis,
      protein_g_per_basis: foodRow.protein_g_per_basis,
      carbs_g_per_basis: foodRow.carbs_g_per_basis,
      fat_g_per_basis: foodRow.fat_g_per_basis,
      source: foodRow.source,
      quantity_amount: quantity.amount,
      quantity_unit: quantity.unit,
      kcal_total: totals.kcal,
      protein_g_total: totals.proteinG,
      carbs_g_total: totals.carbsG,
      fat_g_total: totals.fatG,
    },
  };
}

function buildFromManual(
  manual: z.output<typeof manualBasisSchema>,
  quantity: Quantity,
  mealCategory: MealCategory,
): ActionResult<Omit<EntryInsert, "owner_id" | "day">> {
  const totals = totalsFrom(
    {
      amount: manual.basis.amount,
      unit: manual.basis.unit,
      nutrients: manual.nutrients,
    },
    quantity,
  );
  if (!totals) {
    return {
      ok: false,
      error: "Check the quantity and its unit against the nutrient basis.",
      code: "incompatible-quantity",
    };
  }
  return {
    ok: true,
    data: {
      meal_category: mealCategory,
      food_id: null,
      name: manual.name,
      brand: manual.brand,
      weight_state: manual.weightState ?? null,
      basis_amount: manual.basis.amount,
      basis_unit: manual.basis.unit,
      kcal_per_basis: manual.nutrients.kcal,
      protein_g_per_basis: manual.nutrients.proteinG,
      carbs_g_per_basis: manual.nutrients.carbsG,
      fat_g_per_basis: manual.nutrients.fatG,
      source: manual.source,
      quantity_amount: quantity.amount,
      quantity_unit: quantity.unit,
      kcal_total: totals.kcal,
      protein_g_total: totals.proteinG,
      carbs_g_total: totals.carbsG,
      fat_g_total: totals.fatG,
    },
  };
}

/**
 * Edit an entry. Quantity-only edits scale the STORED basis; switching the
 * food reference or supplying manual values explicitly replaces the basis.
 */
export async function editEntry(
  client: Client,
  userId: string,
  id: string,
  input: EditEntryInput,
): Promise<ActionResult<EntryRow>> {
  const parsed = editEntrySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid edit.",
    };
  }
  const edit = parsed.data;

  const { data: existing, error } = await client
    .from("diary_entries")
    .select("*")
    .eq("owner_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!existing) {
    return { ok: false, error: "Entry not found.", code: "not-found" };
  }

  type EntryUpdate = Database["public"]["Tables"]["diary_entries"]["Update"];
  const update: EntryUpdate = {};

  if (edit.kind === "meal") {
    update.meal_category = edit.mealCategory;
  } else if (edit.kind === "quantity") {
    // Scale the stored basis — never re-read the catalog.
    const totals = totalsFrom(
      {
        amount: existing.basis_amount,
        unit: existing.basis_unit,
        nutrients: {
          kcal: existing.kcal_per_basis,
          proteinG: existing.protein_g_per_basis,
          carbsG: existing.carbs_g_per_basis,
          fatG: existing.fat_g_per_basis,
        },
      },
      edit.quantity,
    );
    if (!totals) {
      return {
        ok: false,
        error: "This quantity is not compatible with the entry's stored units.",
        code: "incompatible-quantity",
      };
    }
    update.quantity_amount = edit.quantity.amount;
    update.quantity_unit = edit.quantity.unit;
    update.kcal_total = totals.kcal;
    update.protein_g_total = totals.proteinG;
    update.carbs_g_total = totals.carbsG;
    update.fat_g_total = totals.fatG;
    if (edit.mealCategory) update.meal_category = edit.mealCategory;
  } else if (edit.kind === "food") {
    const { data: foodRow, error: foodError } = await client
      .from("foods")
      .select("*")
      .eq("owner_id", userId)
      .eq("id", edit.foodId)
      .maybeSingle();
    if (foodError) return { ok: false, error: foodError.message };
    if (!foodRow) {
      return { ok: false, error: "Food not found.", code: "not-found" };
    }
    const build = buildFromFood(
      foodRow,
      edit.quantity,
      edit.mealCategory ?? existing.meal_category,
    );
    if (!build.ok) return build;
    Object.assign(update, build.data);
  } else {
    const quantity = edit.quantity ?? edit.manual.basis;
    const build = buildFromManual(
      edit.manual,
      quantity,
      edit.mealCategory ?? existing.meal_category,
    );
    if (!build.ok) return build;
    Object.assign(update, build.data);
    update.food_id = null; // the manual basis explicitly replaces any reference
  }

  const { data, error: updateError } = await client
    .from("diary_entries")
    .update(update)
    .eq("owner_id", userId)
    .eq("id", id)
    .select()
    .maybeSingle();
  if (updateError) return { ok: false, error: updateError.message };
  if (!data) {
    return { ok: false, error: "Entry not found.", code: "not-found" };
  }
  return { ok: true, data };
}

export async function deleteEntry(
  client: Client,
  userId: string,
  id: string,
): Promise<ActionResult<null>> {
  const { data, error } = await client
    .from("diary_entries")
    .delete()
    .eq("owner_id", userId)
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) {
    return { ok: false, error: "Entry not found.", code: "not-found" };
  }
  return { ok: true, data: null };
}
