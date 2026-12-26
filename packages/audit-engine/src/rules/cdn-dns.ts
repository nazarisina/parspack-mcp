/** CDN DNS record rules (section 7.3), v0.1 subset. */
import { DNS_TTLS, cleanRecord } from "@parspack/core";
import type { Resource } from "../types.js";
import { enabledValues, hostInZone, mxTarget } from "./helpers/dns.js";
import { canonicalIp } from "./helpers/net.js";
import { defineRule, fail, pass, skip, type RuleContext } from "./define.js";

const V = "0.1.0";
type Rec = Resource<"cdn.dns_record">;

const siblings = (r: Rec, ctx: RuleContext): readonly Rec[] => (r.parent ? ctx.inv.children(r.parent, "cdn.dns_record") : []);
const zoneUuid = (r: Rec, ctx: RuleContext): string | undefined => {
  const zone = r.parent ? ctx.inv.get(r.parent) : undefined;
  return zone?.kind === "cdn.zone" ? (zone as Resource<"cdn.zone">).data.uuid : undefined;
};
const isAddress = (r: Rec): boolean => r.data.type === "A" || r.data.type === "AAAA";

/** MX targets (host labels) of the zone that point inside it. */
function mxHosts(r: Rec, ctx: RuleContext): Set<string> {
  const out = new Set<string>();
  for (const s of siblings(r, ctx)) {
    if (s.data.type !== "MX") continue;
    for (const v of enabledValues(s.data)) {
      const host = hostInZone(mxTarget(v, s.data.zone), s.data.zone);
      if (host) out.add(host);
    }
  }
  return out;
}

