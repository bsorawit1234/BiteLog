"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Email authentication actions. Local development disables email
 * confirmation, so sign-up returns a session immediately; hosted projects
 * with confirmation enabled get an informational state instead.
 */

export type AuthFormState = {
  error: string | null;
  info: string | null;
};

export const emptyAuthState: AuthFormState = { error: null, info: null };

function field(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

export async function authenticate(
  _state: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      error:
        "Supabase is not configured. Copy web/.env.example to web/.env.local and set the project URL and publishable key (see docs/local-development.md).",
      info: null,
    };
  }

  const email = field(formData, "email");
  const password = String(formData.get("password") ?? "");
  if (!email || !password) {
    return { error: "Enter your email and password.", info: null };
  }

  const mode = field(formData, "mode");
  if (mode === "signup") {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) return { error: error.message, info: null };
    if (!data.session) {
      return {
        error: null,
        info: "Account created. Check your email to confirm the address, then sign in.",
      };
    }
    redirect("/");
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message, info: null };
  redirect("/");
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  if (supabase) await supabase.auth.signOut();
  redirect("/login");
}
