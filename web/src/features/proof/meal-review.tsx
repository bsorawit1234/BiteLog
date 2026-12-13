"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ProviderUsage } from "@/lib/ai/provider";
import {
  PRICE_SCHEDULE_2026_12_13,
  summarizeUsage,
  type UsageAttempt,
} from "@/lib/ai/usage";
import { calculateNutrition } from "@/lib/nutrition/calculate";
import { formatNumber } from "@/lib/nutrition/format";
import type {
  FoodReference,
  Nutrients,
  QuantityUnit,
} from "@/lib/nutrition/types";

/**
 * Shared editable review flow for the Phase 0 proof of concept.
 *
 * The original input stays visible, every extracted item can be corrected
 * (food reference, amount, unit), totals recalculate locally with the same
 * deterministic module the tracker uses, and failures keep the form editable
 * with a retry that replaces — never duplicates — the result rows.
 */

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_IMAGE_SIDE_PX = 1600;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const UNITS: QuantityUnit[] = ["g", "piece", "serving"];

const REASON_LABELS: Record<string, string> = {
  "unknown-food": "Not in the food library",
  "brand-mismatch": "Brand does not match a saved reference",
  "ambiguous-weight-state": "Raw and cooked both match — choose one",
  "ambiguous-name": "Multiple references match",
  "weight-state-mismatch": "No reference with that raw/cooked state",
  "missing-quantity": "No quantity extracted",
  "unsupported-unit": "Unsupported unit",
  "invalid-amount": "Invalid amount",
  "incompatible-quantity": "This food has no conversion for that unit",
  "missing-name": "Missing name",
};

type RowState = {
  id: string;
  name: string;
  brand: string | null;
  weightState: "raw" | "cooked" | null;
  preparation: string | null;
  clarification: string | null;
  reasons: string[];
  status: "matched" | "needs-review";
  foodIndex: number | null;
  amount: string;
  unit: string;
  rawUnit: string | null;
  unsupportedUnit: string | null;
  nutrients: Nutrients | null;
  edited: boolean;
};

type ResultState = {
  mode: "text" | "image";
  candidates: RowState[];
};

type ErrorState = { kind: string; message: string } | null;

type Props = {
  foods: FoodReference[];
  aiConfigured: boolean;
};

function foodLabel(food: FoodReference): string {
  const name = [food.brand, food.name].filter(Boolean).join(" ");
  const state =
    food.weightState === "not-applicable" ? "" : ` · ${food.weightState}`;
  return `${name}${state} · per ${food.basis.amount} ${food.basis.unit}`;
}

function recomputeRow(row: RowState, foods: FoodReference[]): RowState {
  const food = row.foodIndex !== null ? foods[row.foodIndex] : undefined;
  const amount = Number(row.amount);
  const unitOk = (UNITS as string[]).includes(row.unit);
  let nutrients: Nutrients | null = null;
  if (
    food &&
    row.amount.trim() !== "" &&
    Number.isFinite(amount) &&
    amount > 0 &&
    unitOk
  ) {
    nutrients = calculateNutrition(food, {
      amount,
      unit: row.unit as QuantityUnit,
    });
  }
  const status = food && nutrients ? "matched" : "needs-review";
  return { ...row, nutrients, status };
}

function sumNutrients(rows: RowState[]): Nutrients {
  const total: Nutrients = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  for (const row of rows) {
    if (!row.nutrients) continue;
    total.kcal += row.nutrients.kcal;
    total.proteinG += row.nutrients.proteinG;
    total.carbsG += row.nutrients.carbsG;
    total.fatG += row.nutrients.fatG;
  }
  return total;
}

async function downscaleImage(
  file: File,
): Promise<{ blob: Blob; url: string } | null> {
  if (typeof createImageBitmap !== "function") return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null; // Browser cannot decode this photo (e.g. HEIC on some setups).
  }
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = Math.min(1, MAX_IMAGE_SIDE_PX / longest);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    let blob: Blob | null = null;
    if (typeof OffscreenCanvas === "function") {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d");
      if (context) {
        context.drawImage(bitmap, 0, 0, width, height);
        blob = await canvas.convertToBlob({
          type: "image/jpeg",
          quality: 0.85,
        });
      }
    } else if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (context) {
        context.drawImage(bitmap, 0, 0, width, height);
        blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((result) => resolve(result), "image/jpeg", 0.85),
        );
      }
    }
    if (blob && blob.size <= MAX_IMAGE_BYTES) {
      return { blob, url: URL.createObjectURL(blob) };
    }
    return null;
  } finally {
    bitmap.close();
  }
}

