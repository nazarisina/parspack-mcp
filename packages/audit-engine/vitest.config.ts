import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 30_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // index.ts only re-exports; types.ts holds types only.
      exclude: ["src/index.ts", "src/types.ts"],
      reporter: ["text", "text-summary", "json-summary"],
      // `npm run coverage` fails below these (CI runs it). Floor: 90% lines.
      // Set a little under the measured values (96.6 / 94.7 / 96.7 / 84.0) so regressions show.
      thresholds: { lines: 94, statements: 92, functions: 94, branches: 81 },
    },
  },
});
