/** Table columns per resource. json / yaml output always carries the full objects. */
import type { Column } from "./output.js";

type Row = Record<string, any>;

/** 1234567 -> "1,234,567"; non-numbers pass through unchanged. */
export function thousands(value: unknown): unknown {
  const n = typeof value === "number" ? value : typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : NaN;
  if (!Number.isFinite(n)) return value;
  const [whole, frac] = String(n).split(".");
  return whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? `.${frac}` : "");
}

const isNumeric = (v: unknown): boolean => (typeof v === "number" ? Number.isFinite(v) : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()));

/** Price fields, including every billing-cycle name the APIs use as a key (monthly, quarterly, semiannually, …). */
const PRICE_KEY = /price|cost|amount|fee|total|register|renew|hourly|daily|weekly|monthly|quarterly|annual|biennial|triennial|yearly|setup/i;
const NOT_PRICE_KEY = /(^|_)id$|memory|disk|vcpus?|cpus?|ram|storage|bandwidth|period|qty|quantity|count|days|backups?$/i;
const CURRENCY_KEY = /^(currency|currency_code|currency_unit|unit)$/i;

/** The unit shown after a price: Toman in any spelling the APIs use becomes "T"; other units unchanged. */
export function currencyUnit(raw: string): string {
  const unit = raw.trim();
  return /^(t|toman|tomans|irt|تومان)$/i.test(unit) ? "T" : unit;
}

/** A price-like field: price / cost / …; "transfer" only next to register / renew (TLD tables; on sizes it is bandwidth). */
function isPriceKey(key: string, siblings: string[]): boolean {
  if (NOT_PRICE_KEY.test(key)) return false;
  if (/^transfer$/i.test(key)) return siblings.some((s) => /register|renew/i.test(s));
  return PRICE_KEY.test(key);
}

/**
 * Price-quote details for the confirmation prompt: nested objects and arrays
 * flattened to "a.b" keys; prices with thousands separators and the currency
 * unit when the API gives one (a currency field on the same object or an
 * enclosing one). Without a currency field no unit is guessed.
 */
export function formatQuoteDetails(details: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const walk = (value: Row, prefix: string, inherited?: string): void => {
    const keys = Object.keys(value);
    const ownCurrency = keys.find((k) => CURRENCY_KEY.test(k) && typeof value[k] === "string" && value[k].trim() !== "");
    const currency = ownCurrency ? currencyUnit(String(value[ownCurrency])) : inherited;
    for (const key of keys) {
      if (key === ownCurrency) continue;
      const v = value[key];
      const name = prefix ? `${prefix}.${key}` : key;
      if (v && typeof v === "object") walk(v, name, currency);
      else if (isPriceKey(key, keys) && isNumeric(v)) out[name] = `${thousands(v)}${currency ? ` ${currency}` : ""}`;
      else out[name] = v;
    }
  };
  if (details && typeof details === "object") walk(details as Row, "");
  else out.price = isNumeric(details) ? thousands(details) : details;
  return out;
}

/** Firewall rule ->"tcp:22 ← 0.0.0.0/0, ::/0" (the addresses tell rules on the same port apart). */
function ruleText(r: Row, side: "sources" | "destinations"): string {
  const ports = r.ports === undefined || r.ports === null || r.ports === "" || String(r.ports) === "0" ? "all" : r.ports;
  const ends: Row = r[side] ?? {};
  const addrs = [...(Array.isArray(ends.addresses) ? ends.addresses : []), ...(Array.isArray(ends.tags) ? ends.tags.map((t: unknown) => `tag:${t}`) : [])];
  return `${r.protocol}:${ports}${addrs.length > 0 ? ` ${side === "sources" ? "←" : "→"} ${addrs.join(", ")}` : ""}`;
}

const ips = (vm: Row, type: string): string[] =>
  (Array.isArray(vm?.networks?.v4) ? vm.networks.v4 : []).filter((n: Row) => n?.type === type).map((n: Row) => n.ip_address);

export const VM_COLUMNS: Column[] = [
  { header: "ID", get: "id", noTruncate: true },
  { header: "NAME", get: "name" },
  { header: "STATUS", get: "status" },
  { header: "REGION", get: (v: Row) => v.region?.slug ?? v.region?.name ?? v.region },
  { header: "SIZE", get: (v: Row) => v.size_slug ?? v.size?.slug ?? v.size },
  { header: "IPV4", get: (v: Row) => ips(v, "public") },
];

export const IMAGE_COLUMNS: Column[] = [
  { header: "ID", get: "id", noTruncate: true },
  { header: "SLUG", get: "slug" },
  { header: "NAME", get: "name" },
  { header: "DISTRIBUTION", get: "distribution" },
  { header: "TYPE", get: "type" },
  { header: "MIN DISK (GB)", get: "min_disk_size", optional: true },
  { header: "STATUS", get: "status" },
];

