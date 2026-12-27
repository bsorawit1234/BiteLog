import { describe, expect, test } from "vitest";
import { entriesToCsv, entriesToJson } from "./export";
import type { EntryRow } from "./repository";

const row = {
  day: "2026-12-13",
  meal_category: "Lunch",
  name: 'Rice, "jasmine"',
  brand: null,
  quantity_amount: 200,
  quantity_unit: "g",
  kcal_total: 260,
  protein_g_total: 5,
  carbs_g_total: 57,
  fat_g_total: 1,
  basis_amount: 100,
  basis_unit: "g",
  kcal_per_basis: 130,
  protein_g_per_basis: 2.5,
  carbs_g_per_basis: 28.5,
  fat_g_per_basis: 0.5,
  source: "=cmd|' /C calc'!A0",
} as unknown as EntryRow;

describe("diary export", () => {
  test("CSV quotes fields and neutralises spreadsheet formulas", () => {
    const [header, line] = entriesToCsv([row]).trim().split("\n");
    expect(header).toBe(
      "date,meal,name,brand,quantity,unit,kcal,protein_g,carbs_g,fat_g,basis_amount,basis_unit,source",
    );
    expect(line).toContain('"Rice, ""jasmine"""');
    expect(line).toContain("'=cmd");
  });

  test("JSON keeps full precision and the saved basis", () => {
    const [item] = JSON.parse(entriesToJson([row]));
    expect(item.totals.kcal).toBe(260);
    expect(item.basis).toMatchObject({ amount: 100, kcal: 130 });
  });

  test("empty diary exports only the CSV header", () => {
    expect(entriesToCsv([]).trim().split("\n")).toHaveLength(1);
    expect(JSON.parse(entriesToJson([]))).toEqual([]);
  });
});
