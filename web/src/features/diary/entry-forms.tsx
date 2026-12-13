"use client";

import Link from "next/link";
import { type FormEvent, useMemo, useState, useTransition } from "react";
import { Field } from "@/components/field";
import { formatShortDate, isValidDateKey } from "@/lib/diary/date";
import { formatNumber } from "@/lib/nutrition/format";
import {
  type MealCategory,
  mealCategorySchema,
  type Nutrients,
  type QuantityUnit,
} from "@/lib/nutrition/types";
import type { DiaryActionResult } from "./actions";

export const MEALS = mealCategorySchema.options;

const UNIT_NAMES: Record<QuantityUnit, string> = {
  g: "Grams",
  piece: "Pieces",
  serving: "Servings",
};

export type EntryFormValues = {
  date: string;
  amount: number;
  unit: QuantityUnit;
  meal: MealCategory;
};

export function TotalsPreview({ totals }: { totals: Nutrients | null }) {
  return (
    <div className="sheet-totals" aria-live="polite">
      {totals ? (
        <>
          <strong>{formatNumber(totals.kcal)} kcal</strong>
          <span>
            Protein {formatNumber(totals.proteinG)} g · Carbs{" "}
            {formatNumber(totals.carbsG)} g · Fat {formatNumber(totals.fatG)} g
          </span>
        </>
      ) : (
        <span>Enter a quantity to see the totals.</span>
      )}
    </div>
  );
}

function ErrorLine({
  error,
  code,
  date,
}: {
  error: string | null;
  code: string | null;
  date: string;
}) {
  return (
    <p className="error" role="alert">
      {error}
      {code === "day-type-required" && isValidDateKey(date) ? (
        <>
          {" "}
          <Link href={`/diary?date=${date}`}>Open {formatShortDate(date)}</Link>
        </>
      ) : null}
    </p>
  );
}

/**
 * Quantity + meal form for a food (saved reference) or an existing entry.
 * Totals are previewed with the same arithmetic the server applies. Failed
 * writes keep every submitted value on screen.
 */
