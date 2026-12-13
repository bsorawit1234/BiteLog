"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { Sheet } from "@/components/sheet";
import { formatLongDate } from "@/lib/diary/date";
import { editableUnits, rescaleEntry } from "@/lib/diary/entry-math";
import type { EntryRow } from "@/lib/diary/repository";
import {
  displayName,
  type FoodRow,
  glyphForName,
  unitLabel,
} from "@/lib/foods/reference";
import { formatNumber } from "@/lib/nutrition/format";
import type { MealCategory, QuantityUnit } from "@/lib/nutrition/types";
import { addEntryAction, deleteEntryAction, editEntryAction } from "./actions";
import {
  ManualEntryForm,
  type ManualValues,
  MEALS,
  QuantityEntryForm,
} from "./entry-forms";
import { FoodLogForm } from "./food-log-form";
import { FoodPicker } from "./food-rows";
import { useNotice } from "./use-notice";

type Mode =
  | { type: "closed" }
  | { type: "pick" }
  | { type: "food"; food: FoodRow }
  | { type: "manual" }
  | { type: "edit"; entry: EntryRow };

function entryDetail(entry: EntryRow, showMeal: boolean): string {
  return [
    `${formatNumber(entry.quantity_amount)} ${unitLabel(entry.quantity_unit)}`,
    entry.weight_state === "raw"
      ? "Raw"
      : entry.weight_state === "cooked"
        ? "Cooked"
        : null,
    showMeal ? entry.meal_category : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function EntryRowButton({
  entry,
  showMeal,
  onOpen,
}: {
  entry: EntryRow;
  showMeal: boolean;
  onOpen: (entry: EntryRow) => void;
}) {
  return (
    <button type="button" className="row" onClick={() => onOpen(entry)}>
      <span className="row-icon">
        <Icon name={glyphForName(entry.name)} />
      </span>
      <span className="row-name">
        {displayName(entry)}
        <small>{entryDetail(entry, showMeal)}</small>
      </span>
      <span className="row-number">
        {formatNumber(entry.kcal_total)} <small>kcal</small>
      </span>
      <Icon name="right" />
    </button>
  );
}

/**
 * The day's entries with every write flow: pick a saved food, one-off manual
 * entry, edit quantity/meal, and remove. All writes target `date` (the date
 * selected in the page, not "now"), then refresh so Today and Diary re-render
 * from saved server data.
 */
export function DayEntries({
  date,
  entries,
  foods,
  dayReady,
  grouped,
  showExport,
}: {
  date: string;
  entries: EntryRow[];
  foods: FoodRow[];
  dayReady: boolean;
  grouped: boolean;
  showExport: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>({ type: "closed" });
  const { notify, notice } = useNotice();

  const logButton = useRef<HTMLButtonElement>(null);
  const focusAfterRemove = useRef(false);
  // A removed row cannot take focus back; hand it to the Log food button once
  // the refreshed entries arrive.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when entries change
  useEffect(() => {
    if (focusAfterRemove.current) {
      focusAfterRemove.current = false;
      logButton.current?.focus({ preventScroll: true });
    }
  }, [entries]);

  const close = useCallback(() => setMode({ type: "closed" }), []);
  const done = useCallback(
    (message: string, removed?: boolean) => {
      if (removed) focusAfterRemove.current = true;
      setMode({ type: "closed" });
      notify(message);
      router.refresh();
    },
    [notify, router],
  );
  const open = (entry: EntryRow) => setMode({ type: "edit", entry });

  const count = entries.length;
  const title =
    mode.type === "pick"
      ? "Log food"
      : mode.type === "food"
        ? displayName(mode.food)
        : mode.type === "manual"
          ? "Enter food manually"
          : mode.type === "edit"
            ? mode.entry.entry_kind === "food"
              ? "Edit entry"
              : "Edit manual entry"
            : "Log food";

  return (
    <>
      <div className="section-bar">
        <div>
          <h2>Meals</h2>
          <p>
            {count} {count === 1 ? "entry" : "entries"}
          </p>
        </div>
        <div className="tools">
          {showExport ? (
            <>
              <a
                className="btn quiet"
                href={`/api/export?date=${date}&format=csv`}
                download
              >
                <Icon name="download" />
                CSV
              </a>
              <a
                className="btn quiet"
                href={`/api/export?date=${date}&format=json`}
                download
              >
                <Icon name="download" />
                JSON
              </a>
            </>
          ) : null}
          <button
            type="button"
            ref={logButton}
            className="btn primary log-cta"
            disabled={!dayReady}
            aria-describedby={dayReady ? undefined : "day-type-hint"}
            onClick={() => setMode({ type: "pick" })}
          >
            <Icon name="plus" />
            Log food
          </button>
        </div>
      </div>
      {!dayReady ? (
        <p className="note" id="day-type-hint">
          Choose Training day or Rest day above before logging food for this
          date.
        </p>
      ) : null}

      <div className="rows">
        {count === 0 ? (
          <p className="empty">No meals logged for this day.</p>
        ) : grouped ? (
          MEALS.map((meal) => {
            const rows = entries.filter(
              (entry) => entry.meal_category === meal,
            );
            if (rows.length === 0) return null;
            const kcal = rows.reduce((sum, row) => sum + row.kcal_total, 0);
            return (
              <section key={meal} aria-label={meal}>
                <p
                  className="note"
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <strong>{meal}</strong>
                  <span>{formatNumber(kcal)} kcal</span>
                </p>
                {rows.map((entry) => (
                  <EntryRowButton
                    key={entry.id}
                    entry={entry}
                    showMeal={false}
                    onOpen={open}
                  />
                ))}
              </section>
            );
          })
        ) : (
          entries.map((entry) => (
            <EntryRowButton
              key={entry.id}
              entry={entry}
              showMeal
              onOpen={open}
            />
          ))
        )}
      </div>

      <Sheet open={mode.type !== "closed"} onClose={close} title={title}>
        {mode.type === "pick" ? (
          <>
            <p className="note">{formatLongDate(date)}</p>
            <FoodPicker
              foods={foods}
              onPick={(food) => setMode({ type: "food", food })}
            />
            <div className="sheet-actions">
              <button
                type="button"
                className="btn quiet"
                onClick={() => setMode({ type: "manual" })}
              >
                Enter food manually
              </button>
            </div>
          </>
        ) : null}
        {mode.type === "food" ? (
          <FoodLogForm
            key={mode.food.id}
            food={mode.food}
            date={date}
            dateEditable={false}
            onBack={() => setMode({ type: "pick" })}
            onDone={done}
          />
        ) : null}
        {mode.type === "manual" ? (
          <ManualEntryForm
            date={date}
            submitLabel="Add to diary"
            onBack={() => setMode({ type: "pick" })}
            onDone={done}
            onSubmit={(values) => addManual(date, values)}
          />
        ) : null}
        {mode.type === "edit" ? (
          <EditEntry
            key={mode.entry.id}
            entry={mode.entry}
            date={date}
            onDone={done}
          />
        ) : null}
      </Sheet>
      {notice}
    </>
  );
}

function addManual(date: string, values: ManualValues) {
  return addEntryAction({
    kind: "manual",
    date,
    mealCategory: values.meal,
    manual: {
      name: values.name,
      basis: { amount: values.amount, unit: values.unit },
      nutrients: {
        kcal: values.kcal,
        proteinG: values.proteinG,
        carbsG: values.carbsG,
        fatG: values.fatG,
      },
      source: "Manual entry",
    },
    quantity: { amount: values.amount, unit: values.unit },
  });
}

function EditEntry({
  entry,
  date,
  onDone,
}: {
  entry: EntryRow;
  date: string;
  onDone: (message: string, removed?: boolean) => void;
}) {
  const [replaceNutrition, setReplaceNutrition] = useState(false);
  const remove = () => deleteEntryAction(entry.id);
  const units = useMemo(() => editableUnits(entry), [entry]);
  const compute = useCallback(
    (amount: number, unit: QuantityUnit) =>
      rescaleEntry(entry, { amount, unit }),
    [entry],
  );
  const isManual = entry.entry_kind === "manual";

  if (isManual && replaceNutrition) {
    // Explicit nutritional edit: replacing values replaces the stored basis.
    return (
      <ManualEntryForm
        date={date}
        submitLabel="Save changes"
        initial={{
          name: entry.name,
          amount: String(entry.quantity_amount),
          unit: entry.quantity_unit,
          kcal: String(entry.kcal_total),
          proteinG: String(entry.protein_g_total),
          carbsG: String(entry.carbs_g_total),
          fatG: String(entry.fat_g_total),
          meal: entry.meal_category,
        }}
        onBack={() => setReplaceNutrition(false)}
        onDone={onDone}
        onSubmit={(values) =>
          editEntryAction(entry.id, {
            kind: "manual",
            mealCategory: values.meal,
            manual: {
              name: values.name,
              brand: entry.brand,
              weightState: entry.weight_state,
              basis: { amount: values.amount, unit: values.unit },
              nutrients: {
                kcal: values.kcal,
                proteinG: values.proteinG,
                carbsG: values.carbsG,
                fatG: values.fatG,
              },
              source: entry.source,
            },
            quantity: { amount: values.amount, unit: values.unit },
          })
        }
      />
    );
  }

  return (
    <>
      <p className="note">
        {formatNumber(entry.kcal_per_basis)} kcal per{" "}
        {formatNumber(entry.basis_amount)} {unitLabel(entry.basis_unit)} ·{" "}
        {entry.source} · saved with this entry
      </p>
      <QuantityEntryForm
        units={units}
        initial={{
          date,
          amount: entry.quantity_amount,
          unit: entry.quantity_unit,
          meal: entry.meal_category as MealCategory,
        }}
        compute={compute}
        dateEditable={false}
        submitLabel="Save changes"
        onRemove={remove}
        onDone={onDone}
        onSubmit={(values) =>
          editEntryAction(entry.id, {
            kind: "quantity",
            quantity: { amount: values.amount, unit: values.unit },
            mealCategory: values.meal,
          })
        }
      />
      {isManual ? (
        <div className="sheet-actions">
          <button
            type="button"
            className="btn quiet"
            onClick={() => setReplaceNutrition(true)}
          >
            Edit nutrition values
          </button>
        </div>
      ) : null}
    </>
  );
}
