import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    alias: {
      // `server-only` intentionally throws outside RSC environments; unit
      // tests stub it so server modules stay importable.
      "server-only": fileURLToPath(
        new URL("./src/test/server-only-stub.ts", import.meta.url),
      ),
    },
  },
  test: {
    // Pure domain tests run in Node. Component tests opt into jsdom with a
    // `// @vitest-environment jsdom` docblock at the top of the test file.
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
