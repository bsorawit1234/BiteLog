import { describe, expect, test } from "vitest";
import {
  calculateNutrition,
  emptyNutrients,
  progressPercent,
  summarize,
} from "./calculate";
import { baamSoyProtein, cookedRice, eggs, rawPangasius } from "./fixtures";
import { balanceLabel, formatNumber } from "./format";
import type { FoodReference, Nutrients } from "./types";

describe("calculateNutrition", () => {
  test("scales the cooked-rice fixture from 100 g to 200 g", () => {
    // Cooked rice: 130 kcal, 2.5 g P, 28.5 g C, 0.5 g F per 100 g.
    expect(calculateNutrition(cookedRice, { amount: 200, unit: "g" })).toEqual({
      kcal: 260,
      proteinG: 5,
      carbsG: 57,
      fatG: 1,
    });
  });

  test("uses half the serving values for a 20 g portion of a 40 g serving food", () => {
    // BAAM soy protein basis: 150 kcal, 29 P, 4 C, 2 F per 40 g.
    expect(
      calculateNutrition(baamSoyProtein, { amount: 20, unit: "g" }),
    ).toEqual({
      kcal: 75,
      proteinG: 14.5,
      carbsG: 2,
      fatG: 1,
    });
  });

  test("supports piece quantities through the food's stored piece weight", () => {
    const result = calculateNutrition(eggs, { amount: 3, unit: "piece" });
    expect(result).not.toBeNull();
    expect(result?.kcal).toBeCloseTo(240, 10);
    expect(result?.proteinG).toBeCloseTo(21, 10);
    expect(result?.carbsG).toBeCloseTo(1, 10);
    expect(result?.fatG).toBeCloseTo(17, 10);
  });

  test("converts across units only with the food's stored weight conversions", () => {
    // Rice: 1 serving = 150 g → 130 * 1.5 = 195 kcal.
    const riceServing = calculateNutrition(cookedRice, {
      amount: 1,
      unit: "serving",
    });
    expect(riceServing).toEqual({
      kcal: 195,
      proteinG: 3.75,
      carbsG: 42.75,
      fatG: 0.75,
    });
    // Eggs: 150 g = 3 pieces (50 g each) → same totals as 3 piece.
    const eggsByGrams = calculateNutrition(eggs, { amount: 150, unit: "g" });
    expect(eggsByGrams?.kcal).toBeCloseTo(240, 10);
  });

  test("returns null for unsupported conversions instead of guessing weights", () => {
    // Raw pangasius stores no piece or serving weight.
    expect(
      calculateNutrition(rawPangasius, { amount: 1, unit: "piece" }),
    ).toBeNull();
    expect(
      calculateNutrition(rawPangasius, { amount: 1, unit: "serving" }),
    ).toBeNull();
  });

  test("returns null for zero, negative, NaN, and infinite amounts", () => {
    for (const amount of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(calculateNutrition(cookedRice, { amount, unit: "g" })).toBeNull();
    }
  });

  test("returns null for invalid foods", () => {
    const invalid = {
      ...cookedRice,
      nutrients: { ...cookedRice.nutrients, kcal: -10 },
    } as FoodReference;
    expect(calculateNutrition(invalid, { amount: 100, unit: "g" })).toBeNull();

    const noName = { ...cookedRice, name: "" } as FoodReference;
    expect(calculateNutrition(noName, { amount: 100, unit: "g" })).toBeNull();
  });

  test("returns null for unsupported units", () => {
    expect(
      calculateNutrition(cookedRice, {
        amount: 100,
        unit: "cup" as unknown as "g",
      }),
    ).toBeNull();
  });
});

describe("summarize", () => {
  const restDayTarget: Nutrients = {
    kcal: 2049,
    proteinG: 153,
    carbsG: 240,
    fatG: 53,
  };

  test("an empty diary consumes nothing and leaves the whole target", () => {
    const summary = summarize([], restDayTarget);
    expect(summary.consumed).toEqual(emptyNutrients());
    expect(summary.remaining).toEqual(restDayTarget);
  });

  test("keeps a signed remaining value when over target (2100 vs 2049 → -51 kcal)", () => {
    const summary = summarize(
      [{ kcal: 2100, proteinG: 100, carbsG: 200, fatG: 40 }],
      restDayTarget,
    );
    expect(summary.remaining.kcal).toBeCloseTo(-51, 10);
    // The UI renders the signed value as "51 kcal over".
    expect(balanceLabel(summary.remaining.kcal, "kcal")).toBe("51 kcal over");
  });

  test("sums fractional portions without losing precision", () => {
    const rice = calculateNutrition(cookedRice, { amount: 150, unit: "g" });
    const soy = calculateNutrition(baamSoyProtein, { amount: 20, unit: "g" });
    expect(rice).not.toBeNull();
    expect(soy).not.toBeNull();
    const summary = summarize(
      [rice as Nutrients, soy as Nutrients],
      restDayTarget,
    );
    expect(summary.consumed.kcal).toBeCloseTo(195 + 75, 10);
    expect(summary.consumed.proteinG).toBeCloseTo(3.75 + 14.5, 10);
    expect(summary.remaining.kcal).toBeCloseTo(2049 - 270, 10);
  });

  test("renders remaining amounts as text for the UI", () => {
    expect(balanceLabel(120.5, "kcal")).toBe("120.5 kcal left");
    expect(balanceLabel(0, "g")).toBe("0 g left");
    expect(formatNumber(2049)).toBe("2,049");
  });

  test("throws on invalid inputs instead of producing wrong totals", () => {
    expect(() =>
      summarize([{ kcal: -1, proteinG: 0, carbsG: 0, fatG: 0 }], restDayTarget),
    ).toThrow();
    expect(() =>
      summarize([], { ...restDayTarget, kcal: Number.NaN }),
    ).toThrow();
  });
});

describe("progressPercent", () => {
  test("clamps to the 0-100% range for rendering", () => {
    expect(progressPercent(0, 2049)).toBe(0);
    expect(progressPercent(1024.5, 2049)).toBe(50);
    expect(progressPercent(2100, 2049)).toBe(100);
    expect(progressPercent(500, 0)).toBe(0);
    expect(progressPercent(Number.NaN, 100)).toBe(0);
  });
});
