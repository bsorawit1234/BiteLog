import {
  liveProofConfigured,
  type MealInput,
  ProviderError,
  resolveMealProvider,
} from "@/lib/ai/provider";
import type { ExtractedItem } from "@/lib/ai/schema";
import { FIXTURE_FOODS } from "@/lib/nutrition/fixtures";
import {
  matchFood,
  normalizeQuantity,
  normalizeText,
  normalizeWeightState,
} from "@/lib/nutrition/match";
import type { FoodReference, Nutrients } from "@/lib/nutrition/types";

/**
 * Phase 0 proof-of-concept endpoint: local, unauthenticated, and the only
 * place in Phase 0/1 that may call an AI model. Phase 1 tracker screens never
 * import this route or the AI modules.
 */

const MAX_TEXT_CHARS = 4000;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MiB
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

type ImageSignature = {
  mimeType: (typeof ALLOWED_IMAGE_TYPES)[number];
  test: (bytes: Uint8Array) => boolean;
};

const IMAGE_SIGNATURES: ImageSignature[] = [
  {
    mimeType: "image/jpeg",
    test: (b) =>
      b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    mimeType: "image/png",
    test: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47 &&
      b[4] === 0x0d &&
      b[5] === 0x0a &&
      b[6] === 0x1a &&
      b[7] === 0x0a,
  },
  {
    mimeType: "image/webp",
    test: (b) =>
      b.length >= 12 &&
      b[0] === 0x52 &&
      b[1] === 0x49 &&
      b[2] === 0x46 &&
      b[3] === 0x46 &&
      b[8] === 0x57 &&
      b[9] === 0x45 &&
      b[10] === 0x42 &&
      b[11] === 0x50,
  },
];

export type ReviewCandidate = {
  id: string;
  status: "matched" | "needs-review";
  reasons: string[];
  /** Extracted (display) fields, normalized where possible. */
  name: string;
  brand: string | null;
  weightState: "raw" | "cooked" | null;
  preparation: string | null;
  clarification: string | null;
  /** Resolved reference and quantity, when matching succeeded. */
  food: FoodReference | null;
  foodIndex: number | null;
  /** Canonical quantity ({amount, unit: 'g'|'piece'|'serving'}), or null. */
  quantity: { amount: number; unit: string } | null;
  /** Unit string exactly as the provider returned it (for display). */
  rawUnit: string | null;
  /** Unit string as provided when it could not be normalized. */
  unsupportedUnit: string | null;
  nutrients: Nutrients | null;
};

function buildCandidate(item: ExtractedItem, index: number): ReviewCandidate {
  const match = matchFood(item, FIXTURE_FOODS);
  const resolvedIndex = match.food ? FIXTURE_FOODS.indexOf(match.food) : -1;
  const { quantity, unsupportedUnit } = normalizeQuantity(
    item.quantity ?? null,
  );
  return {
    id: `item-${index}`,
    status: match.status,
    reasons: match.reasons,
    name: item.name,
    brand: item.brand ?? null,
    weightState: normalizeWeightState(item.weightState),
    preparation: item.preparation ? normalizeText(item.preparation) : null,
    clarification: item.clarification ?? null,
    food: match.food,
    foodIndex: resolvedIndex >= 0 ? resolvedIndex : null,
    quantity: quantity
      ? { amount: quantity.amount, unit: quantity.unit }
      : null,
    rawUnit: item.quantity?.unit ?? null,
    unsupportedUnit,
    nutrients: match.nutrients,
  };
}

class ValidationError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
    this.name = "ValidationError";
  }
}

function detectImageType(bytes: Uint8Array): ImageSignature["mimeType"] | null {
  for (const signature of IMAGE_SIGNATURES) {
    if (signature.test(bytes)) return signature.mimeType;
  }
  return null;
}

async function readInput(request: Request): Promise<MealInput> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ValidationError("Could not parse the uploaded form data.");
    }
    const file = form.get("image");
    if (!(file instanceof File)) {
      throw new ValidationError(
        "No photo attached. Choose a JPEG, PNG or WebP image up to 3 MiB.",
      );
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new ValidationError(
        `Photo is too large (${(file.size / (1024 * 1024)).toFixed(1)} MiB). The limit is 3 MiB; most phones can export a smaller JPEG.`,
      );
    }
    const declaredType = file.type;
    if (
      !ALLOWED_IMAGE_TYPES.includes(
        declaredType as (typeof ALLOWED_IMAGE_TYPES)[number],
      )
    ) {
      throw new ValidationError(
        `Unsupported photo type "${declaredType || "unknown"}". Choose a JPEG, PNG or WebP image. On iPhone, Photos > Share usually exports a compatible JPEG.`,
      );
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Verify the encoded format on the server; never trust the declared type.
    const actualType = detectImageType(bytes);
    if (!actualType) {
      throw new ValidationError(
        "The file content is not a recognizable JPEG, PNG or WebP image.",
      );
    }
    if (actualType !== declaredType) {
      throw new ValidationError(
        `The file content (${actualType}) does not match its declared type (${declaredType}).`,
      );
    }
    return { kind: "image", mimeType: actualType, bytes };
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ValidationError(
      "Request body must be JSON { kind: 'text', text }.",
    );
  }
  const kind = (body as { kind?: unknown })?.kind;
  const text = (body as { text?: unknown })?.text;
  if (kind !== "text" || typeof text !== "string") {
    throw new ValidationError(
      "Unsupported request. Send JSON { kind: 'text', text } or multipart form data with an 'image' file.",
    );
  }
  if (!text.trim()) {
    throw new ValidationError("Describe a meal to analyze.");
  }
  if (text.length > MAX_TEXT_CHARS) {
    throw new ValidationError(
      `Meal description is too long (${text.length} characters). The limit is ${MAX_TEXT_CHARS}.`,
    );
  }
  return { kind: "text", text };
}

export async function POST(request: Request): Promise<Response> {
  if (process.env.NODE_ENV === "production") {
    return Response.json({ ok: false }, { status: 404 });
  }
  if (liveProofConfigured()) {
    const url = new URL(request.url);
    const origin = request.headers.get("origin");
    if (
      !LOOPBACK_HOSTS.has(url.hostname) ||
      (origin !== null && origin !== url.origin) ||
      request.headers.get("sec-fetch-site") === "cross-site"
    ) {
      return Response.json(
        {
          ok: false,
          error: {
            kind: "unavailable",
            message: "Live proof requests must come from the local browser.",
          },
        },
        { status: 403 },
      );
    }
  }

  let input: MealInput;
  try {
    input = await readInput(request);
  } catch (error) {
    if (error instanceof ValidationError) {
      return Response.json(
        { ok: false, error: { kind: "validation", message: error.message } },
        { status: error.status },
      );
    }
    throw error;
  }

  const provider = resolveMealProvider();
  try {
    const { items, usage } = await provider.analyze(input);
    const candidates = items.map(buildCandidate);
    return Response.json({ ok: true, mode: input.kind, candidates, usage });
  } catch (error) {
    if (error instanceof ProviderError) {
      const status = error.kind === "unavailable" ? 503 : 502;
      return Response.json(
        {
          ok: false,
          error: { kind: error.kind, message: error.message },
          usage: error.usage,
        },
        { status },
      );
    }
    // Do not leak internals; the UI keeps the form editable for a retry.
    return Response.json(
      {
        ok: false,
        error: {
          kind: "other",
          message: "Meal analysis failed. Please retry.",
        },
      },
      { status: 500 },
    );
  }
}