/** Sizes with equal CPU / memory / disk differ in network speed, price or availability. */
export const SIZE_COLUMNS: Column[] = [
  { header: "SLUG", get: "slug", noTruncate: true },
  { header: "VCPUS", get: "vcpus" },
  { header: "MEMORY (MB)", get: "memory" },
  { header: "DISK (GB)", get: "disk" },
  { header: "NETWORK", get: "network_port_speed" },
  { header: "PRICE/MONTH", get: (s: Row) => thousands(s.price_monthly ?? s.monthly_price) },
  { header: "PRICE/HOUR", get: (s: Row) => thousands(s.price_hourly ?? s.hourly_price), optional: true },
  { header: "AVAILABLE", get: "available" },
  { header: "REGIONS", get: "regions", optional: true },
];

export const REGION_COLUMNS: Column[] = [
  { header: "SLUG", get: "slug", noTruncate: true },
  { header: "NAME", get: "name" },
  { header: "AVAILABLE", get: "available" },
  { header: "FEATURES", get: "features", optional: true },
];

export const FIREWALL_COLUMNS: Column[] = [
  { header: "ID", get: "id", noTruncate: true },
  { header: "NAME", get: "name" },
  { header: "STATUS", get: "status" },
  { header: "VMS", get: (f: Row) => f.vm_ids ?? f.vms },
  { header: "INBOUND", get: (f: Row) => (Array.isArray(f.inbound_rules) ? f.inbound_rules.map((r: Row) => ruleText(r, "sources")) : undefined) },
  { header: "OUTBOUND", get: (f: Row) => (Array.isArray(f.outbound_rules) ? f.outbound_rules.map((r: Row) => ruleText(r, "destinations")) : undefined), optional: true },
  { header: "CREATED", get: "created_at" },
];

export const SSH_KEY_COLUMNS: Column[] = [
  { header: "ID", get: "id", noTruncate: true },
  { header: "NAME", get: "name" },
  { header: "FINGERPRINT", get: "fingerprint" },
];

export const ZONE_COLUMNS: Column[] = [
  { header: "UUID", get: "uuid", noTruncate: true },
  { header: "DOMAIN", get: (z: Row) => z.target_domain ?? z.domain },
  { header: "STATUS", get: "status" },
  { header: "PLAN", get: "plan" },
  { header: "EXPIRES", get: "expire_at" },
];

/** DNS rows are flattened: one row per record value. */
export const DNS_COLUMNS: Column[] = [
  { header: "TYPE", get: "type" },
  { header: "HOST", get: "host" },
  { header: "VALUE", get: "value" },
  { header: "TTL", get: "ttl" },
  { header: "PROXY", get: "proxy" },
];

export function flattenDns(entries: unknown[]): Row[] {
  const rows: Row[] = [];
  for (const e of entries as Row[]) {
    const records: Row[] = Array.isArray(e?.records) && e.records.length > 0 ? e.records : [{ content: e?.content }];
    for (const r of records) {
      // Only the fields a record actually has (the API sends null for the rest).
      const extra = [
        r.priority != null ? `prio ${r.priority}` : "",
        r.weight != null ? `weight ${r.weight}` : "",
        r.port != null ? `port ${r.port}` : "",
        r.tag != null && r.tag !== "" ? String(r.tag) : "",
      ].filter(Boolean);
      rows.push({ type: e.type, host: e.host, value: `${r.content ?? ""}${extra.length > 0 ? ` (${extra.join(", ")})` : ""}`, ttl: e.ttl, proxy: e.proxy ?? "" });
    }
  }
  return rows;
}

export const RULE_COLUMNS: Column[] = [
  { header: "ID", get: "id", noTruncate: true },
  { header: "NAME", get: "name" },
  { header: "TYPE", get: (r: Row) => r.type ?? r.operator },
  { header: "VALUE", get: (r: Row) => r.value ?? r.upstream_ip ?? r.port ?? r.load_balance?.name },
  { header: "ENABLED", get: (r: Row) => r.enabled ?? r.status },
  { header: "PRIORITY", get: "priority" },
];

export const LB_COLUMNS: Column[] = [
  { header: "ID", get: "id", noTruncate: true },
  { header: "NAME", get: "name" },
  { header: "METHOD", get: "method" },
  { header: "ENABLED", get: "enabled" },
  { header: "SERVERS", get: (l: Row) => (Array.isArray(l.servers) ? l.servers.map((s: Row) => s.ip ?? s.name) : l.servers_count) },
];

const isRow = (v: unknown): v is Row => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/**
 * One CDN edge certificate (cdn_index_ssl_certificate) as a readable summary:
 * type, status, expiry, active, domains. The certificate itself (base64 PEM
 * under ssl.<type>.credentials) is never part of it.
 */
