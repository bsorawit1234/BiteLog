import { describe, expect, test } from "vitest";
import { FIXTURE_FOODS } from "@/lib/nutrition/fixtures";
import { matchFood } from "@/lib/nutrition/match";
import { FakeMealProvider } from "./fake-provider";
import { ProviderError } from "./provider";
import type { ExtractedItem } from "./schema";

describe("FakeMealProvider", () => {
  test("extracts the Thai benchmark meal into two rows", async () => {
    const provider = new FakeMealProvider();
    const { items, usage } = await provider.analyze({
      kind: "text",
      text: "ข้าวสุก 200 กรัม ไข่ 3 ฟอง",
    });
    expect(items).toHaveLength(2);

    const rice = matchFood(items[0] as ExtractedItem, FIXTURE_FOODS);
    expect(rice.status).toBe("matched");
    expect(rice.quantity).toEqual({ amount: 200, unit: "g" });
    expect(rice.nutrients?.kcal).toBe(260);

    const eggRow = matchFood(items[1] as ExtractedItem, FIXTURE_FOODS);
    expect(eggRow.status).toBe("matched");
    expect(eggRow.quantity).toEqual({ amount: 3, unit: "piece" });

    expect(usage.provider).toBe("fake");
    expect(usage.inputTokens).toBeNull();
  });

  test("extracts the English benchmark meal into the same rows", async () => {
    const provider = new FakeMealProvider();
    const { items } = await provider.analyze({
      kind: "text",
      text: "200 grams of cooked rice and three eggs",
    });
    expect(items).toHaveLength(2);

    const rice = matchFood(items[0] as ExtractedItem, FIXTURE_FOODS);
    expect(rice.status).toBe("matched");
    expect(rice.food?.name).toBe("Cooked white rice");
    expect(rice.quantity).toEqual({ amount: 200, unit: "g" });

    const eggRow = matchFood(items[1] as ExtractedItem, FIXTURE_FOODS);
    expect(eggRow.status).toBe("matched");
    expect(eggRow.quantity).toEqual({ amount: 3, unit: "piece" });
  });

  test("keeps unknown foods and missing quantities for review", async () => {
    const provider = new FakeMealProvider();
    const { items } = await provider.analyze({
      kind: "text",
      text: "ข้าวมันไก่ packaging",
    });
    expect(items.length).toBeGreaterThan(0);
    // "ข้าว" matches rice but the packaged chicken dish is not in the local
    // dictionary; at least one item must remain unresolved.
    const statuses = items.map((item) => matchFood(item, FIXTURE_FOODS).status);
    expect(statuses).toContain("needs-review");
  });

  test("empty text produces no items", async () => {
    const provider = new FakeMealProvider();
    const { items } = await provider.analyze({ kind: "text", text: "" });
    expect(items).toEqual([]);
  });

  test("image input returns estimate-flagged items with hidden ingredient notes", async () => {
    const provider = new FakeMealProvider();
    const { items } = await provider.analyze({
      kind: "image",
      mimeType: "image/jpeg",
      bytes: new Uint8Array([0xff, 0xd8, 0xff]),
    });
    expect(items.length).toBeGreaterThan(0);
    const clarifications = items
      .map((item) => item.clarification ?? "")
      .join(" ");
    expect(clarifications).toMatch(/estimated from photo/i);
    expect(clarifications).toMatch(/oil/i);
  });

  test("failure modes throw typed provider errors", async () => {
    const cases: Array<[string, ProviderError["kind"]]> = [
      ["timeout", "timeout"],
      ["refusal", "refusal"],
      ["malformed", "malformed"],
    ];
    for (const [mode, kind] of cases) {
      const provider = new FakeMealProvider(
        mode as "timeout" | "refusal" | "malformed",
      );
      await expect(
        provider.analyze({ kind: "text", text: "ข้าวสุก 100 กรัม" }),
      ).rejects.toMatchObject({ kind });
    }
    await expect(
      new FakeMealProvider("timeout").analyze({ kind: "text", text: "x" }),
    ).rejects.toBeInstanceOf(ProviderError);
  });
});
