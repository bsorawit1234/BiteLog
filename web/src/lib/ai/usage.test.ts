import { describe, expect, test } from "vitest";
import {
  estimateAttemptCost,
  PRICE_SCHEDULE_2026_12_13,
  summarizeUsage,
  type UsageAttempt,
} from "./usage";

function attempt(partial: Partial<UsageAttempt>): UsageAttempt {
  return {
    status: "success",
    provider: "openai",
    model: "gpt-6-luna",
    elapsedMs: 1200,
    inputTokens: 1000,
    cachedInputTokens: 0,
    outputTokens: 200,
    ...partial,
  };
}

describe("estimateAttemptCost", () => {
  test("prices cached input at the cached rate", () => {
    const { estimatedCostUsd, costIsPartial } = estimateAttemptCost(
      attempt({ inputTokens: 1000, cachedInputTokens: 800, outputTokens: 100 }),
    );
    // (200 * 0.10 + 800 * 0.01 + 100 * 0.50) / 1e6 = 78e-6
    expect(estimatedCostUsd).toBeCloseTo(0.000078, 12);
    expect(costIsPartial).toBe(false);
  });

  test("treats unavailable usage as unknown, not zero", () => {
    expect(
      estimateAttemptCost(attempt({ inputTokens: null })).estimatedCostUsd,
    ).toBeNull();
    expect(
      estimateAttemptCost(attempt({ outputTokens: null })).estimatedCostUsd,
    ).toBeNull();
    const noCached = estimateAttemptCost(attempt({ cachedInputTokens: null }));
    expect(noCached.estimatedCostUsd).not.toBeNull();
    expect(noCached.costIsPartial).toBe(true);
  });

  test("returns null for models without dated pricing", () => {
    const result = estimateAttemptCost(attempt({ model: "mystery-model" }));
    expect(result.estimatedCostUsd).toBeNull();
  });
});

describe("summarizeUsage", () => {
  test("adds every attributable attempt cost to the same meal, including retries", () => {
    const first = attempt({
      status: "malformed",
      model: "gpt-6-luna",
      elapsedMs: 900,
      inputTokens: 500,
      cachedInputTokens: 0,
      outputTokens: 10,
    });
    const retry = attempt({
      status: "success",
      model: "gpt-6-luna",
      elapsedMs: 1100,
      inputTokens: 520,
      cachedInputTokens: 480,
      outputTokens: 60,
    });
    const summary = summarizeUsage([first, retry]);

    expect(summary.attempts).toBe(2);
    expect(summary.successful).toBe(1);
    expect(summary.totalElapsedMs).toBe(2000);
    expect(summary.tokens.input).toBe(1020);
    expect(summary.tokens.cachedInput).toBe(480);
    expect(summary.tokens.output).toBe(70);
    expect(summary.tokens.unknown).toBe(false);
    expect(summary.costComplete).toBe(true);

    const firstCost = estimateAttemptCost(first).estimatedCostUsd ?? 0;
    const retryCost = estimateAttemptCost(retry).estimatedCostUsd ?? 0;
    expect(summary.estimatedCostUsd).toBeCloseTo(firstCost + retryCost, 12);
    expect(summary.priceScheduleAsOf).toBe(PRICE_SCHEDULE_2026_12_13.asOf);
  });

  test("keeps unknown usage unknown across the summary", () => {
    const fake = attempt({
      provider: "fake",
      model: "fake-local-v1",
      inputTokens: null,
      cachedInputTokens: null,
      outputTokens: null,
    });
    const live = attempt({
      inputTokens: 700,
      cachedInputTokens: 512,
      outputTokens: 80,
    });
    const summary = summarizeUsage([fake, live]);

    expect(summary.tokens.unknown).toBe(true);
    expect(summary.tokens.input).toBe(700);
    // The fake attempt has no attributable cost: the total is incomplete.
    expect(summary.costComplete).toBe(false);
    const liveCost = estimateAttemptCost(live).estimatedCostUsd ?? 0;
    expect(summary.estimatedCostUsd).toBeCloseTo(liveCost, 12);
    expect(summary.perAttempt[0]?.estimatedCostUsd).toBeNull();
    expect(summary.perAttempt[0]?.pricingMissing).toBe(true);
  });

  test("an empty attempt list summarizes to a neutral zero state", () => {
    const summary = summarizeUsage([]);
    expect(summary.attempts).toBe(0);
    expect(summary.successful).toBe(0);
    expect(summary.estimatedCostUsd).toBeNull();
    expect(summary.costComplete).toBe(true);
    expect(summary.tokens.unknown).toBe(false);
  });
});
