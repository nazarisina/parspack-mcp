/**
 * A mocked Parspack account (section 12.1): a scenario of raw, API-shaped
 * objects served through a route table built from the operation catalog
 * (most specific path wins), in the real envelopes and the three paging
 * styles, with every call recorded. Used in-process (mockAccount) and by the
 * auditor's fixture server (handleRequest).
 */
import { operationsByName, type FetchLike } from "@parspack/core";
import { AUDIT_OPERATIONS } from "../../src/client/allowlist.js";

type Dict = Record<string, any>;

export interface Reply {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}
export type Responder = Reply | ((call: RecordedCall, page: number) => Reply | undefined);

export interface ZoneScenario {
  /** The entry of cdn_get_service_list. */
  service: Dict;
  detail: Dict;
  dns: Dict[];
  dnssec: Dict;
  ddos: Dict;
  hsts: Dict;
  minTls: Dict;
  https: Dict;
  upstream: Dict;
  rateLimits: Dict[];
  firewallRules: Dict[];
  ipReputation: Dict;
  /** undefined on plans without the WAF: the route answers 403 "service hasn't access to this action". */
  modsec?: Dict;
  ns: Dict;
  certificates: Dict[];
  cache: Dict;
  traffic: Dict;
}

export interface DomainScenario {
  entry: Dict;
  details: Dict;
  nameservers: Dict;
  whois: Dict;
}

export interface Scenario {
  server?: { status?: number; vms?: Dict[]; firewalls?: Dict[]; sshKeys?: Dict[]; snapshots?: Dict[]; reservedIps?: Dict[]; actions?: Record<string, Dict[]> };
  cdn?: { status?: number; zones?: ZoneScenario[] };
  ssl?: { status?: number; orders?: Dict[] };
  domain?: { status?: number; domains?: DomainScenario[] };
  /** Page size the mock uses for every paged list (default: the per_page the client sent, else 100). */
  pageSize?: number;
  /** Per-operation overrides; a function may return undefined to fall through to the scenario. */
  responses?: Record<string, Responder>;
}

export interface RecordedCall {
  method: string;
  url: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: unknown;
  operation?: string;
}

// ---------------------------------------------------------------- routing

interface Route {
  name: string;
  product: string;
  regex: RegExp;
  params: string[];
  literal: number;
}

const ROUTES: Route[] = (() => {
  const byName = operationsByName();
  return AUDIT_OPERATIONS.map((name) => {
    const op = byName.get(name)!;
    const params: string[] = [];
    const pattern = op.path.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{([^}]+)\}/g, (_, p: string) => {
      params.push(p);
      return "([^/]+)";
    });
    return { name, product: op.product, regex: new RegExp(`${pattern}$`), params, literal: op.path.replace(/\{[^}]+\}/g, "").length };
  }).sort((a, b) => b.literal - a.literal);
})();

export function routeOf(pathname: string): { name: string; product: string; params: Record<string, string> } | undefined {
  for (const r of ROUTES) {
    const m = r.regex.exec(pathname);
    if (m) return { name: r.name, product: r.product, params: Object.fromEntries(r.params.map((p, i) => [p, decodeURIComponent(m[i + 1]!)])) };
  }
  return undefined;
}

// ---------------------------------------------------------------- envelopes and paging

const json = (status: number, body: unknown): Reply => ({ status, body });
const cdnOk = (data: unknown): Reply => json(200, { success: true, message: "Operation finished successfully.", data });
const domainOk = (data: unknown): Reply => json(200, { status: "success", message: "fetched successfully", data });

function slice<T>(items: T[], page: number, size: number): { items: T[]; last: number } {
  const last = Math.max(1, Math.ceil(items.length / size));
  return { items: items.slice((page - 1) * size, page * size), last };
}

/** DigitalOcean style (Cloud Server): `{ <key>: [...], links: { pages: { next } }, meta: { total } }`. */
function doPage(key: string, items: Dict[], page: number, size: number, path: string): Reply {
  const s = slice(items, page, size);
  const pages: Dict = {};
  if (page < s.last) pages.next = `${path}?page=${page + 1}`;
  if (page > 1) pages.prev = `${path}?page=${page - 1}`;
  return json(200, { [key]: s.items, links: { pages }, meta: { total: items.length } });
}

