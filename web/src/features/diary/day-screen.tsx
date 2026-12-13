import { isValidDateKey, todayInBangkok } from "@/lib/diary/date";
import { getDay } from "@/lib/diary/repository";
import { listFoods } from "@/lib/foods/repository";
import type { DayTargets } from "@/lib/nutrition/types";
import { requireUser } from "@/lib/supabase/server";
import { getTargetProfiles, profileToTargets } from "@/lib/targets/repository";
import { DayEntries } from "./day-entries";
import { DayHeader } from "./day-header";
import { DayOverview } from "./day-overview";

/** Resolve `?date=` to a valid Bangkok diary date, defaulting to today. */
export function resolveDate(raw: string | string[] | undefined, today: string) {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && isValidDateKey(value) ? value : today;
}

function targetsEqual(a: DayTargets, b: DayTargets): boolean {
  return (
    a.kcal === b.kcal &&
    a.proteinG === b.proteinG &&
    a.carbsG === b.carbsG &&
    a.fatG === b.fatG &&
    a.referenceTdeeKcal === b.referenceTdeeKcal
  );
}

/**
 * Shared server screen for Today and Diary: both render from the same saved
 * `getDay` data, so totals always agree after a mutation.
 */
export async function DayScreen({
  path,
  title,
  searchParams,
  grouped,
}: {
  path: "/" | "/diary";
  title: string;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  grouped: boolean;
}) {
  const { supabase, userId } = await requireUser();
  const today = todayInBangkok();
  const date = resolveDate((await searchParams).date, today);
  const [day, foods, profiles] = await Promise.all([
    getDay(supabase, userId, date),
    listFoods(supabase, userId),
    getTargetProfiles(supabase, userId),
  ]);

  const targetsOutdated =
    day.dayType !== null &&
    day.targets !== null &&
    !targetsEqual(day.targets, profileToTargets(profiles[day.dayType]));

  return (
    <>
      <DayHeader
        title={path === "/" && date !== today ? "Daily log" : title}
        path={path}
        date={date}
        today={today}
        dayType={day.dayType}
        targetsOutdated={targetsOutdated}
      />
      <DayOverview day={day} />
      <DayEntries
        date={date}
        entries={day.entries}
        foods={foods}
        dayReady={day.dayType !== null}
        grouped={grouped}
        showExport={path === "/diary"}
      />
    </>
  );
}
