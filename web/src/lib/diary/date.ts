/**
 * Diary dates are `YYYY-MM-DD` strings in `Asia/Bangkok`. The selected date
 * travels through navigation and write operations, so a request made after
 * midnight still writes to the day the user was viewing.
 */

export const DEFAULT_TIME_ZONE = "Asia/Bangkok";

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Format an instant as the local calendar date in the given time zone. */
export function getLocalDate(
  now: Date,
  timeZone: string = DEFAULT_TIME_ZONE,
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value: Record<string, string> = {};
  for (const part of parts) value[part.type] = part.value;
  return `${value.year}-${value.month}-${value.day}`;
}

/**
 * Validate a date key strictly: correct shape AND a real calendar date
 * (`2026-02-30` is rejected; `2028-02-29` is valid).
 */
export function isValidDateKey(value: string): boolean {
  if (typeof value !== "string" || !DATE_KEY_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Validate or throw — for code paths where an invalid date is a bug. */
export function assertDateKey(value: string): string {
  if (!isValidDateKey(value)) {
    throw new Error(`Invalid diary date "${value}" (expected YYYY-MM-DD)`);
  }
  return value;
}

/** Add (or subtract) whole days to a date key without time-zone drift. */
export function shiftDate(date: string, days: number): string {
  assertDateKey(date);
  if (!Number.isInteger(days)) {
    throw new Error("shiftDate requires an integer number of days");
  }
  const [year, month, day] = date.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return shifted.toISOString().slice(0, 10);
}

/** "Today" in Bangkok for the given instant. */
export function todayInBangkok(now: Date = new Date()): string {
  return getLocalDate(now);
}

const longFormatter = new Intl.DateTimeFormat("en", {
  timeZone: "UTC",
  weekday: "long",
  month: "long",
  day: "numeric",
});

const shortFormatter = new Intl.DateTimeFormat("en", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

/** Display helpers: date keys are parsed at UTC noon to avoid off-by-ones. */
export function formatLongDate(date: string): string {
  assertDateKey(date);
  return longFormatter.format(new Date(`${date}T12:00:00Z`));
}

export function formatShortDate(date: string): string {
  assertDateKey(date);
  return shortFormatter.format(new Date(`${date}T12:00:00Z`));
}