/** Laravel resource style (CDN lists, Domains): `{ data: [...], meta: { current_page, last_page } }`. */
function metaPage(items: Dict[], page: number, size: number, envelope: "cdn" | "domain"): Reply {
  const s = slice(items, page, size);
  const meta = { current_page: page, last_page: s.last, per_page: size, total: items.length };
  return envelope === "cdn"
    ? json(200, { success: true, message: "Operation finished successfully.", data: s.items, meta })
    : json(200, { status: "success", message: "Domains fetched successfully", data: s.items, links: { first: "", last: "", perv: "", next: "" }, meta });
}

/** Laravel paginator style (SSL): `{ data: { current_page, data: [...], next_page_url, last_page } }`. */
function paginatorPage(items: Dict[], page: number, size: number, path: string): Reply {
  const s = slice(items, page, size);
  return json(200, {
    message: "success",
    code: 200,
    data: {
      current_page: page,
      data: s.items,
      last_page: s.last,
      next_page_url: page < s.last ? `${path}?page=${page + 1}` : null,
      prev_page_url: page > 1 ? `${path}?page=${page - 1}` : null,
      per_page: size,
      total: items.length,
    },
    status: true,
  });
}

const notFound = (what: string): Reply => json(404, { success: false, message: `${what} not found` });
const forbidden = (message = "Forbidden"): Reply => json(403, { success: false, message });
const unauthorized = (): Reply => json(401, { message: "Unauthenticated." });

// ---------------------------------------------------------------- the handler

