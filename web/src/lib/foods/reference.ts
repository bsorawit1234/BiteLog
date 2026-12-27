import type { FoodReference } from "@/lib/nutrition/types";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Shared mapping between database food rows and the domain FoodReference.
 * Deliberately free of server-only imports so client components (sheets,
 * previews) can reuse the exact same conversions as the server.
 */

export type FoodRow = Database["public"]["Tables"]["foods"]["Row"];
export type EntryRow = Database["public"]["Tables"]["diary_entries"]["Row"];

export function foodRowToReference(row: FoodRow): FoodReference {
  return {
    name: row.name,
    aliases: row.aliases ?? [],
    brand: row.brand ?? undefined,
    weightState: row.weight_state,
    preparation: row.preparation ?? undefined,
    basis: { amount: row.basis_amount, unit: row.basis_unit },
    nutrients: {
      kcal: row.kcal_per_basis,
      proteinG: row.protein_g_per_basis,
      carbsG: row.carbs_g_per_basis,
      fatG: row.fat_g_per_basis,
    },
    gramsPerServing: row.grams_per_serving ?? undefined,
    gramsPerPiece: row.grams_per_piece ?? undefined,
    source: row.source,
  };
}

/** "BAAM Soy protein" style display name. */
export function displayName(row: {
  brand: string | null;
  name: string;
}): string {
  return [row.brand, row.name].filter(Boolean).join(" ");
}

const UNIT_LABEL: Record<string, string> = {
  g: "g",
  piece: "pc",
  serving: "serving",
};

export function unitLabel(unit: string): string {
  return UNIT_LABEL[unit] ?? unit;
}

/** Deterministic row glyph, mirroring the prototype's icon choices. */
export function glyphForName(name: string, aliases: string[] = []): string {
  const haystack = [name, ...aliases].join(" ").toLowerCase();
  if (/ไข่|egg/.test(haystack)) return "egg";
  if (/ปลา|fish|pangasius|dory|tuna|salmon/.test(haystack)) return "fish";
  if (/โปรตีน|protein|เวย์|whey|shake|baam/.test(haystack)) return "shake";
  return "foods";
}
