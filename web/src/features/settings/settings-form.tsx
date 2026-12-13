"use client";

import { type FormEvent, useState, useTransition } from "react";
import { Field } from "@/components/field";
import { useNotice } from "@/features/diary/use-notice";
import { saveSettingsAction } from "./actions";

type Profile = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  referenceTdeeKcal: number;
};

export type SettingsValues = {
  training: Profile;
  rest: Profile;
  estimatedBmrKcal: number;
  baselineSteps: number;
};

const FIELDS: Array<[keyof Profile, string]> = [
  ["kcal", "Calories (kcal)"],
  ["proteinG", "Protein (g)"],
  ["carbsG", "Carbs (g)"],
  ["fatG", "Fat (g)"],
  ["referenceTdeeKcal", "Reference TDEE (kcal)"],
];

function toText(values: SettingsValues): Record<string, string> {
  const out: Record<string, string> = {
    estimatedBmrKcal: String(values.estimatedBmrKcal),
    baselineSteps: String(values.baselineSteps),
  };
  for (const type of ["training", "rest"] as const) {
    for (const [key] of FIELDS)
      out[`${type}.${key}`] = String(values[type][key]);
  }
  return out;
}

/** Targets and reference values; every field is independently editable. */
export function SettingsForm({ initial }: { initial: SettingsValues }) {
  const [text, setText] = useState(() => toText(initial));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { notify, notice } = useNotice();

  const set = (key: string) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setText((current) => ({ ...current, [key]: event.target.value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const read = (key: string) =>
      text[key]?.trim() === "" ? Number.NaN : Number(text[key]);
    const profile = (type: "training" | "rest") => ({
      kcal: read(`${type}.kcal`),
      proteinG: read(`${type}.proteinG`),
      carbsG: read(`${type}.carbsG`),
      fatG: read(`${type}.fatG`),
      referenceTdeeKcal: read(`${type}.referenceTdeeKcal`),
    });
    startTransition(async () => {
      const result = await saveSettingsAction({
        training: profile("training"),
        rest: profile("rest"),
        settings: {
          estimatedBmrKcal: read("estimatedBmrKcal"),
          baselineSteps: read("baselineSteps"),
        },
      });
      if (result.ok) notify(result.message ?? "Settings saved");
      else setError(result.error ?? "Could not save settings.");
    });
  }

  return (
    <form className="form-stack" onSubmit={submit} noValidate>
      {(["training", "rest"] as const).map((type) => (
        <section className="panel" key={type}>
          <h2>{type === "training" ? "Training day" : "Rest day"}</h2>
          <div className="form-grid">
            {FIELDS.map(([key, label]) => (
              <Field
                key={key}
                label={label}
                name={`${type}.${key}`}
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                required
                value={text[`${type}.${key}`]}
                onChange={set(`${type}.${key}`)}
              />
            ))}
          </div>
        </section>
      ))}
      <section className="panel">
        <h2>Activity reference</h2>
        <div className="form-grid">
          <Field
            label="Estimated BMR (kcal)"
            name="estimatedBmrKcal"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            required
            value={text.estimatedBmrKcal}
            onChange={set("estimatedBmrKcal")}
          />
          <Field
            label="Baseline steps"
            name="baselineSteps"
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            required
            value={text.baselineSteps}
            onChange={set("baselineSteps")}
          />
        </div>
      </section>
      <p className="note">
        Calorie targets and macro targets are edited independently: changing
        calories does not recalculate your macros, and the other way round.
        Saved targets apply when a day type is selected or reselected; days you
        already set keep their snapshot.
      </p>
      <p className="error" role="alert">
        {error}
      </p>
      <div className="form-actions">
        <button type="submit" className="btn primary right" disabled={pending}>
          {pending ? "Saving…" : "Save settings"}
        </button>
      </div>
      {notice}
    </form>
  );
}
