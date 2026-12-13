import { describe, expect, test } from "vitest";
import type { ExtractedItem } from "@/lib/ai/schema";
import {
  baamSoyProtein,
  cookedPangasius,
  cookedRice,
  eggs,
  FIXTURE_FOODS,
  rawPangasius,
} from "./fixtures";
import {
  matchFood,
  normalizeQuantity,
  normalizeText,
  normalizeUnit,
  normalizeWeightState,
} from "./match";

function item(
  partial: Partial<ExtractedItem> & { name: string },
): ExtractedItem {
  return {
    brand: null,
    weightState: null,
    preparation: null,
    quantity: null,
    clarification: null,
    ...partial,
  };
}

describe("normalizeText", () => {
  test("preserves Thai characters and normalizes case/whitespace", () => {
    expect(normalizeText("  Cooked   White Rice ")).toBe("cooked white rice");
    expect(normalizeText("ข้าวสุก")).toBe("ข้าวสุก");
  });
});

describe("normalizeUnit / normalizeQuantity", () => {
  test("maps Thai and English synonyms to canonical units", () => {
    expect(normalizeUnit("กรัม")).toBe("g");
    expect(normalizeUnit("Grams")).toBe("g");
    expect(normalizeUnit("ฟอง")).toBe("piece");
    expect(normalizeUnit("pieces")).toBe("piece");
    expect(normalizeUnit("ที่")).toBe("serving");
  });

  test("rejects unsupported units instead of guessing", () => {
    expect(normalizeUnit("ช้อนโต๊ะ")).toBeNull();
    expect(normalizeUnit("cup")).toBeNull();
    expect(normalizeUnit("ml")).toBeNull();
    expect(normalizeUnit("")).toBeNull();
  });

  test("converts kilograms to grams and rejects invalid amounts", () => {
    expect(normalizeQuantity({ amount: 0.2, unit: "kg" })).toEqual({
      quantity: { amount: 200, unit: "g" },
      unsupportedUnit: null,
    });
    expect(normalizeQuantity({ amount: 0, unit: "g" }).quantity).toBeNull();
    expect(
      normalizeQuantity({ amount: Number.NaN, unit: "g" }).quantity,
    ).toBeNull();
    expect(normalizeQuantity({ amount: 2, unit: "cup" })).toEqual({
      quantity: null,
      unsupportedUnit: "cup",
    });
    expect(normalizeQuantity(null)).toEqual({
      quantity: null,
      unsupportedUnit: null,
    });
  });

  test("normalizes weight states from Thai and English", () => {
    expect(normalizeWeightState("RAW")).toBe("raw");
    expect(normalizeWeightState("ดิบ")).toBe("raw");
    expect(normalizeWeightState("cooked")).toBe("cooked");
    expect(normalizeWeightState("grilled")).toBeNull();
    expect(normalizeWeightState(null)).toBeNull();
  });
});

