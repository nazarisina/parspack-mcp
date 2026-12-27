import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 60_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // index.ts is the process entry point: it runs in a child process in the
      // end-to-end tests, which in-process coverage cannot see. Everything else
      // this package runs lives in @parspack/audit-engine, which has its own
      // thresholds; what is left here (version.ts) must stay fully covered.
      exclude: ["src/index.ts"],
      reporter: ["text", "text-summary", "json-summary"],
      // `npm run coverage` fails below these (CI runs it).
      thresholds: { lines: 100, statements: 100, functions: 100, branches: 100 },
    },
  },
});
