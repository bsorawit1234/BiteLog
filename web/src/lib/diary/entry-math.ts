import { calculateNutrition } from "@/lib/nutrition/calculate";
import type { Nutrients, Quantity, QuantityUnit } from "@/lib/nutrition/types";

/**
 * Pure arithmetic over a stored entry snapshot. Shared by the repository
 * (authoritative) and the entry sheet (live preview) so both agree exactly.
 */

export type EntrySnapshot = {
  basis_amount: number;
  basis_unit: QuantityUnit;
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

export function totalsOf(entry: EntrySnapshot): Nutrients {
  return {
    kcal: entry.kcal_total,
    proteinG: entry.protein_g_total,
    carbsG: entry.carbs_g_total,
    fatG: entry.fat_g_total,
  };
}

/**
 * Totals for a new quantity on an existing entry, computed from the entry's
 * OWN snapshot (never the catalog).
 *
 * - Same unit as the stored basis: scale the basis.
 * - Same unit as the entry's current quantity (e.g. "1 serving" of a food
 *   whose basis is grams): scale the saved totals proportionally. This keeps
 *   the conversion that was valid when the entry was created.
 * - Anything else cannot be converted from the snapshot and yields `null`.
 */
export function rescaleEntry(
  entry: EntrySnapshot,
  quantity: Quantity,
): Nutrients | null {
  if (quantity.unit === entry.basis_unit) {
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
        source: "snapshot",
      },
      quantity,
    );
  }
  if (
    quantity.unit === entry.quantity_unit &&
    Number.isFinite(quantity.amount) &&
    quantity.amount > 0 &&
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
  return [...new Set<QuantityUnit>([entry.quantity_unit, entry.basis_unit])];
}
