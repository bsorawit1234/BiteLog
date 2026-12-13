import { z } from "zod";

/**
 * Structured-output contract for meal extraction.
 *
 * The wire schema is intentionally permissive about *values* (free-form unit
 * strings, unknown weight states) because the model decides those; business
 * rules (positive finite amounts, canonical units) are enforced by
 * `nutrition/match.ts` normalization, which downgrades anything unexpected to
 * a review candidate instead of rejecting the whole response.
 *
 * All properties are required and nullable where unknown, which is what
 * OpenAI Structured Outputs (strict JSON Schema) expects.
 */

export const providerQuantitySchema = z.object({
  amount: z.number(),
  unit: z.string(),
});

export const extractedItemSchema = z.object({
  name: z.string(),
  brand: z.string().nullable(),
  /** Expected: "raw" | "cooked" | null. Anything else is treated as unknown. */
  weightState: z.string().nullable(),
  preparation: z.string().nullable(),
  quantity: providerQuantitySchema.nullable(),
  /** The model's own note about uncertainty (hidden oil, unclear portion...). */
  clarification: z.string().nullable(),
});

export const mealAnalysisSchema = z.object({
  items: z.array(extractedItemSchema),
});

export type ExtractedItem = z.infer<typeof extractedItemSchema>;
export type MealAnalysis = z.infer<typeof mealAnalysisSchema>;

/**
 * Validate an untrusted provider payload. Throws `ZodError` for invalid
 * provider responses (missing `items`, non-object payloads, items without a
 * `name` field, ...).
 */
export function parseMealAnalysis(raw: unknown): MealAnalysis {
  return mealAnalysisSchema.parse(raw);
}

/**
 * Business-rule validation for a single item's quantity: the amount must be a
 * positive finite number. Unit normalization lives in `nutrition/match.ts`
 * because matching and unit handling are the same concern.
 */
export function isValidProviderAmount(amount: unknown): amount is number {
  return typeof amount === "number" && Number.isFinite(amount) && amount > 0;
}
