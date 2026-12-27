"use client";

import { useCallback, useMemo } from "react";
import { type FoodRow, foodRowToReference } from "@/lib/foods/reference";
import { calculateNutrition } from "@/lib/nutrition/calculate";
import type { QuantityUnit } from "@/lib/nutrition/types";
import { addEntryAction } from "./actions";
import { QuantityEntryForm } from "./entry-forms";

const UNITS: QuantityUnit[] = ["g", "piece", "serving"];

/** Log a saved food on a date: shows the units the food can actually convert. */
export function FoodLogForm({
  food,
  date,
  dateEditable,
  onBack,
  onDone,
}: {
  food: FoodRow;
  date: string;
  dateEditable: boolean;
  onBack?: () => void;
  onDone: (message: string) => void;
}) {
  const reference = useMemo(() => foodRowToReference(food), [food]);
  const units = useMemo(
    () =>
      UNITS.filter(
        (unit) => calculateNutrition(reference, { amount: 1, unit }) !== null,
      ),
    [reference],
  );
  const compute = useCallback(
    (amount: number, unit: QuantityUnit) =>
      calculateNutrition(reference, { amount, unit }),
    [reference],
  );

  return (
    <QuantityEntryForm
      units={units}
      initial={{
        date,
        amount: food.basis_amount,
        unit: food.basis_unit,
        meal: "Lunch",
      }}
      compute={compute}
      dateEditable={dateEditable}
      submitLabel="Add to diary"
      onBack={onBack}
      onDone={onDone}
      onSubmit={(values) =>
        addEntryAction({
          kind: "food",
          date: values.date,
          mealCategory: values.meal,
          foodId: food.id,
          quantity: { amount: values.amount, unit: values.unit },
        })
      }
    />
  );
}
