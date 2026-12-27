/**
 * The spec's own response examples (tests/fixtures/api/<product>/<operation>.json,
 * the canary secrets added to the certificate fixture) served verbatim for every
 * audited operation: collectors normalize them, rules run without errors, and no
 * secret reaches the inventory.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AUDIT_OPERATIONS } from "../../src/client/allowlist.js";
import { serializeInventory } from "../../src/inventory/serialize.js";
import type { Inventory, Resource } from "../../src/types.js";
import type { Scenario } from "../helpers/account.js";
import { audit } from "../helpers/audit.js";

const DIR = fileURLToPath(new URL("../fixtures/api/", import.meta.url));
const FIXTURES = Object.fromEntries(
  readdirSync(DIR).flatMap((product) =>
    readdirSync(join(DIR, product))
      .filter((f) => f.endsWith(".json"))
      .map((f) => [f.replace(/\.json$/, ""), JSON.parse(readFileSync(join(DIR, product, f), "utf8"))]),
  ),
);

describe("spec example fixtures", async () => {
  const scenario: Scenario = { responses: Object.fromEntries(Object.entries(FIXTURES).map(([op, body]) => [op, { status: 200, body }])) };
  let inventory: Inventory | undefined;
  const { report } = await audit(scenario, { includeInventory: true });
  inventory = { collectedAt: "", resources: report.inventory.resources!, coverage: report.coverage };
  const of = (kind: string): Resource[] => inventory!.resources.filter((r) => r.kind === kind);
  const named = (kind: string, name: string): Resource => of(kind).find((r) => r.name === name)!;

  it("there is one fixture per audited operation", () => {
    expect(Object.keys(FIXTURES).sort()).toEqual([...AUDIT_OPERATIONS].sort());
  });

  it("every product is collected and every rule runs without error", () => {
    expect(report.coverage.map((c) => c.status)).toEqual(["audited", "audited", "audited", "audited"]);
    expect(report.notices.filter((n) => n.code === "rule_error")).toEqual([]);
    expect(report.notEvaluated.filter((n) => n.reason === "rule_error")).toEqual([]);
  });

  it("normalizes the VM, firewall, key and reserved IP examples", () => {
    expect(named("server.vm", "example.com").data).toMatchObject({
      status: "running",
      publicIps: ["192.241.165.154", "2604:a880:0:1010::18a:a001"],
      privateIps: ["10.128.192.124"],
      backupsEnabled: true,
      backupCount: 1,
      snapshotCount: 1,
      image: { distribution: "ubuntu", slug: "ubuntu-20-04-x64" },
      priceMonthly: 5,
    });
    // protocol "" and port "0" mean all; an empty source address is dropped
    expect(named("server.firewall", "test-firewall").data).toMatchObject({
      vmIds: ["84d5-9ee1-35a0-6041"],
      inbound: [
        { protocol: "udp", ports: "all", addresses: ["108.171.219.16"] },
        { protocol: "all", ports: "all", addresses: ["108.171.219.16"] },
        { protocol: "tcp", ports: "all", addresses: [] },
      ],
    });
    expect(of("server.ssh_key")[0]!.data).toEqual({ keyType: "ssh-rsa", bits: 2048 });
    expect(named("server.reserved_ip", "103.75.199.81").data).toMatchObject({ vmId: "2bff-7bf0-bdff-258a", region: "frankfurt" });
  });

  it("normalizes the CDN examples, keeping duplicate zone names apart", () => {
    expect(of("cdn.zone").map((z) => z.key).sort()).toEqual(["cdn.zone:cremin.com", "cdn.zone:kunze.org", "cdn.zone:kunze.org~2", "cdn.zone:miller.com"]);
    const z = named("cdn.zone", "miller.com").data as unknown as Record<string, { ok: boolean; value: unknown }>;
    expect(z.nameservers!.value).toEqual({ assigned: ["ns1.example.net", "ns2.example.net", "ns3.example.net", "ns4.example.net"], current: ["ns1.registrar.net", "ns2.registrar.net"] });
    expect(z.certificates!.value).toEqual([{ domain: "example.com", status: "ok", type: "letsencrypt", expiresAt: "2023-05-02T13:33:23.000Z", active: true }]);
    expect(z.minTls!.value).toBe("1.0");
    expect(z.upstream!.value).toEqual({ type: "auto" });
    expect(z.traffic!.value).toEqual({ usedBytes: 0, limitBytes: 53_687_091_200 });
    const records = of("cdn.dns_record").filter((r) => r.parent === "cdn.zone:miller.com");
    expect(records.length).toBeGreaterThan(3);
    expect(records.find((r) => r.name === "miller.com A")!.data).toMatchObject({ proxied: true, values: [{ content: "1.2.3.4", disabled: false }] });
  });

  it("normalizes the SSL and Domains examples", () => {
    expect(of("ssl.order").map((o) => [o.name, (o.data as { state: string }).state, (o.data as { paid: boolean }).paid])).toEqual([
      ["example.com", "pending", true],
      ["another-domain.com", "pending", false],
    ]);
    expect(named("domain.domain", "example.com").data).toMatchObject({ hashId: "aBc12XyZ9pQm", status: "Active", expiresAt: "2025-06-01T00:00:00.000Z" });
    expect(named("domain.domain", "example.net").data).toMatchObject({ status: "Pending", tld: "net" });
  });

  it("drops every canary secret before the inventory", () => {
    const text = serializeInventory(inventory!);
    expect(JSON.stringify(FIXTURES)).toMatch(/CANARY_PRIVATE_KEY/);
    expect(text).not.toMatch(/CANARY_|LS0tLS1CRUdJTi/);
  });
});
