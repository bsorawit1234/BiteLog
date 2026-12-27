import { z } from "zod";

/**
 * Shared nutrition domain types.
 *
 * All arithmetic keeps full precision; rounding happens at render time only
 * (see `format.ts`). Values are validated with Zod so that both user input and
 * AI-extracted data pass through the same contract.
 */

export const nutrientsSchema = z.object({
  kcal: z.number().finite().nonnegative(),
  proteinG: z.number().finite().nonnegative(),
  carbsG: z.number().finite().nonnegative(),
  fatG: z.number().finite().nonnegative(),
});
export type Nutrients = z.infer<typeof nutrientsSchema>;

export const quantityUnitSchema = z.enum(["g", "piece", "serving"]);
export type QuantityUnit = z.infer<typeof quantityUnitSchema>;

export const quantitySchema = z.object({
  amount: z.number().finite().positive(),
  unit: quantityUnitSchema,
});
export type Quantity = z.infer<typeof quantitySchema>;

export const weightStateSchema = z.enum(["raw", "cooked", "not-applicable"]);
export type WeightState = z.infer<typeof weightStateSchema>;

export const foodReferenceSchema = z.object({
  name: z.string().min(1),
  aliases: z.array(z.string()).default([]),
  brand: z.string().optional(),
  weightState: weightStateSchema,
  preparation: z.string().optional(),
  /** The quantity that `nutrients` describes, e.g. `{ amount: 100, unit: 'g' }`. */
  basis: quantitySchema,
  nutrients: nutrientsSchema,
  /** Weight conversions are per-food; a piece or serving is never a universal weight. */
  gramsPerServing: z.number().finite().positive().optional(),
  gramsPerPiece: z.number().finite().positive().optional(),
  /** Where the nutrient values come from (package label, documented reference, test fixture, ...). */
  source: z.string().min(1),
});
export type FoodReference = z.infer<typeof foodReferenceSchema>;

export const dayTypeSchema = z.enum(["training", "rest"]);
export type DayType = z.infer<typeof dayTypeSchema>;

export const mealCategorySchema = z.enum([
  "Breakfast",
  "Lunch",
  "Dinner",
  "Snack",
]);
export type MealCategory = z.infer<typeof mealCategorySchema>;

/** Day target values. Targets and reference values are independently editable. */
export const dayTargetsSchema = z.object({
  kcal: z.number().finite().nonnegative(),
  proteinG: z.number().finite().nonnegative(),
  carbsG: z.number().finite().nonnegative(),
  fatG: z.number().finite().nonnegative(),
  referenceTdeeKcal: z.number().finite().nonnegative(),
});
export type DayTargets = z.infer<typeof dayTargetsSchema>;
