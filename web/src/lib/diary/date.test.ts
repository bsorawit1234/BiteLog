import { describe, expect, test } from "vitest";
import {
  DEFAULT_TIME_ZONE,
  formatLongDate,
  formatShortDate,
  getLocalDate,
  isValidDateKey,
  shiftDate,
} from "./date";

describe("getLocalDate — Bangkok day boundaries", () => {
  test("2026-12-12T17:05:00Z is already 2026-12-13 in Bangkok (UTC+7)", () => {
    expect(getLocalDate(new Date("2026-12-12T17:05:00Z"))).toBe("2026-12-13");
  });

  test("one minute earlier it is still 2026-12-12 in Bangkok", () => {
    expect(getLocalDate(new Date("2026-12-12T16:59:00Z"))).toBe("2026-12-12");
  });

  test("the exact boundary instant starts the new Bangkok day", () => {
    expect(getLocalDate(new Date("2026-12-12T17:00:00Z"))).toBe("2026-12-13");
  });

  test("honors an explicit time zone and defaults to Asia/Bangkok", () => {
    expect(DEFAULT_TIME_ZONE).toBe("Asia/Bangkok");
    const instant = new Date("2026-12-12T17:05:00Z");
    expect(getLocalDate(instant, "UTC")).toBe("2026-12-12");
    expect(getLocalDate(instant, "Asia/Bangkok")).toBe("2026-12-13");
  });
});

describe("isValidDateKey", () => {
  test("accepts real calendar dates", () => {
    expect(isValidDateKey("2026-12-13")).toBe(true);
    expect(isValidDateKey("2028-02-29")).toBe(true); // leap year
  });

  test("rejects impossible and malformed dates", () => {
    expect(isValidDateKey("2026-02-30")).toBe(false);
    expect(isValidDateKey("2026-13-01")).toBe(false);
    expect(isValidDateKey("2026-00-10")).toBe(false);
    expect(isValidDateKey("2026-12-32")).toBe(false);
    expect(isValidDateKey("2026-2-3")).toBe(false);
    expect(isValidDateKey("2026/12/13")).toBe(false);
    expect(isValidDateKey("")).toBe(false);
    expect(isValidDateKey("not-a-date")).toBe(false);
  });

  test("non-leap years reject February 29", () => {
    expect(isValidDateKey("2027-02-29")).toBe(false);
  });
});

describe("shiftDate", () => {
  test("steps within a month", () => {
    expect(shiftDate("2026-12-13", 1)).toBe("2026-12-14");
    expect(shiftDate("2026-12-13", -1)).toBe("2026-12-12");
  });

  test("crosses month and year boundaries", () => {
    expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDate("2027-01-01", -1)).toBe("2026-12-31");
    expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDate("2028-03-01", -1)).toBe("2028-02-29");
  });

  test("rejects invalid inputs", () => {
    expect(() => shiftDate("2026-02-30", 1)).toThrow();
    expect(() => shiftDate("2026-12-13", 0.5)).toThrow();
  });
});

describe("display formatting", () => {
  test("formats long and short labels without off-by-one drift", () => {
    expect(formatLongDate("2026-12-13")).toBe("Sunday, December 13");
    expect(formatShortDate("2026-12-13")).toBe("Dec 13");
    expect(formatShortDate("2026-01-01")).toBe("Jan 1");
  });
});
