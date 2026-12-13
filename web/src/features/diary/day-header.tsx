"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { formatLongDate, formatShortDate, shiftDate } from "@/lib/diary/date";
import { setDayTypeAction } from "./actions";
import { useNotice } from "./use-notice";

/**
 * Page heading with the Bangkok date stepper and the training/rest selector.
 * The selected date lives in `?date=` so it survives navigation, refresh and
 * the bottom nav.
 */
export function DayHeader({
  title,
  path,
  date,
  today,
  dayType,
}: {
  title: string;
  path: string;
  date: string;
  today: string;
  dayType: "training" | "rest" | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { notify, notice } = useNotice();

  const href = (target: string) =>
    target === today ? path : `${path}?date=${target}`;

  function changeDayType(value: string) {
    setError(null);
    startTransition(async () => {
      const result = await setDayTypeAction(date, value);
      if (!result.ok) {
        setError(result.error ?? "Could not change the day type.");
        return;
      }
      notify(result.message ?? "Day type saved");
      router.refresh();
    });
  }

  return (
    <header className="page-head has-date">
      <div>
        <h1>{title}</h1>
        <time className="date-line" dateTime={date}>
          {formatLongDate(date)}
        </time>
      </div>
      <div className="tools">
        <nav className="date-step glass" aria-label="Diary date">
          <Link
            className="btn icon"
            href={href(shiftDate(date, -1))}
            aria-label="Previous day"
          >
            <Icon name="left" />
          </Link>
          <Link
            className="btn date-now"
            href={href(today)}
            aria-label="Go to today"
          >
            {date === today ? "Today" : formatShortDate(date)}
          </Link>
          <Link
            className="btn icon"
            href={href(shiftDate(date, 1))}
            aria-label="Next day"
          >
            <Icon name="right" />
          </Link>
        </nav>
        <label className="day-picker glass">
          <Icon name={dayType === "rest" ? "rest" : "day"} />
          <span className="sr">Day type</span>
          <select
            value={dayType ?? ""}
            disabled={pending}
            onChange={(event) => changeDayType(event.target.value)}
          >
            <option value="" disabled>
              Day type
            </option>
            <option value="training">Training day</option>
            <option value="rest">Rest day</option>
          </select>
          <Icon name="down" className="down" />
        </label>
      </div>
      {error ? (
        <p className="error" role="alert" style={{ gridColumn: "1 / -1" }}>
          {error}
        </p>
      ) : null}
      {notice}
    </header>
  );
}
