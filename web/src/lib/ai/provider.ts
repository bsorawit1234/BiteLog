import { FakeMealProvider } from "./fake-provider";
import { createOpenAIMealProvider, DEFAULT_OPENAI_MODEL } from "./openai";
import type { ExtractedItem } from "./schema";

/**
 * Provider adapter contract for meal extraction.
 *
 * Diary and nutrition logic only ever sees this interface; provider selection
 * (OpenAI API vs. the local fake used in tests and credential-free demos)
 * stays behind `resolveMealProvider`, which is called from server code only.
 */

export type MealInput =
  | { kind: "text"; text: string }
  | { kind: "image"; mimeType: string; bytes: Uint8Array };

export type ProviderUsage = {
  provider: string;
  model: string;
  elapsedMs: number;
  /** Token counts are nullable: unavailable usage must be treated as unknown. */
  inputTokens: number | null;
  cachedInputTokens: number | null;
  outputTokens: number | null;
};

export type MealAnalysisResult = {
  items: ExtractedItem[];
  usage: ProviderUsage;
};

export interface MealProvider {
  readonly name: string;
  analyze(input: MealInput): Promise<MealAnalysisResult>;
}

export type ProviderErrorKind =
  | "timeout"
  | "refusal"
  | "malformed"
  | "unavailable"
  | "other";

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly usage?: ProviderUsage;

  constructor(
    kind: ProviderErrorKind,
    message: string,
    options?: ErrorOptions & { usage?: ProviderUsage },
  ) {
    super(message, options);
    this.name = "ProviderError";
    this.kind = kind;
    this.usage = options?.usage;
  }
}

export type FakeProviderMode = "normal" | "timeout" | "refusal" | "malformed";

export function liveProofConfigured(env: NodeJS.ProcessEnv = process.env) {
  return env.BITELOG_LOCAL_LIVE_PROOF === "1" && Boolean(env.OPENAI_API_KEY);
}

/**
 * Choose the provider from the environment:
 * - loopback launcher and `OPENAI_API_KEY` set → the official adapter (model from
 *   `OPENAI_MODEL`, defaulting to a low-cost model).
 * - otherwise → the deterministic local fake, so the review flow stays
 *   exercisable without credentials. Responses label the provider so the UI
 *   never passes fake data off as a live model result.
 *
 * `BITELOG_FAKE_MODE` forces a failure mode (timeout/refusal/malformed) and is
 * only honored when the fake provider is active.
 */
export function resolveMealProvider(
  env: NodeJS.ProcessEnv = process.env,
): MealProvider {
  const apiKey = env.OPENAI_API_KEY;
  if (apiKey && liveProofConfigured(env)) {
    return createOpenAIMealProvider({
      apiKey,
      model: env.OPENAI_MODEL || DEFAULT_OPENAI_MODEL,
    });
  }
  const mode =
    (env.BITELOG_FAKE_MODE as FakeProviderMode | undefined) ?? "normal";
  return new FakeMealProvider(mode);
}
