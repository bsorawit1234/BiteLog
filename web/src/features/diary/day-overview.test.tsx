// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { DayOverview } from "./day-overview";

afterEach(cleanup);

const targets = {
  kcal: 2049,
  proteinG: 153,
  carbsG: 240,
  fatG: 53,
  referenceTdeeKcal: 2049,
};

function day(consumedKcal: number, protein = 0) {
  return {
    targets,
    consumed: { kcal: consumedKcal, proteinG: protein, carbsG: 0, fatG: 0 },
    remaining: {
      kcal: targets.kcal - consumedKcal,
      proteinG: targets.proteinG - protein,
      carbsG: targets.carbsG,
      fatG: targets.fatG,
    },
  };
}

describe("DayOverview", () => {
  test("empty day with no day type shows a prompt, not zeros", () => {
    render(
      <DayOverview
        day={{
          targets: null,
          consumed: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
          remaining: null,
        }}
      />,
    );
    expect(screen.getByText("Set a day type")).toBeTruthy();
    expect(screen.getAllByText("No target set")).toHaveLength(3);
  });

  test("under target shows remaining kcal", () => {
    render(<DayOverview day={day(1000, 50)} />);
    expect(screen.getByTestId("kcal-remaining").textContent).toBe("1,049");
    expect(screen.getByText("kcal remaining")).toBeTruthy();
    expect(screen.getByText("103 g left")).toBeTruthy();
  });

  test("2,100 against 2,049 shows 51 kcal over", () => {
    render(<DayOverview day={day(2100, 160)} />);
    expect(screen.getByTestId("kcal-remaining").textContent).toBe("51");
    expect(screen.getByText("kcal over")).toBeTruthy();
    expect(screen.getByText("7 g over")).toBeTruthy();
  });
});
