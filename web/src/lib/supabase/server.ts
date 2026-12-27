import "server-only";

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Database } from "./database.types";

/**
 * Cookie-backed Supabase server session for Server Components, Server
 * Actions, and Route Handlers. Follows the official @supabase/ssr pattern:
 * the proxy refreshes the session and writes rotated cookies plus cache
 * headers on every request, so cookie writes here are best-effort.
 */

export function supabaseEnv(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return { url, key };
}

export type SupabaseServerContext = {
  supabase: SupabaseClient<Database>;
  userId: string;
};

/**
 * Create a request-scoped server client, or `null` when Supabase is not
 * configured (Phase 0 tools keep working without a database).
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient<Database> | null> {
  const env = supabaseEnv();
  if (!env) return null;
  const cookieStore = await cookies();
  return createServerClient<Database>(env.url, env.key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where cookies cannot be written.
          // Safe to ignore: the proxy refreshes the session on every request.
        }
      },
    },
  });
}

/**
 * Verified owner session for pages. `getClaims()` validates the JWT (local
 * verification for asymmetric keys, Auth server call otherwise) — never trust
 * `getSession()` for authorization. Redirects to /login when signed out.
 */
export async function requireUser(): Promise<SupabaseServerContext> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login?error=not-configured");
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  return { supabase, userId };
}

/**
 * Verified owner session for Server Actions: returns `null` instead of
 * redirecting so actions can report a failure state and keep form values.
 */
export async function getCurrentUser(): Promise<SupabaseServerContext | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;
  return { supabase, userId };
}
