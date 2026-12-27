import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Session-refresh proxy (Next 16 successor of middleware).
 *
 * Runs `getClaims()` on every request so @supabase/ssr rotates expiring auth
 * cookies, applies the required cache headers to the response, and keeps
 * unauthenticated visitors out of the tracker routes. Data access itself is
 * always protected by RLS; this is the optimistic layer plus cookie upkeep.
 */

const PROOF_PREFIXES = ["/proof", "/api/proof"];

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Copy refreshed cookies and anti-caching headers onto a new response. */
function withSession(
  response: NextResponse,
  source: NextResponse,
): NextResponse {
  for (const cookie of source.cookies.getAll()) {
    response.cookies.set(cookie);
  }
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = source.headers.get(header);
    if (value) response.headers.set(header, value);
  }
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProof = matchesPrefix(pathname, PROOF_PREFIXES);
  if (isProof && process.env.NODE_ENV === "production") {
    return new NextResponse(null, { status: 404 });
  }
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  // Tracker not configured (e.g. Phase 0-only checkout): serve everything as-is.
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
        for (const [header, value] of Object.entries(headers ?? {})) {
          response.headers.set(header, value);
        }
      },
    },
  });

  // Verifies the JWT signature and triggers the cookie refresh above.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ? data.claims : null;

  if (!user && !isProof && !matchesPrefix(pathname, ["/login"])) {
    if (pathname.startsWith("/api/")) {
      return withSession(
        NextResponse.json(
          { error: "Sign in required." },
          { status: 401, headers: { "cache-control": "no-store" } },
        ),
        response,
      );
    }
    return withSession(
      NextResponse.redirect(new URL("/login", request.url)),
      response,
    );
  }
  if (user && pathname === "/login") {
    return withSession(
      NextResponse.redirect(new URL("/", request.url)),
      response,
    );
  }
  return response;
}

export const config = {
  matcher: [
    /*
     * Run on all paths except static assets so Server Action POSTs to page
     * routes keep the session fresh.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|css|js|map)$).*)",
  ],
};
