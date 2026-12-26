/**
 * Normalizers: raw (sanitized) API objects -> inventory data. They never throw:
 * a missing or mistyped field becomes undefined and rules that need it skip.
 */
import { isObj, normalizeDomain, normHost, num, str, type Dict } from "@parspack/core";
import { parsePorts, normProtocol } from "../rules/helpers/net.js";
import { parseSshKey } from "../rules/helpers/sshkey.js";
import { isoDate, parseDate } from "../rules/helpers/dates.js";
import { SSL_PENDING_STATUSES } from "../config/defaults.js";
import type {
  AccessRule,
  DnsRecordData,
  FirewallData,
  FirewallRule,
  RateLimitRule,
  ReservedIpData,
  SnapshotData,
  SshKeyData,
  SslOrderData,
  Thresholds,
  VmData,
  ZoneCertificate,
} from "../types.js";

export { isObj, num, str };
export const isoDateText = isoDate;

const TRUE = new Set(["true", "1", "yes", "on", "enabled", "active"]);
const FALSE = new Set(["false", "0", "no", "off", "disabled", "inactive"]);

/** true/false, 1/0 and their string forms; anything else undefined. */
export function bool(v: unknown): boolean | undefined {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v === 1 ? true : v === 0 ? false : undefined;
  if (typeof v === "string") {
    const t = v.trim().toLowerCase();
    if (TRUE.has(t)) return true;
    if (FALSE.has(t)) return false;
  }
  return undefined;
}

export const text = (v: unknown): string | undefined => {
  const s = str(v)?.trim();
  return s ? s : undefined;
};
export const lower = (v: unknown): string | undefined => text(v)?.toLowerCase();
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const nsName = (v: unknown): string | undefined => {
  const raw = isObj(v) ? v.ns : v;
  const s = lower(raw);
  return s ? s.replace(/\.$/, "") : undefined;
};
const defined = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

// ------------------------------------------------------------------ server

export function vmStatus(raw: string): VmData["status"] {
  const s = raw.toLowerCase();
  if (["active", "running", "new"].includes(s)) return "running";
  if (["off", "stopped"].includes(s)) return "stopped";
  if (s === "archived") return "archived";
  return "other";
}

export function normalizeVm(vm: Dict): VmData {
  const rawStatus = text(vm.status) ?? "";
  const v4 = list(vm.networks?.v4).filter(isObj);
  const v6 = list(vm.networks?.v6).filter(isObj);
  const ips = (type: string): string[] =>
    [...v4, ...v6].filter((n) => n.type === type).map((n) => lower(n.ip_address)).filter((ip): ip is string => Boolean(ip));
  const features = Array.isArray(vm.features) ? vm.features.map((f: unknown) => String(f).toLowerCase()) : undefined;
  const window = vm.next_backup_window;
  const backupsEnabled =
    features === undefined && window === undefined ? undefined : Boolean(features?.includes("backups")) || (window !== undefined && window !== null);
  return defined({
    status: vmStatus(rawStatus),
    rawStatus,
    locked: bool(vm.locked) ?? false,
    createdAt: isoDate(vm.created_at),
    vcpus: num(vm.vcpus),
    memoryMb: num(vm.memory),
    diskGb: num(vm.disk),
    sizeSlug: text(vm.size_slug) ?? text(vm.size?.slug),
    priceMonthly: num(vm.size?.price_monthly),
    region: text(vm.region?.slug) ?? text(vm.region?.name),
    image: { distribution: lower(vm.image?.distribution), name: text(vm.image?.name), slug: text(vm.image?.slug) },
    publicIps: ips("public"),
    privateIps: ips("private"),
    backupsEnabled,
    backupCount: list(vm.backup_ids).length,
    snapshotCount: list(vm.snapshot_ids).length,
    vpcUuid: text(vm.vpc_uuid),
  });
}

/** completed_at of the newest power_off/shutdown action (started_at when completed_at is not a date), or null. */
export function stoppedSince(actions: unknown[]): string | null {
  let best: number | undefined;
  for (const a of actions) {
    if (!isObj(a)) continue;
    const type = lower(a.type);
    if (type !== "power_off" && type !== "shutdown") continue;
    const t = parseDate(a.completed_at) ?? parseDate(a.started_at);
    if (t !== undefined && (best === undefined || t > best)) best = t;
  }
  return best === undefined ? null : new Date(best).toISOString();
}

function firewallRules(rules: unknown, side: "sources" | "destinations"): FirewallRule[] {
  return list(rules)
    .filter(isObj)
    .map((r) => ({
      protocol: normProtocol(r.protocol),
      ports: parsePorts(r.ports),
      addresses: list(isObj(r[side]) ? r[side].addresses : undefined)
        .map((a) => String(a ?? "").trim())
        .filter(Boolean),
    }));
}

export function normalizeFirewall(fw: Dict): FirewallData {
  const pending = Array.isArray(fw.pending_changes) ? fw.pending_changes.length : (num(fw.pending_changes) ?? 0);
  return {
    status: lower(fw.status) ?? "",
    pendingChanges: pending,
    vmIds: list(fw.vm_ids)
      .filter((id) => typeof id === "string" || typeof id === "number")
      .map((id) => String(id).trim())
      .filter(Boolean),
    inbound: firewallRules(fw.inbound_rules, "sources"),
    outbound: firewallRules(fw.outbound_rules, "destinations"),
  };
}

export function normalizeSshKey(key: Dict): SshKeyData {
  const parsed = parseSshKey(key.public_key);
  return defined({ fingerprint: text(key.fingerprint), keyType: parsed.keyType, bits: parsed.bits });
}

