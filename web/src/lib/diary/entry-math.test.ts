import { describe, expect, test } from "vitest";
import { type EntrySnapshot, editableUnits, rescaleEntry } from "./entry-math";

const riceEntry: EntrySnapshot = {
  basis_amount: 100,
  basis_unit: "g",
  kcal_per_basis: 130,
  protein_g_per_basis: 2.5,
  carbs_g_per_basis: 28.5,
  fat_g_per_basis: 0.5,
  quantity_amount: 200,
  quantity_unit: "g",
  kcal_total: 260,
  protein_g_total: 5,
  carbs_g_total: 57,
  fat_g_total: 1,
};

describe("rescaleEntry", () => {
  test("quantity edit scales the stored basis: 200 g -> 100 g is 130 kcal", () => {
    expect(rescaleEntry(riceEntry, { amount: 100, unit: "g" })?.kcal).toBe(130);
  });

  test("uses the saved snapshot even if the catalog has since changed", () => {
    // The snapshot only carries 130 kcal/100 g; a later catalog edit to 150 is irrelevant.
    expect(rescaleEntry(riceEntry, { amount: 300, unit: "g" })?.kcal).toBe(390);
  });

  test("keeps the logged unit when it differs from the basis unit", () => {
    const serving: EntrySnapshot = {
      ...riceEntry,
      quantity_amount: 1,
      quantity_unit: "serving",
      kcal_total: 195,
      protein_g_total: 3.75,
      carbs_g_total: 42.75,
      fat_g_total: 0.75,
    };
    expect(rescaleEntry(serving, { amount: 2, unit: "serving" })?.kcal).toBe(
      390,
    );
    expect(rescaleEntry(serving, { amount: 100, unit: "g" })?.kcal).toBe(130);
    expect(editableUnits(serving)).toEqual(["serving", "g"]);
  });

  test("rejects unsupported conversions and invalid amounts", () => {
    expect(rescaleEntry(riceEntry, { amount: 1, unit: "piece" })).toBeNull();
    expect(rescaleEntry(riceEntry, { amount: 0, unit: "g" })).toBeNull();
    expect(
      rescaleEntry(riceEntry, { amount: Number.NaN, unit: "g" }),
    ).toBeNull();
  });
});
