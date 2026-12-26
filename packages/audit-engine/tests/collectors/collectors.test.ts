/** Section 12.3: per-product collection, paging styles, failures and their coverage status. */
import { describe, expect, it } from "vitest";
import { CDN_ZONE_OPERATIONS } from "../../src/collectors/cdn.js";
import type { Report, Resource } from "../../src/types.js";
import { agencyScenario, dns, domain, order, vm, zone, type Scenario } from "../helpers/account.js";
import { audit } from "../helpers/audit.js";

const only = (products: Report["run"]["products"]) => ({ products });
const resources = async (scenario: Scenario, products: Report["run"]["products"]): Promise<{ report: Report; inv: Resource[]; ops: string[] }> => {
  const { report, ops } = await audit(scenario, { ...only(products), includeInventory: true });
  return { report, inv: report.inventory.resources ?? [], ops: ops() };
};
const coverage = (r: Report, p: string) => r.coverage.find((c) => c.product === p)!;

describe("server collector", () => {
  it("collects VMs, firewalls, keys, snapshots, reserved IPs and stop dates", async () => {
    const { inv, ops } = await resources(agencyScenario(), ["server"]);
    expect(ops).toEqual([
      "server_list_all_snapshots",
      "server_list_all_ssh_keys",
      "server_list_all_vms",
      "server_list_of_all_firewalls_for_a_user",
      "server_list_reserved_ips",
      "server_list_vm_actions",
    ]);
    const counts = Object.fromEntries(["server.vm", "server.firewall", "server.ssh_key", "server.snapshot", "server.reserved_ip"].map((k) => [k, inv.filter((r) => r.kind === k).length]));
    expect(counts).toEqual({ "server.vm": 3, "server.firewall": 2, "server.ssh_key": 2, "server.snapshot": 1, "server.reserved_ip": 2 });
    const legacy = inv.find((r) => r.name === "legacy-app")!;
    expect(legacy.data).toMatchObject({ status: "stopped", rawStatus: "off", stoppedSince: { ok: true, value: "2026-11-15T10:00:00.000Z" } });
    const web = inv.find((r) => r.name === "web-1")!;
    expect(web.data).toMatchObject({ status: "running", publicIps: ["203.0.113.10"], privateIps: ["10.128.192.124"], backupsEnabled: true, snapshotCount: 1, priceMonthly: 10 });
    const fw = inv.find((r) => r.name === "fw-default")!;
    expect(fw.data).toMatchObject({ status: "waiting", pendingChanges: 1, inbound: [{ protocol: "tcp", ports: [[22, 22]] }, { protocol: "tcp", ports: [[3306, 3306], [6379, 6379]] }, { protocol: "icmp", ports: "all" }] });
    const key = inv.find((r) => r.name === "old-laptop")!;
    expect(key.data).toEqual({ fingerprint: "SHA256:Zt4m1cN8pQ2wR7yB3vK9xL0sD5fG6hJ1aE2iU8oP3nY", keyType: "ssh-rsa", bits: 1024 });
  });

  it("follows DigitalOcean-style links.pages.next across pages", async () => {
    const vms = Array.from({ length: 5 }, (_, i) => vm({ name: `vm-${i}`, id: `id-${i}`, ip: `203.0.113.${100 + i}` }));
    const { inv, report } = await resources({ server: { vms }, pageSize: 2 }, ["server"]);
    expect(inv.filter((r) => r.kind === "server.vm").map((r) => r.name)).toEqual(["vm-0", "vm-1", "vm-2", "vm-3", "vm-4"].sort());
    expect(coverage(report, "server").status).toBe("audited");
  });

  it("a 403 on the probe gives no_access and no resources", async () => {
    const { report, inv } = await resources({ server: { status: 403 }, cdn: { zones: [zone("example.com")] } }, ["server", "cdn"]);
    expect(coverage(report, "server")).toMatchObject({ status: "no_access", resources: 0, reason: "HTTP 403" });
    expect(inv.some((r) => r.product === "server")).toBe(false);
    expect(coverage(report, "cdn").status).toBe("audited");
  });

  it("a 401 on the probe gives auth_failed", async () => {
    const { report } = await resources({ server: { status: 401 }, ssl: { orders: [] } }, ["server", "ssl"]);
    expect(coverage(report, "server").status).toBe("auth_failed");
    expect(coverage(report, "ssl").status).toBe("audited");
  });

  it("a 500 on one list gives one gap and status partial; the rest is collected", async () => {
    const s = agencyScenario();
    s.responses = { server_list_all_ssh_keys: { status: 500, body: { message: "Server Error" } } };
    const { report, inv } = await resources(s, ["server"]);
    const c = coverage(report, "server");
    expect(c.status).toBe("partial");
    expect(c.gaps.map((g) => [g.operation, g.reason, g.httpStatus])).toEqual([["server_list_all_ssh_keys", "server_error", 500]]);
    expect(inv.filter((r) => r.kind === "server.vm")).toHaveLength(3);
    expect(inv.filter((r) => r.kind === "server.ssh_key")).toHaveLength(0);
  });

  it("a failed VM action list is a gap on the VM's stop date", async () => {
    const s = agencyScenario();
    s.responses = { server_list_vm_actions: { status: 404, body: { message: "Not found" } } };
    const { report, inv } = await resources(s, ["server"]);
    const legacy = inv.find((r) => r.name === "legacy-app")!;
    expect((legacy.data as { stoppedSince: { ok: boolean } }).stoppedSince.ok).toBe(false);
    expect(coverage(report, "server").status).toBe("partial");
    const srv008 = report.findings.find((f) => f.ruleId === "SRV-008")!;
    expect(srv008).toMatchObject({ severity: "low", message: "VM is powered off; the API does not report since when" });
    expect(srv008.evidence).toMatchObject({ state: "powered off; the API does not report since when", stoppedSince: null });
  });
});

