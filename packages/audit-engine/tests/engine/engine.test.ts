/** Section 12.5: suppressions, fingerprints and selectors. */
import { describe, expect, it } from "vitest";
import { fingerprint } from "../../src/engine/fingerprint.js";
import { clampEvidence, cliCommand } from "../../src/engine/evaluate.js";
import { matchSelector, selectRules } from "../../src/engine/select.js";
import { applySuppressions, expiryEnd, waiverMatches } from "../../src/engine/suppress.js";
import { RULES } from "../../src/rules/registry.js";
import { runAudit } from "../../src/run.js";
import { UsageError, type CheckRecord, type Finding } from "../../src/types.js";
import { RUN_ID, options } from "../helpers/audit.js";
import { NOW } from "../helpers/resources.js";

const finding = (ruleId: string, key: string, name: string): Finding => {
  const [kind, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  return {
    fingerprint: fingerprint(ruleId, key),
    ruleId,
    severity: "high",
    category: "security",
    product: "cdn",
    title: "t",
    message: "m",
    resource: { key, kind: kind as Finding["resource"]["kind"], product: "cdn", id, name },
    evidence: {},
    remediation: { text: "x" },
    references: [],
  };
};
const failCheck = (f: Finding): CheckRecord => ({ ruleId: f.ruleId, product: f.product, category: f.category, resourceKey: f.resource.key, outcome: "fail", severity: f.severity });

const F1 = finding("CDN-010", "cdn.dns_record:example-shop.com/@/MX", "example-shop.com MX");
const F2 = finding("CDN-010", "cdn.dns_record:other.com/@/MX", "other.com MX");
const F3 = finding("CDN-005", "cdn.zone:example.com", "example.com");
const ALL = [F1, F2, F3];
const suppress = (o: Partial<Parameters<typeof applySuppressions>[0]>) =>
  applySuppressions({ findings: ALL, checks: ALL.map(failCheck), ignore: [], waivers: [], enabled: true, now: NOW, ...o });
const REASON = "accepted by the client until migration";

describe("suppressions", () => {
  it("an ignore suppresses every finding of the rule", () => {
    const out = suppress({ ignore: [{ rule: "CDN-010", reason: REASON, expires: "2027-03-01", approvedBy: "ops" }] });
    expect(out.open.map((f) => f.resource.key)).toEqual([F3.resource.key]);
    expect(out.suppressed).toHaveLength(2);
    expect(out.suppressed[0]!.suppression).toEqual({ type: "ignore", reason: REASON, expires: "2027-03-01", approvedBy: "ops" });
    expect(out.checks.filter((c) => c.outcome === "suppressed")).toHaveLength(2);
    expect(out.notices).toEqual([]);
  });

  it("a waiver matches by key glob or by kind:name, case-insensitively", () => {
    expect(waiverMatches("cdn.dns_record:example-shop.com/*", F1)).toBe(true);
    expect(waiverMatches("CDN.DNS_RECORD:EXAMPLE-SHOP.COM MX", F1)).toBe(true);
    expect(waiverMatches("cdn.dns_record:example-shop.com/*", F2)).toBe(false);
    const out = suppress({ waivers: [{ rule: "cdn-010", resource: "cdn.dns_record:example-shop.com*", reason: REASON, expires: "2027-01-31" }] });
    expect(out.suppressed.map((f) => f.resource.key)).toEqual([F1.resource.key]);
    expect(out.suppressed[0]!.suppression.type).toBe("waiver");
  });

  it("expiry is inclusive of the whole expiry day (UTC)", () => {
    const day = "2026-12-26";
    expect(expiryEnd(day)).toBe(Date.parse("2026-12-26T23:59:59.999Z"));
    const onTheDay = suppress({ ignore: [{ rule: "CDN-005", reason: REASON, expires: day }], now: Date.parse("2026-12-26T23:59:59Z") });
    expect(onTheDay.suppressed).toHaveLength(1);
    const dayAfter = suppress({ ignore: [{ rule: "CDN-005", reason: REASON, expires: day }], now: Date.parse("2026-12-27T00:00:00Z") });
    expect(dayAfter.suppressed).toHaveLength(0);
    expect(dayAfter.notices.map((n) => n.code)).toEqual(["expired_suppression"]);
    expect(dayAfter.notices[0]!.message).toBe("ignore CDN-005 expired on 2026-12-26; it no longer suppresses anything");
  });

  it("an entry that matches nothing gives an unused notice", () => {
    const out = suppress({ waivers: [{ rule: "CDN-010", resource: "cdn.dns_record:nothing/*", reason: REASON, expires: "2027-01-31" }] });
    expect(out.notices.map((n) => [n.code, n.data])).toEqual([["unused_suppression", { rule: "CDN-010", resource: "cdn.dns_record:nothing/*" }]]);
  });

  it("the longest-lived matching entry is reported", () => {
    const out = suppress({
      ignore: [{ rule: "CDN-005", reason: "short ignore reason", expires: "2027-01-01" }],
      waivers: [{ rule: "CDN-005", resource: "cdn.zone:example.com", reason: "long waiver reason", expires: "2027-06-01" }],
    });
    expect(out.suppressed[0]!.suppression).toMatchObject({ type: "waiver", expires: "2027-06-01" });
  });

  it("--no-suppressions disables everything, without notices", () => {
    const out = suppress({ enabled: false, ignore: [{ rule: "CDN-010", reason: REASON, expires: "2020-01-01" }] });
    expect(out.open).toHaveLength(3);
    expect(out.suppressed).toHaveLength(0);
    expect(out.notices).toHaveLength(0);
  });

  it("suppressions raise the score but not scoreWithoutSuppressions (demo)", async () => {
    const base = await runAudit({}, options({ source: { kind: "demo" } }), { now: () => NOW, runId: () => RUN_ID });
    const waived = await runAudit(
      {},
      options({ source: { kind: "demo" }, suppressions: { ignore: [{ rule: "SRV-004", reason: REASON, expires: "2027-03-01" }], waivers: [], enabled: true } }),
      { now: () => NOW, runId: () => RUN_ID },
    );
    expect(waived.summary.suppressed).toBe(1);
    expect(waived.summary.findings.critical).toBe(0);
    expect(waived.summary.score!).toBeGreaterThan(base.summary.score!);
    expect(waived.summary.scoreWithoutSuppressions).toBe(base.summary.score);
    expect(waived.suppressed[0]!.fingerprint).toBe(base.findings.find((f) => f.ruleId === "SRV-004")!.fingerprint);
  });
});

describe("fingerprints", () => {
  it("are fixed for known findings", () => {
    expect(fingerprint("SSL-004", "ssl.order:07e0-32ff-f210-b126")).toBe("d847fcadfb4162aab95c");
    expect(fingerprint("CDN-010", "cdn.dns_record:example-shop.com/@/MX")).toBe("04cd391e800fb519ab58");
    expect(fingerprint("SRV-004", "server.firewall:2")).toBe("f7b0abb1cb3b4ee5b4b0");
  });

  it("do not depend on severity overrides or the report language", async () => {
    const a = await runAudit({}, options({ source: { kind: "demo" } }), { now: () => NOW, runId: () => RUN_ID });
    const b = await runAudit({}, options({ source: { kind: "demo" }, rules: { include: [], exclude: [], severity: { "SRV-004": "low", "SSL-004": "critical" } } }), { now: () => NOW, runId: () => RUN_ID });
    const fps = (r: typeof a) => r.findings.map((f) => `${f.ruleId} ${f.fingerprint}`).sort();
    expect(fps(b)).toEqual(fps(a));
    expect(b.findings.find((f) => f.ruleId === "SRV-004")!.severity).toBe("low");
    expect(a.findings.find((f) => f.ruleId === "SSL-004")!.fingerprint).toBe("d847fcadfb4162aab95c");
  });

  it("include the discriminator when given", () => {
    expect(fingerprint("X-001", "k", "a")).not.toBe(fingerprint("X-001", "k"));
    expect(fingerprint("X-001", "k")).toMatch(/^[0-9a-f]{20}$/);
  });
});

describe("selectors", () => {
  const ids = (sel: string) => matchSelector(sel, RULES).map((r) => r.id);
  it("each form", () => {
    expect(ids("SSL-004")).toEqual(["SSL-004"]);
    expect(ids("ssl-*")).toEqual(["SSL-001", "SSL-003", "SSL-004"]);
    expect(ids("tag:email")).toEqual(["CDN-010", "CDN-014", "CDN-015", "CDN-016"]);
    expect(ids("category:cost")).toEqual(["SRV-008", "SRV-012"]);
    expect(ids("product:domain")).toEqual(["DOM-001", "DOM-002", "DOM-004", "DOM-006"]);
    expect(ids("severity:critical")).toEqual(["SRV-004", "SRV-005"]);
    expect(ids("severity>=high").length).toBe(RULES.filter((r) => r.severity === "critical" || r.severity === "high").length);
  });

  it("include minus exclude, intersected with products", () => {
    const sel = selectRules(RULES, ["product:cdn,ssl-*"], ["CDN-01*", "tag:email"], ["cdn", "ssl"]).map((r) => r.id);
    expect(sel).toEqual(["CDN-001", "CDN-003", "CDN-004", "CDN-005", "CDN-006", "CDN-007", "CDN-009", "CDN-020", "SSL-001", "SSL-003", "SSL-004"]);
    expect(selectRules(RULES, ["ssl-*", "DOM-001"], [], ["ssl"]).map((r) => r.id)).toEqual(["SSL-001", "SSL-003", "SSL-004"]);
    expect(selectRules(RULES, [], [], ["ssl"]).map((r) => r.id)).toEqual(["SSL-001", "SSL-003", "SSL-004"]);
  });

  it("an unknown or malformed selector is a usage error", () => {
    expect(() => selectRules(RULES, ["NOPE-001"], [], ["cdn"])).toThrow(UsageError);
    expect(() => selectRules(RULES, ["NOPE-001"], [], ["cdn"])).toThrow(/matches no rule/);
    expect(() => matchSelector("severity:urgent", RULES)).toThrow(/Unknown severity/);
    expect(() => matchSelector("cdn 001", RULES)).toThrow(/Invalid rule selector/);
  });
});

describe("evaluation helpers", () => {
  it("cliCommand quotes values and passes JSON-like strings with :=", () => {
    expect(cliCommand("cdn_update_hsts", { zone_uuid: "u-1", enabled: true, max_age: 15552000 })).toBe("parspack call cdn_update_hsts --param zone_uuid=u-1 --param enabled=true --param max_age=15552000");
    expect(cliCommand("cdn_update_min_tls_version", { zone_uuid: "u", min_tls_version: "1.2" })).toBe("parspack call cdn_update_min_tls_version --param zone_uuid=u --param min_tls_version:=1.2");
    expect(cliCommand("x_op", { a: "it's here" })).toBe("parspack call x_op --param 'a=it'\\''s here'");
    expect(cliCommand("x_op", { a: { b: 1 } })).toBe(`parspack call x_op --data '{"a":{"b":1}}'`);
  });

  it("clampEvidence cuts keys, strings and arrays", () => {
    const big = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`k${i}`, i]));
    expect(Object.keys(clampEvidence(big))).toHaveLength(10);
    expect((clampEvidence({ s: "x".repeat(500) }).s as string).length).toBe(200);
    expect((clampEvidence({ a: Array.from({ length: 40 }, (_, i) => String(i)) }).a as string[]).length).toBe(25);
    expect(clampEvidence({ n: Number.POSITIVE_INFINITY }).n).toBeNull();
  });
});