export const CDN_DNS_RULES = [
  defineRule({
    id: "CDN-009",
    title: "Unproxied record exposes the IP of a proxied origin",
    severity: "high",
    category: "security",
    product: "cdn",
    resourceKind: "cdn.dns_record",
    tags: ["dns", "network"],
    rationale:
      "A direct (unproxied) A or AAAA record that points at the same IP as a proxied record publishes the origin's address. Attackers then bypass the CDN, and with it the WAF, DDoS protection and rate limits, by connecting to the IP directly. Mail and FTP hosts are the usual cause.",
    remediation: {
      text: "The origin behind the CDN can be found through this record. Proxy it, or move the service (mail, FTP, panel) to a different IP than the web origin.",
    },
    references: ["https://developer.mozilla.org/en-US/docs/Glossary/CDN"],
    since: V,
    appliesTo: (r) => isAddress(r) && !r.data.proxied,
    check(r, ctx) {
      const proxied = siblings(r, ctx).filter((s) => isAddress(s) && s.data.proxied);
      const ips = new Map<string, string[]>();
      for (const s of proxied) for (const v of enabledValues(s.data)) ips.set(canonicalIp(v), [...(ips.get(canonicalIp(v)) ?? []), s.data.fqdn]);
      const hit = enabledValues(r.data).find((v) => ips.has(canonicalIp(v)));
      if (!hit) return pass();
      const mx = mxHosts(r, ctx).has(r.data.host);
      return fail(`${r.data.fqdn} (direct) resolves to ${hit}, the IP of proxied ${ips.get(canonicalIp(hit))![0]}`, {
        ip: hit,
        proxiedHosts: [...new Set(ips.get(canonicalIp(hit)))].slice(0, 5),
        referencedByMx: mx,
      });
    },
  }),
  defineRule({
    id: "CDN-010",
    title: "Mail server record is proxied through the CDN",
    severity: "high",
    category: "reliability",
    product: "cdn",
    resourceKind: "cdn.dns_record",
    tags: ["email", "dns"],
    rationale:
      "The CDN proxies only HTTP and HTTPS. When the host an MX record points to is proxied, its name resolves to CDN edge addresses that do not accept SMTP, so incoming mail is delayed or bounced.",
    remediation: { text: "Mail cannot pass through an HTTP proxy. Set the mail host's record to direct." },
    references: ["https://www.rfc-editor.org/rfc/rfc5321"],
    since: V,
    appliesTo: (r) => r.data.type === "MX",
    check(r, ctx) {
      const targets = enabledValues(r.data).map((v) => mxTarget(v, r.data.zone));
      const proxied: Rec[] = [];
      for (const target of targets) {
        const host = hostInZone(target, r.data.zone);
        if (!host) continue;
        for (const s of siblings(r, ctx)) {
          if (s.data.host === host && ["A", "AAAA", "CNAME"].includes(s.data.type) && s.data.proxied && !proxied.includes(s)) proxied.push(s);
        }
      }
      if (proxied.length === 0) return targets.length === 0 ? skip("no enabled MX value") : pass();
      const first = proxied[0]!;
      const uuid = zoneUuid(r, ctx);
      const ttl = first.data.ttl !== undefined && DNS_TTLS.includes(first.data.ttl) ? first.data.ttl : 3600;
      return fail(
        `MX target ${first.data.fqdn} is proxied (${first.data.proxy})`,
        { mxTargets: targets, proxiedRecords: proxied.map((p) => `${p.data.fqdn} ${p.data.type}`), proxy: first.data.proxy },
        uuid
          ? {
              remediation: {
                api: {
                  operation: "cdn_update_dns_record",
                  arguments: {
                    zone_uuid: uuid,
                    host: first.data.host,
                    type: first.data.type,
                    ttl,
                    proxy: "direct",
                    records: first.data.values.map((v) => cleanRecord({ content: v.content, ...(v.priority !== undefined ? { priority: v.priority } : {}) })),
                  },
                },
              },
            }
          : {},
      );
    },
  }),
  defineRule({
    id: "CDN-011",
    title: "Wildcard record is proxied",
    severity: "low",
    category: "security",
    product: "cdn",
    resourceKind: "cdn.dns_record",
    tags: ["dns"],
    rationale:
      "A proxied wildcard sends every subdomain, including ones nobody configured, through the CDN to the origin. This widens the attack surface and hides typos and stale names.",
    remediation: { text: "Every unknown subdomain is routed to the origin. Replace the wildcard with explicit records, or make it direct." },
    references: [],
    since: V,
    appliesTo: (r) => r.data.host === "*" || r.data.host.startsWith("*."),
    check(r) {
      if (!r.data.proxied) return pass();
      return fail(`Wildcard ${r.data.fqdn} is proxied (${r.data.proxy})`, { host: r.data.host, type: r.data.type, proxy: r.data.proxy });
    },
  }),
  defineRule({
    id: "CDN-012",
    title: "Stale ACME validation record",
    severity: "low",
    category: "hygiene",
    product: "cdn",
    resourceKind: "cdn.dns_record",
    tags: ["dns", "cross-product"],
    rationale:
      "An _acme-challenge TXT record is only needed while a certificate order is being validated. Left behind it clutters the zone and documents past validations; no pending SSL order in this account needs it.",
    remediation: { text: "The validation it served is finished. Delete it (operation cdn_delete_dns_record, destructive)." },
    references: ["https://www.rfc-editor.org/rfc/rfc8555#section-8.4"],
    requiresProducts: ["ssl"],
    since: V,
    appliesTo: (r) => r.data.type === "TXT" && (r.data.host === "_acme-challenge" || r.data.host.startsWith("_acme-challenge.")),
    check(r, ctx) {
      const validated = r.data.fqdn.replace(/^_acme-challenge\./, "");
      const pending = ctx.inv
        .byKind("ssl.order")
        .filter((o) => o.data.state === "pending")
        .some((o) => [o.data.domain, ...o.data.sans.filter((s) => !s.isIp).map((s) => s.name)].some((n) => n.toLowerCase().replace(/^\*\./, "") === validated));
      if (pending) return pass();
      return fail(`${r.data.fqdn} TXT is not needed by any pending SSL order`, { fqdn: r.data.fqdn, validates: validated });
    },
  }),
];
