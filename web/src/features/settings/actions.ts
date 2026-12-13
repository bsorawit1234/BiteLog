"use server";

import { refresh } from "next/cache";
import { getCurrentUser } from "@/lib/supabase/server";
import {
  patchSettings,
  profileToTargets,
  type SettingsBundlePatch,
} from "@/lib/targets/repository";

export type SettingsSnapshot = {
  training: {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    referenceTdeeKcal: number;
  };
  rest: {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    referenceTdeeKcal: number;
  };
  estimatedBmrKcal: number;
  baselineSteps: number;
};

export type SettingsActionResult = {
  ok: boolean;
  error?: string;
  message?: string;
  data?: SettingsSnapshot;
};

export type SettingsInput = SettingsBundlePatch;

/**
 * Atomically patches only the submitted target/reference fields for the
 * current user in a single database transaction. Existing diary-day snapshots
 * are untouched until a day type is applied or reapplied.
 */
export async function saveSettingsAction(
  input: SettingsInput,
): Promise<SettingsActionResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Your session expired. Please sign in again." };
  }
  const result = await patchSettings(user.supabase, input);
  if (!result.ok) return { ok: false, error: result.error };
  refresh();
  return {
    ok: true,
    message: "Settings saved",
    data: {
      training: profileToTargets(result.data.training),
      rest: profileToTargets(result.data.rest),
      estimatedBmrKcal: result.data.settings.estimated_bmr_kcal,
      baselineSteps: result.data.settings.baseline_steps,
    },
  };
}