describe("matchFood", () => {
  test("matching Thai and English aliases resolves to the same reference", () => {
    const thai = matchFood(
      item({ name: "ข้าวสุก", quantity: { amount: 200, unit: "กรัม" } }),
      FIXTURE_FOODS,
    );
    const english = matchFood(
      item({
        name: "cooked white rice",
        quantity: { amount: 200, unit: "grams" },
      }),
      FIXTURE_FOODS,
    );
    expect(thai.status).toBe("matched");
    expect(english.status).toBe("matched");
    expect(thai.food).toBe(cookedRice);
    expect(english.food).toBe(cookedRice);
    expect(thai.nutrients?.kcal).toBe(260);
    expect(english.nutrients?.kcal).toBe(260);

    const thaiEggs = matchFood(
      item({ name: "ไข่", quantity: { amount: 3, unit: "ฟอง" } }),
      FIXTURE_FOODS,
    );
    expect(thaiEggs.food).toBe(eggs);
    expect(thaiEggs.quantity).toEqual({ amount: 3, unit: "piece" });
    expect(thaiEggs.status).toBe("matched");
  });

  test("a named brand never silently resolves to another brand", () => {
    const rightBrand = matchFood(
      item({
        name: "soy protein",
        brand: "baam",
        quantity: { amount: 40, unit: "g" },
      }),
      FIXTURE_FOODS,
    );
    expect(rightBrand.food).toBe(baamSoyProtein);
    expect(rightBrand.status).toBe("matched");

    const wrongBrand = matchFood(
      item({
        name: "soy protein",
        brand: "OtherBrand",
        quantity: { amount: 40, unit: "g" },
      }),
      FIXTURE_FOODS,
    );
    expect(wrongBrand.status).toBe("needs-review");
    expect(wrongBrand.food).toBeNull();
    expect(wrongBrand.reasons).toContain("brand-mismatch");
  });

  test("raw and cooked matches with unspecified weight state need review", () => {
    const ambiguous = matchFood(
      item({ name: "ปลา", quantity: { amount: 100, unit: "g" } }),
      FIXTURE_FOODS,
    );
    expect(ambiguous.status).toBe("needs-review");
    expect(ambiguous.food).toBeNull();
    expect(ambiguous.reasons).toContain("ambiguous-weight-state");

    const raw = matchFood(
      item({
        name: "ปลา",
        weightState: "raw",
        quantity: { amount: 100, unit: "g" },
      }),
      FIXTURE_FOODS,
    );
    expect(raw.status).toBe("matched");
    expect(raw.food).toBe(rawPangasius);

    const cooked = matchFood(
      item({
        name: "pangasius",
        weightState: "cooked",
        quantity: { amount: 100, unit: "g" },
      }),
      FIXTURE_FOODS,
    );
    expect(cooked.status).toBe("matched");
    expect(cooked.food).toBe(cookedPangasius);
  });

  test("a weight state that matches no reference needs review instead of substituting", () => {
    const result = matchFood(
      item({
        name: "eggs",
        weightState: "raw",
        quantity: { amount: 2, unit: "piece" },
      }),
      FIXTURE_FOODS,
    );
    expect(result.status).toBe("needs-review");
    expect(result.food).toBeNull();
    expect(result.reasons).toContain("weight-state-mismatch");
  });

  test("unsupported units keep the food but drop the nutrients", () => {
    const result = matchFood(
      item({ name: "ข้าวสุก", quantity: { amount: 2, unit: "ช้อนโต๊ะ" } }),
      FIXTURE_FOODS,
    );
    expect(result.status).toBe("needs-review");
    expect(result.food).toBe(cookedRice);
    expect(result.quantity).toBeNull();
    expect(result.nutrients).toBeNull();
    expect(result.reasons).toContain("unsupported-unit");
  });

  test("missing quantities and unknown foods stay for review", () => {
    const noQuantity = matchFood(item({ name: "ข้าวสุก" }), FIXTURE_FOODS);
    expect(noQuantity.status).toBe("needs-review");
    expect(noQuantity.food).toBe(cookedRice);
    expect(noQuantity.reasons).toContain("missing-quantity");

    const unknown = matchFood(
      item({ name: "green curry", quantity: { amount: 1, unit: "serving" } }),
      FIXTURE_FOODS,
    );
    expect(unknown.status).toBe("needs-review");
    expect(unknown.food).toBeNull();
    expect(unknown.reasons).toContain("unknown-food");
  });

  test("invalid amounts fall back to review", () => {
    const negative = matchFood(
      item({ name: "rice", quantity: { amount: -100, unit: "g" } }),
      FIXTURE_FOODS,
    );
    expect(negative.status).toBe("needs-review");
    expect(negative.reasons).toContain("invalid-amount");

    const missingName = matchFood(
      item({ name: "", quantity: { amount: 100, unit: "g" } }),
      FIXTURE_FOODS,
    );
    expect(missingName.status).toBe("needs-review");
    expect(missingName.reasons).toContain("missing-name");
  });

  test("quantities incompatible with the reference yield no nutrients", () => {
    // Rice knows grams-per-serving, but pangasius has no piece conversion.
    const result = matchFood(
      item({
        name: "ปลาดอลลี่",
        weightState: "raw",
        quantity: { amount: 2, unit: "ชิ้น" },
      }),
      FIXTURE_FOODS,
    );
    expect(result.status).toBe("needs-review");
    expect(result.food).toBe(rawPangasius);
    expect(result.quantity).toEqual({ amount: 2, unit: "piece" });
    expect(result.nutrients).toBeNull();
    expect(result.reasons).toContain("incompatible-quantity");
  });
});
