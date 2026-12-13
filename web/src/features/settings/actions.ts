"use server";

import { refresh } from "next/cache";
import { getCurrentUser } from "@/lib/supabase/server";
import {
  type SettingsPatch,
  type TargetProfilePatch,
  updateNutritionSettings,
  updateTargetProfile,
} from "@/lib/targets/repository";

export type SettingsActionResult = {
  ok: boolean;
  error?: string;
  message?: string;
};

export type SettingsInput = {
  training: TargetProfilePatch;
  rest: TargetProfilePatch;
  settings: SettingsPatch;
};

/**
 * Saves both target profiles and the reference settings. Only submitted
 * fields are written, so calorie and macro targets stay independent. Existing
 * diary-day snapshots are untouched until a day type is (re)selected.
 */
export async function saveSettingsAction(
  input: SettingsInput,
): Promise<SettingsActionResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Your session expired. Please sign in again." };
  }
  for (const dayType of ["training", "rest"] as const) {
    const result = await updateTargetProfile(
      user.supabase,
      user.userId,
      dayType,
      input[dayType],
    );
    if (!result.ok) return { ok: false, error: result.error };
  }
  const result = await updateNutritionSettings(
    user.supabase,
    user.userId,
    input.settings,
  );
  if (!result.ok) return { ok: false, error: result.error };
  refresh();
  return { ok: true, message: "Settings saved" };
}
