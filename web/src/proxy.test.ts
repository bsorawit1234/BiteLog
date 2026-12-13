import { NextRequest } from "next/server";
import { afterEach, expect, test, vi } from "vitest";
import { proxy } from "./proxy";

afterEach(() => vi.unstubAllEnvs());

test.each([
  "GET",
  "HEAD",
  "OPTIONS",
  "POST",
])("production blocks %s on the analysis endpoint before auth", async (method) => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", undefined);
  const request = new NextRequest("http://localhost/api/proof/analyze", {
    method,
  });
  expect((await proxy(request)).status).toBe(404);
});
