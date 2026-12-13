// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { SettingsForm, type SettingsValues } from "./settings-form";

const refreshMock = vi.fn();
const saveSettingsMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

vi.mock("./actions", () => ({
  saveSettingsAction: (...args: unknown[]) => saveSettingsMock(...args),
}));

afterEach(() => {
  cleanup();
  refreshMock.mockReset();
  saveSettingsMock.mockReset();
});

const initial: SettingsValues = {
  training: {
    kcal: 2250,
    proteinG: 153,
    carbsG: 287,
    fatG: 53,
    referenceTdeeKcal: 2250,
  },
  rest: {
    kcal: 2049,
    proteinG: 153,
    carbsG: 240,
    fatG: 53,
    referenceTdeeKcal: 2049,
  },
  estimatedBmrKcal: 1800,
  baselineSteps: 4000,
};

describe("SettingsForm", () => {
  test("patches only fields actually changed and updates baseline for subsequent saves", async () => {
    saveSettingsMock.mockResolvedValueOnce({
      ok: true,
      message: "Settings saved",
      data: {
        ...initial,
        rest: { ...initial.rest, kcal: 1999 },
      },
    });

    const { container } = render(<SettingsForm initial={initial} />);

    const restKcal = container.querySelector(
      'input[name="rest.kcal"]',
    ) as HTMLInputElement;
    fireEvent.change(restKcal, { target: { value: "1999" } });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => {
      expect(saveSettingsMock).toHaveBeenCalledTimes(1);
    });
    expect(saveSettingsMock).toHaveBeenCalledWith({
      training: {},
      rest: { kcal: 1999 },
      settings: {},
    });

    // Next edit only patches the newly changed field.
    saveSettingsMock.mockResolvedValueOnce({
      ok: true,
      message: "Settings saved",
      data: {
        ...initial,
        training: { ...initial.training, kcal: 2300 },
        rest: { ...initial.rest, kcal: 1999 },
      },
    });

    const trainingKcal = container.querySelector(
      'input[name="training.kcal"]',
    ) as HTMLInputElement;
    fireEvent.change(trainingKcal, { target: { value: "2300" } });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => {
      expect(saveSettingsMock).toHaveBeenCalledTimes(2);
    });
    expect(saveSettingsMock).toHaveBeenLastCalledWith({
      training: { kcal: 2300 },
      rest: {},
      settings: {},
    });
  });

  test("rejects fractional baselineSteps before writing and keeps all edited inputs visible", () => {
    const { container } = render(<SettingsForm initial={initial} />);

    const trainingKcal = container.querySelector(
      'input[name="training.kcal"]',
    ) as HTMLInputElement;
    const steps = container.querySelector(
      'input[name="baselineSteps"]',
    ) as HTMLInputElement;

    fireEvent.change(trainingKcal, { target: { value: "2400" } });
    fireEvent.change(steps, { target: { value: "4000.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    expect(saveSettingsMock).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/integer/i);
    expect(trainingKcal.value).toBe("2400");
    expect(steps.value).toBe("4000.5");
  });
});