/** Answers one request against a scenario. Records nothing (mockAccount and the fixture server do). */
export function handleRequest(scenario: Scenario, call: RecordedCall): Reply {
  const route = routeOf(call.path);
  if (!route) return json(404, { message: `no route for ${call.path}` });
  call.operation = route.name;
  if (call.method !== "GET") return json(405, { message: "the mock serves GET only" });
  const page = Number(call.query.page ?? 1) || 1;
  const size = scenario.pageSize ?? (Number(call.query.per_page ?? call.query.perpage ?? 100) || 100);

  const override = scenario.responses?.[route.name];
  if (override) {
    const r = typeof override === "function" ? override(call, page) : override;
    if (r) return r;
  }

  const productStatus = (scenario as Dict)[route.product]?.status as number | undefined;
  if (productStatus === 401) return unauthorized();
  if (productStatus === 403) return forbidden("You do not have access to this service");
  if (productStatus) return json(productStatus, { message: `HTTP ${productStatus}` });
  const p = route.params;

  switch (route.name) {
    // ------------------------------------------------ server
    case "server_list_all_vms":
      return doPage("vms", scenario.server?.vms ?? [], page, size, "/v1/vms");
    case "server_list_of_all_firewalls_for_a_user":
      return doPage("firewalls", scenario.server?.firewalls ?? [], page, size, "/v1/firewalls");
    case "server_list_all_ssh_keys":
      return doPage("ssh_keys", scenario.server?.sshKeys ?? [], page, size, "/v1/account/keys");
    case "server_list_all_snapshots":
      return doPage("snapshots", scenario.server?.snapshots ?? [], page, size, "/v1/snapshots");
    case "server_list_reserved_ips":
      return doPage("reserved_ips", scenario.server?.reservedIps ?? [], page, size, "/v1/reserved_ips");
    case "server_list_vm_actions": {
      const actions = scenario.server?.actions?.[p.id!] ?? [];
      return doPage("actions", actions, page, Math.max(size, 50), `/v1/vms/${p.id}/actions`);
    }
    // ------------------------------------------------ CDN
    case "cdn_get_service_list":
      return cdnOk((scenario.cdn?.zones ?? []).map((z) => z.service));
  }
  if (route.product === "cdn") {
    const z = scenario.cdn?.zones?.find((x) => x.service.uuid === p.zone_uuid);
    if (!z) return notFound("Zone");
    switch (route.name) {
      case "cdn_get_service":
        return cdnOk(z.detail);
      case "cdn_index_dns_record":
        return cdnOk(z.dns);
      case "cdn_index_dns_sec_status":
        return cdnOk(z.dnssec);
      case "cdn_index_ddos_action":
        return cdnOk(z.ddos);
      case "cdn_index_hsts":
        return cdnOk(z.hsts);
      case "cdn_index_min_tls_version":
        return cdnOk(z.minTls);
      case "cdn_index_https_convertor":
        return cdnOk(z.https);
      case "cdn_index_edge_to_upstream_connection":
        return cdnOk(z.upstream);
      case "cdn_index_rate_limit_rule":
        return metaPage(z.rateLimits, page, size, "cdn");
      case "cdn_index_firewall_rules":
        return metaPage(z.firewallRules, page, size, "cdn");
      case "cdn_index_ip_reputation":
        return cdnOk(z.ipReputation);
      case "cdn_index_modsec_rules":
        return z.modsec ? cdnOk(z.modsec) : json(403, { success: false, message: "service hasn't access to this action" });
      case "cdn_get_ns_records":
        return json(200, { success: true, message: "done", data: z.ns });
      case "cdn_index_ssl_certificate":
        return metaPage(z.certificates, page, size, "cdn");
      case "cdn_index_cache_settings":
        return cdnOk(z.cache);
      case "cdn_get_monthly_traffic_usage":
        return cdnOk(z.traffic);
    }
  }
  // ------------------------------------------------ SSL
  if (route.name === "ssl_list_all_ssl_orders") return paginatorPage(scenario.ssl?.orders ?? [], page, size, "https://my.parspack.com/sslv2/v1/order/index");
  // ------------------------------------------------ Domains
  if (route.name === "domain_list_domains") return metaPage((scenario.domain?.domains ?? []).map((d) => d.entry), page, size, "domain");
  if (route.product === "domain") {
    const d = scenario.domain?.domains?.find((x) => x.entry.id === p.domainId);
    if (!d) return json(404, { status: "error", message: "Domain not found" });
    if (route.name === "domain_get_domain_details_by_hash") return domainOk(d.details);
    if (route.name === "domain_get_name_servers") return domainOk(d.nameservers);
    if (route.name === "domain_get_whois_protection") return domainOk(d.whois);
  }
  return json(404, { message: `unhandled ${route.name}` });
}

export function toCall(method: string, url: string, headers: Record<string, string>, body: unknown): RecordedCall {
  const u = new URL(url);
  return { method: method.toUpperCase(), url, path: u.pathname, query: Object.fromEntries(u.searchParams), headers, body };
}

export function mockAccount(scenario: Scenario): { fetch: FetchLike; calls: RecordedCall[]; ops: () => string[] } {
  const calls: RecordedCall[] = [];
  const fetch: FetchLike = async (url, init) => {
    const call = toCall(String(init?.method ?? "GET"), url, { ...((init?.headers as Record<string, string>) ?? {}) }, init?.body);
    calls.push(call);
    const reply = handleRequest(scenario, call);
    return new Response(typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body), {
      status: reply.status,
      headers: { "content-type": "application/json", ...(reply.headers ?? {}) },
    });
  };
  return { fetch, calls, ops: () => [...new Set(calls.map((c) => c.operation ?? c.path))].sort() };
}

// ---------------------------------------------------------------- scenario helpers (raw API shapes)

const DAY = 86_400_000;
export const SCENARIO_NOW = Date.parse("2026-12-26T10:00:00Z");
const iso = (days: number): string => new Date(SCENARIO_NOW + days * DAY).toISOString().replace(/\.\d{3}Z$/, "Z");
const ymd = (days: number): string => iso(days).slice(0, 10);

