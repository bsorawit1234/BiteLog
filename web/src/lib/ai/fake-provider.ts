import { FIXTURE_FOODS } from "@/lib/nutrition/fixtures";
import { normalizeText, normalizeUnit } from "@/lib/nutrition/match";
import type { FoodReference } from "@/lib/nutrition/types";
import type { FakeProviderMode } from "./provider";
import {
  type MealAnalysisResult,
  type MealInput,
  type MealProvider,
  ProviderError,
} from "./provider";
import type { ExtractedItem } from "./schema";

/**
 * Deterministic local provider used for tests and for running the Phase 0
 * review flow without API credentials. Results are always labelled
 * `provider: "fake"` so they are never mistaken for a live model response.
 *
 * Text parsing recognizes the fixture foods by Thai or English name/alias and
 * pairs each item with the nearest quantity expression, which handles both
 * Thai order ("ข้าวสุก 200 กรัม") and English order ("200 grams of cooked
 * rice", "three eggs"). Unknown foods and missing quantities stay unresolved
 * with a clarification, exercising the needs-review path.
 */

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

const UNIT_WORDS = [
  "กรัม",
  "กิโลกรัม",
  "ฟอง",
  "ชิ้น",
  "ลูก",
  "ที่",
  "จาน",
  "ถ้วย",
  "grams",
  "gram",
  "g",
  "kg",
  "pieces",
  "piece",
  "servings",
  "serving",
  "cups",
  "cup",
];

const NUMBER_ALTERNATION = Object.keys(NUMBER_WORDS).join("|");
const UNIT_ALTERNATION = UNIT_WORDS.join("|");
const QUANTITY_RE = new RegExp(
  `(?<amount>\\d+(?:\\.\\d+)?|\\b(?:${NUMBER_ALTERNATION})\\b)(?:\\s*(?<unit>${UNIT_ALTERNATION}))?(?![\\w\\u0E00-\\u0E7F])`,
  "gi",
);

type Span = { start: number; end: number };
type QuantityHit = Span & { amount: number; unit: string };
type AliasHit = Span & { alias: string; foods: FoodReference[] };

function findAllQuantities(text: string): QuantityHit[] {
  const hits: QuantityHit[] = [];
  for (const match of text.matchAll(QUANTITY_RE)) {
    const word = match.groups?.amount?.toLowerCase() ?? "";
    const amount = Number.isFinite(Number(word))
      ? Number(word)
      : (NUMBER_WORDS[word] ?? Number.NaN);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    hits.push({
      start: match.index ?? 0,
      end: (match.index ?? 0) + match[0].length,
      amount,
      unit: match.groups?.unit ?? "",
    });
  }
  return hits;
}

function findAllAliases(lowerText: string): AliasHit[] {
  const hits: AliasHit[] = [];
  for (const food of FIXTURE_FOODS) {
    for (const name of [food.name, ...food.aliases]) {
      const alias = normalizeText(name);
      if (alias.length < 2) continue;
      let from = 0;
      for (;;) {
        const found = lowerText.indexOf(alias, from);
        if (found < 0) break;
        hits.push({
          start: found,
          end: found + alias.length,
          alias,
          foods: [],
        });
        from = found + alias.length;
      }
    }
  }
  // Merge duplicate spans (same position, e.g. "ข้าวสุก" vs "ข้าว") keeping
  // the longest alias, and collect every food each alias maps to.
  const merged: AliasHit[] = [];
  for (const hit of hits) {
    const foods = FIXTURE_FOODS.filter((food) =>
      [food.name, ...food.aliases].map(normalizeText).includes(hit.alias),
    );
    const overlap = merged.find(
      (existing) => hit.start < existing.end && hit.end > existing.start,
    );
    if (!overlap) {
      merged.push({ ...hit, foods });
      continue;
    }
    const longer = hit.end - hit.start > overlap.end - overlap.start;
    if (longer) {
      overlap.start = hit.start;
      overlap.end = hit.end;
      overlap.alias = hit.alias;
      overlap.foods = foods;
    }
    for (const food of foods) {
      if (!overlap.foods.includes(food)) overlap.foods.push(food);
    }
  }
  return merged.sort((a, b) => a.start - b.start);
}

