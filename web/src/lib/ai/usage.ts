/**
 * Usage accounting for AI meal analysis.
 *
 * Every attempt for one meal (including retries after failures) is recorded
 * and summed into a single summary. Unavailable usage is treated as *unknown*
 * — never as zero — and token-derived estimates are kept separate from any
 * totals later observed in provider billing.
 */

export type AttemptStatus =
  | "success"
  | "timeout"
  | "refusal"
  | "malformed"
  | "unavailable"
  | "error";

export type UsageAttempt = {
  status: AttemptStatus;
  provider: string;
  model: string;
  elapsedMs: number;
  inputTokens: number | null;
  cachedInputTokens: number | null;
  outputTokens: number | null;
};

export type ModelPrice = {
  inputPerMTok: number;
  cachedInputPerMTok: number;
  outputPerMTok: number;
};

export type PriceSchedule = {
  /** ISO date this pricing snapshot was recorded from the public price list. */
  asOf: string;
  currency: "USD";
  models: Record<string, ModelPrice>;
};

/**
 * Dated pricing assumptions from https://developers.openai.com/api/docs/pricing
 * (standard speed, USD per 1M tokens), recorded 2026-12-13. These are
 * estimates only; observed billing totals always win.
 */
export const PRICE_SCHEDULE_2026_12_13: PriceSchedule = {
  asOf: "2026-12-13",
  currency: "USD",
  models: {
    "gpt-6-luna": {
      inputPerMTok: 0.1,
      cachedInputPerMTok: 0.01,
      outputPerMTok: 0.5,
    },
    "gpt-6.1-terra": {
      inputPerMTok: 1.0,
      cachedInputPerMTok: 0.05,
      outputPerMTok: 5.0,
    },
    "gpt-5.4-mini": {
      inputPerMTok: 0.75,
      cachedInputPerMTok: 0.075,
      outputPerMTok: 4.5,
    },
  },
};

/**
 * Estimated cost of one attempt, or `null` when it cannot be attributed:
 * unknown model (no dated price) or unavailable token usage. When the cached
 * input count is unavailable but input/output are known, cached tokens are
 * treated as 0, which overestimates slightly and is flagged by
 * `costIsPartial`.
 */
export function estimateAttemptCost(
  attempt: UsageAttempt,
  schedule: PriceSchedule = PRICE_SCHEDULE_2026_12_13,
): { estimatedCostUsd: number | null; costIsPartial: boolean } {
  const price = schedule.models[attempt.model];
  if (!price) return { estimatedCostUsd: null, costIsPartial: false };
  const { inputTokens, cachedInputTokens, outputTokens } = attempt;
  if (inputTokens === null || outputTokens === null) {
    return { estimatedCostUsd: null, costIsPartial: false };
  }
  const cached = cachedInputTokens ?? 0;
  const freshInput = Math.max(0, inputTokens - cached);
  const cost =
    (freshInput * price.inputPerMTok +
      cached * price.cachedInputPerMTok +
      outputTokens * price.outputPerMTok) /
    1_000_000;
  return { estimatedCostUsd: cost, costIsPartial: cachedInputTokens === null };
}

export type AttemptSummary = UsageAttempt & {
  estimatedCostUsd: number | null;
  costIsPartial: boolean;
  pricingMissing: boolean;
};

export type UsageSummary = {
  attempts: number;
  successful: number;
  totalElapsedMs: number;
  tokens: {
    input: number;
    cachedInput: number;
    output: number;
    /** True when at least one attempt reported no usage; sums are lower bounds. */
    unknown: boolean;
  };
  /** Sum of all attributable attempt costs; null when nothing is attributable. */
  estimatedCostUsd: number | null;
  /** False when any attempt's cost could not be attributed (unknown, not zero). */
  costComplete: boolean;
  priceScheduleAsOf: string;
  perAttempt: AttemptSummary[];
};

/**
 * Summarize all attempts belonging to one meal (initial request plus any
 * retries) against a dated price schedule.
 */
export function summarizeUsage(
  attempts: UsageAttempt[],
  schedule: PriceSchedule = PRICE_SCHEDULE_2026_12_13,
): UsageSummary {
  const perAttempt: AttemptSummary[] = attempts.map((attempt) => {
    const { estimatedCostUsd, costIsPartial } = estimateAttemptCost(
      attempt,
      schedule,
    );
    const pricingMissing =
      estimatedCostUsd === null && !schedule.models[attempt.model];
    return { ...attempt, estimatedCostUsd, costIsPartial, pricingMissing };
  });

  let input = 0;
  let cachedInput = 0;
  let output = 0;
  let tokensUnknown = false;
  let cost: number | null = null;
  let costComplete = true;

  for (const attempt of attempts) {
    if (
      attempt.inputTokens === null ||
      attempt.outputTokens === null ||
      attempt.cachedInputTokens === null
    ) {
      tokensUnknown = true;
    }
    input += attempt.inputTokens ?? 0;
    cachedInput += attempt.cachedInputTokens ?? 0;
    output += attempt.outputTokens ?? 0;
  }

  for (const row of perAttempt) {
    if (row.estimatedCostUsd === null) {
      costComplete = false;
    } else {
      cost = (cost ?? 0) + row.estimatedCostUsd;
    }
  }

  return {
    attempts: attempts.length,
    successful: attempts.filter((attempt) => attempt.status === "success")
      .length,
    totalElapsedMs: attempts.reduce((sum, a) => sum + a.elapsedMs, 0),
    tokens: {
      input,
      cachedInput,
      output,
      unknown: tokensUnknown,
    },
    estimatedCostUsd: cost,
    costComplete,
    priceScheduleAsOf: schedule.asOf,
    perAttempt,
  };
}
