"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Transient status toast (prototype `.notice`), announced politely. */
export function useNotice(): {
  notify: (message: string) => void;
  notice: React.ReactNode;
} {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((next: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(next);
    timer.current = setTimeout(() => setMessage(null), 4200);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const notice = (
    <>
      <output className="sr">{message}</output>
      <div
        className="notice glass"
        hidden={message === null}
        aria-hidden="true"
      >
        <span>{message}</span>
      </div>
    </>
  );
  return { notify, notice };
}
