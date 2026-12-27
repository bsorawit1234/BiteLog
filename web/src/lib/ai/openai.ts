import "server-only";

import OpenAI, { APIConnectionTimeoutError, APIError } from "openai";
import { zodTextFormat } from "openai/helpers/zod";

import {
  type MealAnalysisResult,
  type MealInput,
  type MealProvider,
  ProviderError,
  type ProviderUsage,
} from "./provider";
import { mealAnalysisSchema, parseMealAnalysis } from "./schema";

/**
 * Official OpenAI adapter using the Responses API with Structured Outputs.
 *
 * Server-only: the API key is read from the server environment and never
 * exposed to the client bundle. Low reasoning effort keeps latency and token
 * spend down for extraction.
 */

/**
 * Default model: GPT-6 Luna is the cheapest current OpenAI model with vision,
 * reasoning and structured-output support (list price $0.10/1M input,
 * $0.50/1M output as of 2026-12-13). Override with `OPENAI_MODEL`.
 */
export const DEFAULT_OPENAI_MODEL = "gpt-6-luna";

const TEXT_INSTRUCTIONS = `Extract every food or drink item from the user's meal description (Thai or English).
For each item report:
- name: the food name in English if one is commonly used, otherwise keep the original language
- brand: only when explicitly stated, otherwise null
- weightState: "raw" or "cooked" only when stated or unambiguous, otherwise null
- preparation: short note (grilled, fried, in coconut milk...) when stated, otherwise null
- quantity: { amount, unit } with unit one of "g", "piece", "serving". Map Thai units: กรัม to g, ฟอง/ชิ้น/ลูก to piece, ที่/จาน to serving. Never invent a quantity that is not stated; then quantity is null.
- clarification: anything uncertain, including hidden ingredients such as cooking oil, sauce or sugar, otherwise null.
Do not merge separate items and do not add items that are not mentioned.`;

const IMAGE_INSTRUCTIONS = `Extract every visible food item from this meal photo (context may be Thai cuisine).
For each item report name, brand (only if a package label is readable), weightState, preparation, and quantity as { amount, unit } with unit one of "g", "piece", "serving".
All portions are estimates: always add the clarification "Portion estimated from photo." and adjust it with anything uncertain, such as hidden cooking oil, sauces, or items whose count or weight you cannot see.
Do not add items that are not plausibly present.`;

export type OpenAIMealProviderOptions = {
  apiKey: string;
  model?: string;
  /** Overall request timeout in ms (default 45s). */
  timeoutMs?: number;
};

export function createOpenAIMealProvider(
  options: OpenAIMealProviderOptions,
): MealProvider {
  const model = options.model || DEFAULT_OPENAI_MODEL;
  const client = new OpenAI({
    apiKey: options.apiKey,
    timeout: options.timeoutMs ?? 45_000,
    maxRetries: 0,
  });

  return {
    name: "openai",
    async analyze(input: MealInput): Promise<MealAnalysisResult> {
      const started = performance.now();
      const content: Array<
        | { type: "input_text"; text: string }
        | { type: "input_image"; image_url: string; detail: "auto" }
      > = [];

      if (input.kind === "text") {
        content.push({ type: "input_text", text: TEXT_INSTRUCTIONS });
        content.push({
          type: "input_text",
          text: `Meal description:\n${input.text}`,
        });
      } else {
        const base64 = Buffer.from(input.bytes).toString("base64");
        content.push({ type: "input_text", text: IMAGE_INSTRUCTIONS });
        content.push({
          type: "input_image",
          image_url: `data:${input.mimeType};base64,${base64}`,
          detail: "auto",
        });
      }

      const measure = (
        response?: OpenAI.Responses.Response,
      ): ProviderUsage => ({
        provider: "openai",
        model: response?.model || model,
        elapsedMs: Math.round(performance.now() - started),
        inputTokens: response?.usage?.input_tokens ?? null,
        cachedInputTokens:
          response?.usage?.input_tokens_details?.cached_tokens ?? null,
        outputTokens: response?.usage?.output_tokens ?? null,
      });
      let response: OpenAI.Responses.Response;
      try {
        response = await client.responses.create({
          model,
          input: [{ role: "user", content }],
          reasoning: { effort: "low" },
          text: { format: zodTextFormat(mealAnalysisSchema, "meal_analysis") },
        });
      } catch (error) {
        throw mapOpenAIError(error, measure());
      }
      const usage = measure(response);

      // Safety refusals are programmatically detectable in the Responses API.
      const refused = (response.output ?? []).some((item) =>
        "content" in item && Array.isArray(item.content)
          ? item.content.some((part) => part.type === "refusal")
          : false,
      );
      if (refused) {
        throw new ProviderError("refusal", "The model refused this input.", {
          usage,
        });
      }
      if (response.status !== "completed" || !response.output_text) {
        const reason = response.incomplete_details?.reason ?? response.status;
        throw new ProviderError(
          "malformed",
          `Model response did not complete with structured output (${reason}).`,
          { usage },
        );
      }

      let parsed: ReturnType<typeof parseMealAnalysis>;
      try {
        // Validate after capturing usage so invalid model output still counts.
        parsed = parseMealAnalysis(JSON.parse(response.output_text));
      } catch (error) {
        throw new ProviderError(
          "malformed",
          "Model response failed schema validation.",
          { cause: error, usage },
        );
      }

      return { items: parsed.items, usage };
    },
  };
}

function mapOpenAIError(error: unknown, usage: ProviderUsage): ProviderError {
  if (error instanceof ProviderError) return error;
  const options = { cause: error, usage };
  if (error instanceof APIConnectionTimeoutError) {
    return new ProviderError("timeout", "OpenAI request timed out.", options);
  }
  if (error instanceof APIError) {
    const status = error.status;
    if (status === 401 || status === 403 || status === 404) {
      return new ProviderError(
        "unavailable",
        `OpenAI API access failed (HTTP ${status}). Check OPENAI_API_KEY and OPENAI_MODEL.`,
        options,
      );
    }
    if (status === 429) {
      return new ProviderError(
        "timeout",
        "OpenAI API rate limit reached.",
        options,
      );
    }
    return new ProviderError(
      "other",
      `OpenAI API error${status ? ` (HTTP ${status})` : ""}.`,
      options,
    );
  }
  return new ProviderError(
    "other",
    "Unexpected error calling OpenAI.",
    options,
  );
}
