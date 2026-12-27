/** The full pipeline on the mocked agency account: the live findings that motivate the rules. */
import { describe, expect, it } from "vitest";
import { agencyScenario } from "../helpers/account.js";
import { audit } from "../helpers/audit.js";

describe("agency account end to end (in-process)", async () => {
  const { report, calls } = await audit(agencyScenario());
  const find = (rule: string, name?: string) => report.findings.filter((f) => f.ruleId === rule && (!name || f.resource.name === name));

  it("audits every product completely except the free-plan WAF", () => {
    expect(report.coverage.map((c) => [c.product, c.status])).toEqual([
      ["server", "audited"],
      ["cdn", "audited"],
      ["ssl", "audited"],
      ["domain", "audited"],
    ]);
    const cdn = report.coverage.find((c) => c.product === "cdn")!;
    expect(cdn.gaps.map((g) => [g.operation, g.reason])).toEqual([["cdn_index_modsec_rules", "plan_limit"]]);
    expect(report.notices.map((n) => n.code)).toContain("plan_limited");
  });

  it("finds the SSL order typo against the CDN zone", () => {
    const [f] = find("SSL-004");
    expect(f?.message).toBe("Order domain mahashid-gallery.ir looks like mahshid-gallery.ir (distance 1), found in CDN, Domains");
    expect(f?.severity).toBe("high");
  });

  it("finds the MX record behind the CDN proxy", () => {
    const [f] = find("CDN-010");
    expect(f?.resource.name).toBe("example-shop.com MX");
    expect(f?.message).toBe("MX target mx.example-shop.com is proxied (cdn-no-caching)");
    expect(f?.remediation.api?.operation).toBe("cdn_update_dns_record");
  });

  it("finds the direct mail record on the proxied origin IP", () => {
    const [f] = find("CDN-009");
    expect(f?.resource.name).toBe("mail.mahshid-gallery.ir A");
    expect(f?.evidence.referencedByMx).toBe(true);
  });

  it("finds missing SPF and DMARC, and DDoS action none", () => {
    expect(find("CDN-014", "mahshid-gallery.ir")[0]?.message).toBe("No SPF record");
    expect(find("CDN-015", "mahshid-gallery.ir")[0]?.message).toBe("No DMARC record");
    expect(find("CDN-015", "example-shop.com")[0]?.severity).toBe("low");
    expect(find("CDN-005", "mahshid-gallery.ir")).toHaveLength(1);
    expect(find("CDN-007", "mahshid-gallery.ir")[0]?.severity).toBe("info");
  });

  it("finds the powered-off VM that is still billed", () => {
    const [f] = find("SRV-008");
    expect(f?.resource.name).toBe("legacy-app");
    expect(f?.message).toBe("VM has been powered off for 41 days");
  });

  it("finds firewall, key, backup, EOL and reserved-IP problems", () => {
    expect(find("SRV-004", "fw-default")[0]?.evidence.ports).toEqual(["3306", "6379"]);
    expect(find("SRV-002", "fw-default")).toHaveLength(1);
    expect(find("SRV-002", "fw-web")).toHaveLength(0);
    expect(find("SRV-015", "fw-default")).toHaveLength(1);
    expect(find("SRV-013", "old-laptop")[0]?.evidence.bits).toBe(1024);
    expect(find("SRV-006", "db-1")).toHaveLength(1);
    expect(find("SRV-007", "db-1")).toHaveLength(1);
    expect(find("SRV-009", "db-1")[0]?.severity).toBe("high");
    expect(find("SRV-012")[0]?.resource.name).toBe("203.0.113.40");
  });

  it("finds DNS, certificate, nameserver and domain problems", () => {
    expect(find("CDN-011")[0]?.resource.name).toBe("*.agency-site.net A");
    expect(find("CDN-012")[0]?.resource.name).toBe("_acme-challenge.example-shop.com TXT");
    expect(find("CDN-018", "agency-site.net")).toHaveLength(1);
    expect(find("CDN-020", "example-shop.com")[0]?.severity).toBe("critical");
    expect(find("SSL-001", "mahashid-gallery.ir")[0]?.severity).toBe("high");
    expect(find("SSL-003", "example-shop.com")[0]?.severity).toBe("high");
    expect(find("DOM-001", "example-shop.com")[0]?.severity).toBe("high");
    expect(find("DOM-001", "old-client.com")[0]?.severity).toBe("medium");
    expect(find("DOM-002", "example-shop.com")).toHaveLength(1);
    expect(find("DOM-002", "mahshid-gallery.ir")).toHaveLength(0);
    expect(find("DOM-004", "agency-site.net")[0]?.severity).toBe("high");
    expect(find("DOM-006", "old-client.com")).toHaveLength(1);
  });

  it("raises an unknown_status notice for an unknown SSL order status", () => {
    expect(report.notices.find((n) => n.code === "unknown_status")?.data).toEqual({ product: "ssl", status: "on_hold" });
  });

  it("only sends GETs", () => {
    expect(calls.length).toBeGreaterThan(50);
    expect(new Set(calls.map((c) => c.method))).toEqual(new Set(["GET"]));
    expect(report.run.requests.total).toBe(calls.length);
  });
});
