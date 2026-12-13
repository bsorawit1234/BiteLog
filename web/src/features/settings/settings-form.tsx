"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { Field } from "@/components/field";
import { useNotice } from "@/features/diary/use-notice";
import type {
  SettingsPatch,
  TargetProfilePatch,
} from "@/lib/targets/repository";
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

const MAX_INT32 = 2_147_483_647;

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

function parseFieldValue(
  raw: string | undefined,
  label: string,
  integerOnly = false,
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = (raw ?? "").trim();
  if (trimmed === "") {
    return {
      ok: false,
      error: `${label} must be ${integerOnly ? "a non-negative integer" : "a non-negative number"}.`,
    };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) {
    return {
      ok: false,
      error: `${label} must be ${integerOnly ? "a non-negative integer" : "a non-negative number"}.`,
    };
  }
  if (integerOnly && (!Number.isInteger(value) || value > MAX_INT32)) {
    return { ok: false, error: `${label} must be a non-negative integer.` };
  }
  return { ok: true, value };
}

/**
 * Targets and reference values; every field is independently editable.
 * Only fields actually changed relative to the saved baseline are submitted,
 * so concurrent disjoint edits from another session are preserved.
 */
export function SettingsForm({ initial }: { initial: SettingsValues }) {
  const router = useRouter();
  const [baseline, setBaseline] = useState<SettingsValues>(initial);
  const [text, setText] = useState(() => toText(initial));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { notify, notice } = useNotice();

  const set = (key: string) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setText((current) => ({ ...current, [key]: event.target.value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setError(null);

    const baselineText = toText(baseline);
    const trainingPatch: TargetProfilePatch = {};
    const restPatch: TargetProfilePatch = {};
    const settingsPatch: SettingsPatch = {};
    let changedCount = 0;

    for (const type of ["training", "rest"] as const) {
      const targetPatch = type === "training" ? trainingPatch : restPatch;
      const prefix = type === "training" ? "Training" : "Rest";
      for (const [key, label] of FIELDS) {
        const fieldKey = `${type}.${key}`;
        if ((text[fieldKey] ?? "").trim() === baselineText[fieldKey]) continue;
        const parsed = parseFieldValue(text[fieldKey], `${prefix} ${label}`);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        if (parsed.value === baseline[type][key]) continue;
        targetPatch[key] = parsed.value;
        changedCount += 1;
      }
    }

    if (
      (text.estimatedBmrKcal ?? "").trim() !== baselineText.estimatedBmrKcal
    ) {
      const parsed = parseFieldValue(
        text.estimatedBmrKcal,
        "Estimated BMR (kcal)",
      );
      if (!parsed.ok) {
        setError(parsed.error);
        return;
      }
      if (parsed.value !== baseline.estimatedBmrKcal) {
        settingsPatch.estimatedBmrKcal = parsed.value;
        changedCount += 1;
      }
    }

    if ((text.baselineSteps ?? "").trim() !== baselineText.baselineSteps) {
      const parsed = parseFieldValue(
        text.baselineSteps,
        "Baseline steps",
        true,
      );
      if (!parsed.ok) {
        setError(parsed.error);
        return;
      }
      if (parsed.value !== baseline.baselineSteps) {
        settingsPatch.baselineSteps = parsed.value;
        changedCount += 1;
      }
    }

    if (changedCount === 0) {
      notify("No changes to save");
      return;
    }

    startTransition(async () => {
      const result = await saveSettingsAction({
        training: trainingPatch,
        rest: restPatch,
        settings: settingsPatch,
      });
      if (result.ok) {
        if (result.data) {
          setBaseline(result.data);
          setText(toText(result.data));
        } else {
          setBaseline((current) => ({
            training: { ...current.training, ...trainingPatch },
            rest: { ...current.rest, ...restPatch },
            estimatedBmrKcal:
              settingsPatch.estimatedBmrKcal ?? current.estimatedBmrKcal,
            baselineSteps: settingsPatch.baselineSteps ?? current.baselineSteps,
          }));
        }
        notify(result.message ?? "Settings saved");
        router.refresh();
      } else {
        setError(result.error ?? "Could not save settings.");
      }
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
                disabled={pending}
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
            disabled={pending}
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
            disabled={pending}
            value={text.baselineSteps}
            onChange={set("baselineSteps")}
          />
        </div>
      </section>
      <p className="note">
        Calorie targets and macro targets are edited independently: changing
        calories does not recalculate your macros, and the other way round.
        Saved targets apply when a day type is selected or when you choose Apply
        current targets on a day; days you already set keep their snapshot.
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
