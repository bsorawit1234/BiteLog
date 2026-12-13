"use client";

import { useCallback, useEffect, useId, useRef } from "react";
import { Icon } from "./icon";

/**
 * Dialog-based sheet matching the prototype: centered dialog on desktop,
 * bottom sheet with a grab handle on phones. Dismissible via the close
 * button and Escape; focus moves to the title on open and returns to the
 * trigger on close.
 */

export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      openerRef.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
      document.body.classList.add("sheet-open");
      titleRef.current?.focus({ preventScroll: true });
      dialog.scrollTop = 0;
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleClose = useCallback(() => {
    document.body.classList.remove("sheet-open");
    closeRef.current();
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener?.isConnected) {
      opener.focus({ preventScroll: true });
    } else {
      // The trigger is gone (e.g. its entry was just removed): keep focus in the page.
      document.getElementById("content")?.focus({ preventScroll: true });
    }
  }, []);

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} onClose={handleClose}>
      <div className="sheet-content">
        <div className="handle" aria-hidden="true" />
        <header className="sheet-head">
          <h2 id={titleId} ref={titleRef} tabIndex={-1}>
            {title}
          </h2>
          <button
            type="button"
            className="btn icon"
            aria-label="Close"
            onClick={() => dialogRef.current?.close()}
          >
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
