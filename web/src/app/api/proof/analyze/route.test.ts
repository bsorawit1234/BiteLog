import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { POST } from "./route";

const PNG_1PX_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function pngBytes(): Uint8Array {
  return new Uint8Array(Buffer.from(PNG_1PX_BASE64, "base64"));
}

function jpegBytes(length = 64): Uint8Array {
  const bytes = new Uint8Array(length);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  bytes[3] = 0xe0;
  return bytes;
}

function jsonRequest(body: unknown): Request {
  return new Request("http://localhost/api/proof/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function imageRequest(
  bytes: Uint8Array,
  type: string,
  filename = "meal.png",
): Request {
  const form = new FormData();
  const blob = new Blob([bytes as unknown as BlobPart], { type });
  form.set("image", new File([blob], filename, { type }));
  return new Request("http://localhost/api/proof/analyze", {
    method: "POST",
    body: form,
  });
}

const savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnv.OPENAI_API_KEY = process.env.OPENAI_API_KEY;
  savedEnv.BITELOG_FAKE_MODE = process.env.BITELOG_FAKE_MODE;
  delete process.env.OPENAI_API_KEY;
  delete process.env.BITELOG_FAKE_MODE;
  vi.stubEnv("BITELOG_LOCAL_LIVE_PROOF", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("POST /api/proof/analyze — access", () => {
  test("is disabled on a production build", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = await POST(jsonRequest({ kind: "text", text: "Rice" }));
    expect(response.status).toBe(404);
  });

  test("rejects non-local and cross-origin requests before selecting the live provider", async () => {
    vi.stubEnv("OPENAI_API_KEY", "placeholder-not-a-live-key");
    vi.stubEnv("BITELOG_LOCAL_LIVE_PROOF", "1");
    const body = JSON.stringify({ kind: "text", text: "Rice" });
    const requests = [
      new Request("http://bitelog.example/api/proof/analyze", {
        method: "POST",
        body,
      }),
      new Request("http://localhost/api/proof/analyze", {
        method: "POST",
        headers: { origin: "http://other.example" },
        body,
      }),
    ];
    for (const request of requests) {
      expect((await POST(request)).status).toBe(403);
    }
  });

  test("uses the fake provider when a key exists without the local launcher", async () => {
    vi.stubEnv("OPENAI_API_KEY", "not-a-live-key");
    const response = await POST(jsonRequest({ kind: "text", text: "Rice" }));
    expect(response.status).toBe(200);
    expect((await response.json()).usage.provider).toBe("fake");
  });
});

describe("POST /api/proof/analyze — text", () => {
  test("returns review candidates for the Thai benchmark meal", async () => {
    const response = await POST(
      jsonRequest({ kind: "text", text: "ข้าวสุก 200 กรัม ไข่ 3 ฟอง" }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.mode).toBe("text");
    expect(body.usage.provider).toBe("fake");
    expect(body.candidates).toHaveLength(2);

    const rice = body.candidates[0];
    expect(rice.status).toBe("matched");
    expect(rice.food.name).toBe("Cooked white rice");
    expect(rice.quantity).toEqual({ amount: 200, unit: "g" });
    expect(rice.rawUnit).toBe("กรัม");
    expect(rice.nutrients.kcal).toBe(260);

    const egg = body.candidates[1];
    expect(egg.status).toBe("matched");
    expect(egg.food.name).toBe("Eggs");
    expect(egg.quantity).toEqual({ amount: 3, unit: "piece" });
  });

  test("returns review candidates for the English benchmark meal", async () => {
    const response = await POST(
      jsonRequest({
        kind: "text",
        text: "200 grams of cooked rice and three eggs",
      }),
    );
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.candidates).toHaveLength(2);
    const rice = body.candidates[0];
    expect(rice.food.name).toBe("Cooked white rice");
    expect(rice.nutrients.kcal).toBe(260);
    const egg = body.candidates[1];
    expect(egg.quantity.amount).toBe(3);
  });

  test("rejects empty and malformed text requests with 400", async () => {
    const empty = await POST(jsonRequest({ kind: "text", text: "   " }));
    expect(empty.status).toBe(400);
    const badKind = await POST(jsonRequest({ kind: "video", text: "x" }));
    expect(badKind.status).toBe(400);
    const badJson = await POST(jsonRequest("{not json"));
    expect(badJson.status).toBe(400);
    const tooLong = await POST(
      jsonRequest({ kind: "text", text: "a".repeat(4001) }),
    );
    expect(tooLong.status).toBe(400);
  });

  test("provider failures surface as retryable 502s without leaking internals", async () => {
    for (const mode of ["timeout", "refusal", "malformed"] as const) {
      process.env.BITELOG_FAKE_MODE = mode;
      const response = await POST(
        jsonRequest({ kind: "text", text: "ข้าวสุก 100 กรัม" }),
      );
      expect(response.status).toBe(502);
      const body = await response.json();
      expect(body.ok).toBe(false);
      expect(body.error.kind).toBe(mode);
      expect(typeof body.error.message).toBe("string");
    }
  });
});

describe("POST /api/proof/analyze — image", () => {
  test("accepts a valid PNG and flags photo estimates", async () => {
    const response = await POST(imageRequest(pngBytes(), "image/png"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.mode).toBe("image");
    expect(body.candidates.length).toBeGreaterThan(0);
    const clarifications = body.candidates
      .map(
        (candidate: { clarification: string | null }) =>
          candidate.clarification ?? "",
      )
      .join(" ");
    expect(clarifications).toMatch(/estimated from photo/i);
    // Ambiguous serving: at least one photo item stays unresolved for review
    // instead of receiving an invented portion.
    const unresolved = body.candidates.filter(
      (candidate: { status: string; nutrients: unknown }) =>
        candidate.status === "needs-review" || candidate.nutrients === null,
    );
    expect(unresolved.length).toBeGreaterThan(0);
  });

  test("rejects an invalid file whose bytes are not an image", async () => {
    const response = await POST(
      imageRequest(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), "image/png"),
    );
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.kind).toBe("validation");
  });

  test("rejects a mismatched declared type (JPEG bytes as image/png)", async () => {
    const response = await POST(imageRequest(jpegBytes(), "image/png"));
    expect(response.status).toBe(400);
  });

  test("rejects unsupported declared types", async () => {
    const response = await POST(imageRequest(jpegBytes(), "image/gif"));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toMatch(/JPEG, PNG or WebP/);
  });

  test("rejects files over 3 MiB", async () => {
    const oversized = new Uint8Array(3 * 1024 * 1024 + 1);
    const png = pngBytes();
    oversized.set(png, 0);
    const response = await POST(imageRequest(oversized, "image/png"));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toMatch(/3 MiB/);
  });

  test("rejects multipart uploads without an image field", async () => {
    const form = new FormData();
    form.set("note", "no image here");
    const response = await POST(
      new Request("http://localhost/api/proof/analyze", {
        method: "POST",
        body: form,
      }),
    );
    expect(response.status).toBe(400);
  });
});