let vmSeq = 0;
/** A server_list_all_vms item (DigitalOcean-like shape of the spec example). */
export function vm(o: { name: string; id?: string; ip?: string; status?: string; image?: Dict; backups?: boolean; snapshots?: number; price?: number } & Dict): Dict {
  const { name, id, ip, status, image, backups, snapshots, price, ...rest } = o;
  vmSeq++;
  return {
    id: id ?? `${String(vmSeq).padStart(4, "0")}-971a-654f-6bac`,
    name,
    memory: 2048,
    vcpus: 1,
    disk: 50,
    locked: false,
    status: status ?? "active",
    kernel: null,
    created_at: iso(-200),
    features: backups === false ? [] : ["backups"],
    backup_ids: backups === false ? [] : [53893572],
    next_backup_window: backups === false ? null : { start: iso(1), end: iso(2) },
    snapshot_ids: Array.from({ length: snapshots ?? 0 }, (_, i) => 67512819 + i),
    image: image ?? { id: 63663980, name: "24.04 (LTS) x64", distribution: "Ubuntu", slug: "ubuntu-24-04-x64" },
    volume_ids: [],
    size: { slug: "s-1vcpu-2gb", memory: 2048, vcpus: 1, disk: 50, price_monthly: price ?? 10, price_hourly: 0.014 },
    size_slug: "s-1vcpu-2gb",
    networks: {
      v4: [
        { ip_address: "10.128.192.124", netmask: "255.255.0.0", gateway: "nil", type: "private" },
        ...(ip ? [{ ip_address: ip, netmask: "255.255.255.0", gateway: "203.0.113.1", type: "public" }] : []),
      ],
      v6: [],
    },
    region: { name: "Tehran 11", slug: "tehran11" },
    tags: [],
    vpc_uuid: "760e09ef-dc84-11e8-981e-3cfdfeaae000",
    ...rest,
  };
}

export const fwRule = (protocol: string, ports: string, addresses: string[] = ["0.0.0.0/0"]): Dict => ({
  id: 0,
  protocol,
  ports,
  sources: { addresses, srvs: null, load_balancer_uids: null, kubernetes_ids: null, tags: null },
});

export function firewall(o: { id: string; name: string; vmIds: string[]; inbound: Dict[]; status?: string; pending?: number }): Dict {
  return {
    id: o.id,
    status: o.status ?? "succeeded",
    created_at: "2024-11-13T13:25:15+00:00",
    pending_changes: Array.from({ length: o.pending ?? 0 }, () => ({ vm_id: o.vmIds[0], removing: false, status: "waiting" })),
    name: o.name,
    vm_ids: o.vmIds,
    tags: [],
    inbound_rules: o.inbound.map((r, i) => ({ ...r, id: i + 1 })),
    outbound_rules: [{ id: 99, protocol: "tcp", ports: "0", destinations: { addresses: ["0.0.0.0/0"] } }],
  };
}

/** An ssh-rsa public key line whose modulus has `bits` bits (the blob is well formed; the numbers are not a real key). */
export function rsaPublicKey(bits: number, comment = "test@example"): string {
  const field = (b: Buffer): Buffer => Buffer.concat([Buffer.from([(b.length >>> 24) & 255, (b.length >>> 16) & 255, (b.length >>> 8) & 255, b.length & 255]), b]);
  const n = Buffer.alloc(bits / 8 + 1, 0x5a);
  n[0] = 0x00;
  n[1] = 0xc3;
  const blob = Buffer.concat([field(Buffer.from("ssh-rsa")), field(Buffer.from([1, 0, 1])), field(n)]);
  return `ssh-rsa ${blob.toString("base64")} ${comment}`;
}

export const sshKey = (id: number, name: string, publicKey: string, fingerprint = ""): Dict => ({ id, fingerprint, public_key: publicKey, name });

export interface ZoneOptions {
  uuid?: string;
  plan?: string;
  ddos?: string;
  minTls?: string;
  hsts?: boolean;
  https?: boolean;
  dnssec?: boolean;
  upstream?: string;
  rateLimits?: string[];
  nsStatus?: boolean;
  assigned?: string[];
  current?: string[];
  certDays?: number;
  certStatus?: string;
  records?: Dict[];
}