export function QuantityEntryForm({
  units,
  initial,
  compute,
  submitLabel,
  dateEditable,
  onSubmit,
  onBack,
  onRemove,
  onDone,
}: {
  units: QuantityUnit[];
  initial: EntryFormValues;
  compute: (amount: number, unit: QuantityUnit) => Nutrients | null;
  submitLabel: string;
  /** Foods screen lets the owner pick which date the entry is written to. */
  dateEditable: boolean;
  onSubmit: (values: EntryFormValues) => Promise<DiaryActionResult>;
  onBack?: () => void;
  onRemove?: () => Promise<DiaryActionResult>;
  onDone: (message: string, removed?: boolean) => void;
}) {
  const [amount, setAmount] = useState(String(initial.amount));
  const [unit, setUnit] = useState<QuantityUnit>(initial.unit);
  const [meal, setMeal] = useState<MealCategory>(initial.meal);
  const [date, setDate] = useState(initial.date);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [pending, startTransition] = useTransition();

  const parsed = Number(amount);
  const totals = useMemo(
    () =>
      amount.trim() !== "" && Number.isFinite(parsed) && parsed > 0
        ? compute(parsed, unit)
        : null,
    [amount, parsed, unit, compute],
  );

  function fail(result: DiaryActionResult) {
    setError(result.error ?? "Could not save. Try again.");
    setCode(result.code ?? null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setCode(null);
    if (!totals) {
      setError("Enter a valid quantity for this food.");
      return;
    }
    if (!isValidDateKey(date)) {
      setError("Choose a valid date.");
      return;
    }
    startTransition(async () => {
      const result = await onSubmit({ date, amount: parsed, unit, meal });
      if (result.ok) onDone(result.message ?? "Saved");
      else fail(result);
    });
  }

  function remove() {
    if (!onRemove) return;
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    startTransition(async () => {
      const result = await onRemove();
      if (result.ok) onDone(result.message ?? "Entry removed", true);
      else fail(result);
    });
  }

  return (
    <form className="form-stack" onSubmit={submit} noValidate>
      <div className="form-grid">
        {dateEditable ? (
          <Field
            wide
            label="Date"
            name="date"
            type="date"
            value={date}
            required
            onChange={(event) => setDate(event.target.value)}
          />
        ) : null}
        <Field
          label="Quantity"
          name="amount"
          type="number"
          inputMode="decimal"
          min="0.01"
          step="any"
          required
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
        <label className="field">
          <span>Unit</span>
          <select
            name="unit"
            value={unit}
            onChange={(event) => setUnit(event.target.value as QuantityUnit)}
          >
            {units.map((value) => (
              <option key={value} value={value}>
                {UNIT_NAMES[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="field wide">
          <span>Meal</span>
          <select
            name="meal"
            value={meal}
            onChange={(event) => setMeal(event.target.value as MealCategory)}
          >
            {MEALS.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      </div>
      <TotalsPreview totals={totals} />
      <ErrorLine error={error} code={code} date={date} />
      <div className="form-actions">
        {onRemove ? (
          <button
            type="button"
            className="btn quiet danger"
            onClick={remove}
            disabled={pending}
          >
            {confirmRemove ? "Confirm remove" : "Remove"}
          </button>
        ) : onBack ? (
          <button type="button" className="btn quiet" onClick={onBack}>
            Back
          </button>
        ) : null}
        <button type="submit" className="btn primary right" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

export type ManualValues = {
  name: string;
  amount: number;
  unit: QuantityUnit;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  meal: MealCategory;
};

/**
 * One-off entry: the owner types the nutrition values for the quantity they
 * ate. Nothing is added to the food library.
 */
export function ManualEntryForm({
  initial,
  submitLabel,
  onSubmit,
  onBack,
  onRemove,
  onDone,
  date,
}: {
  initial?: Partial<Record<keyof ManualValues, string>>;
  submitLabel: string;
  date: string;
  onSubmit: (values: ManualValues) => Promise<DiaryActionResult>;
  onBack?: () => void;
  onRemove?: () => Promise<DiaryActionResult>;
  onDone: (message: string, removed?: boolean) => void;
}) {
  const [values, setValues] = useState({
    name: initial?.name ?? "",
    amount: initial?.amount ?? "",
    unit: (initial?.unit as QuantityUnit) ?? "g",
    kcal: initial?.kcal ?? "",
    proteinG: initial?.proteinG ?? "",
    carbsG: initial?.carbsG ?? "",
    fatG: initial?.fatG ?? "",
    meal: (initial?.meal as MealCategory) ?? "Lunch",
  });
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [pending, startTransition] = useTransition();

  const set =
    (key: keyof typeof values) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setValues((current) => ({ ...current, [key]: event.target.value }));

  function fail(result: DiaryActionResult) {
    setError(result.error ?? "Could not save. Try again.");
    setCode(result.code ?? null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setCode(null);
    const numeric = {
      amount: Number(values.amount),
      kcal: Number(values.kcal),
      proteinG: Number(values.proteinG),
      carbsG: Number(values.carbsG),
      fatG: Number(values.fatG),
    };
    if (!values.name.trim()) return setError("Enter a food name.");
    if (
      values.amount.trim() === "" ||
      !Number.isFinite(numeric.amount) ||
      numeric.amount <= 0
    ) {
      return setError("Enter a valid quantity for this food.");
    }
    for (const key of ["kcal", "proteinG", "carbsG", "fatG"] as const) {
      if (
        values[key].trim() === "" ||
        !Number.isFinite(numeric[key]) ||
        numeric[key] < 0
      ) {
        return setError("Nutrition values must be zero or more.");
      }
    }
    startTransition(async () => {
      const result = await onSubmit({
        name: values.name.trim(),
        unit: values.unit,
        meal: values.meal,
        ...numeric,
      });
      if (result.ok) onDone(result.message ?? "Saved");
      else fail(result);
    });
  }

  function remove() {
    if (!onRemove) return;
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    startTransition(async () => {
      const result = await onRemove();
      if (result.ok) onDone(result.message ?? "Entry removed", true);
      else fail(result);
    });
  }

  const nutrient = (
    key: "kcal" | "proteinG" | "carbsG" | "fatG",
    label: string,
  ) => (
    <Field
      key={key}
      label={label}
      name={key}
      type="number"
      inputMode="decimal"
      min="0"
      step="any"
      required
      value={values[key]}
      onChange={set(key)}
    />
  );

  return (
    <form className="form-stack" onSubmit={submit} noValidate>
      <p className="note">
        {formatShortDate(date)} · Enter the nutrition values for the quantity
        below.
      </p>
      <div className="form-grid">
        <Field
          wide
          label="Food name"
          name="name"
          type="text"
          required
          value={values.name}
          onChange={set("name")}
        />
        <Field
          label="Quantity"
          name="amount"
          type="number"
          inputMode="decimal"
          min="0.01"
          step="any"
          required
          value={values.amount}
          onChange={set("amount")}
        />
        <label className="field">
          <span>Unit</span>
          <select name="unit" value={values.unit} onChange={set("unit")}>
            {(Object.keys(UNIT_NAMES) as QuantityUnit[]).map((value) => (
              <option key={value} value={value}>
                {UNIT_NAMES[value]}
              </option>
            ))}
          </select>
        </label>
        {nutrient("kcal", "Calories (kcal)")}
        {nutrient("proteinG", "Protein (g)")}
        {nutrient("carbsG", "Carbs (g)")}
        {nutrient("fatG", "Fat (g)")}
        <label className="field wide">
          <span>Meal</span>
          <select name="meal" value={values.meal} onChange={set("meal")}>
            {MEALS.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      </div>
      <ErrorLine error={error} code={code} date={date} />
      <div className="form-actions">
        {onRemove ? (
          <button
            type="button"
            className="btn quiet danger"
            onClick={remove}
            disabled={pending}
          >
            {confirmRemove ? "Confirm remove" : "Remove"}
          </button>
        ) : onBack ? (
          <button type="button" className="btn quiet" onClick={onBack}>
            Back
          </button>
        ) : null}
        <button type="submit" className="btn primary right" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
