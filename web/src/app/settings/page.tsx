import type { Metadata } from "next";
import { signOut } from "@/features/auth/actions";
import { SettingsForm } from "@/features/settings/settings-form";
import { requireUser } from "@/lib/supabase/server";
import {
  getNutritionSettings,
  getTargetProfiles,
  profileToTargets,
} from "@/lib/targets/repository";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { supabase, userId } = await requireUser();
  const [profiles, settings] = await Promise.all([
    getTargetProfiles(supabase, userId),
    getNutritionSettings(supabase, userId),
  ]);
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Settings</h1>
        </div>
      </header>
      <SettingsForm
        initial={{
          training: profileToTargets(profiles.training),
          rest: profileToTargets(profiles.rest),
          estimatedBmrKcal: settings.estimated_bmr_kcal,
          baselineSteps: settings.baseline_steps,
        }}
      />
      <section className="panel" style={{ marginTop: 16 }}>
        <h2>Account</h2>
        <p className="note">
          Export all entries:{" "}
          <a href="/api/export?all=1&format=csv" download>
            CSV
          </a>{" "}
          ·{" "}
          <a href="/api/export?all=1&format=json" download>
            JSON
          </a>
        </p>
        <form action={signOut} style={{ marginTop: 12 }}>
          <button type="submit" className="btn quiet">
            Sign out
          </button>
        </form>
      </section>
    </>
  );
}