let zoneSeq = 0;
/** A CDN zone and every per-zone read, shaped like the spec examples. Free plans have no WAF (403). */
export function zone(domain: string, o: ZoneOptions = {}): ZoneScenario {
  zoneSeq++;
  const uuid = o.uuid ?? `123e4567-e89b-12d3-a456-${String(426614174000 + zoneSeq).padStart(12, "0")}`;
  const plan = o.plan ?? "standard";
  const assigned = o.assigned ?? ["ns1.parspack.net", "ns2.parspack.net"];
  return {
    service: { id: `Q5rG${zoneSeq}`, uuid, target_domain: domain, status: "active", plan, expire_at: ymd(120) },
    detail: { target_domain: domain, status: "active", plan, proxy: true, ns_status: o.nsStatus ?? true, billing_cycle: "monthly", remaining_days: 120 },
    dns: o.records ?? [],
    dnssec: { enabled: o.dnssec ?? true, value: null },
    ddos: { action: o.ddos ?? "js", trust_time: 3600, ban_time: 900 },
    hsts: { enabled: o.hsts ?? true, max_age: 31_536_000 },
    minTls: { min_tls_version: o.minTls ?? "1.2" },
    https: { enabled: o.https ?? true },
    upstream: { type: o.upstream ?? "https" },
    rateLimits: (o.rateLimits ?? [`https://${domain}/wp-login.php`]).map((value, i) => ({
      id: `6DAbXa${i}`,
      value,
      enabled: true,
      name: `Rate Limit Rule ${i + 1}`,
      priority: i + 1,
      challenge: "captcha",
      white_list_ips: [],
    })),
    firewallRules: [],
    ipReputation: { ip_reputation_enabled: true, ip_reputation_trust_time: 3600 },
    ...(plan === "free" ? {} : { modsec: { standards: [{ id: "lbr2yJAk", name: "owasp-crs", selected: true }], customs: [] } }),
    // Live shape: unused ns3/ns4 are null (tests/fixtures/api-live/cdn/cdn_get_ns_records.json).
    ns: { ns1: assigned[0] ?? null, ns2: assigned[1] ?? null, ns3: assigned[2] ?? null, ns4: assigned[3] ?? null, current_ns: o.current ?? assigned.map((n) => `${n}.`) },
    certificates: [
      {
        domain,
        status: o.certStatus ?? "ok",
        ssl_type: "letsencrypt",
        ssl: {
          letsencrypt: {
            expiration_time: iso(o.certDays ?? 60).replace("T", " ").replace("Z", ""),
            active: true,
            credentials: {
              certificate: `CANARY_CERTIFICATE_${domain}`,
              private_key: `CANARY_PRIVATE_KEY_${domain}`,
              ca_bundle: `CANARY_CA_BUNDLE_${domain}`,
            },
          },
          custom: null,
        },
      },
    ],
    cache: { developer_mode: false, maintenance_mode: false, cache_rule: "cdn-smart-caching", edge_cache_ttl: 3600 },
    traffic: { receive: 1_073_741_824, traffic_limit: "53687091200" },
  };
}

/** A cdn_index_dns_record item. */
export function dns(host: string, type: string, contents: string[], o: { proxy?: string | null; ttl?: number; priority?: number } = {}): Dict {
  return {
    ttl: o.ttl ?? 3600,
    type,
    host,
    proxy: o.proxy ?? null,
    records: contents.map((content) => ({ content, disabled: false, port: null, weight: null, priority: o.priority ?? null, flags: null, tag: null })),
  };
}

/** An ssl_list_all_ssl_orders item. */
export function order(o: { id: string; domain: string; status: string; paid?: boolean; createdDays?: number; expiresDays?: number; sans?: string[] }): Dict {
  return {
    id: o.id,
    domain: o.domain,
    sans: o.sans ? o.sans.map((name) => ({ name, is_ip: false, www: 0 })) : null,
    invoice_id: "2112",
    invoice_status: o.paid ?? true,
    wildcard: 0,
    status: o.status,
    documents: 0,
    product_group: "DV",
    created_at: iso(o.createdDays ?? -30),
    ...(o.expiresDays !== undefined ? { expire_date: ymd(o.expiresDays), end_cert: ymd(o.expiresDays) } : {}),
  };
}

