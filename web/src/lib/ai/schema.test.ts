import { describe, expect, test } from "vitest";
import {
  extractedItemSchema,
  isValidProviderAmount,
  mealAnalysisSchema,
  parseMealAnalysis,
} from "./schema";

const validItem = {
  name: "Cooked white rice",
  brand: null,
  weightState: null,
  preparation: null,
  quantity: { amount: 200, unit: "g" },
  clarification: null,
};

describe("mealAnalysisSchema", () => {
  test("accepts a multi-item analysis result", () => {
    const parsed = parseMealAnalysis({
      items: [
        validItem,
        {
          ...validItem,
          name: "Eggs",
          quantity: { amount: 3, unit: "piece" },
          clarification: "Size unknown.",
        },
      ],
    });
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[1]?.clarification).toBe("Size unknown.");
  });

  test("accepts null quantities and null optional fields", () => {
    const parsed = mealAnalysisSchema.safeParse({
      items: [{ ...validItem, quantity: null }],
    });
    expect(parsed.success).toBe(true);
  });

  test("accepts free-form unit strings for later normalization", () => {
    const parsed = mealAnalysisSchema.safeParse({
      items: [{ ...validItem, quantity: { amount: 2, unit: "ช้อนโต๊ะ" } }],
    });
    expect(parsed.success).toBe(true);
  });

  test("rejects items without a name", () => {
    const { name: _name, ...withoutName } = validItem;
    expect(mealAnalysisSchema.safeParse({ items: [withoutName] }).success).toBe(
      false,
    );
  });

  test("rejects structurally invalid provider responses", () => {
    for (const invalid of [
      null,
      "meal",
      [],
      {},
      { items: "rice" },
      { items: [null] },
      { items: [{ ...validItem, quantity: { amount: 200 } }] },
    ]) {
      expect(mealAnalysisSchema.safeParse(invalid).success).toBe(false);
    }
    expect(() => parseMealAnalysis({ nope: true })).toThrow();
  });

  test("item schema requires all contract keys to be present", () => {
    expect(extractedItemSchema.safeParse({ name: "rice" }).success).toBe(false);
  });
});

describe("isValidProviderAmount", () => {
  test("accepts only positive finite numbers", () => {
    expect(isValidProviderAmount(200)).toBe(true);
    expect(isValidProviderAmount(0.5)).toBe(true);
    expect(isValidProviderAmount(0)).toBe(false);
    expect(isValidProviderAmount(-3)).toBe(false);
    expect(isValidProviderAmount(Number.NaN)).toBe(false);
    expect(isValidProviderAmount(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidProviderAmount("200")).toBe(false);
  });
});
