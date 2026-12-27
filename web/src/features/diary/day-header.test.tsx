// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

const refreshMock = vi.fn();
const setDayTypeMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

vi.mock("./actions", () => ({
  setDayTypeAction: (...args: unknown[]) => setDayTypeMock(...args),
}));

import { DayHeader } from "./day-header";

afterEach(() => {
  cleanup();
  refreshMock.mockReset();
  setDayTypeMock.mockReset();
});

describe("DayHeader", () => {
  test("previous and next day links always encode the resolved date even when matching today", () => {
    render(
      <DayHeader
        title="Diary"
        path="/diary"
        date="2026-12-12"
        today="2026-12-13"
        dayType="rest"
      />,
    );

    expect(
      screen.getByRole("link", { name: "Previous day" }).getAttribute("href"),
    ).toBe("/diary?date=2026-12-11");
    // Even though 2026-12-13 === today, Next day encodes ?date=2026-12-13 so
    // it stays valid after Bangkok midnight.
    expect(
      screen.getByRole("link", { name: "Next day" }).getAttribute("href"),
    ).toBe("/diary?date=2026-12-13");
    // Go to today stays on the bare path to always resolve to live today.
    expect(
      screen.getByRole("link", { name: "Go to today" }).getAttribute("href"),
    ).toBe("/diary");
  });

  test("previous day encodes today explicitly when viewing tomorrow", () => {
    render(
      <DayHeader
        title="Daily log"
        path="/"
        date="2026-12-14"
        today="2026-12-13"
        dayType="training"
      />,
    );

    expect(
      screen.getByRole("link", { name: "Previous day" }).getAttribute("href"),
    ).toBe("/?date=2026-12-13");
    expect(
      screen.getByRole("link", { name: "Next day" }).getAttribute("href"),
    ).toBe("/?date=2026-12-15");
  });

  test("Apply current targets triggers one setDayTypeAction write for the selected day type", async () => {
    setDayTypeMock.mockResolvedValue({
      ok: true,
      message: "Rest day selected",
    });

    render(
      <DayHeader
        title="Today"
        path="/"
        date="2026-12-13"
        today="2026-12-13"
        dayType="rest"
        targetsOutdated
      />,
    );

    const button = screen.getByRole("button", {
      name: "Apply current targets",
    });
    fireEvent.click(button);

    await waitFor(() => {
      expect(setDayTypeMock).toHaveBeenCalledTimes(1);
    });
    expect(setDayTypeMock).toHaveBeenCalledWith("2026-12-13", "rest");
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  test("hides Apply current targets when snapshot already matches current profile", () => {
    render(
      <DayHeader
        title="Today"
        path="/"
        date="2026-12-13"
        today="2026-12-13"
        dayType="rest"
        targetsOutdated={false}
      />,
    );

    expect(
      screen.queryByRole("button", { name: "Apply current targets" }),
    ).toBeNull();
  });
});