export function MealReview({ foods, aiConfigured }: Props) {
  const [mode, setMode] = useState<"text" | "photo">("text");
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<{
    blob: Blob;
    url: string;
    name: string;
  } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorState>(null);
  const [result, setResult] = useState<ResultState | null>(null);
  const [attempts, setAttempts] = useState<UsageAttempt[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (photo) URL.revokeObjectURL(photo.url);
    };
  }, [photo]);

  const totals = useMemo(
    () => (result ? sumNutrients(result.candidates) : null),
    [result],
  );
  const usageSummary = useMemo(
    () => summarizeUsage(attempts, PRICE_SCHEDULE_2026_12_13),
    [attempts],
  );

  async function handleFileSelected(file: File | null) {
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto(null);
    setPhotoError(null);
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setPhotoError(
        `“${file.type || file.name}” is not supported. Choose a JPEG, PNG or WebP photo. On iPhone, use Photos > Share (exports JPEG), or enable Settings > Camera > Formats > Most Compatible.`,
      );
      return;
    }

    // Resize the longest side to at most 1600 px where the browser can decode.
    const downscaled = await downscaleImage(file);
    if (downscaled) {
      setPhoto({ blob: downscaled.blob, url: downscaled.url, name: file.name });
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setPhotoError(
        "This photo is larger than 3 MiB and the browser could not resize it. Choose a smaller JPEG, PNG or WebP photo.",
      );
      return;
    }
    // Undecodable but within limits: send the original; the server verifies
    // the encoded bytes and rejects what it cannot trust.
    setPhoto({ blob: file, url: URL.createObjectURL(file), name: file.name });
  }

  function recordAttempt(
    status: UsageAttempt["status"],
    started: number,
    usage?: ProviderUsage,
  ) {
    const elapsedMs =
      usage?.elapsedMs ?? Math.round(performance.now() - started);
    setAttempts((previous) => [
      ...previous,
      {
        status,
        provider: usage?.provider ?? (aiConfigured ? "openai" : "fake"),
        model: usage?.model ?? "unknown",
        elapsedMs,
        inputTokens: usage?.inputTokens ?? null,
        cachedInputTokens: usage?.cachedInputTokens ?? null,
        outputTokens: usage?.outputTokens ?? null,
      },
    ]);
  }

  async function analyze() {
    if (busy) return;
    if (mode === "text" && !text.trim()) {
      setError({ kind: "validation", message: "Describe a meal to analyze." });
      return;
    }
    if (mode === "photo" && !photo) {
      setError({ kind: "validation", message: "Choose a photo to analyze." });
      return;
    }
    setBusy(true);
    setError(null);

    let body: BodyInit;
    let headers: HeadersInit | undefined;
    if (mode === "text") {
      body = JSON.stringify({ kind: "text", text });
      headers = { "content-type": "application/json" };
    } else {
      const form = new FormData();
      const blob = photo?.blob as Blob;
      const type =
        mode === "photo" && photo?.blob.type ? photo.blob.type : "image/jpeg";
      form.set("image", new File([blob], photo?.name ?? "meal.jpg", { type }));
      body = form;
    }

    const started = performance.now();
    try {
      const response = await fetch("/api/proof/analyze", {
        method: "POST",
        headers,
        body,
      });
      const payload = await response.json();
      if (!payload.ok) {
        recordAttempt(payload.error?.kind ?? "error", started, payload.usage);
        setError(
          payload.error ?? {
            kind: "other",
            message: "Meal analysis failed. Please retry.",
          },
        );
        return;
      }
      recordAttempt("success", started, payload.usage);
      // Replace the previous result so a retry never duplicates rows.
      setResult({
        mode: payload.mode,
        candidates: (
          payload.candidates as Array<{
            id: string;
            status: "matched" | "needs-review";
            reasons: string[];
            name: string;
            brand: string | null;
            weightState: "raw" | "cooked" | null;
            preparation: string | null;
            clarification: string | null;
            foodIndex: number | null;
            quantity: { amount: number; unit: string } | null;
            rawUnit: string | null;
            unsupportedUnit: string | null;
            nutrients: Nutrients | null;
          }>
        ).map((candidate) => ({
          ...candidate,
          amount: candidate.quantity ? String(candidate.quantity.amount) : "",
          unit: candidate.quantity?.unit ?? "",
          edited: false,
        })),
      });
    } catch {
      recordAttempt("error", started);
      setError({
        kind: "network",
        message:
          "Could not reach the analysis endpoint. Check the dev server and retry.",
      });
    } finally {
      setBusy(false);
    }
  }

  function updateRow(id: string, patch: Partial<RowState>) {
    setResult((current) => {
      if (!current) return current;
      return {
        ...current,
        candidates: current.candidates.map((row) => {
          if (row.id !== id) return row;
          const next: RowState = { ...row, ...patch, edited: true };
          if (
            patch.foodIndex !== undefined &&
            patch.foodIndex !== row.foodIndex
          ) {
            const food =
              patch.foodIndex !== null ? foods[patch.foodIndex] : undefined;
            if (food) {
              if (!next.amount.trim()) next.amount = String(food.basis.amount);
              if (!(UNITS as string[]).includes(next.unit))
                next.unit = food.basis.unit;
            }
          }
          return recomputeRow(next, foods);
        }),
      };
    });
  }

  return (
    <div className="form-stack">
      {!aiConfigured && (
        <p className="note" role="note">
          <strong>No OpenAI key configured.</strong> The local fake provider is
          answering instead, so results are deterministic demo data — not model
          output. Set <code>OPENAI_API_KEY</code> (and optionally{" "}
          <code>OPENAI_MODEL</code>) in <code>web/.env.local</code> to test the
          live integration.
        </p>
      )}

      <section className="panel" aria-labelledby="proof-input-title">
        <h2 id="proof-input-title">Meal input</h2>
        <div
          className="tools"
          style={{ margin: "12px 0 16px" }}
          role="toolbar"
          aria-label="Input mode"
        >
          <button
            type="button"
            className={`btn${mode === "text" ? " primary" : ""}`}
            aria-pressed={mode === "text"}
            onClick={() => setMode("text")}
          >
            Text
          </button>
          <button
            type="button"
            className={`btn${mode === "photo" ? " primary" : ""}`}
            aria-pressed={mode === "photo"}
            onClick={() => setMode("photo")}
          >
            Photo
          </button>
        </div>

        {mode === "text" ? (
          <label className="field">
            <span>Describe the meal in Thai or English</span>
            <textarea
              name="meal-text"
              rows={3}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="ข้าวสุก 200 กรัม ไข่ 3 ฟอง"
            />
          </label>
        ) : (
          <div className="form-stack" style={{ gap: 12 }}>
            <label className="field">
              <span>Meal photo (JPEG, PNG or WebP, up to 3 MiB)</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) =>
                  handleFileSelected(event.target.files?.[0] ?? null)
                }
              />
            </label>
            {photo && (
              // biome-ignore lint/performance/noImgElement: local preview of the user's own file
              <img
                src={photo.url}
                alt="Selected meal"
                style={{
                  maxWidth: "100%",
                  maxHeight: 240,
                  borderRadius: 14,
                  border: "1px solid var(--line)",
                }}
              />
            )}
            {photoError && (
              <p className="error" role="alert">
                {photoError}
              </p>
            )}
            <p className="note">
              The longest side is resized to at most 1,600 px in the browser
              before upload. The photo is analyzed in memory and never stored.
            </p>
          </div>
        )}

        <div className="form-actions" style={{ marginTop: 16 }}>
          <p className="note">{busy ? "Analyzing…" : "Ready to analyze."}</p>
          <button
            type="button"
            className="btn primary right"
            onClick={analyze}
            disabled={busy}
          >
            {busy ? "Analyzing…" : result ? "Analyze again" : "Analyze meal"}
          </button>
        </div>
        <p className="error" role="alert">
          {error
            ? `${error.message}${
                error.kind === "timeout" ||
                error.kind === "network" ||
                error.kind === "other"
                  ? " Your input is preserved — retry when ready."
                  : ""
              }`
            : ""}
        </p>
      </section>

      {result && (
        <section
          className="panel"
          aria-labelledby="proof-result-title"
          aria-live="polite"
        >
          <div className="panel-title">
            <h2 id="proof-result-title">Review candidates</h2>
            {result.mode === "image" && (
              <span className="muted" style={{ color: "var(--over)" }}>
                Estimated from photo
              </span>
            )}
          </div>

          {result.candidates.length === 0 && (
            <p className="empty">No items were extracted from this input.</p>
          )}

          <div className="form-stack" style={{ gap: 12 }}>
            {result.candidates.map((row) => {
              const food = row.foodIndex !== null ? foods[row.foodIndex] : null;
              return (
                <div
                  key={row.id}
                  className="panel"
                  style={{ background: "var(--raised)", padding: 16 }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                      alignItems: "baseline",
                    }}
                  >
                    <h3>
                      {row.name}
                      {row.brand ? ` · ${row.brand}` : ""}
                      {row.edited && (
                        <span className="muted" style={{ fontWeight: 400 }}>
                          {" "}
                          (edited)
                        </span>
                      )}
                    </h3>
                    <span
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 650,
                        color:
                          row.status === "matched"
                            ? "var(--lime)"
                            : "var(--over)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {row.status === "matched" ? "Matched" : "Needs review"}
                    </span>
                  </div>

                  {(row.clarification ||
                    row.preparation ||
                    row.weightState) && (
                    <p className="note" style={{ marginTop: 4 }}>
                      {[row.weightState, row.preparation, row.clarification]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}

                  <div className="form-grid" style={{ marginTop: 12 }}>
                    <label className="field wide">
                      <span>Food reference</span>
                      <select
                        value={row.foodIndex ?? ""}
                        onChange={(event) =>
                          updateRow(row.id, {
                            foodIndex:
                              event.target.value === ""
                                ? null
                                : Number(event.target.value),
                          })
                        }
                      >
                        <option value="">Not in library (manual review)</option>
                        {foods.map((candidate, index) => (
                          <option
                            key={`${candidate.name}-${candidate.weightState}`}
                            value={index}
                          >
                            {foodLabel(candidate)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>Amount</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.amount}
                        onChange={(event) =>
                          updateRow(row.id, { amount: event.target.value })
                        }
                      />
                    </label>
                    <label className="field">
                      <span>Unit</span>
                      <select
                        value={row.unit}
                        onChange={(event) =>
                          updateRow(row.id, { unit: event.target.value })
                        }
                      >
                        <option value="" disabled>
                          {row.rawUnit &&
                          !(UNITS as string[]).includes(row.unit)
                            ? `Unsupported: ${row.rawUnit}`
                            : "Choose unit"}
                        </option>
                        {UNITS.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit === "g"
                              ? "Grams"
                              : unit === "piece"
                                ? "Pieces"
                                : "Servings"}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="sheet-totals" style={{ marginTop: 12 }}>
                    {row.nutrients ? (
                      <>
                        <strong>{formatNumber(row.nutrients.kcal)} kcal</strong>
                        <span>
                          P {formatNumber(row.nutrients.proteinG)} g · C{" "}
                          {formatNumber(row.nutrients.carbsG)} g · F{" "}
                          {formatNumber(row.nutrients.fatG)} g
                        </span>
                      </>
                    ) : (
                      <span>
                        {food
                          ? "Set a valid amount and a supported unit to see totals."
                          : "Choose a food reference to calculate totals."}
                      </span>
                    )}
                  </div>

                  {food && (
                    <p className="note" style={{ marginTop: 8 }}>
                      Basis: {formatNumber(food.nutrients.kcal)} kcal per{" "}
                      {food.basis.amount} {food.basis.unit} · Source:{" "}
                      {food.source}
                    </p>
                  )}
                  {row.reasons.length > 0 && (
                    <ul
                      className="note"
                      style={{ margin: "8px 0 0", paddingLeft: 18 }}
                    >
                      {row.reasons.map((reason) => (
                        <li key={reason}>{REASON_LABELS[reason] ?? reason}</li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>

          {totals && (
            <div className="sheet-totals" style={{ marginTop: 16 }}>
              <strong>{formatNumber(totals.kcal)} kcal total</strong>
              <span>
                P {formatNumber(totals.proteinG)} g · C{" "}
                {formatNumber(totals.carbsG)} g · F {formatNumber(totals.fatG)}{" "}
                g{" · "}
                {result.candidates.filter((row) => row.nutrients).length} of{" "}
                {result.candidates.length} items calculated
              </span>
            </div>
          )}
        </section>
      )}

      {attempts.length > 0 && (
        <section className="panel" aria-labelledby="proof-usage-title">
          <div className="panel-title">
            <h2 id="proof-usage-title">Measured usage (this session)</h2>
            <span className="muted">
              prices as of {usageSummary.priceScheduleAsOf}
            </span>
          </div>
          <dl className="energy-stats">
            <div>
              <dt>Attempts</dt>
              <dd>
                {usageSummary.attempts}{" "}
                <span>({usageSummary.successful} successful)</span>
              </dd>
            </div>
            <div>
              <dt>Total latency</dt>
              <dd>
                {formatNumber(usageSummary.totalElapsedMs)} <span>ms</span>
              </dd>
            </div>
            <div>
              <dt>Tokens (in / cached / out)</dt>
              <dd>
                {usageSummary.tokens.unknown ? (
                  <span>
                    {usageSummary.tokens.input} /{" "}
                    {usageSummary.tokens.cachedInput} /{" "}
                    {usageSummary.tokens.output}{" "}
                    <span className="muted">(partly unknown)</span>
                  </span>
                ) : (
                  <>
                    {usageSummary.tokens.input} /{" "}
                    {usageSummary.tokens.cachedInput} /{" "}
                    {usageSummary.tokens.output}
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt>Estimated cost (token-derived)</dt>
              <dd>
                {usageSummary.estimatedCostUsd === null
                  ? "Unknown"
                  : `$${usageSummary.estimatedCostUsd.toFixed(6)}`}{" "}
                {!usageSummary.costComplete && (
                  <span className="muted">
                    (incomplete — some attempts unknown)
                  </span>
                )}
              </dd>
            </div>
          </dl>
          <p className="note" style={{ marginTop: 12 }}>
            Estimates use dated public list prices and are kept separate from
            provider billing totals. Unavailable usage is treated as unknown,
            never zero.
          </p>
        </section>
      )}
    </div>
  );
}