/** A registered domain: the list entry, details, nameservers and WHOIS protection. */
export function domain(name: string, o: { id: string; expiresDays?: number; locked?: boolean; ns?: string[]; status?: string; whois?: boolean }): DomainScenario {
  const ns = o.ns ?? ["ns1.parspack.net", "ns2.parspack.net"];
  return {
    entry: {
      id: o.id,
      domain_id: 1,
      order_id: 100,
      regtype: "Register",
      domain: name,
      regperiod: "1",
      invoice_id: "0",
      status: o.status ?? "Active",
      regdate: ymd(-700),
      nextduedate: ymd(o.expiresDays ?? 300),
      expirydate: ymd(o.expiresDays ?? 300),
      retryable: false,
      transfer_fail_reason: null,
      payment_status: "Paid",
      checkable: true,
      epp_code: `CANARY_EPP_${name}`,
    },
    details: {
      id: o.id,
      domain: name,
      status: o.status ?? "Active",
      regperiod: 1,
      expirydate: `${ymd(o.expiresDays ?? 300)}T00:00:00.000000Z`,
      lockstatus: o.locked ?? true,
      default_nameservers: {
        cdn: { ns1: "ns1.parspack.net", ns2: "ns2.parspack.net", ns3: "ns3.parspack.net", ns4: "ns4.parspack.net" },
        cloudhost: { ns1: "ns1.parspack.co", ns2: "ns2.parspack.co", ns3: "ns3.parspack.co", ns4: "ns4.parspack.co" },
      },
    },
    nameservers: Object.fromEntries(ns.map((n, i) => [`ns${i + 1}`, { ns: n, ip: "" }])),
    whois: { is_enabled: o.whois ?? true },
  };
}

// ---------------------------------------------------------------- the agency account

/**
 * The largest mocked account: the live findings that motivate the rules
 * (SSL order typo vs the CDN zone, MX behind the CDN proxy, a direct mail
 * record on the origin IP, missing SPF and DMARC, DDoS action none, a
 * powered-off VM still billed) plus enough clean resources for passes.
 */
