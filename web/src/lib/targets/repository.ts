import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { DayTargets, DayType } from "@/lib/nutrition/types";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Editable target profiles per day type and reference values. Calorie and
 * macro targets are independently editable: updates only touch the fields the
 * owner submits, so setting a calorie target leaves macro fields intact.
 */

export type TargetProfileRow =
  Database["public"]["Tables"]["target_profiles"]["Row"];
export type NutritionSettingsRow =
  Database["public"]["Tables"]["nutrition_settings"]["Row"];

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string };

export type TargetProfilePatch = Partial<{
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  referenceTdeeKcal: number;
}>;

export type SettingsPatch = Partial<{
  estimatedBmrKcal: number;
  baselineSteps: number;
}>;

type Client = SupabaseClient<Database>;

function requireFiniteNonNegative(
  patch: Record<string, number | undefined>,
): string | null {
  for (const [field, value] of Object.entries(patch)) {
    if (
      value !== undefined &&
      (!Number.isFinite(value) ||
        value < 0 ||
        (field === "baselineSteps" && !Number.isInteger(value)))
    ) {
      return `${field} must be ${field === "baselineSteps" ? "a non-negative integer" : "a non-negative number"}.`;
    }
  }
  return null;
}

export async function getTargetProfiles(
  client: Client,
  userId: string,
): Promise<Record<DayType, TargetProfileRow>> {
  const { data, error } = await client
    .from("target_profiles")
    .select("*")
    .eq("owner_id", userId);
  if (error)
    throw new Error(`Failed to load target profiles: ${error.message}`);
  const profiles = data ?? [];
  const training = profiles.find((row) => row.day_type === "training");
  const rest = profiles.find((row) => row.day_type === "rest");
  if (!training || !rest) {
    throw new Error(
      "Target profiles are missing for this account. Sign in again to re-provision defaults.",
    );
  }
  return { training, rest };
}

export function profileToTargets(row: TargetProfileRow): DayTargets {
  return {
    kcal: row.kcal_target,
    proteinG: row.protein_target_g,
    carbsG: row.carbs_target_g,
    fatG: row.fat_target_g,
    referenceTdeeKcal: row.reference_tdee_kcal,
  };
}

export async function updateTargetProfile(
  client: Client,
  userId: string,
  dayType: DayType,
  patch: TargetProfilePatch,
): Promise<ActionResult<TargetProfileRow>> {
  const invalid = requireFiniteNonNegative(
    patch as Record<string, number | undefined>,
  );
  if (invalid) return { ok: false, error: invalid };

  const update: Database["public"]["Tables"]["target_profiles"]["Update"] = {};
  if (patch.kcal !== undefined) update.kcal_target = patch.kcal;
  if (patch.proteinG !== undefined) update.protein_target_g = patch.proteinG;
  if (patch.carbsG !== undefined) update.carbs_target_g = patch.carbsG;
  if (patch.fatG !== undefined) update.fat_target_g = patch.fatG;
  if (patch.referenceTdeeKcal !== undefined)
    update.reference_tdee_kcal = patch.referenceTdeeKcal;

  if (Object.keys(update).length === 0) {
    return { ok: false, error: "Nothing to update." };
  }

  const { data, error } = await client
    .from("target_profiles")
    .update(update)
    .eq("owner_id", userId)
    .eq("day_type", dayType)
    .select()
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data)
    return { ok: false, error: "Profile not found.", code: "not-found" };
  return { ok: true, data };
}

export async function getNutritionSettings(
  client: Client,
  userId: string,
): Promise<NutritionSettingsRow> {
  const { data, error } = await client
    .from("nutrition_settings")
    .select("*")
    .eq("owner_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load settings: ${error.message}`);
  if (!data) {
    throw new Error(
      "Settings are missing for this account. Sign in again to re-provision defaults.",
    );
  }
  return data;
}

export async function updateNutritionSettings(
  client: Client,
  userId: string,
  patch: SettingsPatch,
): Promise<ActionResult<NutritionSettingsRow>> {
  const invalid = requireFiniteNonNegative(
    patch as Record<string, number | undefined>,
  );
  if (invalid) return { ok: false, error: invalid };

  const update: Database["public"]["Tables"]["nutrition_settings"]["Update"] =
    {};
  if (patch.estimatedBmrKcal !== undefined)
    update.estimated_bmr_kcal = patch.estimatedBmrKcal;
  if (patch.baselineSteps !== undefined)
    update.baseline_steps = patch.baselineSteps;

  if (Object.keys(update).length === 0) {
    return { ok: false, error: "Nothing to update." };
  }

  const { data, error } = await client
    .from("nutrition_settings")
    .update(update)
    .eq("owner_id", userId)
    .select()
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data)
    return { ok: false, error: "Settings not found.", code: "not-found" };
  return { ok: true, data };
}
