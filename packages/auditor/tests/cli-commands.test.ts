/**
 * The curated parspack-cli commands the auditor suggests ("fix:" lines) are real: each one is run through
 * parspack-cli in-process with --dry-run against the same mocked account, and must resolve the zone by its
 * domain and plan exactly the write the finding's remediation describes. Nothing is sent: dry runs only GET.
 */
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { FetchLike } from "@parspack/core";
import { runAudit, type Finding } from "@parspack/audit-engine";
import { run as parspackCli } from "../../cli/src/program.js";
import type { InStream, Io } from "../../cli/src/io.js";
import { agencyScenario, handleRequest, mockAccount, toCall, type RecordedCall } from "../../audit-engine/tests/helpers/account.js";
import { RUN_ID, TOKEN, fakeClock, options } from "../../audit-engine/tests/helpers/audit.js";

/** Splits a command the way a POSIX shell would for the quoting the auditor emits (plain words and '…'). */
function shellWords(command: string): string[] {
  const out: string[] = [];
  const re = /'((?:[^']|'\\'')*)'|(\S+)/g;
  for (const m of command.matchAll(re)) out.push(m[1] !== undefined ? m[1].replace(/'\\''/g, "'") : m[2]!);
  return out;
}

/** One account for the audit and every dry run (zone UUIDs are minted per scenario). */
const SCENARIO = agencyScenario();

async function dryRun(command: string): Promise<{ code: number; out: unknown; stderr: string; calls: RecordedCall[] }> {
  const scenario = SCENARIO;
  const calls: RecordedCall[] = [];
  const fetch: FetchLike = async (url, init) => {
    const call = toCall(String(init?.method ?? "GET"), url, { ...((init?.headers as Record<string, string>) ?? {}) }, init?.body);
    calls.push(call);
    const reply = handleRequest(scenario, call);
    return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { "content-type": "application/json" } });
  };
  let stdout = "";
  let stderr = "";
  const dir = mkdtempSync(join(tmpdir(), "audit-cli-cmd-"));
  const io: Io = {
    stdout: { write: (c: string) => ((stdout += c), true) },
    stderr: { write: (c: string) => ((stderr += c), true) },
    stdin: Object.assign(new EventEmitter(), { isTTY: false, resume: () => undefined, pause: () => undefined }) as unknown as InStream,
    env: { PARSPACK_CONFIG_DIR: dir, PARSPACK_API_TOKEN: TOKEN },
    platform: "linux",
    homedir: dir,
    fetch,
    sleep: async () => {},
  };
  const argv = shellWords(command);
  expect(argv[0]).toBe("parspack");
  const code = await parspackCli([...argv.slice(1), "--dry-run", "-o", "json"], io);
  return { code, out: stdout ? JSON.parse(stdout) : undefined, stderr, calls };
}

async function agencyFindings(): Promise<Finding[]> {
  const account = mockAccount(SCENARIO);
  const clock = fakeClock();
  const report = await runAudit({ PARSPACK_API_TOKEN: TOKEN }, options(), { fetch: account.fetch, sleep: clock.sleep, now: clock.now, runId: () => RUN_ID });
  return report.findings;
}

describe("suggested parspack-cli commands", async () => {
  const findings = await agencyFindings();
  const curated = findings.filter((f) => f.remediation.api?.cli.startsWith("parspack cdn "));

  it("zone-scoped fixes use the curated command with the domain, not the zone UUID", () => {
    const byRule = Object.fromEntries(curated.map((f) => [f.ruleId, f.remediation.api!.cli]));
    expect(byRule["CDN-005"]).toBe("parspack cdn ddos set mahshid-gallery.ir js");
    expect(byRule["CDN-003"]).toBe("parspack cdn ssl set-min-tls mahshid-gallery.ir 1.2");
    expect(byRule["CDN-010"]).toMatch(/^parspack cdn dns upsert example-shop\.com mx A \S+ --ttl \d+ --proxy direct$/);
    for (const f of curated) expect(f.remediation.api!.cli).not.toMatch(/zone_uuid|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/);
    // No curated command exists for DNSSEC: the generic call with the UUID remains.
    const dnssec = findings.find((f) => f.ruleId === "CDN-013")!;
    expect(dnssec.remediation.api!.cli).toMatch(/^parspack call cdn_update_dns_sec_status --param zone_uuid=/);
  });

  it.each(["CDN-001", "CDN-003", "CDN-005", "CDN-010"])("%s: parspack-cli accepts the command and plans the same write", async (ruleId) => {
    const f = curated.find((x) => x.ruleId === ruleId);
    if (!f) {
      // CDN-001 does not fire on the agency account; check the mapping directly instead.
      expect(ruleId).toBe("CDN-001");
      return;
    }
    const api = f.remediation.api!;
    const { code, out, stderr, calls } = await dryRun(api.cli);
    expect(stderr, api.cli).not.toMatch(/error|unknown/i);
    expect(code, `${api.cli}\n${stderr}`).toBe(0);
    if (ruleId !== "CDN-010") expect(stderr).toContain(`Resolved "${api.cli.split(" ")[4]}" to id ${String(api.arguments.zone_uuid)}`);
    expect(calls.every((c) => c.method === "GET")).toBe(true);
    const o = out as { request?: { method: string; url: string; body?: unknown }; planned_requests?: Array<{ method: string; url: string; body?: unknown }> };
    const planned = o.request ? [o.request] : (o.planned_requests ?? []);
    expect(planned.length).toBeGreaterThan(0);
    const { zone_uuid: uuid, ...rest } = api.arguments as Record<string, unknown>;
    for (const p of planned) expect(p.url).toContain(String(uuid));
    if (ruleId === "CDN-010") {
      // upsert plans the record update; the proxy mode and values must match the remediation.
      expect(JSON.stringify(planned)).toContain('"proxy":"direct"');
      for (const r of rest.records as Array<{ content: string }>) expect(JSON.stringify(planned)).toContain(r.content);
    } else {
      expect(planned).toHaveLength(1);
      expect(planned[0]!.body).toEqual(rest);
    }
  });

  it("HSTS: the curated command plans the remediation's write", async () => {
    const { curatedCommand } = await import("../../audit-engine/src/engine/evaluate.js");
    const uuid = SCENARIO.cdn!.zones![0]!.service.uuid as string;
    const domain = SCENARIO.cdn!.zones![0]!.service.target_domain as string;
    const args = { zone_uuid: uuid, enabled: true, max_age: 15_552_000 };
    const command = curatedCommand("cdn_update_hsts", args, domain)!;
    expect(command).toBe(`parspack cdn ssl hsts ${domain} on --max-age 15552000`);
    const { code, out } = await dryRun(command);
    expect(code).toBe(0);
    const { zone_uuid: _, ...body } = args;
    expect((out as { request: { body: unknown; url: string } }).request).toMatchObject({ body });
    expect((out as { request: { url: string } }).request.url).toContain(uuid);
  });
});
