import type { EntryRow } from "./repository";

/** Pure CSV/JSON serialisation of diary entries (no rounding: full precision). */

const COLUMNS = [
  "date",
  "meal",
  "name",
  "brand",
  "quantity",
  "unit",
  "kcal",
  "protein_g",
  "carbs_g",
  "fat_g",
  "basis_amount",
  "basis_unit",
  "source",
] as const;

function cell(value: string | number | null): string {
  if (value === null) return "";
  const text = String(value);
  // Neutralise spreadsheet formula injection, then quote when needed.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function entriesToCsv(entries: EntryRow[]): string {
  const lines = [COLUMNS.join(",")];
  for (const entry of entries) {
    lines.push(
      [
        entry.day,
        entry.meal_category,
        entry.name,
        entry.brand,
        entry.quantity_amount,
        entry.quantity_unit,
        entry.kcal_total,
        entry.protein_g_total,
        entry.carbs_g_total,
        entry.fat_g_total,
        entry.basis_amount,
        entry.basis_unit,
        entry.source,
      ]
        .map(cell)
        .join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}

export function entriesToJson(entries: EntryRow[]): string {
  return JSON.stringify(
    entries.map((entry) => ({
      date: entry.day,
      meal: entry.meal_category,
      name: entry.name,
      brand: entry.brand,
      quantity: { amount: entry.quantity_amount, unit: entry.quantity_unit },
      totals: {
        kcal: entry.kcal_total,
        proteinG: entry.protein_g_total,
        carbsG: entry.carbs_g_total,
        fatG: entry.fat_g_total,
      },
      basis: {
        amount: entry.basis_amount,
        unit: entry.basis_unit,
        kcal: entry.kcal_per_basis,
        proteinG: entry.protein_g_per_basis,
        carbsG: entry.carbs_g_per_basis,
        fatG: entry.fat_g_per_basis,
      },
      source: entry.source,
    })),
    null,
    2,
  );
}
