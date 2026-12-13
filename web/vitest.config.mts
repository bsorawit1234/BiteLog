import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    // Pure domain tests run in Node. Component tests opt into jsdom with a
    // `// @vitest-environment jsdom` docblock at the top of the test file.
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
