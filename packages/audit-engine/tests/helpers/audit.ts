/** Running the engine in-process against a mocked account with a fake clock. */
import type { Env } from "@parspack/core";
import { defaultThresholds } from "../../src/config/defaults.js";
import { runAudit } from "../../src/run.js";
import type { Report, ResolvedOptions } from "../../src/types.js";
import { SCENARIO_NOW, mockAccount, type Scenario } from "./account.js";

export const TOKEN = "tok_TEST_7f3a9c1e5b2d4f6a8c0e";
export const RUN_ID = "00000000-0000-4000-8000-000000000001";

export function options(over: Partial<ResolvedOptions> = {}): ResolvedOptions {
  return {
    products: ["server", "cdn", "ssl", "domain"],
    rules: { include: [], exclude: [], severity: {} },
    thresholds: defaultThresholds(),
    suppressions: { ignore: [], waivers: [], enabled: true },
    gates: { failOn: "none", minScore: null, strict: false },
    limits: { concurrency: 4, rps: 50, maxRequests: 5000, timeoutMs: 30_000, deadlineMs: 900_000 },
    source: { kind: "api" },
    label: null,
    configFile: null,
    includeInventory: false,
    ...over,
  };
}

/** A clock that only moves when something sleeps. */
export function fakeClock(start = SCENARIO_NOW): { now: () => number; sleep: (ms: number) => Promise<void>; slept: number[] } {
  let t = start;
  const slept: number[] = [];
  return {
    now: () => t,
    sleep: async (ms: number) => {
      slept.push(ms);
      t += ms;
    },
    slept,
  };
}

export interface AuditRun {
  report: Report;
  calls: ReturnType<typeof mockAccount>["calls"];
  ops: () => string[];
}

export async function audit(scenario: Scenario, over: Partial<ResolvedOptions> = {}, env: Env = { PARSPACK_API_TOKEN: TOKEN }): Promise<AuditRun> {
  const account = mockAccount(scenario);
  const clock = fakeClock();
  const report = await runAudit(env, options(over), { fetch: account.fetch, sleep: clock.sleep, now: clock.now, runId: () => RUN_ID });
  return { report, calls: account.calls, ops: account.ops };
}
