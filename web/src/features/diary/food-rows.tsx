"use client";

import { useId, useState } from "react";
import { Icon } from "@/components/icon";
import {
  displayName,
  type FoodRow,
  glyphForName,
  unitLabel,
} from "@/lib/foods/reference";
import { formatNumber } from "@/lib/nutrition/format";

/** Client-side search over the owner's small library (Thai or English). */
function normalize(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase().trim();
}

export function filterFoods(foods: FoodRow[], query: string): FoodRow[] {
  const needle = normalize(query);
  if (!needle) return foods;
  return foods.filter((food) =>
    [food.name, food.brand ?? "", ...(food.aliases ?? [])].some((value) =>
      normalize(value).includes(needle),
    ),
  );
}

export function FoodRows({
  foods,
  onPick,
}: {
  foods: FoodRow[];
  onPick: (food: FoodRow) => void;
}) {
  if (foods.length === 0) return <p className="empty">No matching foods.</p>;
  return (
    <>
      {foods.map((food) => (
        <button
          type="button"
          className="row"
          key={food.id}
          onClick={() => onPick(food)}
        >
          <span className="row-icon">
            <Icon name={glyphForName(food.name, food.aliases ?? [])} />
          </span>
          <span className="row-name">
            {displayName(food)}
            <small>
              {[
                `Per ${formatNumber(food.basis_amount)} ${unitLabel(food.basis_unit)}`,
                food.weight_state === "raw"
                  ? "Raw"
                  : food.weight_state === "cooked"
                    ? "Cooked"
                    : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </span>
          <span className="row-number">
            {formatNumber(food.kcal_per_basis)} <small>kcal</small>
          </span>
          <Icon name="right" />
        </button>
      ))}
    </>
  );
}

export function SearchBox({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <label className="search" htmlFor={id}>
      <Icon name="search" />
      <span className="sr">{label}</span>
      <input
        id={id}
        type="search"
        placeholder={label}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function FoodPicker({
  foods,
  onPick,
}: {
  foods: FoodRow[];
  onPick: (food: FoodRow) => void;
}) {
  const [query, setQuery] = useState("");
  return (
    <>
      <SearchBox
        label="Search Thai or English"
        value={query}
        onChange={setQuery}
      />
      <div className="rows sheet-list">
        <FoodRows foods={filterFoods(foods, query)} onPick={onPick} />
      </div>
    </>
  );
}
