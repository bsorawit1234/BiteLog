"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { Sheet } from "@/components/sheet";
import { FoodLogForm } from "@/features/diary/food-log-form";
import { FoodRows, filterFoods, SearchBox } from "@/features/diary/food-rows";
import { useNotice } from "@/features/diary/use-notice";
import { displayName, type FoodRow, unitLabel } from "@/lib/foods/reference";
import { formatNumber } from "@/lib/nutrition/format";
import { FoodForm } from "./food-form";

type Mode =
  | { type: "closed" }
  | { type: "new" }
  | { type: "details"; food: FoodRow }
  | { type: "edit"; food: FoodRow }
  | { type: "log"; food: FoodRow };

/** Foods library: search, create/edit, and Log to a chosen date. */
export function FoodsView({
  foods,
  date,
}: {
  foods: FoodRow[];
  /** The diary date carried through navigation; pre-fills the Log date. */
  date: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>({ type: "closed" });
  const { notify, notice } = useNotice();

  const done = (message: string) => {
    setMode({ type: "closed" });
    notify(message);
    router.refresh();
  };

  const title =
    mode.type === "new"
      ? "Add saved food"
      : mode.type === "edit"
        ? "Edit saved food"
        : mode.type === "details" || mode.type === "log"
          ? displayName(mode.food)
          : "Food";

  return (
    <>
      <div className="filters">
        <SearchBox label="Search foods" value={query} onChange={setQuery} />
        <button
          type="button"
          className="btn primary"
          onClick={() => setMode({ type: "new" })}
        >
          <Icon name="plus" />
          Add food
        </button>
      </div>
      <div className="rows">
        {foods.length === 0 ? (
          <p className="empty">
            No saved foods yet. Add one from a package label or your own
            estimate.
          </p>
        ) : (
          <FoodRows
            foods={filterFoods(foods, query)}
            onPick={(food) => setMode({ type: "details", food })}
          />
        )}
      </div>

      <Sheet
        open={mode.type !== "closed"}
        onClose={() => setMode({ type: "closed" })}
        title={title}
      >
        {mode.type === "new" ? <FoodForm onDone={done} /> : null}
        {mode.type === "edit" ? (
          <FoodForm key={mode.food.id} food={mode.food} onDone={done} />
        ) : null}
        {mode.type === "details" ? (
          <>
            <p className="note">
              Per {formatNumber(mode.food.basis_amount)}{" "}
              {unitLabel(mode.food.basis_unit)}
              {mode.food.weight_state !== "not-applicable"
                ? ` · ${mode.food.weight_state === "raw" ? "Raw" : "Cooked"} weight`
                : ""}
              {mode.food.preparation ? ` · ${mode.food.preparation}` : ""} ·{" "}
              {mode.food.source}
            </p>
            <div className="sheet-totals">
              <strong>{formatNumber(mode.food.kcal_per_basis)} kcal</strong>
              <span>
                Protein {formatNumber(mode.food.protein_g_per_basis)} g · Carbs{" "}
                {formatNumber(mode.food.carbs_g_per_basis)} g · Fat{" "}
                {formatNumber(mode.food.fat_g_per_basis)} g
              </span>
            </div>
            <div className="sheet-actions">
              <button
                type="button"
                className="btn quiet"
                onClick={() => setMode({ type: "edit", food: mode.food })}
              >
                Edit food
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => setMode({ type: "log", food: mode.food })}
              >
                <Icon name="plus" />
                Log
              </button>
            </div>
          </>
        ) : null}
        {mode.type === "log" ? (
          <>
            <p className="note">
              Per {formatNumber(mode.food.basis_amount)}{" "}
              {unitLabel(mode.food.basis_unit)} ·{" "}
              {formatNumber(mode.food.kcal_per_basis)} kcal · {mode.food.source}
            </p>
            <FoodLogForm
              key={mode.food.id}
              food={mode.food}
              date={date}
              dateEditable
              onBack={() => setMode({ type: "details", food: mode.food })}
              onDone={done}
            />
          </>
        ) : null}
      </Sheet>
      {notice}
    </>
  );
}