describe("CDN collector", () => {
  it("reads the zone list and the 16 per-zone operations", async () => {
    const { inv, ops, report } = await resources({ cdn: { zones: [zone("example.com", { records: [dns("@", "A", ["203.0.113.10"], { proxy: "cdn-smart-caching" })] })] } }, ["cdn"]);
    expect(ops).toEqual(["cdn_get_service_list", ...CDN_ZONE_OPERATIONS].sort());
    const z = inv.find((r) => r.kind === "cdn.zone")!;
    expect(z.data).toMatchObject({
      uuid: expect.stringMatching(/^123e4567-/),
      plan: "standard",
      ddos: { ok: true, value: { action: "js", trustTime: 3600, banTime: 900 } },
      minTls: { ok: true, value: "1.2" },
      nameservers: { ok: true, value: { assigned: ["ns1.parspack.net", "ns2.parspack.net"], current: ["ns1.parspack.net", "ns2.parspack.net"] } },
      traffic: { ok: true, value: { usedBytes: 1_073_741_824, limitBytes: 53_687_091_200 } },
    });
    const record = inv.find((r) => r.kind === "cdn.dns_record")!;
    expect(record).toMatchObject({ key: "cdn.dns_record:example.com/@/A", parent: "cdn.zone:example.com", name: "example.com A" });
    expect(coverage(report, "cdn").status).toBe("audited");
  });

  it("follows Laravel meta paging on per-zone lists", async () => {
    const z = zone("example.com", { rateLimits: ["/a", "/b", "/c", "/wp-login.php"] });
    const { inv } = await resources({ cdn: { zones: [z] }, pageSize: 3 }, ["cdn"]);
    const data = inv.find((r) => r.kind === "cdn.zone")!.data as { rateLimits: { ok: true; value: Array<{ value: string }> } };
    expect(data.rateLimits.value.map((r) => r.value)).toEqual(["/a", "/b", "/c", "/wp-login.php"]);
  });

  it("a plan-limit 403 is a plan_limit fact and the zone stays audited", async () => {
    const { inv, report } = await resources({ cdn: { zones: [zone("example.com", { plan: "free" })] } }, ["cdn"]);
    const data = inv.find((r) => r.kind === "cdn.zone")!.data as { waf: { ok: boolean; gap?: { reason: string } } };
    expect(data.waf).toMatchObject({ ok: false, gap: { reason: "plan_limit", httpStatus: 403 } });
    expect(coverage(report, "cdn").status).toBe("audited");
  });

  it("HTTP 200 with success:false is an api_error gap", async () => {
    const s: Scenario = { cdn: { zones: [zone("example.com")] }, responses: { cdn_index_hsts: { status: 200, body: { success: false, message: "zone is being set up" } } } };
    const { inv, report } = await resources(s, ["cdn"]);
    const data = inv.find((r) => r.kind === "cdn.zone")!.data as { hsts: { ok: boolean; gap?: { reason: string; message: string } } };
    expect(data.hsts).toMatchObject({ ok: false, gap: { reason: "api_error", message: expect.stringContaining("zone is being set up") } });
    expect(coverage(report, "cdn").status).toBe("partial");
    expect(report.notEvaluated.find((n) => n.ruleId === "CDN-001")?.reason).toBe("api_error");
  });

  it("a non-JSON body is an api_error gap", async () => {
    const s: Scenario = { cdn: { zones: [zone("example.com")] }, responses: { cdn_index_ddos_action: { status: 200, body: "<html>maintenance</html>" } } };
    const { inv } = await resources(s, ["cdn"]);
    expect((inv.find((r) => r.kind === "cdn.zone")!.data as { ddos: { gap?: { reason: string } } }).ddos.gap?.reason).toBe("api_error");
  });

  it("removes certificate secrets before they reach the inventory", async () => {
    const { inv } = await resources({ cdn: { zones: [zone("example.com")] } }, ["cdn"]);
    expect(JSON.stringify(inv)).not.toMatch(/CANARY_/);
  });
});

