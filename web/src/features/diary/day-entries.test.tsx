// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { EntryRow } from "@/lib/diary/repository";

const refreshMock = vi.fn();
const editEntryMock = vi.fn();
const deleteEntryMock = vi.fn();
const addEntryMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

vi.mock("./actions", () => ({
  addEntryAction: (...args: unknown[]) => addEntryMock(...args),
  editEntryAction: (...args: unknown[]) => editEntryMock(...args),
  deleteEntryAction: (...args: unknown[]) => deleteEntryMock(...args),
}));

import { DayEntries } from "./day-entries";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(() => {
  cleanup();
  refreshMock.mockReset();
  editEntryMock.mockReset();
  deleteEntryMock.mockReset();
  addEntryMock.mockReset();
  document.body.classList.remove("sheet-open");
});

const deletedFoodEntry: EntryRow = {
  id: "11111111-1111-1111-1111-111111111111",
  owner_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  day: "2026-12-13",
  meal_category: "Lunch",
  entry_kind: "food",
  food_id: null,
  name: "Cooked white rice",
  brand: null,
  weight_state: "cooked",
  basis_amount: 100,
  basis_unit: "g",
  grams_per_serving: 150,
  grams_per_piece: null,
  kcal_per_basis: 130,
  protein_g_per_basis: 2.5,
  carbs_g_per_basis: 28.5,
  fat_g_per_basis: 0.5,
  source: "Test fixture",
  quantity_amount: 200,
  quantity_unit: "g",
  kcal_total: 260,
  protein_g_total: 5,
  carbs_g_total: 57,
  fat_g_total: 1,
  created_at: "2026-12-13T05:00:00.000Z",
  updated_at: "2026-12-13T05:00:00.000Z",
};

const manualEntry: EntryRow = {
  id: "22222222-2222-2222-2222-222222222222",
  owner_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  day: "2026-12-13",
  meal_category: "Dinner",
  entry_kind: "manual",
  food_id: null,
  name: "Street noodles",
  brand: null,
  weight_state: null,
  basis_amount: 1,
  basis_unit: "serving",
  grams_per_serving: null,
  grams_per_piece: null,
  kcal_per_basis: 450,
  protein_g_per_basis: 20,
  carbs_g_per_basis: 60,
  fat_g_per_basis: 12,
  source: "Manual entry",
  quantity_amount: 1,
  quantity_unit: "serving",
  kcal_total: 450,
  protein_g_total: 20,
  carbs_g_total: 60,
  fat_g_total: 12,
  created_at: "2026-12-13T11:00:00.000Z",
  updated_at: "2026-12-13T11:00:00.000Z",
};

describe("DayEntries edit flows", () => {
  test("deleted food entry keeps the quantity editor and snapshotted unit conversions", async () => {
    editEntryMock.mockResolvedValue({ ok: true, message: "Entry updated" });

    render(
      <DayEntries
        date="2026-12-13"
        entries={[deletedFoodEntry]}
        foods={[]}
        dayReady
        grouped={false}
        showExport={false}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Cooked white rice/ }));

    expect(screen.getByRole("heading", { name: "Edit entry" })).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Edit nutrition values" }),
    ).toBeNull();

    // Unit select retains both grams and servings from the stored snapshot.
    const unitSelect = screen.getByLabelText("Unit") as HTMLSelectElement;
    expect(Array.from(unitSelect.options).map((o) => o.value)).toEqual([
      "g",
      "serving",
    ]);

    fireEvent.change(screen.getByLabelText("Quantity"), {
      target: { value: "2" },
    });
    fireEvent.change(unitSelect, { target: { value: "serving" } });
    expect(screen.getByText("390 kcal")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(editEntryMock).toHaveBeenCalledWith(deletedFoodEntry.id, {
        kind: "quantity",
        quantity: { amount: 2, unit: "serving" },
        mealCategory: "Lunch",
      });
    });
  });

  test("manual entry quantity-only edit scales saved basis; nutrition replacement requires explicit action", async () => {
    editEntryMock.mockResolvedValue({ ok: true, message: "Entry updated" });

    render(
      <DayEntries
        date="2026-12-13"
        entries={[manualEntry]}
        foods={[]}
        dayReady
        grouped={false}
        showExport={false}
      />,
    );

    // 1. Quantity-only edit scales saved basis.
    fireEvent.click(screen.getByRole("button", { name: /Street noodles/ }));
    expect(
      screen.getByRole("heading", { name: "Edit manual entry" }),
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Quantity"), {
      target: { value: "2" },
    });
    expect(screen.getByText("900 kcal")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(editEntryMock).toHaveBeenCalledWith(manualEntry.id, {
        kind: "quantity",
        quantity: { amount: 2, unit: "serving" },
        mealCategory: "Dinner",
      });
    });
    await waitFor(() => {
      expect(
        screen.queryByRole("heading", { name: "Edit manual entry" }),
      ).toBeNull();
    });

    // 2. Explicit nutrition replacement sends kind: "manual".
    editEntryMock.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Street noodles/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "Edit nutrition values" }),
    );
    fireEvent.change(screen.getByLabelText("Calories (kcal)"), {
      target: { value: "520" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(editEntryMock).toHaveBeenCalledWith(
        manualEntry.id,
        expect.objectContaining({
          kind: "manual",
          manual: expect.objectContaining({
            name: "Street noodles",
            nutrients: expect.objectContaining({ kcal: 520 }),
          }),
        }),
      );
    });
  });
});
