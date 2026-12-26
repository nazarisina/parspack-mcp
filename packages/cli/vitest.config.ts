import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 20_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // index.ts and io.ts are the process entry point and its wiring to the real
      // process streams: they run in a child process in the end-to-end tests,
      // which in-process coverage cannot see.
      exclude: ["src/index.ts", "src/io.ts"],
      reporter: ["text", "text-summary", "json-summary"],
      // `npm run coverage` fails below these (CI runs it). Floor: 90% lines.
      // Set a little under the measured values (94.2 / 90.3 / 95.5 / 76.2) so regressions show.
      thresholds: { lines: 92, statements: 88, functions: 92, branches: 74 },
    },
  },
});
