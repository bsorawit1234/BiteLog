"use client";

import { type FormEvent, useState, useTransition } from "react";
import { Field } from "@/components/field";
import type { FoodRow } from "@/lib/foods/reference";
import type { QuantityUnit, WeightState } from "@/lib/nutrition/types";
import {
  createFoodAction,
  deleteFoodAction,
  updateFoodAction,
} from "./actions";

const num = (value: string) =>
  value.trim() === "" ? Number.NaN : Number(value);

/**
 * Create/edit a saved food. Records brand, basis, weight state, preparation,
 * optional per-food unit conversions, and where the numbers come from.
 * Submitted values stay on screen when a write fails.
 */
export function FoodForm({
  food,
  onDone,
}: {
  food?: FoodRow;
  onDone: (message: string) => void;
}) {
  const [v, setV] = useState({
    name: food?.name ?? "",
    brand: food?.brand ?? "",
    aliases: (food?.aliases ?? []).join(", "),
    weightState: (food?.weight_state ?? "not-applicable") as WeightState,
    preparation: food?.preparation ?? "",
    amount: food ? String(food.basis_amount) : "100",
    unit: (food?.basis_unit ?? "g") as QuantityUnit,
    kcal: food ? String(food.kcal_per_basis) : "",
    proteinG: food ? String(food.protein_g_per_basis) : "",
    carbsG: food ? String(food.carbs_g_per_basis) : "",
    fatG: food ? String(food.fat_g_per_basis) : "",
    gramsPerPiece: food?.grams_per_piece ? String(food.grams_per_piece) : "",
    gramsPerServing: food?.grams_per_serving
      ? String(food.grams_per_serving)
      : "",
    source: food?.source ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [pending, startTransition] = useTransition();

  const set =
    (key: keyof typeof v) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setV((current) => ({ ...current, [key]: event.target.value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const input = {
      name: v.name,
      brand: v.brand,
      aliases: v.aliases.split(/[,\n]/).map((alias) => alias.trim()),
      weightState: v.weightState,
      preparation: v.preparation,
      basis: { amount: num(v.amount), unit: v.unit },
      nutrients: {
        kcal: num(v.kcal),
        proteinG: num(v.proteinG),
        carbsG: num(v.carbsG),
        fatG: num(v.fatG),
      },
      gramsPerPiece: v.gramsPerPiece.trim() ? num(v.gramsPerPiece) : null,
      gramsPerServing: v.gramsPerServing.trim() ? num(v.gramsPerServing) : null,
      source: v.source,
    };
    startTransition(async () => {
      const result = food
        ? await updateFoodAction(food.id, input)
        : await createFoodAction(input);
      if (result.ok) onDone(result.message ?? "Saved");
      else setError(result.error ?? "Could not save this food.");
    });
  }

  function remove() {
    if (!food) return;
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    startTransition(async () => {
      const result = await deleteFoodAction(food.id);
      if (result.ok) onDone(result.message ?? "Food removed");
      else setError(result.error ?? "Could not remove this food.");
    });
  }

  const nutrient = (
    key: "kcal" | "proteinG" | "carbsG" | "fatG",
    label: string,
  ) => (
    <Field
      label={label}
      name={key}
      type="number"
      inputMode="decimal"
      min="0"
      step="any"
      required
      value={v[key]}
      onChange={set(key)}
    />
  );

  return (
    <form className="form-stack" onSubmit={submit} noValidate>
      <div className="form-grid">
        <Field
          wide
          label="Food name"
          name="name"
          type="text"
          required
          value={v.name}
          onChange={set("name")}
        />
        <Field
          label="Brand"
          name="brand"
          type="text"
          value={v.brand}
          onChange={set("brand")}
        />
        <Field
          label="Other names (comma separated)"
          name="aliases"
          type="text"
          value={v.aliases}
          onChange={set("aliases")}
        />
        <label className="field">
          <span>Weight state</span>
          <select
            name="weightState"
            value={v.weightState}
            onChange={set("weightState")}
          >
            <option value="not-applicable">Unspecified</option>
            <option value="raw">Raw</option>
            <option value="cooked">Cooked</option>
          </select>
        </label>
        <Field
          label="Preparation"
          name="preparation"
          type="text"
          value={v.preparation}
          onChange={set("preparation")}
        />
        <Field
          label="Reference quantity"
          name="amount"
          type="number"
          inputMode="decimal"
          min="0.01"
          step="any"
          required
          value={v.amount}
          onChange={set("amount")}
        />
        <label className="field">
          <span>Unit</span>
          <select name="unit" value={v.unit} onChange={set("unit")}>
            <option value="g">Grams</option>
            <option value="piece">Pieces</option>
            <option value="serving">Servings</option>
          </select>
        </label>
        {nutrient("kcal", "Calories (kcal)")}
        {nutrient("proteinG", "Protein (g)")}
        {nutrient("carbsG", "Carbs (g)")}
        {nutrient("fatG", "Fat (g)")}
        <Field
          label="Grams per piece (optional)"
          name="gramsPerPiece"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={v.gramsPerPiece}
          onChange={set("gramsPerPiece")}
        />
        <Field
          label="Grams per serving (optional)"
          name="gramsPerServing"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={v.gramsPerServing}
          onChange={set("gramsPerServing")}
        />
        <Field
          wide
          label="Nutrition source (package label, documented reference, own estimate)"
          name="source"
          type="text"
          required
          value={v.source}
          onChange={set("source")}
        />
      </div>
      <p className="note">
        Changing a saved food affects new entries only. Existing diary entries
        keep the values they were saved with.
      </p>
      <p className="error" role="alert">
        {error}
      </p>
      <div className="form-actions">
        {food ? (
          <button
            type="button"
            className="btn quiet danger"
            onClick={remove}
            disabled={pending}
          >
            {confirmRemove ? "Confirm remove" : "Remove"}
          </button>
        ) : null}
        <button type="submit" className="btn primary right" disabled={pending}>
          {pending ? "Saving…" : "Save food"}
        </button>
      </div>
    </form>
  );
}
