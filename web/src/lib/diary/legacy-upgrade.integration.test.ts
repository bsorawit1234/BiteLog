import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { type EntrySnapshot, editableUnits, rescaleEntry } from "./entry-math";

const localDatabase =
  process.env.BITELOG_INTEGRATION_URL?.startsWith("http://127.0.0.1:");

test.runIf(Boolean(localDatabase))(
  "upgrades legacy food entries without consulting the current catalog",
  () => {
    const migration = readFileSync(
      new URL(
        "../../../../supabase/migrations/20261214020000_recover_legacy_entry_conversions.sql",
        import.meta.url,
      ),
      "utf8",
    );
    // Seed rows with the old snapshot fields and apply the actual migration
    // within the same rolled-back transaction on the disposable local stack.
    const result = execFileSync(
      "docker",
      [
        "exec",
        "-i",
        "supabase_db_BiteLog",
        "psql",
        "-XqtA",
        "-U",
        "postgres",
        "-v",
        "ON_ERROR_STOP=1",
      ],
      {
        encoding: "utf8",
        input: `
          begin;
          create temp table legacy_owner on commit drop as select gen_random_uuid() as id;
          insert into auth.users (id, email)
            select id, id::text || '@bitelog.test' from legacy_owner;
          insert into public.diary_days (
            owner_id, day, day_type, kcal_target, protein_target_g,
            carbs_target_g, fat_target_g, reference_tdee_kcal, target_snapshot_at
          ) select id, '2026-12-14', 'rest', 2049, 153, 240, 53, 2049, now() from legacy_owner;
          insert into public.diary_entries (
            owner_id, day, name, entry_kind, source, basis_amount, basis_unit,
            kcal_per_basis, protein_g_per_basis, carbs_g_per_basis, fat_g_per_basis,
            quantity_amount, quantity_unit, kcal_total, protein_g_total, carbs_g_total, fat_g_total
          )
          select id, date '2026-12-14', 'rice', 'food'::public.entry_origin, 'fixture',
            100, 'g'::public.quantity_unit, 130, 2.5, 28.5, 0.5,
            1, 'serving'::public.quantity_unit, 195, 3.75, 42.75, 0.75 from legacy_owner
          union all
          select id, '2026-12-14', 'eggs', 'food', 'fixture', 2, 'piece', 160, 14, 0, 10,
            150, 'g', 240, 21, 0, 15 from legacy_owner
          union all
          select id, '2026-12-14', 'zero', 'food', 'fixture', 100, 'g', 0, 0, 0, 0,
            1, 'serving', 0, 0, 0, 0 from legacy_owner
          union all
          select id, '2026-12-14', 'mixed', 'food', 'fixture', 100, 'g', 130, 2.5, 28.5, 0.5,
            1, 'serving', 195, 2.5, 42.75, 0.75 from legacy_owner;
          ${migration}
          select json_object_agg(e.name, to_jsonb(e))
          from public.diary_entries e join legacy_owner o on e.owner_id = o.id;
          rollback;
        `,
      },
    );
    const entries: Record<string, EntrySnapshot> = JSON.parse(result);
    expect(entries.rice.grams_per_serving).toBe(150);
    expect(entries.eggs.grams_per_piece).toBe(50);
    expect(entries.zero.grams_per_serving).toBeNull();
    expect(entries.mixed.grams_per_serving).toBeNull();
    expect(editableUnits(entries.zero)).toEqual(["serving"]);

    const inGrams = rescaleEntry(entries.rice, { amount: 150, unit: "g" });
    expect(inGrams?.kcal).toBe(195);
    const savedInGrams: EntrySnapshot = {
      ...entries.rice,
      quantity_amount: 150,
      quantity_unit: "g",
      kcal_total: inGrams?.kcal ?? 0,
      protein_g_total: inGrams?.proteinG ?? 0,
      carbs_g_total: inGrams?.carbsG ?? 0,
      fat_g_total: inGrams?.fatG ?? 0,
    };
    expect(editableUnits(savedInGrams)).toEqual(["g", "serving"]);
    expect(
      rescaleEntry(savedInGrams, { amount: 1, unit: "serving" })?.kcal,
    ).toBe(195);
  },
);
