/** Resource factories for rule tests: inventory objects built directly, no HTTP. */
import type { Product } from "@parspack/core";
import { defaultThresholds } from "../../src/config/defaults.js";
import { evaluate } from "../../src/engine/evaluate.js";
import { InventoryBuilder } from "../../src/inventory/builder.js";
import { buildView } from "../../src/inventory/indexes.js";
import { RULES_BY_ID } from "../../src/rules/registry.js";
import type {
  CoverageStatus,
  DnsRecordData,
  DomainData,
  Fact,
  FirewallData,
  FirewallRule,
  Gap,
  GapReason,
  Inventory,
  ReservedIpData,
  ResourceData,
  ResourceKind,
  SnapshotData,
  SshKeyData,
  SslOrderData,
  Thresholds,
  VmData,
  ZoneData,
} from "../../src/types.js";

export const NOW = Date.parse("2026-12-26T10:00:00Z");
export const DAY = 86_400_000;
/** ISO timestamp `n` days from NOW (negative = past). */
export const day = (n: number): string => new Date(NOW + n * DAY).toISOString();

export const ok = <T>(value: T): Fact<T> => ({ ok: true, value });
export const gap = (reason: GapReason, operation = "test_operation", resource?: string): Gap => ({
  operation,
  reason,
  message: `${operation}: ${reason}`,
  ...(resource ? { resource } : {}),
});
export const missing = <T>(reason: GapReason, operation = "test_operation"): Fact<T> => ({ ok: false, gap: gap(reason, operation) });

export interface Spec<K extends ResourceKind = ResourceKind> {
  kind: K;
  id: string;
  name: string;
  parent?: string;
  data: ResourceData[K];
}

// ---------------------------------------------------------------- server

export function vm(name: string, over: Partial<VmData> & { id?: string } = {}): Spec<"server.vm"> {
  const { id, ...data } = over;
  return {
    kind: "server.vm",
    id: id ?? `vm-${name}`,
    name,
    data: {
      status: "running",
      rawStatus: "active",
      locked: false,
      createdAt: day(-100),
      image: { distribution: "ubuntu", name: "24.04 (LTS) x64", slug: "ubuntu-24-04-x64" },
      publicIps: ["203.0.113.10"],
      privateIps: ["10.0.0.10"],
      backupsEnabled: true,
      backupCount: 1,
      snapshotCount: 0,
      priceMonthly: 12,
      sizeSlug: "g2-2gb",
      ...data,
    },
  };
}

export const rule = (protocol: string, ports: FirewallRule["ports"], addresses: string[] = ["0.0.0.0/0"]): FirewallRule => ({ protocol, ports, addresses });

export function firewall(name: string, over: Partial<FirewallData> & { id?: string } = {}): Spec<"server.firewall"> {
  const { id, ...data } = over;
  return {
    kind: "server.firewall",
    id: id ?? `fw-${name}`,
    name,
    data: {
      status: "succeeded",
      pendingChanges: 0,
      vmIds: ["vm-web-1"],
      inbound: [rule("tcp", [[443, 443]])],
      outbound: [rule("all", "all")],
      ...data,
    },
  };
}

export function sshKey(name: string, data: SshKeyData): Spec<"server.ssh_key"> {
  return { kind: "server.ssh_key", id: data.fingerprint ?? `key-${name}`, name, data };
}

export function snapshot(name: string, data: SnapshotData = {}): Spec<"server.snapshot"> {
  return { kind: "server.snapshot", id: `snap-${name}`, name, data: { createdAt: day(-10), status: "complete", ...data } };
}

export function reservedIp(ip: string, over: Partial<ReservedIpData> = {}): Spec<"server.reserved_ip"> {
  return { kind: "server.reserved_ip", id: ip, name: ip, data: { ip, vmId: "vm-web-1", region: "tehran11", locked: false, ...over } };
}

// ---------------------------------------------------------------- CDN

export function zone(domain: string, over: Partial<ZoneData> = {}): Spec<"cdn.zone"> {
  return {
    kind: "cdn.zone",
    id: domain,
    name: domain,
    data: {
      uuid: `uuid-${domain}`,
      status: "active",
      plan: "standard",
      service: ok({ proxy: true, nsStatus: true }),
      dnssec: ok({ enabled: true }),
      ddos: ok({ action: "js", trustTime: 3600, banTime: 900 }),
      hsts: ok({ enabled: true, maxAge: 31_536_000 }),
      minTls: ok("1.2"),
      httpsRedirect: ok({ enabled: true }),
      upstream: ok({ type: "https" }),
      rateLimits: ok([{ id: "1", value: `https://${domain}/wp-login.php`, enabled: true }]),
      accessRules: ok([]),
      ipReputation: ok({ enabled: true }),
      waf: ok({ standards: [], customs: [] }),
      nameservers: ok({ assigned: ["ns1.parspack.net", "ns2.parspack.net"], current: ["ns1.parspack.net", "ns2.parspack.net"] }),
      certificates: ok([{ domain, status: "ok", type: "letsencrypt", expiresAt: day(60), active: true }]),
      cache: ok({ developerMode: false }),
      traffic: ok({ usedBytes: 0, limitBytes: null }),
      dns: ok({ recordSets: 0 }),
      ...over,
    },
  };
}

