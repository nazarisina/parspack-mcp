import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 20_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // index.ts only re-exports.
      exclude: ["src/index.ts"],
      reporter: ["text", "text-summary", "json-summary"],
      // `npm run coverage` fails below these (CI runs it). Floor: 90% lines.
      // Set a little under the measured values (98.8 / 96.6 / 95.7 / 88.3) so regressions show.
      thresholds: { lines: 96, statements: 94, functions: 93, branches: 85 },
    },
  },
});
