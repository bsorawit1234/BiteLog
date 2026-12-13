/**
 * Render-time formatting. Data keeps full precision; these helpers round for
 * display only, matching the prototype (`maximumFractionDigits: 1`).
 */

const displayNumber = new Intl.NumberFormat("en", {
  maximumFractionDigits: 1,
});

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return displayNumber.format(value);
}

/**
 * Human label for a signed remaining value:
 * `120` → "120 kcal left", `-51` → "51 kcal over".
 */
export function balanceLabel(remaining: number, unit: string): string {
  if (!Number.isFinite(remaining)) return `No ${unit} target`;
  if (remaining < 0) {
    return `${formatNumber(Math.abs(remaining))} ${unit} over`;
  }
  return `${formatNumber(remaining)} ${unit} left`;
}
