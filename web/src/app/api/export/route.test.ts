import { createClient } from "@supabase/supabase-js";
import { expect, test, vi } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { getCurrentUser } from "@/lib/supabase/server";
import { GET } from "./route";

vi.mock("@/lib/supabase/server", () => ({ getCurrentUser: vi.fn() }));

test.each([
  "csv",
  "json",
])("exports all 1,001 entries as %s", async (format) => {
  const rows = Array.from({ length: 1_001 }, (_, index) => ({
    id: String(index).padStart(4, "0"),
    name: `Meal ${index}`,
    day: "2026-12-14",
    created_at: "2026-12-14T03:10:00+00:00",
  }));
  const fetchPage: typeof fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : input);
    expect(url.searchParams.get("owner_id")).toBe("eq.owner");
    const after = url.searchParams.get("id")?.replace(/^gt\./, "") ?? "";
    const size = Math.min(
      1_000,
      Number(url.searchParams.get("limit") ?? 1_000),
    );
    return Response.json(rows.filter((row) => row.id > after).slice(0, size));
  };
  vi.mocked(getCurrentUser).mockResolvedValue({
    userId: "owner",
    supabase: createClient<Database>("http://localhost:54321", "test-key", {
      global: { fetch: fetchPage },
      auth: { persistSession: false },
    }),
  });

  const response = await GET(
    new Request(`http://localhost/api/export?all=1&format=${format}`),
  );
  expect(response.status).toBe(200);
  if (format === "json") {
    const entries = await response.json();
    expect(entries).toHaveLength(1_001);
    expect(entries.at(-1)?.name).toBe("Meal 1000");
  } else {
    const lines = (await response.text()).trimEnd().split("\n");
    expect(lines).toHaveLength(1_002);
    expect(lines.at(-1)).toContain("Meal 1000");
  }
});

const localUrl = process.env.BITELOG_INTEGRATION_URL;
const localKey = process.env.BITELOG_INTEGRATION_APIKEY;

test.runIf(Boolean(localKey && localUrl?.startsWith("http://127.0.0.1:")))(
  "exports 1,001 saved rows through local PostgREST",
  async () => {
    if (!localKey || !localUrl)
      throw new Error("Local Supabase is not configured");
    const supabase = createClient<Database>(localUrl, localKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.auth.signUp({
      email: `export.${crypto.randomUUID()}@bitelog.test`,
      password: "local-export-test-password",
    });
    expect(error).toBeNull();
    if (!data.user || !data.session)
      throw new Error("Missing local test session");
    const owner = data.user.id;
    const date = "2026-12-14";
    const created = await supabase.from("diary_days").insert({
      owner_id: owner,
      day: date,
      day_type: "training",
      kcal_target: 2_250,
      protein_target_g: 153,
      carbs_target_g: 287,
      fat_target_g: 53,
      reference_tdee_kcal: 2_250,
      target_snapshot_at: new Date().toISOString(),
    });
    expect(created.error).toBeNull();
    try {
      const inserted = await supabase.from("diary_entries").insert(
        Array.from({ length: 1_001 }, (_, index) => ({
          owner_id: owner,
          day: date,
          name: `Export fixture ${index}`,
          basis_amount: 100,
          basis_unit: "g" as const,
          kcal_per_basis: 130,
          protein_g_per_basis: 2.5,
          carbs_g_per_basis: 28.5,
          fat_g_per_basis: 0.5,
          quantity_amount: 100,
          quantity_unit: "g" as const,
          kcal_total: 130,
          protein_g_total: 2.5,
          carbs_g_total: 28.5,
          fat_g_total: 0.5,
          source: "Local integration fixture",
        })),
      );
      expect(inserted.error).toBeNull();
      vi.mocked(getCurrentUser).mockResolvedValue({ supabase, userId: owner });
      const response = await GET(
        new Request("http://localhost/api/export?all=1&format=json"),
      );
      expect(response.status).toBe(200);
      const entries: Array<{ name: string }> = await response.json();
      expect(entries).toHaveLength(1_001);
      expect(new Set(entries.map((entry) => entry.name)).size).toBe(1_001);
    } finally {
      await supabase
        .from("diary_days")
        .delete()
        .eq("owner_id", owner)
        .eq("day", date);
    }
  },
);
