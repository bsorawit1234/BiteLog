import { describe, expect, test } from "vitest";
import { type EntrySnapshot, editableUnits, rescaleEntry } from "./entry-math";

const riceEntry: EntrySnapshot = {
  basis_amount: 100,
  basis_unit: "g",
  grams_per_serving: 150,
  grams_per_piece: null,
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
    expect(rescaleEntry(riceEntry, { amount: 300, unit: "g" })?.kcal).toBe(390);
  });

  test("retains grams_per_serving across serving -> g -> serving round-trip", () => {
    const asServing: EntrySnapshot = {
      ...riceEntry,
      quantity_amount: 1,
      quantity_unit: "serving",
      kcal_total: 195,
      protein_g_total: 3.75,
      carbs_g_total: 42.75,
      fat_g_total: 0.75,
    };
    expect(editableUnits(asServing)).toEqual(["serving", "g"]);

    const inGrams = rescaleEntry(asServing, { amount: 100, unit: "g" });
    expect(inGrams?.kcal).toBeCloseTo(130);

    // After saving as 100 g, the snapshot still carries grams_per_serving=150.
    const savedAsGrams: EntrySnapshot = {
      ...asServing,
      quantity_amount: 100,
      quantity_unit: "g",
      kcal_total: inGrams?.kcal ?? 0,
      protein_g_total: inGrams?.proteinG ?? 0,
      carbs_g_total: inGrams?.carbsG ?? 0,
      fat_g_total: inGrams?.fatG ?? 0,
    };
    expect(editableUnits(savedAsGrams)).toEqual(["g", "serving"]);
    const backToServing = rescaleEntry(savedAsGrams, {
      amount: 2,
      unit: "serving",
    });
    expect(backToServing?.kcal).toBeCloseTo(390);
    expect(backToServing?.proteinG).toBeCloseTo(7.5);
  });

  test("supports piece <-> g <-> serving conversions when both weights are snapshotted", () => {
    const eggEntry: EntrySnapshot = {
      basis_amount: 1,
      basis_unit: "piece",
      grams_per_piece: 50,
      grams_per_serving: 100,
      kcal_per_basis: 80,
      protein_g_per_basis: 7,
      carbs_g_per_basis: 0.33,
      fat_g_per_basis: 5.67,
      quantity_amount: 2,
      quantity_unit: "piece",
      kcal_total: 160,
      protein_g_total: 14,
      carbs_g_total: 0.66,
      fat_g_total: 11.34,
    };
    expect(editableUnits(eggEntry)).toEqual(["piece", "g", "serving"]);
    expect(
      rescaleEntry(eggEntry, { amount: 150, unit: "g" })?.kcal,
    ).toBeCloseTo(240);
    expect(
      rescaleEntry(eggEntry, { amount: 1, unit: "serving" })?.kcal,
    ).toBeCloseTo(160);
  });

  test("keeps existing-unit fallback for legacy rows without stored conversion weights", () => {
    const legacyServing: EntrySnapshot = {
      ...riceEntry,
      grams_per_serving: null,
      grams_per_piece: null,
      quantity_amount: 1,
      quantity_unit: "serving",
      kcal_total: 195,
      protein_g_total: 3.75,
      carbs_g_total: 42.75,
      fat_g_total: 0.75,
    };
    expect(
      rescaleEntry(legacyServing, { amount: 2, unit: "serving" })?.kcal,
    ).toBe(390);
    // Switching to grams would discard the only known serving snapshot.
    expect(rescaleEntry(legacyServing, { amount: 100, unit: "g" })).toBeNull();
    expect(editableUnits(legacyServing)).toEqual(["serving"]);
  });

  test("rejects unsupported conversions and invalid amounts", () => {
    expect(rescaleEntry(riceEntry, { amount: 1, unit: "piece" })).toBeNull();
    expect(rescaleEntry(riceEntry, { amount: 0, unit: "g" })).toBeNull();
    expect(
      rescaleEntry(riceEntry, { amount: Number.NaN, unit: "g" }),
    ).toBeNull();
  });
});
