"use server";

import { refresh } from "next/cache";
import {
  createFood,
  deleteFood,
  type FoodInput,
  updateFood,
} from "@/lib/foods/repository";
import { getCurrentUser } from "@/lib/supabase/server";

/** Food library mutations. Same contract as the diary actions. */

export type FoodActionResult = {
  ok: boolean;
  error?: string;
  code?: string;
  message?: string;
};

const signedOut: FoodActionResult = {
  ok: false,
  error: "Your session expired. Please sign in again.",
  code: "signed-out",
};

export async function createFoodAction(
  input: FoodInput,
): Promise<FoodActionResult> {
  const user = await getCurrentUser();
  if (!user) return signedOut;
  const result = await createFood(user.supabase, user.userId, input);
  if (!result.ok) return { ok: false, error: result.error, code: result.code };
  refresh();
  return { ok: true, message: "Food added to library" };
}

export async function updateFoodAction(
  id: string,
  input: FoodInput,
): Promise<FoodActionResult> {
  const user = await getCurrentUser();
  if (!user) return signedOut;
  const result = await updateFood(user.supabase, user.userId, id, input);
  if (!result.ok) return { ok: false, error: result.error, code: result.code };
  refresh();
  return { ok: true, message: "Saved food updated" };
}

export async function deleteFoodAction(id: string): Promise<FoodActionResult> {
  const user = await getCurrentUser();
  if (!user) return signedOut;
  const result = await deleteFood(user.supabase, user.userId, id);
  if (!result.ok) return { ok: false, error: result.error, code: result.code };
  refresh();
  return { ok: true, message: "Food removed from library" };
}
