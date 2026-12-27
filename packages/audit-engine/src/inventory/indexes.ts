/** InventoryView (section 5.7): lookups built once for the rules. */
import type { Product } from "@parspack/core";
import { canonicalIp } from "../rules/helpers/net.js";
import type { Inventory, ProductCoverage, Resource, ResourceKind } from "../types.js";

export interface InventoryView {
  all(): readonly Resource[];
  byKind<K extends ResourceKind>(kind: K): readonly Resource<K>[];
  get(key: string): Resource | undefined;
  children<K extends ResourceKind>(parentKey: string, kind: K): readonly Resource<K>[];
  coverage(product: Product): ProductCoverage | undefined;
  /** True when the product was collected well enough for cross-product rules: status audited or partial. */
  has(product: Product): boolean;
  vmByIp(ip: string): Resource<"server.vm"> | undefined;
  reservedIp(ip: string): Resource<"server.reserved_ip"> | undefined;
  firewallsOf(vmId: string): readonly Resource<"server.firewall">[];
  zoneByDomain(domain: string): Resource<"cdn.zone"> | undefined;
  /** Base domains the account is known to own: CDN zones, registered domains (hosting from v0.2). */
  baseDomains(): ReadonlyMap<string, Product[]>;
  /** True when the list operation of a resource kind failed (its resources may be missing). */
  listFailed(operation: string): boolean;
}

export function buildView(inv: Inventory): InventoryView {
  const byKey = new Map(inv.resources.map((r) => [r.key, r]));
  const byKind = new Map<ResourceKind, Resource[]>();
  const children = new Map<string, Resource[]>();
  for (const r of inv.resources) {
    byKind.set(r.kind, [...(byKind.get(r.kind) ?? []), r]);
    if (r.parent) children.set(r.parent, [...(children.get(r.parent) ?? []), r]);
  }
  const kind = <K extends ResourceKind>(k: K): Resource<K>[] => (byKind.get(k) ?? []) as unknown as Resource<K>[];

  const vmIps = new Map<string, Resource<"server.vm">>();
  for (const vm of kind("server.vm")) for (const ip of vm.data.publicIps) if (!vmIps.has(canonicalIp(ip))) vmIps.set(canonicalIp(ip), vm);
  const reserved = new Map(kind("server.reserved_ip").map((r) => [canonicalIp(r.data.ip), r]));
  const firewalls = new Map<string, Resource<"server.firewall">[]>();
  for (const fw of kind("server.firewall")) for (const id of fw.data.vmIds) firewalls.set(id, [...(firewalls.get(id) ?? []), fw]);
  const zones = new Map<string, Resource<"cdn.zone">>();
  for (const z of kind("cdn.zone")) {
    const domain = z.name.toLowerCase();
    if (!zones.has(domain)) zones.set(domain, z);
  }
  const bases = new Map<string, Product[]>();
  const addBase = (domain: string, product: Product): void => {
    const d = domain.toLowerCase();
    if (!d) return;
    const list = bases.get(d) ?? [];
    if (!list.includes(product)) list.push(product);
    bases.set(d, list);
  };
  for (const z of kind("cdn.zone")) addBase(z.name, "cdn");
  for (const d of kind("domain.domain")) addBase(d.name, "domain");
  const sortedBases = new Map([...bases.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
  const coverage = new Map(inv.coverage.map((c) => [c.product, c]));
  const failedLists = new Set(inv.coverage.flatMap((c) => c.gaps.filter((g) => !g.resource).map((g) => g.operation)));

  return {
    all: () => inv.resources,
    byKind: kind,
    get: (key) => byKey.get(key),
    children: <K extends ResourceKind>(parentKey: string, k: K) =>
      (children.get(parentKey) ?? []).filter((r) => r.kind === k) as unknown as Resource<K>[],
    coverage: (p) => coverage.get(p),
    has: (p) => {
      const s = coverage.get(p)?.status;
      return s === "audited" || s === "partial";
    },
    vmByIp: (ip) => vmIps.get(canonicalIp(ip)),
    reservedIp: (ip) => reserved.get(canonicalIp(ip)),
    firewallsOf: (vmId) => firewalls.get(vmId) ?? [],
    zoneByDomain: (domain) => zones.get(domain.toLowerCase().replace(/\.$/, "")),
    baseDomains: () => sortedBases,
    listFailed: (operation) => failedLists.has(operation),
  };
}