/** A DNS record set of a zone. `values` may carry a priority as "10 mx.example.com". */
export function dns(
  zoneDomain: string,
  host: string,
  type: string,
  values: string[],
  o: { proxy?: string; ttl?: number; disabled?: boolean; priority?: number } = {},
): Spec<"cdn.dns_record"> {
  const proxy = o.proxy ?? "";
  const data: DnsRecordData = {
    zone: zoneDomain,
    host,
    fqdn: host === "@" ? zoneDomain : `${host}.${zoneDomain}`,
    type,
    ...(o.ttl !== undefined ? { ttl: o.ttl } : { ttl: 3600 }),
    proxy,
    proxied: proxy !== "direct" && proxy !== "",
    values: values.map((content) => ({ content, disabled: o.disabled ?? false, ...(o.priority !== undefined ? { priority: o.priority } : {}) })),
  };
  return { kind: "cdn.dns_record", id: `${zoneDomain}/${host}/${type}`, name: `${data.fqdn} ${type}`, parent: `cdn.zone:${zoneDomain}`, data };
}

// ---------------------------------------------------------------- SSL

export function order(domain: string, over: Partial<SslOrderData> & { id?: string } = {}): Spec<"ssl.order"> {
  const { id, ...data } = over;
  return {
    kind: "ssl.order",
    id: id ?? `order-${domain}`,
    name: domain,
    data: {
      domain,
      sans: [],
      wildcard: false,
      rawStatus: "active",
      state: "issued",
      statusKnown: true,
      paid: true,
      productGroup: "DV",
      createdAt: day(-30),
      expiresAt: day(300),
      ...data,
    },
  };
}

// ---------------------------------------------------------------- domains

export function domain(name: string, over: Partial<DomainData> = {}): Spec<"domain.domain"> {
  return {
    kind: "domain.domain",
    id: name,
    name,
    data: {
      hashId: `hash-${name}`,
      status: "Active",
      expiresAt: day(300),
      tld: name.split(".").pop()!,
      details: ok({ locked: true, cdnNameservers: ["ns1.parspack.net", "ns2.parspack.net"], hostNameservers: [] }),
      nameservers: ok(["ns1.parspack.net", "ns2.parspack.net"]),
      whoisProtection: ok(true),
      ...over,
    },
  };
}

// ---------------------------------------------------------------- inventory and evaluation

export interface InventoryOptions {
  products?: Product[];
  gaps?: Array<{ product: Product; gap: Gap }>;
  status?: Partial<Record<Product, CoverageStatus>>;
}

export function inventoryOf(specs: readonly Spec[], o: InventoryOptions = {}): Inventory {
  const b = new InventoryBuilder();
  for (const s of specs) b.add(s as never);
  for (const g of o.gaps ?? []) b.gap(g.product, g.gap);
  for (const [p, s] of Object.entries(o.status ?? {})) b.setStatus(p as Product, s!);
  return b.build(o.products ?? ["server", "cdn", "ssl", "domain"], new Date(NOW).toISOString());
}

export interface RuleRun {
  outcome: "fail" | "pass" | "skip" | "not_evaluated";
  severity?: string;
  message?: string;
  evidence?: Record<string, unknown>;
  remediation?: { text: string; api?: { operation: string; arguments: Record<string, unknown>; cli: string } };
  reason?: string;
}

export type RunOptions = InventoryOptions & {
  thresholds?: Partial<Thresholds>;
  target?: string;
  now?: number;
  severity?: Record<string, "critical" | "high" | "medium" | "low" | "info">;
};

/** Evaluates one rule over the specs and returns the outcome for the resource `target` (default: the first spec of the rule's kind). */
export function runRule(
  id: string,
  specs: readonly Spec[],
  o: RunOptions = {},
): RuleRun {
  const r = RULES_BY_ID.get(id);
  if (!r) throw new Error(`no rule ${id}`);
  const inv = inventoryOf(specs, o);
  const thresholds = { ...defaultThresholds(), ...(o.thresholds ?? {}) };
  const result = evaluate([r], { inv: buildView(inv), thresholds, now: o.now ?? NOW }, { severity: o.severity ?? {} });
  const target = o.target ?? inv.resources.find((x) => x.kind === r.resourceKind)?.key;
  const check = result.checks.find((c) => c.resourceKey === target);
  if (!check) return { outcome: "skip" };
  if (check.outcome === "not_evaluated") return { outcome: "not_evaluated", reason: check.reason! };
  if (check.outcome === "pass") return { outcome: "pass" };
  const f = result.findings.find((x) => x.resource.key === target)!;
  return { outcome: "fail", severity: f.severity, message: f.message, evidence: f.evidence, remediation: f.remediation };
}
