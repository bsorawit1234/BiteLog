import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { DayTargets, DayType } from "@/lib/nutrition/types";
import type { Database, Json } from "@/lib/supabase/database.types";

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

export type SettingsBundlePatch = {
  training?: TargetProfilePatch;
  rest?: TargetProfilePatch;
  settings?: SettingsPatch;
};

export type SettingsBundle = {
  training: TargetProfileRow;
  rest: TargetProfileRow;
  settings: NutritionSettingsRow;
};

type Client = SupabaseClient<Database>;

const MAX_INT32 = 2_147_483_647;

const TARGET_FIELDS: ReadonlyArray<keyof TargetProfilePatch> = [
  "kcal",
  "proteinG",
  "carbsG",
  "fatG",
  "referenceTdeeKcal",
];

const SETTINGS_FIELDS: ReadonlyArray<keyof SettingsPatch> = [
  "estimatedBmrKcal",
  "baselineSteps",
];

function validateField(field: string, value: unknown): string | null {
  if (value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return `${field} must be ${field === "baselineSteps" ? "a non-negative integer" : "a non-negative number"}.`;
  }
  if (
    field === "baselineSteps" &&
    (!Number.isInteger(value) || value > MAX_INT32)
  ) {
    return "baselineSteps must be a non-negative integer.";
  }
  return null;
}

function requireFiniteNonNegative(
  patch: Record<string, unknown>,
  allowedFields: readonly string[],
): string | null {
  for (const [field, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (!allowedFields.includes(field)) {
      return `Unknown field: ${field}.`;
    }
    const invalid = validateField(field, value);
    if (invalid) return invalid;
  }
  return null;
}

function compactObject(
  patch: Record<string, unknown> | undefined,
): Record<string, number> {
  if (!patch) return {};
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) out[key] = value as number;
  }
  return out;
}

/** Validate all submitted profile and reference patches before any DB write. */
export function validateSettingsBundlePatch(input: SettingsBundlePatch):
  | {
      ok: true;
      data: {
        training: Record<string, number>;
        rest: Record<string, number>;
        settings: Record<string, number>;
      };
    }
  | { ok: false; error: string } {
  for (const section of ["training", "rest"] as const) {
    const patch = input[section];
    if (patch !== undefined) {
      if (typeof patch !== "object" || patch === null || Array.isArray(patch)) {
        return { ok: false, error: `Invalid ${section} target patch.` };
      }
      const invalid = requireFiniteNonNegative(
        patch as Record<string, unknown>,
        TARGET_FIELDS,
      );
      if (invalid) return { ok: false, error: invalid };
    }
  }

  if (input.settings !== undefined) {
    if (
      typeof input.settings !== "object" ||
      input.settings === null ||
      Array.isArray(input.settings)
    ) {
      return { ok: false, error: "Invalid reference settings patch." };
    }
    const invalid = requireFiniteNonNegative(
      input.settings as Record<string, unknown>,
      SETTINGS_FIELDS,
    );
    if (invalid) return { ok: false, error: invalid };
  }

  const training = compactObject(
    input.training as Record<string, unknown> | undefined,
  );
  const rest = compactObject(input.rest as Record<string, unknown> | undefined);
  const settings = compactObject(
    input.settings as Record<string, unknown> | undefined,
  );

  if (
    Object.keys(training).length === 0 &&
    Object.keys(rest).length === 0 &&
    Object.keys(settings).length === 0
  ) {
    return { ok: false, error: "Nothing to update." };
  }

  return { ok: true, data: { training, rest, settings } };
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

/**
 * Atomically apply changed fields across training targets, rest targets, and
 * reference settings in one database transaction scoped to auth.uid().
 */
export async function patchSettings(
  client: Client,
  input: SettingsBundlePatch,
): Promise<ActionResult<SettingsBundle>> {
  const validated = validateSettingsBundlePatch(input);
  if (!validated.ok) return { ok: false, error: validated.error };

  const { data, error } = await client.rpc("patch_user_settings", {
    p_training: validated.data.training as Json,
    p_rest: validated.data.rest as Json,
    p_settings: validated.data.settings as Json,
  });
  if (error) return { ok: false, error: error.message, code: error.code };
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "Unexpected response while saving settings." };
  }
  const bundle = data as unknown as SettingsBundle;
  return { ok: true, data: bundle };
}

export async function updateTargetProfile(
  client: Client,
  userId: string,
  dayType: DayType,
  patch: TargetProfilePatch,
): Promise<ActionResult<TargetProfileRow>> {
  const invalid = requireFiniteNonNegative(
    patch as Record<string, unknown>,
    TARGET_FIELDS,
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
    patch as Record<string, unknown>,
    SETTINGS_FIELDS,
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
