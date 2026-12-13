import { isValidDateKey, todayInBangkok } from "@/lib/diary/date";
import { getDay } from "@/lib/diary/repository";
import { listFoods } from "@/lib/foods/repository";
import { requireUser } from "@/lib/supabase/server";
import { DayEntries } from "./day-entries";
import { DayHeader } from "./day-header";
import { DayOverview } from "./day-overview";

/** Resolve `?date=` to a valid Bangkok diary date, defaulting to today. */
export function resolveDate(raw: string | string[] | undefined, today: string) {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && isValidDateKey(value) ? value : today;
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
  const [day, foods] = await Promise.all([
    getDay(supabase, userId, date),
    listFoods(supabase, userId),
  ]);

  return (
    <>
      <DayHeader
        title={path === "/" && date !== today ? "Daily log" : title}
        path={path}
        date={date}
        today={today}
        dayType={day.dayType}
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