export function normalizeSnapshot(s: Dict): SnapshotData {
  return defined({
    createdAt: isoDate(s.created_at),
    resourceId: text(s.resource_id),
    resourceType: lower(s.resource_type),
    sizeGb: num(s.size_gigabytes),
    status: lower(s.status),
  });
}

export function normalizeReservedIp(r: Dict): ReservedIpData {
  const vmId = isObj(r.vm) ? text(r.vm.id) : text(r.vm_id) ?? text(r.droplet_id);
  return defined({ ip: lower(r.ip) ?? "", vmId: vmId ?? null, region: text(r.region?.slug) ?? text(r.region?.name), locked: bool(r.locked) ?? false });
}

// ------------------------------------------------------------------ CDN

export const zoneDomain = (z: Dict): string => normalizeDomain(String(z.target_domain ?? z.domain ?? ""));

export function normalizeRateLimits(items: unknown[]): RateLimitRule[] {
  return items.filter(isObj).map((r) => defined({ id: text(r.id) ?? "", name: text(r.name), value: text(r.value) ?? "", enabled: bool(r.enabled) ?? false, challenge: lower(r.challenge) }));
}

export function normalizeAccessRules(items: unknown[]): AccessRule[] {
  return items.filter(isObj).map((r) => ({
    id: text(r.id) ?? "",
    type: lower(r.type) ?? "",
    value: text(r.value) ?? "",
    action: lower(r.action) ?? "",
    enabled: bool(r.status) ?? bool(r.enabled) ?? false,
  }));
}

export function normalizeCertificates(items: unknown[]): ZoneCertificate[] {
  return items.filter(isObj).map((c) => {
    const type = text(c.ssl_type);
    const detail = type && isObj(c.ssl) && isObj(c.ssl[type]) ? c.ssl[type] : {};
    return defined({ domain: lower(c.domain) ?? "", status: lower(c.status), type, expiresAt: isoDate(detail.expiration_time), active: bool(detail.active) });
  });
}

export function normalizeNameservers(d: Dict): { assigned: string[]; current: string[] } {
  const assigned = ["ns1", "ns2", "ns3", "ns4"].map((k) => nsName(d[k])).filter((n): n is string => Boolean(n));
  const current = list(d.current_ns).map(nsName).filter((n): n is string => Boolean(n));
  return { assigned, current };
}

const TXT = (type: string, content: string): string => {
  if (type !== "TXT") return content;
  const t = content.trim();
  if (/^".*"$/s.test(t)) return t.replace(/"\s*"/g, "").replace(/^"|"$/g, "");
  return t;
};

export function normalizeDnsRecord(r: Dict, zone: string): DnsRecordData {
  const host = normHost(r.host);
  const type = (text(r.type) ?? "").toUpperCase();
  const proxy = lower(r.proxy) ?? "";
  return defined({
    zone,
    host,
    fqdn: host === "@" ? zone : `${host}.${zone}`,
    type,
    ttl: num(r.ttl),
    proxy,
    proxied: proxy !== "direct" && proxy !== "",
    values: list(r.records)
      .filter(isObj)
      .map((v) => defined({ content: TXT(type, String(v.content ?? "")), disabled: bool(v.disabled) ?? false, priority: num(v.priority) })),
  });
}

// ------------------------------------------------------------------ SSL

const PAID = new Set(["paid", "true", "1"]);

export function sslState(
  rawStatus: string,
  expiresAt: string | undefined,
  now: number,
  t: Pick<Thresholds, "sslIssuedStatuses" | "sslInactiveStatuses">,
): { state: SslOrderData["state"]; statusKnown: boolean } {
  const s = rawStatus.toLowerCase();
  const issued = t.sslIssuedStatuses.map((x) => x.toLowerCase());
  const inactive = t.sslInactiveStatuses.map((x) => x.toLowerCase());
  const exp = parseDate(expiresAt);
  if (issued.includes(s)) return { state: exp !== undefined && exp < now ? "expired" : "issued", statusKnown: true };
  if (inactive.includes(s)) return { state: "inactive", statusKnown: true };
  if (s === "expired") return { state: "expired", statusKnown: true };
  return { state: "pending", statusKnown: SSL_PENDING_STATUSES.includes(s) };
}

export function normalizeSslOrder(o: Dict, now: number, t: Pick<Thresholds, "sslIssuedStatuses" | "sslInactiveStatuses">): SslOrderData {
  const rawStatus = lower(o.status) ?? "";
  const expiresAt = isoDate(o.expire_date) ?? isoDate(o.end_cert);
  const invoice = o.invoice_status;
  const paid = invoice === true || invoice === 1 || (typeof invoice === "string" && PAID.has(invoice.trim().toLowerCase()));
  return defined({
    domain: normalizeDomain(String(o.domain ?? "")),
    sans: list(o.sans)
      .filter(isObj)
      .map((s) => ({ name: lower(s.name) ?? "", isIp: bool(s.is_ip) ?? false }))
      .filter((s) => s.name),
    wildcard: o.wildcard === true || o.wildcard === 1 || o.wildcard === "1",
    rawStatus,
    ...sslState(rawStatus, expiresAt, now, t),
    paid,
    productGroup: text(o.product_group),
    createdAt: isoDate(o.created_at),
    expiresAt,
  });
}

// ------------------------------------------------------------------ domains

export const tldOf = (domain: string): string => domain.split(".").filter(Boolean).pop() ?? "";

export function nsList(d: unknown): string[] {
  if (!isObj(d)) return [];
  return ["ns1", "ns2", "ns3", "ns4"].map((k) => nsName(d[k])).filter((n): n is string => Boolean(n));
}
