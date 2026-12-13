"use client";

import { useCallback, useEffect, useId, useRef } from "react";
import { Icon } from "./icon";

/**
 * Dialog-based sheet matching the prototype: centered dialog on desktop,
 * bottom sheet with a grab handle on phones. Dismissible via the close
 * button and Escape; focus moves to the title on open and returns to the
 * trigger on close. Unmounting while open releases the body scroll lock.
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
  const lockedRef = useRef(false);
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
      lockedRef.current = true;
      titleRef.current?.focus({ preventScroll: true });
      dialog.scrollTop = 0;
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Navigating away via a Link inside the sheet unmounts without firing the
  // native dialog close event; always release the body scroll lock on unmount.
  useEffect(() => {
    return () => {
      if (lockedRef.current) {
        document.body.classList.remove("sheet-open");
        lockedRef.current = false;
      }
    };
  }, []);

  const handleClose = useCallback(() => {
    if (lockedRef.current) {
      document.body.classList.remove("sheet-open");
      lockedRef.current = false;
    } else {
      document.body.classList.remove("sheet-open");
    }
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
