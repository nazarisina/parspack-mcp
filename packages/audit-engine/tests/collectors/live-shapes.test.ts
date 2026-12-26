/**
 * Regression tests from a read-only run against the live API (tests/fixtures/api-live): the real
 * response shapes, served over the mock API for one zone, through collection, rules and reports.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { render } from "../../src/report/index.js";
import { validateSchema } from "../../src/report/schema.js";
import type { Report, RenderOptions } from "../../src/types.js";
import { zone, type Scenario } from "../helpers/account.js";
import { audit } from "../helpers/audit.js";

const live = (name: string): { success: boolean; message: string; data: Record<string, unknown> } =>
  JSON.parse(readFileSync(new URL(`../fixtures/api-live/cdn/${name}.json`, import.meta.url), "utf8"));

const OPTS: RenderOptions = { lang: "en", color: false, width: 120, maxFindings: 0, minSeverity: "info", sarifAnchor: ".parspack-audit.yml", failOn: "none" };

/** One free-plan zone whose detail and ns-records answers are the live bodies (optionally edited). */
async function liveZone(edit: { service?: (d: Record<string, unknown>) => void; ns?: (d: Record<string, unknown>) => void } = {}): Promise<Report> {
  const service = live("cdn_get_service");
  const ns = live("cdn_get_ns_records");
  edit.service?.(service.data);
  edit.ns?.(ns.data);
  const scenario: Scenario = {
    cdn: { zones: [zone("example.ir", { plan: "free" })] },
    responses: {
      cdn_get_service: { status: 200, body: service },
      cdn_get_ns_records: { status: 200, body: ns },
    },
  };
  const { report } = await audit(scenario, { products: ["cdn"], includeInventory: true });
  return report;
}

const cdn018 = (r: Report) => ({
  findings: r.findings.filter((f) => f.ruleId === "CDN-018"),
  notEvaluated: r.notEvaluated.filter((n) => n.ruleId === "CDN-018"),
  checks: r.rules.find((x) => x.id === "CDN-018")!.checks,
});

describe("CDN-018 against the live response shapes", () => {
  it("normalizes the live bodies: null ns3/ns4 dropped, empty current_ns, ns_status true", async () => {
    const report = await liveZone();
    const z = report.inventory.resources!.find((r) => r.kind === "cdn.zone")!.data as unknown as Record<string, { ok: boolean; value: unknown }>;
    expect(z.nameservers).toEqual({ ok: true, value: { assigned: ["lightning.parspack.net", "pasture.parspack.net"], current: [] } });
    expect(z.service).toEqual({ ok: true, value: { proxy: true, nsStatus: true } });
  });

  it("a delegated zone with current_ns [] and ns_status true passes (was a HIGH false positive)", async () => {
    const report = await liveZone();
    expect(cdn018(report)).toMatchObject({ findings: [], notEvaluated: [], checks: { pass: 1, fail: 0 } });
    expect(render("terminal", report, OPTS)).not.toMatch(/\(none\)|CDN-018/);
  });

  it("ns_status false fires even though current_ns is empty", async () => {
    const report = await liveZone({ service: (d) => (d.ns_status = false) });
    const { findings } = cdn018(report);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      severity: "high",
      message: "The zone reports its nameservers are not delegated (ns_status false); assigned: lightning.parspack.net, pasture.parspack.net",
      evidence: { assigned: ["lightning.parspack.net", "pasture.parspack.net"], current: [], nsStatus: false },
    });
  });

  it("without ns_status, a non-empty current_ns that differs fires", async () => {
    const report = await liveZone({ service: (d) => delete d.ns_status, ns: (d) => (d.current_ns = ["ns1.registrar.example", "ns2.registrar.example"]) });
    expect(cdn018(report).findings[0]?.message).toBe("Current nameservers ns1.registrar.example, ns2.registrar.example are not the assigned lightning.parspack.net, pasture.parspack.net");
  });

  it("without ns_status, a current_ns that matches passes", async () => {
    const report = await liveZone({ service: (d) => delete d.ns_status, ns: (d) => (d.current_ns = ["lightning.parspack.net.", "pasture.parspack.net."]) });
    expect(cdn018(report)).toMatchObject({ findings: [], checks: { pass: 1 } });
  });

  it.each([
    ["ns_status absent and current_ns []", { service: (d: Record<string, unknown>) => delete d.ns_status }],
    ["ns_status null and current_ns []", { service: (d: Record<string, unknown>) => (d.ns_status = null) }],
  ])("%s is not evaluated with a coverage note, not a finding", async (_, edit) => {
    const report = await liveZone(edit);
    const { findings, notEvaluated, checks } = cdn018(report);
    expect(findings).toEqual([]);
    expect(checks).toMatchObject({ pass: 0, fail: 0, notEvaluated: 1 });
    expect(notEvaluated).toEqual([
      {
        ruleId: "CDN-018",
        resource: expect.objectContaining({ name: "example.ir" }),
        reason: "insufficient_data",
        detail: "neither ns_status nor current_ns was reported; delegation unknown",
      },
    ]);
    // Unknown data is not a collection failure: the score is not marked partial.
    expect(report.summary.partial).toBe(false);
    expect(validateSchema(JSON.parse(render("json", report, OPTS)))).toEqual([]);
    expect(render("terminal", report, OPTS)).toContain(
      "Not evaluated: CDN-018 example.ir (neither ns_status nor current_ns was reported; delegation unknown).",
    );
    expect(render("markdown", report, OPTS)).toMatch(/\*\*Not evaluated\*\*\n\n- `CDN-018` `example\.ir`: neither ns_status/);
    expect(render("html", report, OPTS)).toContain("<code dir=\"ltr\">CDN-018</code> <code dir=\"ltr\">example.ir</code>");
    expect(render("junit", report, { ...OPTS, failOn: "low" })).toMatch(/<testcase [^>]*name="CDN-018[^"]*"[^>]*>\s*<skipped message="not evaluated: insufficient_data"\/>/);
  });

  it("zone detail and ns-records both failing is not evaluated, not a finding", async () => {
    const scenario: Scenario = {
      cdn: { zones: [zone("example.ir", { plan: "free" })] },
      responses: {
        cdn_get_service: { status: 500, body: { message: "Server Error" } },
        cdn_get_ns_records: { status: 500, body: { message: "Server Error" } },
      },
    };
    const { report } = await audit(scenario, { products: ["cdn"] });
    expect(cdn018(report).findings).toEqual([]);
    expect(cdn018(report).notEvaluated.map((n) => n.reason)).toEqual(["insufficient_data"]);
  });
});
