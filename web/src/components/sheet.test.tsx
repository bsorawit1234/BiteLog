// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Sheet } from "./sheet";

beforeEach(() => {
  // jsdom does not implement HTMLDialogElement.prototype.showModal/close natively.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  document.body.classList.remove("sheet-open");
});

afterEach(() => {
  cleanup();
  document.body.classList.remove("sheet-open");
});

describe("Sheet", () => {
  test("removes body scroll lock when unmounted while open", () => {
    const onClose = vi.fn();
    const { unmount } = render(
      <Sheet open onClose={onClose} title="Log food">
        <a href="/diary?date=2026-12-13">Open Dec 13</a>
      </Sheet>,
    );

    expect(document.body.classList.contains("sheet-open")).toBe(true);

    // Simulates route transition unmounting the sheet without firing dialog close.
    unmount();

    expect(document.body.classList.contains("sheet-open")).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  test("removes body scroll lock when closed normally", () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Sheet open onClose={onClose} title="Log food">
        <p>Body</p>
      </Sheet>,
    );

    expect(document.body.classList.contains("sheet-open")).toBe(true);

    rerender(
      <Sheet open={false} onClose={onClose} title="Log food">
        <p>Body</p>
      </Sheet>,
    );

    expect(document.body.classList.contains("sheet-open")).toBe(false);
  });
});
