import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { normalizeText } from "@/lib/nutrition/match";
import {
  type FoodReference,
  nutrientsSchema,
  quantitySchema,
  weightStateSchema,
} from "@/lib/nutrition/types";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Personal food library. Owners record where nutrient values come from
 * (package label, documented reference, or their own estimate); searching
 * matches Thai and English names and aliases.
 */

export type FoodRow = Database["public"]["Tables"]["foods"]["Row"];
export type FoodInsert = Database["public"]["Tables"]["foods"]["Insert"];

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string };

export const foodInputSchema = z.object({
  name: z.string().trim().min(1, "Enter a food name."),
  brand: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((value) => value || null),
  aliases: z
    .array(z.string().trim())
    .default([])
    .transform((values) => values.filter((value) => value.length > 0)),
  weightState: weightStateSchema.default("not-applicable"),
  preparation: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((value) => value || null),
  basis: quantitySchema,
  nutrients: nutrientsSchema,
  gramsPerServing: z.number().finite().positive().optional().nullable(),
  gramsPerPiece: z.number().finite().positive().optional().nullable(),
  source: z.string().trim().min(1, "Record where these values come from."),
});

export type FoodInput = z.input<typeof foodInputSchema>;

/** Validate unit relationships and servings in the shared TypeScript module. */
export function validateFoodInput(
  input: FoodInput,
):
  | { ok: true; data: z.output<typeof foodInputSchema> }
  | { ok: false; error: string } {
  const parsed = foodInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid food",
    };
  }
  return { ok: true, data: parsed.data };
}

function toRow(
  input: z.output<typeof foodInputSchema>,
): Omit<FoodInsert, "owner_id"> {
  return {
    name: input.name,
    brand: input.brand ?? null,
    aliases: input.aliases,
    weight_state: input.weightState,
    preparation: input.preparation ?? null,
    basis_amount: input.basis.amount,
    basis_unit: input.basis.unit,
    grams_per_serving: input.gramsPerServing ?? null,
    grams_per_piece: input.gramsPerPiece ?? null,
    kcal_per_basis: input.nutrients.kcal,
    protein_g_per_basis: input.nutrients.proteinG,
    carbs_g_per_basis: input.nutrients.carbsG,
    fat_g_per_basis: input.nutrients.fatG,
    source: input.source,
  };
}

/** Map a database row into the shared domain reference used by calculateNutrition. */
export function foodRowToReference(row: FoodRow): FoodReference {
  return {
    name: row.name,
    aliases: row.aliases ?? [],
    brand: row.brand ?? undefined,
    weightState: row.weight_state,
    preparation: row.preparation ?? undefined,
    basis: { amount: row.basis_amount, unit: row.basis_unit },
    nutrients: {
      kcal: row.kcal_per_basis,
      proteinG: row.protein_g_per_basis,
      carbsG: row.carbs_g_per_basis,
      fatG: row.fat_g_per_basis,
    },
    gramsPerServing: row.grams_per_serving ?? undefined,
    gramsPerPiece: row.grams_per_piece ?? undefined,
    source: row.source,
  };
}

type Client = SupabaseClient<Database>;

export async function listFoods(
  client: Client,
  userId: string,
): Promise<FoodRow[]> {
  const { data, error } = await client
    .from("foods")
    .select("*")
    .eq("owner_id", userId)
    .order("name", { ascending: true });
  if (error) throw new Error(`Failed to load foods: ${error.message}`);
  return data ?? [];
}

/**
 * Search by Thai or English name and alias. Personal libraries are small, so
 * filtering happens in TypeScript with the same normalization used for AI
 * matching (substring match, Thai preserved).
 */
export function searchFoods(foods: FoodRow[], query: string): FoodRow[] {
  const needle = normalizeText(query);
  if (!needle) return foods;
  return foods.filter((food) => {
    const haystacks = [
      food.name,
      food.brand ?? "",
      ...(food.aliases ?? []),
    ].map(normalizeText);
    return haystacks.some((value) => value.includes(needle));
  });
}

export async function getFood(
  client: Client,
  userId: string,
  id: string,
): Promise<FoodRow | null> {
  const { data, error } = await client
    .from("foods")
    .select("*")
    .eq("owner_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Failed to load food: ${error.message}`);
  return data;
}

export async function createFood(
  client: Client,
  userId: string,
  input: FoodInput,
): Promise<ActionResult<FoodRow>> {
  const validated = validateFoodInput(input);
  if (!validated.ok) return { ok: false, error: validated.error };
  const { data, error } = await client
    .from("foods")
    .insert({ owner_id: userId, ...toRow(validated.data) })
    .select()
    .single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, data };
}

export async function updateFood(
  client: Client,
  userId: string,
  id: string,
  input: FoodInput,
): Promise<ActionResult<FoodRow>> {
  const validated = validateFoodInput(input);
  if (!validated.ok) return { ok: false, error: validated.error };
  const { data, error } = await client
    .from("foods")
    .update(toRow(validated.data))
    .eq("owner_id", userId)
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "Food not found.", code: "not-found" };
  return { ok: true, data };
}

export async function deleteFood(
  client: Client,
  userId: string,
  id: string,
): Promise<ActionResult<null>> {
  // Entries keep their stored snapshots; only the reference link clears.
  const { data, error } = await client
    .from("foods")
    .delete()
    .eq("owner_id", userId)
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "Food not found.", code: "not-found" };
  return { ok: true, data: null };
}
