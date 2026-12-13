import type { ExtractedItem } from "@/lib/ai/schema";
import { calculateNutrition } from "./calculate";
import type { FoodReference, Nutrients, Quantity, QuantityUnit } from "./types";

/**
 * Deterministic matching from AI-extracted items to known food references.
 *
 * Rules (from the implementation plan):
 * - Exact normalized name and alias matching; Thai characters are preserved.
 * - A named brand never silently resolves to another brand.
 * - Raw and cooked references are distinguished; an unspecified weight state
 *   that matches both is ambiguous and needs review.
 * - Automatic resolution only when the rules leave exactly one valid
 *   reference and a compatible quantity. Everything else is kept for review.
 */

export type MatchStatus = "matched" | "needs-review";

export type FoodMatch = {
  status: MatchStatus;
  /** The single resolved reference, or null when unresolved/ambiguous. */
  food: FoodReference | null;
  /** Normalized quantity, or null when missing/unsupported. */
  quantity: Quantity | null;
  /** Calculated nutrients, only when a food and a compatible quantity exist. */
  nutrients: Nutrients | null;
  /** Machine-readable reasons why the candidate needs review. */
  reasons: string[];
};

/** Trim, NFC-normalize, collapse whitespace, lowercase. Thai text is unaffected by lowercasing and stays intact. */
export function normalizeText(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

const UNIT_SYNONYMS: Record<string, QuantityUnit> = {
  g: "g",
  gram: "g",
  grams: "g",
  gm: "g",
  กรัม: "g",
  กิโลกรัม: "g",
  kg: "g",
  piece: "piece",
  pieces: "piece",
  pc: "piece",
  pcs: "piece",
  ฟอง: "piece",
  ชิ้น: "piece",
  ลูก: "piece",
  serving: "serving",
  servings: "serving",
  ที่: "serving",
  จาน: "serving",
};

/**
 * Map a provider unit string to a canonical unit. Returns `null` for unknown
 * units (e.g. ช้อนโต๊ะ/tablespoon, cup, ml) — callers must not guess weights.
 * Note: kg is converted to grams by scaling the amount, see `normalizeQuantity`.
 */
export function normalizeUnit(rawUnit: string): QuantityUnit | null {
  const unit = normalizeText(rawUnit);
  if (!unit) return null;
  return UNIT_SYNONYMS[unit] ?? null;
}

export type NormalizedQuantity =
  | { quantity: Quantity; unsupportedUnit: null }
  | { quantity: null; unsupportedUnit: string | null };

/**
 * Normalize a provider quantity `{ amount, unit }` into the domain Quantity.
 * Amounts that are not positive finite numbers and unknown units yield
 * `quantity: null` with the offending value reported for review.
 */
export function normalizeQuantity(
  raw: { amount: number; unit: string } | null | undefined,
): NormalizedQuantity {
  if (!raw) return { quantity: null, unsupportedUnit: null };
  const { amount } = raw;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return { quantity: null, unsupportedUnit: null };
  }
  const trimmed = normalizeText(raw.unit);
  // Kilograms convert to grams with a known factor; everything else must map
  // directly to a canonical unit.
  if (trimmed === "kg" || trimmed === "กิโลกรัม") {
    return {
      quantity: { amount: amount * 1000, unit: "g" },
      unsupportedUnit: null,
    };
  }
  const unit = normalizeUnit(trimmed);
  if (!unit) {
    return { quantity: null, unsupportedUnit: raw.unit || null };
  }
  return { quantity: { amount, unit }, unsupportedUnit: null };
}

export function normalizeWeightState(
  raw: string | null | undefined,
): "raw" | "cooked" | null {
  const value = normalizeText(raw ?? "");
  if (value === "raw" || value === "ดิบ") return "raw";
  if (value === "cooked" || value === "สุก") return "cooked";
  return null;
}

/**
 * Resolve one extracted item against the food library. Never throws; any
 * uncertainty is expressed as `needs-review` with reasons.
 */
export function matchFood(
  item: ExtractedItem,
  foods: FoodReference[],
): FoodMatch {
  const reasons: string[] = [];
  const query = normalizeText(item?.name ?? "");
  if (!query) {
    return {
      status: "needs-review",
      food: null,
      quantity: null,
      nutrients: null,
      reasons: ["missing-name"],
    };
  }

  // 1. Exact normalized name/alias matching.
  let candidates = foods.filter((food) => {
    const names = [food.name, ...food.aliases].map(normalizeText);
    return names.includes(query);
  });
  if (candidates.length === 0) {
    return {
      status: "needs-review",
      food: null,
      quantity: normalizeQuantity(item?.quantity).quantity,
      nutrients: null,
      reasons: ["unknown-food"],
    };
  }

  // 2. Brand filter: a named brand must never resolve to another brand.
  const requestedBrand = normalizeText(item?.brand ?? "");
  if (requestedBrand) {
    const branded = candidates.filter(
      (food) => normalizeText(food.brand ?? "") === requestedBrand,
    );
    if (branded.length === 0) {
      return {
        status: "needs-review",
        food: null,
        quantity: normalizeQuantity(item?.quantity).quantity,
        nutrients: null,
        reasons: ["brand-mismatch"],
      };
    }
    candidates = branded;
  }

  // 3. Weight state filter: raw and cooked are distinct references.
  const requestedState = normalizeWeightState(item?.weightState);
  if (requestedState) {
    const byState = candidates.filter(
      (food) => food.weightState === requestedState,
    );
    if (byState.length === 0) {
      return {
        status: "needs-review",
        food: null,
        quantity: normalizeQuantity(item?.quantity).quantity,
        nutrients: null,
        reasons: ["weight-state-mismatch"],
      };
    }
    candidates = byState;
  } else if (
    candidates.length > 1 &&
    new Set(
      candidates
        .filter((food) => food.weightState !== "not-applicable")
        .map((food) => food.weightState),
    ).size > 1
  ) {
    // Unspecified weight state matching both a raw and a cooked reference.
    return {
      status: "needs-review",
      food: null,
      quantity: normalizeQuantity(item?.quantity).quantity,
      nutrients: null,
      reasons: ["ambiguous-weight-state"],
    };
  }

  // 4. Resolve only when exactly one reference remains.
  let food: FoodReference | null = null;
  if (candidates.length === 1) {
    food = candidates[0];
  } else {
    reasons.push("ambiguous-name");
  }

  // 5. Quantity normalization.
  const { quantity, unsupportedUnit } = normalizeQuantity(item?.quantity);
  if (!item?.quantity) {
    reasons.push("missing-quantity");
  } else if (unsupportedUnit !== null) {
    reasons.push("unsupported-unit");
  } else if (!quantity) {
    reasons.push("invalid-amount");
  }

  // 6. Nutrients only when a known food and a compatible quantity are available.
  let nutrients: Nutrients | null = null;
  if (food && quantity) {
    nutrients = calculateNutrition(food, quantity);
    if (!nutrients) reasons.push("incompatible-quantity");
  }

  const status: MatchStatus =
    food && quantity && nutrients && reasons.length === 0
      ? "matched"
      : "needs-review";
  return { status, food, quantity, nutrients, reasons };
}
