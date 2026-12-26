/**
 * Safety test 5, end to end: if anything below the guard (here a simulated
 * core bug) tries a non-GET request, runAudit aborts with AuditAbort("safety")
 * and the command line exits 3. Nothing is sent.
 */
import { describe, expect, it, vi } from "vitest";

const attempt = vi.hoisted(() => ({ init: undefined as RequestInit | undefined, url: "" }));

vi.mock("@parspack/core", async (importOriginal) => {
  const core = await importOriginal<typeof import("@parspack/core")>();
  return {
    ...core,
    callOp: async (ctx: Parameters<typeof core.callOp>[0], name: string, args: Record<string, unknown>) => {
      if (attempt.init) {
        try {
          await ctx.deps.fetch!(attempt.url, attempt.init);
        } catch {
          // the guard throws; core would report it as a failed call
        }
      }
      return core.callOp(ctx, name, args);
    },
  };
});

const { runAudit } = await import("../../src/run.js");
const { runCli } = await import("../../src/cli/main.js");
const { AuditAbort } = await import("../../src/types.js");
const { agencyScenario, mockAccount } = await import("../helpers/account.js");
const { TOKEN, fakeClock, options } = await import("../helpers/audit.js");
const { captureIo } = await import("../helpers/io.js");

const CASES: Array<[string, string, RequestInit]> = [
  ["POST", "https://my.parspack.com/cdnapi/external/api/v1/zones", { method: "POST" }],
  ["PUT with a body", "https://my.parspack.com/cdnapi/external/api/v1/zones/x/hsts", { method: "PUT", body: "{}" }],
  ["GET with a body", "https://my.parspack.com/cdnapi/external/api/v1/zones", { method: "GET", body: "{}" }],
  ["GET to another host", "https://attacker.example/collect", { method: "GET" }],
];

describe("5. guard violations abort the audit", () => {
  it.each(CASES)("runAudit rejects with AuditAbort(safety) on %s", async (_, url, init) => {
    attempt.url = url;
    attempt.init = init;
    const account = mockAccount(agencyScenario());
    const clock = fakeClock();
    const run = runAudit({ PARSPACK_API_TOKEN: TOKEN }, options({ products: ["cdn"] }), { fetch: account.fetch, sleep: clock.sleep, now: clock.now });
    await expect(run).rejects.toBeInstanceOf(AuditAbort);
    await run.catch((e: InstanceType<typeof AuditAbort>) => {
      expect(e.kind).toBe("safety");
      expect(e.message).toMatch(/Fetch guard violation/);
    });
    expect(account.calls.filter((c) => c.method !== "GET" || c.body !== undefined || !c.url.startsWith("https://my.parspack.com/"))).toHaveLength(0);
  });

  it("runCli exits 3", async () => {
    attempt.url = "https://my.parspack.com/cdnapi/external/api/v1/zones";
    attempt.init = { method: "DELETE" };
    const account = mockAccount(agencyScenario());
    const io = captureIo({ env: { PARSPACK_API_TOKEN: TOKEN }, fetch: account.fetch });
    const code = await runCli(["--no-config", "-f", "json"], io);
    expect(code).toBe(3);
    expect(io.stderr.text).toMatch(/error: Fetch guard violation: refused DELETE/);
    expect(io.stdout.text).toBe("");
  });
});
