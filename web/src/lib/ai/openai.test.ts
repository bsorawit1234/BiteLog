import { expect, test, vi } from "vitest";
import { createOpenAIMealProvider } from "./openai";

const mock = vi.hoisted(() => ({ create: vi.fn(), configure: vi.fn() }));

vi.mock("openai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("openai")>()),
  default: class {
    readonly responses = { create: mock.create };
    constructor(options: unknown) {
      mock.configure(options);
    }
  },
}));

test("records usage for an invalid response and disables SDK retries", async () => {
  mock.create.mockResolvedValueOnce({
    status: "completed",
    model: "model-used",
    output: [],
    output_text: "not JSON",
    usage: {
      input_tokens: 120,
      input_tokens_details: { cached_tokens: 20 },
      output_tokens: 8,
    },
  });
  const provider = createOpenAIMealProvider({ apiKey: "unused-test-key" });
  await expect(
    provider.analyze({ kind: "text", text: "Rice" }),
  ).rejects.toMatchObject({
    kind: "malformed",
    usage: {
      provider: "openai",
      model: "model-used",
      elapsedMs: expect.any(Number),
      inputTokens: 120,
      cachedInputTokens: 20,
      outputTokens: 8,
    },
  });
  expect(mock.configure).toHaveBeenCalledWith(
    expect.objectContaining({ maxRetries: 0 }),
  );
  expect(mock.create).toHaveBeenCalledTimes(1);
});
