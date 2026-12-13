// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FIXTURE_FOODS } from "@/lib/nutrition/fixtures";
import { MealReview } from "./meal-review";

const successPayload = {
  ok: true,
  mode: "text",
  usage: {
    provider: "fake",
    model: "fake-local-v1",
    elapsedMs: 12,
    inputTokens: null,
    cachedInputTokens: null,
    outputTokens: null,
  },
  candidates: [
    {
      id: "item-0",
      status: "matched",
      reasons: [],
      name: "Cooked white rice",
      brand: null,
      weightState: "cooked",
      preparation: null,
      clarification: null,
      food: FIXTURE_FOODS[0],
      foodIndex: 0,
      quantity: { amount: 200, unit: "g" },
      rawUnit: "กรัม",
      unsupportedUnit: null,
      nutrients: { kcal: 260, proteinG: 5, carbsG: 57, fatG: 1 },
    },
    {
      id: "item-1",
      status: "matched",
      reasons: [],
      name: "Eggs",
      brand: null,
      weightState: null,
      preparation: null,
      clarification: null,
      food: FIXTURE_FOODS[1],
      foodIndex: 1,
      quantity: { amount: 3, unit: "piece" },
      rawUnit: "ฟอง",
      unsupportedUnit: null,
      nutrients: { kcal: 240, proteinG: 21, carbsG: 1, fatG: 17 },
    },
  ],
};

const errorPayload = {
  ok: false,
  error: { kind: "timeout", message: "The meal analysis timed out." },
};

function jsonResponse(payload: unknown) {
  return { json: async () => payload } as Response;
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => jsonResponse(errorPayload)),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function riceRows() {
  return screen.queryAllByRole("heading", {
    level: 3,
    name: /Cooked white rice/,
  });
}

describe("MealReview", () => {
  test("a failure keeps the form editable and shows the error", async () => {
    render(<MealReview foods={FIXTURE_FOODS} aiConfigured={false} />);
    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.change(textarea, {
      target: { value: "ข้าวสุก 200 กรัม ไข่ 3 ฟอง" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Analyze meal" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/timed out/i);
    });
    // The original input stays visible and editable for a retry.
    expect(textarea.value).toBe("ข้าวสุก 200 กรัม ไข่ 3 ฟอง");
    expect(textarea.disabled).toBe(false);
    expect(riceRows()).toHaveLength(0);
  });

  test("retry replaces results without duplicating rows", async () => {
    let call = 0;
    const fetchMock = vi.fn(async () => {
      call += 1;
      return jsonResponse(call === 1 ? errorPayload : successPayload);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<MealReview foods={FIXTURE_FOODS} aiConfigured={false} />);
    const textarea = screen.getByRole("textbox");
    fireEvent.change(textarea, { target: { value: "ข้าวสุก 200 กรัม" } });

    fireEvent.click(screen.getByRole("button", { name: "Analyze meal" }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/timed out/i);
    });

    // Retry succeeds: exactly one row per extracted item.
    fireEvent.click(screen.getByRole("button", { name: "Analyze meal" }));
    await waitFor(() => {
      expect(riceRows()).toHaveLength(1);
    });
    expect(
      screen.getAllByRole("heading", { level: 3, name: /Eggs/ }),
    ).toHaveLength(1);

    // Analyzing again still replaces (never appends) the result rows.
    fireEvent.click(screen.getByRole("button", { name: "Analyze again" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    expect(riceRows()).toHaveLength(1);

    // Both attempts are attributed to the session usage summary.
    expect(screen.getByText("(2 successful)")).toBeDefined();
    expect(
      screen.getByRole("region", { name: "Measured usage (this session)" }),
    ).toBeDefined();
  });

  test("correcting a row recalculates nutrients with the shared module", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(successPayload)),
    );
    render(<MealReview foods={FIXTURE_FOODS} aiConfigured={false} />);
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "ข้าวสุก 200 กรัม" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Analyze meal" }));
    await waitFor(() => {
      expect(riceRows()).toHaveLength(1);
    });
    // 260 + 240 = 500 kcal before edits.
    expect(screen.getByText("500 kcal total")).toBeDefined();

    const amountInputs = screen.getAllByRole("textbox");
    // Row amount inputs are the textboxes after the meal description.
    const riceAmount = amountInputs[1] as HTMLInputElement;
    fireEvent.change(riceAmount, { target: { value: "100" } });
    await waitFor(() => {
      expect(screen.getByText("370 kcal total")).toBeDefined();
    });
  });

  test("shows the fake-provider notice when no API key is configured", () => {
    render(<MealReview foods={FIXTURE_FOODS} aiConfigured={false} />);
    expect(screen.getAllByRole("note")[0]?.textContent).toMatch(
      /fake provider/i,
    );
  });
});