/** Greedy nearest pairing of quantities to alias hits; each quantity is used once. */
function pairQuantities(
  aliases: AliasHit[],
  quantities: QuantityHit[],
): Map<AliasHit, QuantityHit> {
  const pairs: Array<{ alias: AliasHit; quantity: QuantityHit; gap: number }> =
    [];
  for (const alias of aliases) {
    for (const quantity of quantities) {
      const gap =
        quantity.end <= alias.start
          ? alias.start - quantity.end // English: "200 grams of cooked rice"
          : quantity.start >= alias.end
            ? quantity.start - alias.end // Thai: "ข้าวสุก 200 กรัม"
            : Number.POSITIVE_INFINITY; // overlapping spans are not a pair
      if (gap <= 16) pairs.push({ alias, quantity, gap });
    }
  }
  pairs.sort((a, b) => a.gap - b.gap);
  const result = new Map<AliasHit, QuantityHit>();
  const usedQuantities = new Set<QuantityHit>();
  for (const pair of pairs) {
    if (result.has(pair.alias) || usedQuantities.has(pair.quantity)) continue;
    result.set(pair.alias, pair.quantity);
    usedQuantities.add(pair.quantity);
  }
  return result;
}

function extractFromText(text: string): ExtractedItem[] {
  const lower = text.toLowerCase();
  const aliases = findAllAliases(lower);
  const quantities = findAllQuantities(lower);
  const paired = pairQuantities(aliases, quantities);

  const items: ExtractedItem[] = aliases.map((hit) => {
    const representative = hit.foods[0];
    const quantityHit = paired.get(hit);
    const clarification: string[] = [];

    let unit = quantityHit?.unit ?? "";
    if (quantityHit && !unit) {
      // A bare count next to a known food ("three eggs", "ไข่ 3") takes the
      // food's basis unit when all matching references agree on it.
      const units = new Set(hit.foods.map((food) => food.basis.unit));
      if (units.size === 1) unit = [...units][0];
    }

    if (!quantityHit) {
      clarification.push("Quantity not specified in the input.");
    } else if (!normalizeUnit(unit)) {
      clarification.push(`Unsupported unit "${unit}".`);
    }
    if (hit.foods.length > 1) {
      const states = new Set(hit.foods.map((food) => food.weightState));
      if (states.size > 1) {
        clarification.push("Raw and cooked variants both match this name.");
      }
    }

    return {
      name: representative?.name ?? hit.alias,
      brand: representative?.brand ?? null,
      weightState:
        hit.foods.length === 1 &&
        representative?.weightState !== "not-applicable"
          ? representative.weightState
          : null,
      preparation: null,
      quantity: quantityHit ? { amount: quantityHit.amount, unit } : null,
      clarification: clarification.length ? clarification.join(" ") : null,
    } satisfies ExtractedItem;
  });

  if (items.length === 0 && text.trim().length > 0) {
    items.push({
      name: text.trim().slice(0, 80),
      brand: null,
      weightState: null,
      preparation: null,
      quantity: null,
      clarification: "Not recognized by the local demo dictionary.",
    });
  }
  return items;
}

function extractFromImage(): ExtractedItem[] {
  // Deterministic photo demo: one recognized portion estimate, one item whose
  // count is not visible, and a hidden-ingredient flag. This mirrors what the
  // review UI must handle for real photos.
  return [
    {
      name: "Cooked white rice",
      brand: null,
      weightState: "cooked",
      preparation: null,
      quantity: { amount: 1, unit: "serving" },
      clarification: "Portion estimated from photo.",
    },
    {
      name: "Eggs",
      brand: null,
      weightState: null,
      preparation: "fried",
      quantity: null,
      clarification:
        "Count not clearly visible; cooking oil likely used — review portion.",
    },
  ];
}

export class FakeMealProvider implements MealProvider {
  readonly name = "fake";
  private readonly mode: FakeProviderMode;

  constructor(mode: FakeProviderMode = "normal") {
    this.mode = mode;
  }

  async analyze(input: MealInput): Promise<MealAnalysisResult> {
    const started = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 5));

    switch (this.mode) {
      case "timeout":
        throw new ProviderError(
          "timeout",
          "Fake provider timed out after 5000 ms.",
        );
      case "refusal":
        throw new ProviderError(
          "refusal",
          "Fake provider refused to analyze this input.",
        );
      case "malformed":
        throw new ProviderError(
          "malformed",
          "Fake provider returned a response that failed schema validation.",
        );
      case "normal":
        break;
    }

    const items =
      input.kind === "text" ? extractFromText(input.text) : extractFromImage();

    return {
      items,
      usage: {
        provider: "fake",
        model: "fake-local-v1",
        elapsedMs: Math.round(performance.now() - started),
        // The fake provider reports no token usage: consumers must treat it
        // as unknown rather than zero.
        inputTokens: null,
        cachedInputTokens: null,
        outputTokens: null,
      },
    };
  }
}
