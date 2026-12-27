import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 20_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // index.ts is the process entry point: it runs in a child process in the
      // stdio / HTTP end-to-end tests, which in-process coverage cannot see.
      exclude: ["src/index.ts"],
      reporter: ["text", "text-summary", "json-summary"],
      // `npm run coverage` fails below these (CI runs it). Floor: 85% lines.
      // Set a little under the measured values (98.6 / 96.4 / 99.2 / 81.9) so regressions show.
      thresholds: { lines: 95, statements: 93, functions: 95, branches: 78 },
    },
  },
});
