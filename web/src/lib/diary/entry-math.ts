import { calculateNutrition } from "@/lib/nutrition/calculate";
import type { Nutrients, Quantity, QuantityUnit } from "@/lib/nutrition/types";

/**
 * Pure arithmetic over a stored entry snapshot. Shared by the repository
 * (authoritative) and the entry sheet (live preview) so both agree exactly.
 */

export type EntrySnapshot = {
  basis_amount: number;
  basis_unit: QuantityUnit;
  grams_per_serving?: number | null;
  grams_per_piece?: number | null;
  kcal_per_basis: number;
  protein_g_per_basis: number;
  carbs_g_per_basis: number;
  fat_g_per_basis: number;
  quantity_amount: number;
  quantity_unit: QuantityUnit;
  kcal_total: number;
  protein_g_total: number;
  carbs_g_total: number;
  fat_g_total: number;
};

const ALL_UNITS: QuantityUnit[] = ["g", "piece", "serving"];

export function totalsOf(entry: EntrySnapshot): Nutrients {
  return {
    kcal: entry.kcal_total,
    proteinG: entry.protein_g_total,
    carbsG: entry.carbs_g_total,
    fatG: entry.fat_g_total,
  };
}

function scaleFromBasis(entry: EntrySnapshot, quantity: Quantity) {
  return calculateNutrition(
    {
      name: "snapshot",
      aliases: [],
      weightState: "not-applicable",
      basis: { amount: entry.basis_amount, unit: entry.basis_unit },
      nutrients: {
        kcal: entry.kcal_per_basis,
        proteinG: entry.protein_g_per_basis,
        carbsG: entry.carbs_g_per_basis,
        fatG: entry.fat_g_per_basis,
      },
      gramsPerServing: entry.grams_per_serving ?? undefined,
      gramsPerPiece: entry.grams_per_piece ?? undefined,
      source: "snapshot",
    },
    quantity,
  );
}

/**
 * Totals for a new quantity on an existing entry, computed from the entry's
 * OWN snapshot (never the catalog).
 *
 * - First scales from the stored basis and stored per-entry unit conversions
 *   (`grams_per_serving` / `grams_per_piece`), so unit round-trips such as
 *   serving -> g -> serving survive across edits and later catalog changes.
 * - Legacy fallback: for older rows without stored conversion weights, if the
 *   requested unit matches the entry's current `quantity_unit`, scales the
 *   saved totals proportionally.
 * - Anything else cannot be converted from the snapshot and yields `null`.
 */
export function rescaleEntry(
  entry: EntrySnapshot,
  quantity: Quantity,
): Nutrients | null {
  // Keep the saved quantity unit when its conversion cannot be reversed.
  // The fallback below needs the original unit and its historical totals.
  if (
    quantity.unit !== entry.quantity_unit &&
    !scaleFromBasis(entry, { amount: 1, unit: entry.quantity_unit })
  ) {
    return null;
  }
  const fromBasis = scaleFromBasis(entry, quantity);
  if (fromBasis) return fromBasis;

  if (
    quantity.unit === entry.quantity_unit &&
    Number.isFinite(quantity.amount) &&
    quantity.amount > 0 &&
    Number.isFinite(entry.quantity_amount) &&
    entry.quantity_amount > 0
  ) {
    const factor = quantity.amount / entry.quantity_amount;
    const totals = totalsOf(entry);
    return {
      kcal: totals.kcal * factor,
      proteinG: totals.proteinG * factor,
      carbsG: totals.carbsG * factor,
      fatG: totals.fatG * factor,
    };
  }
  return null;
}

/** Units an existing entry can be re-quantified in without changing its basis. */
export function editableUnits(entry: EntrySnapshot): QuantityUnit[] {
  const units = new Set([entry.quantity_unit, entry.basis_unit, ...ALL_UNITS]);
  return [...units].filter((unit) => rescaleEntry(entry, { amount: 1, unit }));
}
