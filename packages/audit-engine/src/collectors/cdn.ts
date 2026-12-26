/** CDN collector: the zone list + 16 reads per zone (section 5.3). */
import { isObj, type Dict } from "@parspack/core";
import { notePartial, probeFailed, toFact, type Collector } from "./common.js";
import type { AuditOperation } from "../client/allowlist.js";
import type { AuditClient } from "../client/client.js";
import type { InventoryBuilder } from "../inventory/builder.js";
import { resourceKey } from "../inventory/model.js";
import {
  bool,
  list,
  lower,
  normalizeAccessRules,
  normalizeCertificates,
  normalizeDnsRecord,
  normalizeNameservers,
  normalizeRateLimits,
  num,
  text,
  zoneDomain,
} from "./normalize.js";
import { isoDate as isoDateOrUndefined } from "../rules/helpers/dates.js";
import type { DnsRecordData, Fact, Fetched, ZoneData } from "../types.js";

const obj = (v: unknown): Dict => (isObj(v) ? v : {});
const defined = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

export const CDN_ZONE_OPERATIONS: readonly AuditOperation[] = [
  "cdn_get_service",
  "cdn_index_dns_record",
  "cdn_index_dns_sec_status",
  "cdn_index_ddos_action",
  "cdn_index_hsts",
  "cdn_index_min_tls_version",
  "cdn_index_https_convertor",
  "cdn_index_edge_to_upstream_connection",
  "cdn_index_rate_limit_rule",
  "cdn_index_firewall_rules",
  "cdn_index_ip_reputation",
  "cdn_index_modsec_rules",
  "cdn_get_ns_records",
  "cdn_index_ssl_certificate",
  "cdn_index_cache_settings",
  "cdn_get_monthly_traffic_usage",
];

export const cdnCollector: Collector = {
  product: "cdn",
  probe: "cdn_get_service_list",
  plan: [{ operation: "cdn_get_service_list", per: "account" }, ...CDN_ZONE_OPERATIONS.map((operation) => ({ operation, per: "1 per zone" }))],
  async collect(client, inv) {
    const zones = await client.list("cdn_get_service_list");
    if (probeFailed(inv, "cdn", zones)) return;
    notePartial(inv, "cdn", zones);
    await Promise.all(zones.value.filter(isObj).map((z) => collectZone(client, inv, z)));
  },
};

async function collectZone(client: AuditClient, inv: InventoryBuilder, z: Dict): Promise<void> {
  const uuid = text(z.uuid);
  const domain = zoneDomain(z);
  if (!uuid || !domain) return;
  const where = resourceKey("cdn.zone", domain);
  const args = { zone_uuid: uuid };
  const get = (op: AuditOperation): Promise<Fetched<unknown>> => client.get(op, args, where);
  const getList = async (op: AuditOperation): Promise<Fetched<unknown[]>> => {
    const res = await client.list(op, args, where);
    notePartial(inv, "cdn", res);
    return res;
  };

  const [service, dnsRes, dnssec, ddos, hsts, minTls, httpsRedirect, upstream, rateLimits, accessRules, ipRep, waf, ns, certs, cache, traffic] =
    await Promise.all([
      get("cdn_get_service"),
      getList("cdn_index_dns_record"),
      get("cdn_index_dns_sec_status"),
      get("cdn_index_ddos_action"),
      get("cdn_index_hsts"),
      get("cdn_index_min_tls_version"),
      get("cdn_index_https_convertor"),
      get("cdn_index_edge_to_upstream_connection"),
      getList("cdn_index_rate_limit_rule"),
      getList("cdn_index_firewall_rules"),
      get("cdn_index_ip_reputation"),
      get("cdn_index_modsec_rules"),
      get("cdn_get_ns_records"),
      getList("cdn_index_ssl_certificate"),
      get("cdn_index_cache_settings"),
      get("cdn_get_monthly_traffic_usage"),
    ]);

  const fact = <T>(res: Fetched<unknown>, map: (v: unknown) => T): Fact<T> => toFact(inv, "cdn", res, map);
  const records: DnsRecordData[] = dnsRes.ok ? dnsRes.value.filter(isObj).map((r) => normalizeDnsRecord(r, domain)) : [];

  const data: ZoneData = {
    uuid,
    ...(text(z.id) ? { shortId: text(z.id)! } : {}),
    status: lower(z.status) ?? "",
    plan: lower(z.plan) ?? "",
    ...(isoDateOrUndefined(z.expire_at) ? { expireAt: isoDateOrUndefined(z.expire_at)! } : {}),
    service: fact(service, (v) =>
      defined({ proxy: bool(obj(v).proxy), nsStatus: bool(obj(v).ns_status), billingCycle: text(obj(v).billing_cycle), remainingDays: num(obj(v).remaining_days) }),
    ),
    dnssec: fact(dnssec, (v) => defined({ enabled: bool(obj(v).enabled) })),
    ddos: fact(ddos, (v) => defined({ action: lower(obj(v).action), trustTime: num(obj(v).trust_time), banTime: num(obj(v).ban_time) })),
    hsts: fact(hsts, (v) => defined({ enabled: bool(obj(v).enabled), maxAge: num(obj(v).max_age) })),
    minTls: fact(minTls, (v) => text(obj(v).min_tls_version) ?? text(v) ?? ""),
    httpsRedirect: fact(httpsRedirect, (v) => defined({ enabled: bool(obj(v).enabled) })),
    upstream: fact(upstream, (v) => defined({ type: lower(obj(v).type) })),
    rateLimits: fact(rateLimits, (v) => normalizeRateLimits(list(v))),
    accessRules: fact(accessRules, (v) => normalizeAccessRules(list(v))),
    ipReputation: fact(ipRep, (v) => defined({ enabled: bool(obj(v).ip_reputation_enabled) ?? bool(obj(v).enabled) })),
    waf: fact(waf, (v) => ({
      standards: list(obj(v).standards).filter(isObj).map((s) => ({ id: text(s.id) ?? "", name: text(s.name) ?? "", selected: bool(s.selected) ?? false })),
      customs: list(obj(v).customs).filter(isObj).map((s) => ({ id: text(s.id) ?? "", name: text(s.name) ?? "", selected: bool(s.selected) ?? false })),
    })),
    nameservers: fact(ns, (v) => normalizeNameservers(obj(v))),
    certificates: fact(certs, (v) => normalizeCertificates(list(v))),
    cache: fact(cache, (v) =>
      defined({
        developerMode: bool(obj(v).developer_mode),
        maintenanceMode: bool(obj(v).maintenance_mode),
        cacheRule: text(obj(v).cache_rule),
        edgeCacheTtl: num(obj(v).edge_cache_ttl),
      }),
    ),
    traffic: fact(traffic, (v) => ({ usedBytes: num(obj(v).receive) ?? 0, limitBytes: num(obj(v).traffic_limit) ?? null })),
    dns: fact(dnsRes, () => ({ recordSets: records.length })),
  };

  const zoneKey = inv.add({ kind: "cdn.zone", id: domain, name: domain, data });
  const zoneId = zoneKey.slice("cdn.zone:".length);
  for (const record of records) {
    inv.add({ kind: "cdn.dns_record", id: `${zoneId}/${record.host}/${record.type}`, name: `${record.fqdn} ${record.type}`, parent: zoneKey, data: record });
  }
}
