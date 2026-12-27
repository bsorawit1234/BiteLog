import type { FoodReference } from "./types";

/**
 * PoC-only food references.
 *
 * These mirror the approved prototype's sample library so that Phase 0
 * extraction results can be matched and calculated deterministically. The
 * values are test fixtures, not authoritative nutrition data; owner-created
 * references in Phase 1 specify their real source (package label, documented
 * reference, or user estimate).
 */

export const FIXTURE_SOURCE = "Test fixture (BiteLog prototype sample data)";

export const cookedRice: FoodReference = {
  name: "Cooked white rice",
  aliases: ["ข้าวสุก", "ข้าว", "ข้าวสวย", "rice", "white rice"],
  weightState: "cooked",
  basis: { amount: 100, unit: "g" },
  nutrients: { kcal: 130, proteinG: 2.5, carbsG: 28.5, fatG: 0.5 },
  gramsPerServing: 150,
  source: FIXTURE_SOURCE,
};

export const eggs: FoodReference = {
  name: "Eggs",
  aliases: ["ไข่", "ไข่ไก่", "egg"],
  weightState: "not-applicable",
  basis: { amount: 1, unit: "piece" },
  nutrients: { kcal: 80, proteinG: 7, carbsG: 1 / 3, fatG: 17 / 3 },
  gramsPerPiece: 50,
  source: FIXTURE_SOURCE,
};

export const rawPangasius: FoodReference = {
  name: "Pangasius",
  aliases: ["ปลาดอลลี่", "ปลาสวาย", "ปลา", "pangasius", "dory"],
  weightState: "raw",
  basis: { amount: 100, unit: "g" },
  nutrients: { kcal: 90, proteinG: 16, carbsG: 0, fatG: 3 },
  source: FIXTURE_SOURCE,
};

export const cookedPangasius: FoodReference = {
  name: "Pangasius",
  aliases: ["ปลาดอลลี่", "ปลาสวาย", "ปลา", "pangasius", "dory"],
  weightState: "cooked",
  basis: { amount: 100, unit: "g" },
  nutrients: { kcal: 112, proteinG: 20, carbsG: 0, fatG: 3.7 },
  source: FIXTURE_SOURCE,
};

export const baamSoyProtein: FoodReference = {
  name: "Soy protein",
  aliases: ["โปรตีนถั่วเหลือง", "เวย์ถั่วเหลือง", "soy", "soy protein"],
  brand: "BAAM",
  weightState: "not-applicable",
  basis: { amount: 40, unit: "g" },
  nutrients: { kcal: 150, proteinG: 29, carbsG: 4, fatG: 2 },
  gramsPerServing: 40,
  source: FIXTURE_SOURCE,
};

export const FIXTURE_FOODS: FoodReference[] = [
  cookedRice,
  eggs,
  rawPangasius,
  cookedPangasius,
  baamSoyProtein,
];