describe("SSL collector", () => {
  it("follows data.next_page_url paging and maps statuses", async () => {
    const orders = [
      order({ id: "1", domain: "a.example", status: "active", expiresDays: 100 }),
      order({ id: "2", domain: "b.example", status: "first" }),
      order({ id: "3", domain: "c.example", status: "cancelled" }),
      order({ id: "4", domain: "d.example", status: "on_hold" }),
      order({ id: "5", domain: "e.example", status: "active", expiresDays: -3 }),
    ];
    const { inv, report } = await resources({ ssl: { orders }, pageSize: 2 }, ["ssl"]);
    const states = Object.fromEntries(inv.map((r) => [r.name, [(r.data as { state: string }).state, (r.data as { statusKnown: boolean }).statusKnown]]));
    expect(states).toEqual({
      "a.example": ["issued", true],
      "b.example": ["pending", true],
      "c.example": ["inactive", true],
      "d.example": ["pending", false],
      "e.example": ["expired", true],
    });
    expect(coverage(report, "ssl").status).toBe("audited");
  });
});

describe("Domains collector", () => {
  it("reads the list (Laravel meta paging) and details, nameservers and WHOIS per domain", async () => {
    const domains = [domain("a.example", { id: "h1", locked: false }), domain("b.example", { id: "h2" }), domain("c.example", { id: "h3", ns: ["ns1.only.example"] })];
    const { inv, ops } = await resources({ domain: { domains }, pageSize: 2 }, ["domain"]);
    expect(ops).toEqual(["domain_get_domain_details_by_hash", "domain_get_name_servers", "domain_get_whois_protection", "domain_list_domains"]);
    const a = inv.find((r) => r.name === "a.example")!;
    expect(a.data).toMatchObject({
      hashId: "h1",
      status: "Active",
      tld: "example",
      expiresAt: "2027-10-22T00:00:00.000Z",
      details: { ok: true, value: { locked: false, cdnNameservers: ["ns1.parspack.net", "ns2.parspack.net", "ns3.parspack.net", "ns4.parspack.net"] } },
      nameservers: { ok: true, value: ["ns1.parspack.net", "ns2.parspack.net"] },
      whoisProtection: { ok: true, value: true },
    });
    expect(inv).toHaveLength(3);
    expect(JSON.stringify(inv)).not.toMatch(/CANARY_EPP/);
  });
});

describe("budget", () => {
  it("maxRequests 5 on a larger account gives budget gaps, a notice, partial coverage and still a report", async () => {
    const { report, calls } = await audit(agencyScenario(), { limits: { concurrency: 1, rps: 50, maxRequests: 5, timeoutMs: 30_000, deadlineMs: 900_000 } });
    expect(calls).toHaveLength(5);
    expect(report.run.requests.total).toBe(5);
    expect(report.notices.map((n) => n.code)).toContain("budget_reached");
    expect(report.run.complete).toBe(false);
    expect(report.summary.partial).toBe(true);
    const reasons = new Set(report.coverage.flatMap((c) => c.gaps.map((g) => g.reason)));
    expect(reasons.has("budget")).toBe(true);
    expect(report.coverage.some((c) => c.status === "partial" || c.status === "error")).toBe(true);
  });

  it("the deadline stops collection the same way", async () => {
    const { report, calls } = await audit(agencyScenario(), { limits: { concurrency: 1, rps: 1, maxRequests: 5000, timeoutMs: 30_000, deadlineMs: 3_000 } });
    expect(report.notices.map((n) => n.code)).toContain("budget_reached");
    expect(report.run.requests.total).toBe(calls.length);
    expect(calls.length).toBeLessThanOrEqual(4);
  });
});
