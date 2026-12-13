import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/features/auth/login-form";
import { createSupabaseServerClient, supabaseEnv } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Sign in · BiteLog",
};

// Renders environment-dependent configuration state.
export const dynamic = "force-dynamic";

export default async function LoginPage(props: PageProps<"/login">) {
  const { error } = await props.searchParams;
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    const { data } = await supabase.auth.getClaims();
    if (data?.claims?.sub) redirect("/");
  }
  const configured = supabaseEnv() !== null;

  return (
    <main className="main" id="content" style={{ maxWidth: 480 }}>
      <div className="mobile-brand">
        <span className="brand">
          <span className="mark">
            <svg
              className="ico"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 3v7a2 2 0 0 0 4 0V3M8 3v18M18 21V3c-3 2-4 5-4 8h4" />
            </svg>
          </span>
          BiteLog
        </span>
      </div>
      <header className="page-head">
        <div>
          <h1>Sign in</h1>
          <span className="date-line">Your personal nutrition diary</span>
        </div>
      </header>
      <section className="panel">
        {!configured && (
          <p className="error" style={{ marginBottom: 16 }} role="alert">
            Supabase is not configured
            {error === "not-configured" ? " — sign-in is unavailable" : ""}.
            Start the local stack with <code>npm run db:start</code>, copy{" "}
            <code>web/.env.example</code> to <code>web/.env.local</code>, and
            fill in the printed URL and publishable key (see{" "}
            <code>docs/local-development.md</code>).
          </p>
        )}
        <LoginForm />
      </section>
    </main>
  );
}
