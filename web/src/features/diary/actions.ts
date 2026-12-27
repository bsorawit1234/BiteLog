"use server";

import { refresh } from "next/cache";
import { isValidDateKey } from "@/lib/diary/date";
import {
  type AddEntryInput,
  addEntry,
  deleteEntry,
  type EditEntryInput,
  editEntry,
  setDayType,
} from "@/lib/diary/repository";
import { getCurrentUser } from "@/lib/supabase/server";

/**
 * Diary mutations. Every action re-verifies the session (Server Functions are
 * reachable via direct POST), returns a serializable result so failures keep
 * form values visible, and calls refresh() so Today and Diary re-render from
 * saved server data with identical totals.
 */

export type DiaryActionResult = {
  ok: boolean;
  error?: string;
  code?: string;
  message?: string;
};

const signedOut: DiaryActionResult = {
  ok: false,
  error: "Your session expired. Please sign in again.",
  code: "signed-out",
};

const invalidDate: DiaryActionResult = {
  ok: false,
  error: "Choose a valid date.",
  code: "invalid-date",
};

export async function setDayTypeAction(
  date: string,
  dayType: string,
): Promise<DiaryActionResult> {
  const user = await getCurrentUser();
  if (!user) return signedOut;
  if (!isValidDateKey(date)) return invalidDate;
  const result = await setDayType(user.supabase, user.userId, date, dayType);
  if (!result.ok) {
    return { ok: false, error: result.error, code: result.code };
  }
  refresh();
  return {
    ok: true,
    message:
      result.data.dayType === "training"
        ? "Training day selected"
        : "Rest day selected",
  };
}

export async function addEntryAction(
  input: AddEntryInput,
): Promise<DiaryActionResult> {
  const user = await getCurrentUser();
  if (!user) return signedOut;
  if (!isValidDateKey(input.date)) return invalidDate;
  const result = await addEntry(user.supabase, user.userId, input);
  if (!result.ok) {
    return { ok: false, error: result.error, code: result.code };
  }
  refresh();
  return { ok: true, message: "Food logged" };
}

export async function editEntryAction(
  id: string,
  input: EditEntryInput,
): Promise<DiaryActionResult> {
  const user = await getCurrentUser();
  if (!user) return signedOut;
  const result = await editEntry(user.supabase, user.userId, id, input);
  if (!result.ok) {
    return { ok: false, error: result.error, code: result.code };
  }
  refresh();
  return { ok: true, message: "Entry updated" };
}

export async function deleteEntryAction(
  id: string,
): Promise<DiaryActionResult> {
  const user = await getCurrentUser();
  if (!user) return signedOut;
  const result = await deleteEntry(user.supabase, user.userId, id);
  if (!result.ok) {
    return { ok: false, error: result.error, code: result.code };
  }
  refresh();
  return { ok: true, message: "Entry removed" };
}