export function certificateSummary(cert: unknown): Row {
  if (!isRow(cert)) return { domains: cert };
  const ssl: Row = isRow(cert.ssl) ? cert.ssl : {};
  const type = typeof cert.ssl_type === "string" && cert.ssl_type ? cert.ssl_type : Object.keys(ssl).find((k) => isRow(ssl[k]));
  const detail: Row = type && isRow(ssl[type]) ? ssl[type] : {};
  const pick = (...keys: string[]): unknown => {
    for (const k of keys) {
      if (detail[k] !== undefined && detail[k] !== null) return detail[k];
      if (cert[k] !== undefined && cert[k] !== null) return cert[k];
    }
    return undefined;
  };
  const domains = pick("domains", "san", "sans", "alt_names");
  return {
    domains: Array.isArray(domains) && domains.length > 0 ? domains : (cert.domain ?? domains),
    type,
    status: cert.status,
    expires: pick("expiration_time", "expires_at", "expire_at", "expire_date", "valid_to", "not_after"),
    active: pick("active", "enabled", "is_active"),
  };
}

export const CDN_CERT_COLUMNS: Column[] = [
  { header: "DOMAINS", get: "domains" },
  { header: "TYPE", get: "type" },
  { header: "STATUS", get: "status" },
  { header: "EXPIRES", get: "expires" },
  { header: "ACTIVE", get: "active" },
];

export const SSL_ORDER_COLUMNS: Column[] = [
  { header: "ID", get: "id", noTruncate: true },
  { header: "DOMAIN", get: "domain" },
  { header: "STATUS", get: "status" },
  { header: "PRODUCT", get: "product_group" },
  { header: "WILDCARD", get: (o: Row) => flag(o.wildcard) },
  { header: "CREATED", get: (o: Row) => dateOnly(o.created_at) },
  { header: "EXPIRES", get: "expire_date" },
];

/** 0/1, "0"/"1" or a boolean -> boolean (rendered yes/no); anything else unchanged. */
function flag(value: unknown): unknown {
  if (value === 1 || value === "1" || value === true) return true;
  if (value === 0 || value === "0" || value === false) return false;
  return value;
}

/** "2024-01-13T10:20:30Z" / "2024-01-13 10:20:30" -> "2024-01-13"; anything else unchanged. */
export function dateOnly(value: unknown): unknown {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}([T ]|$)/.test(value) ? value.slice(0, 10) : value;
}

export const DOMAIN_COLUMNS: Column[] = [
  { header: "ID", get: "id", noTruncate: true },
  { header: "DOMAIN", get: "domain" },
  { header: "STATUS", get: "status" },
  { header: "EXPIRES", get: (d: Row) => d.expirydate || d.nextduedate },
  { header: "REGISTRATION", get: "regtype" },
];

export const HOST_COLUMNS: Column[] = [
  { header: "ID", get: "id", noTruncate: true },
  { header: "DOMAIN", get: "domain" },
  { header: "USERNAME", get: "username", optional: true },
  { header: "TYPE", get: "type" },
  { header: "STATUS", get: "status" },
  { header: "PLAN", get: "plan" },
  { header: "LOCATION", get: "location" },
  { header: "CYCLE", get: "billing_cycle", optional: true },
  { header: "NEXT DUE", get: "nextduedate" },
];

export const PAAS_APP_COLUMNS: Column[] = [
  { header: "NAME", get: (a: Row) => a.metadata?.name, noTruncate: true },
  { header: "NAMESPACE", get: (a: Row) => a.metadata?.namespace },
  { header: "KIND", get: "kind", optional: true },
  { header: "TEMPLATE", get: (a: Row) => a.metadata?.templateSlug ?? a.metadata?.templateName },
  { header: "PHASE", get: (a: Row) => a.status?.phase },
  { header: "READY", get: (a: Row) => a.status?.ready },
  { header: "REPLICAS", get: (a: Row) => a.status?.replicas, optional: true },
  { header: "DOMAINS", get: (a: Row) => (Array.isArray(a.relations?.domains) ? a.relations.domains.map((d: Row) => d?.domain) : undefined) },
];

export const ENV_COLUMNS: Column[] = [
  { header: "CONTAINER", get: "container" },
  { header: "NAME", get: "name" },
  { header: "VALUE", get: "value" },
];

export const BACKUP_COLUMNS: Column[] = [
  { header: "ID", get: (b: Row) => b.id ?? b.name, noTruncate: true },
  { header: "NAME", get: (b: Row) => b.name ?? b.backup_name ?? b.file_name },
  { header: "TYPE", get: (b: Row) => b.type ?? b.backup_type },
  { header: "SIZE", get: "size" },
  { header: "CREATED", get: (b: Row) => b.created_at ?? b.date ?? b.creationTimestamp },
  { header: "STATUS", get: "status" },
];
