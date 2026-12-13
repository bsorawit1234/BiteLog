import {
  type FoodReference,
  foodReferenceSchema,
  type Nutrients,
  nutrientsSchema,
  type Quantity,
  type QuantityUnit,
  quantitySchema,
} from "./types";

/**
 * Deterministic nutrition arithmetic.
 *
 * Precision is preserved through scaling and summing; rounding happens only at
 * render time (see `format.ts`).
 */

export function emptyNutrients(): Nutrients {
  return { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
}

/**
 * Gram weight of one unit for this specific food, or `null` when the food does
 * not supply that conversion. Conversions are never assumed across foods.
 */
export function gramsPerUnit(
  food: FoodReference,
  unit: QuantityUnit,
): number | null {
  if (unit === "g") return 1;
  if (unit === "piece") return food.gramsPerPiece ?? null;
  return food.gramsPerServing ?? null;
}

/**
 * Scale a food reference's nutrients to the requested quantity.
 *
 * Returns `null` when the food or quantity fails validation (zero, negative,
 * NaN, infinite amounts, unknown units) or when the conversion between the
 * requested unit and the nutrient basis unit is unknown for this food.
 */
export function calculateNutrition(
  food: FoodReference,
  quantity: Quantity,
): Nutrients | null {
  const parsedFood = foodReferenceSchema.safeParse(food);
  const parsedQuantity = quantitySchema.safeParse(quantity);
  if (!parsedFood.success || !parsedQuantity.success) return null;

  const reference = parsedFood.data;
  const requested = parsedQuantity.data;

  let factor: number;
  if (requested.unit === reference.basis.unit) {
    factor = requested.amount / reference.basis.amount;
  } else {
    // Convert both sides to grams using only the conversions this food stores.
    const requestedGrams = gramsPerUnit(reference, requested.unit);
    const basisGrams = gramsPerUnit(reference, reference.basis.unit);
    if (requestedGrams === null || basisGrams === null) return null;
    factor =
      (requested.amount * requestedGrams) /
      (reference.basis.amount * basisGrams);
  }

  if (!Number.isFinite(factor) || factor <= 0) return null;

  const scaled: Nutrients = {
    kcal: reference.nutrients.kcal * factor,
    proteinG: reference.nutrients.proteinG * factor,
    carbsG: reference.nutrients.carbsG * factor,
    fatG: reference.nutrients.fatG * factor,
  };
  return nutrientsSchema.safeParse(scaled).success ? scaled : null;
}

export type DaySummary = {
  consumed: Nutrients;
  /** Signed remaining amounts: a negative value means "over target". */
  remaining: Nutrients;
};

/**
 * Sum entry nutrients and compare against a day target. The signed remaining
 * value is kept in data so the UI can render "51 kcal over" for -51.
 */
export function summarize(entries: Nutrients[], target: Nutrients): DaySummary {
  const parsedTarget = nutrientsSchema.safeParse(target);
  if (!parsedTarget.success) {
    throw new Error("summarize: invalid target");
  }
  const consumed = emptyNutrients();
  for (const entry of entries) {
    const parsed = nutrientsSchema.safeParse(entry);
    if (!parsed.success) {
      throw new Error("summarize: invalid entry nutrients");
    }
    consumed.kcal += parsed.data.kcal;
    consumed.proteinG += parsed.data.proteinG;
    consumed.carbsG += parsed.data.carbsG;
    consumed.fatG += parsed.data.fatG;
  }
  return {
    consumed,
    remaining: {
      kcal: parsedTarget.data.kcal - consumed.kcal,
      proteinG: parsedTarget.data.proteinG - consumed.proteinG,
      carbsG: parsedTarget.data.carbsG - consumed.carbsG,
      fatG: parsedTarget.data.fatG - consumed.fatG,
    },
  };
}

/** Progress for ring/bar rendering, clamped to 0–100%. */
export function progressPercent(consumed: number, target: number): number {
  if (!Number.isFinite(consumed) || !Number.isFinite(target) || target <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, (consumed / target) * 100));
}