export function agencyScenario(): Scenario {
  const web = vm({ name: "web-1", id: "63e1-971a-654f-6bac", ip: "203.0.113.10", snapshots: 1 });
  const db = vm({ name: "db-1", id: "84d5-9ee1-35a0-6041", ip: "203.0.113.20", image: { name: "18.04 (LTS) x64", distribution: "Ubuntu", slug: "ubuntu-18-04-x64" }, backups: false });
  const legacy = vm({ name: "legacy-app", id: "2bff-7bf0-bdff-258a", ip: "203.0.113.30", status: "off", price: 6 });
  return {
    server: {
      vms: [web, db, legacy],
      firewalls: [
        firewall({ id: "1", name: "fw-web", vmIds: [web.id, legacy.id], inbound: [fwRule("tcp", "80"), fwRule("tcp", "443"), fwRule("tcp", "22", ["198.51.100.0/24"])] }),
        firewall({ id: "2", name: "fw-default", vmIds: [web.id, db.id], inbound: [fwRule("tcp", "22"), fwRule("tcp", "3306,6379"), fwRule("icmp", "")], pending: 1, status: "waiting" }),
      ],
      sshKeys: [
        sshKey(1, "deploy", "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGl0c19hX3Rlc3Rfa2V5X25vdF9yZWFsXzAxMjM0NTY3 deploy@ci", "SHA256:qJ8hD3vXl0b2m9VtYcE1rWn5sKp7uA4fZgH6iO0jLxM"),
        sshKey(2, "old-laptop", rsaPublicKey(1024, "old@laptop"), "SHA256:Zt4m1cN8pQ2wR7yB3vK9xL0sD5fG6hJ1aE2iU8oP3nY"),
      ],
      snapshots: [{ id: "12", name: "web-1-before-upgrade", created_at: iso(-30), resource_id: web.id, resource_type: "vm", size_gigabytes: "25", status: "complete", type: "snapshot" }],
      reservedIps: [
        { id: 27, ip: "203.0.113.10", vm: { id: web.id, name: "web-1" }, region: { name: "tehran11", slug: "tehran11" }, locked: false },
        { id: 28, ip: "203.0.113.40", vm: null, region: { name: "tehran11", slug: "tehran11" }, locked: false },
      ],
      actions: {
        [legacy.id]: [
          { id: 1468517, status: "success", type: "create_vm", started_at: iso(-400), completed_at: "-0001-11-30T00:00:00+00:00", resource_type: "vm" },
          { id: 1468600, status: "success", type: "power_off", started_at: iso(-41), completed_at: iso(-41), resource_type: "vm" },
        ],
      },
    },
    cdn: {
      zones: [
        zone("mahshid-gallery.ir", {
          plan: "free",
          ddos: "none",
          minTls: "1.0",
          dnssec: false,
          records: [
            dns("@", "A", ["203.0.113.10"], { proxy: "cdn-smart-caching" }),
            dns("www", "A", ["203.0.113.10"], { proxy: "cdn-smart-caching" }),
            dns("mail", "A", ["203.0.113.10"], { proxy: "direct" }),
            dns("@", "MX", ["mail.mahshid-gallery.ir."], { priority: 10 }),
          ],
        }),
        zone("example-shop.com", {
          certDays: 5,
          records: [
            dns("@", "A", ["203.0.113.10"], { proxy: "cdn-static-caching" }),
            dns("mx", "A", ["203.0.113.50"], { proxy: "cdn-no-caching" }),
            dns("@", "MX", ["mx.example-shop.com."], { priority: 10 }),
            dns("@", "TXT", ['"v=spf1 mx include:_spf.mailhost.example ~all"']),
            dns("_dmarc", "TXT", ['"v=DMARC1; p=none; rua=mailto:dmarc@example-shop.com"']),
            dns("s1._domainkey", "TXT", ['"v=DKIM1; k=rsa; " "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC"']),
            dns("_acme-challenge", "TXT", ['"Xk2m9QvR7tLp4ZsW1yNc8bHd3fGj6aUe0oIi5rTqYwE"']),
          ],
        }),
        zone("agency-site.net", {
          plan: "premium",
          assigned: ["ns3.parspack.net", "ns4.parspack.net"],
          current: ["ns1.registrar-dns.example.", "ns2.registrar-dns.example."],
          nsStatus: false,
          records: [dns("@", "A", ["203.0.113.10"], { proxy: "cdn-smart-caching" }), dns("*", "A", ["203.0.113.10"], { proxy: "cdn-static-caching" })],
        }),
      ],
    },
    ssl: {
      orders: [
        order({ id: "07e0-32ff-f210-b126", domain: "mahashid-gallery.ir", status: "first", paid: true, createdDays: -12, sans: ["www.mahashid-gallery.ir"] }),
        order({ id: "08f1-7d77-a321-c237", domain: "example-shop.com", status: "active", createdDays: -345, expiresDays: 20 }),
        order({ id: "0ab3-9f99-c543-e459", domain: "old-client.com", status: "on_hold", paid: false, createdDays: -30 }),
      ],
    },
    domain: {
      domains: [
        domain("mahshid-gallery.ir", { id: "aBc12XyZ9pQm", expiresDays: 300, locked: false }),
        domain("example-shop.com", { id: "dEf34UvW2nRs", expiresDays: 20, locked: false }),
        domain("agency-site.net", { id: "gHi56StU3oTu", expiresDays: 140, ns: ["ns1.registrar-dns.example", "ns2.registrar-dns.example"] }),
        domain("old-client.com", { id: "mNo90OpQ5qXy", expiresDays: 45, ns: ["ns1.oldhost.example"] }),
      ],
    },
  };
}
