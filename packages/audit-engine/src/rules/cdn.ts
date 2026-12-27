/** CDN zone rules (section 7.2), v0.1 subset, including the zone-level email rules. */
import type { Resource } from "../types.js";
import { daysUntil, parseDate } from "./helpers/dates.js";
import { checkSpf, dmarcPolicy, enabledValues } from "./helpers/dns.js";
import { defineRule, fail, pass, skip, unknown, type RuleContext } from "./define.js";

const V = "0.1.0";
type Zone = Resource<"cdn.zone">;

const records = (zone: Zone, ctx: RuleContext) => ctx.inv.children(zone.key, "cdn.dns_record");
const hasProxied = (zone: Zone, ctx: RuleContext): boolean => records(zone, ctx).some((r) => r.data.proxied && ["A", "AAAA", "CNAME"].includes(r.data.type));
const hasMx = (zone: Zone, ctx: RuleContext): boolean =>
  records(zone, ctx).some((r) => r.data.type === "MX" && enabledValues(r.data).some((v) => v.trim().replace(/^\d+\s+/, "") !== "."));
const txtAt = (zone: Zone, ctx: RuleContext, host: string): string[] =>
  records(zone, ctx)
    .filter((r) => r.data.type === "TXT" && r.data.host === host)
    .flatMap((r) => enabledValues(r.data));

const zoneArg = (zone: Zone) => ({ zone_uuid: zone.data.uuid });

/** A catch-all rate-limit value: after removing scheme and host, "/*", "*" or "/**". */
export function isCatchAll(value: string): boolean {
  let path = value.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  if (!path.startsWith("/") && !path.startsWith("*")) {
    const slash = path.indexOf("/");
    path = slash >= 0 ? path.slice(slash) : "";
  }
  return path === "/*" || path === "*" || path === "/**";
}

export const CDN_ZONE_RULES = [
  defineRule({
    id: "CDN-001",
    title: "HSTS is disabled",
    severity: "medium",
    category: "security",
    product: "cdn",
    resourceKind: "cdn.zone",
    tags: ["tls"],
    rationale:
      "Without HSTS a browser's first request to the site can go over plain HTTP, where an attacker on the network can downgrade or intercept it. HSTS tells browsers to use HTTPS only, for the max-age period.",
    remediation: (z) => ({
      text: "Enable HSTS once every subdomain serves HTTPS.",
      api: { operation: "cdn_update_hsts", arguments: { ...zoneArg(z), enabled: true, max_age: 15_552_000 } },
    }),
    references: ["https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Strict-Transport-Security"],
    requires: ["hsts"],
    since: V,
    check(z) {
      const hsts = z.data.hsts.ok ? z.data.hsts.value : undefined;
      if (hsts?.enabled !== false) return pass();
      return fail("HSTS is disabled", { hstsEnabled: false });
    },
  }),
  defineRule({
    id: "CDN-003",
    title: "Minimum TLS version is below 1.2",
    severity: "high",
    category: "security",
    product: "cdn",
    resourceKind: "cdn.zone",
    tags: ["tls"],
    rationale:
      "TLS 1.0 and 1.1 are deprecated (RFC 8996) and lack modern cipher suites. Allowing them lets a client or attacker negotiate a weak connection, and fails PCI DSS and most security baselines.",
    remediation: (z) => ({
      text: "Set the minimum TLS version to 1.2.",
      api: { operation: "cdn_update_min_tls_version", arguments: { ...zoneArg(z), min_tls_version: "1.2" } },
    }),
    references: ["https://www.rfc-editor.org/rfc/rfc8996", "https://csrc.nist.gov/pubs/sp/800/52/r2/final"],
    requires: ["minTls"],
    since: V,
    check(z) {
      const v = z.data.minTls.ok ? z.data.minTls.value : "";
      const n = Number(v);
      if (v === "" || !Number.isFinite(n)) return skip("unknown minimum TLS version");
      if (n >= 1.2) return pass();
      return fail(`Minimum TLS version is ${v}`, { min_tls_version: v });
    },
  }),
  defineRule({
    id: "CDN-004",
    title: "HTTP is not redirected to HTTPS",
    severity: "medium",
    category: "security",
    product: "cdn",
    resourceKind: "cdn.zone",
    tags: ["tls"],
    rationale:
      "When plain HTTP is served instead of redirected, visitors who type the bare domain or follow an old link use an unencrypted connection. Cookies and form data can then be read or changed in transit.",
    remediation: (z) => ({ text: "Turn on the HTTPS redirect.", api: { operation: "cdn_update_https_convertor", arguments: { ...zoneArg(z), enabled: true } } }),
    references: ["https://developer.mozilla.org/en-US/docs/Web/Security/Practical_implementation_guides/TLS"],
    requires: ["httpsRedirect"],
    since: V,
    check(z) {
      const value = z.data.httpsRedirect.ok ? z.data.httpsRedirect.value : undefined;
      if (value?.enabled !== false) return pass();
      return fail("The HTTPS redirect is off", { httpsRedirect: false });
    },
  }),
  defineRule({
    id: "CDN-005",
    title: "DDoS protection action is set to none",
    severity: "medium",
    category: "security",
    product: "cdn",
    resourceKind: "cdn.zone",
    tags: [],
    rationale:
      "With the DDoS action set to none, the CDN passes attack traffic to the origin without a challenge. A JavaScript challenge stops most automated floods without affecting real visitors.",
    remediation: (z) => {
      const ddos = z.data.ddos.ok ? z.data.ddos.value : {};
      return {
        text: "Set the DDoS action to a JavaScript challenge (js).",
        api: {
          operation: "cdn_update_ddos_action",
          arguments: { ...zoneArg(z), action: "js", trust_time: ddos.trustTime ?? 3600, ban_time: ddos.banTime ?? 900 },
        },
      };
    },
    references: ["https://www.cisa.gov/news-events/news/understanding-denial-service-attacks"],
    requires: ["ddos"],
    since: V,
    check(z) {
      const ddos = z.data.ddos.ok ? z.data.ddos.value : undefined;
      if (ddos?.action !== "none") return pass();
      return fail("DDoS action is none", { action: "none" });
    },
  }),
  defineRule({
    id: "CDN-006",
    title: "No rate limit on login or API paths",
    severity: "medium",
    category: "security",
    product: "cdn",
    resourceKind: "cdn.zone",
    tags: [],
    rationale:
      "Login, registration and API endpoints are the targets of credential stuffing and brute-force attacks. A rate-limit rule at the edge slows these attacks down before they reach the application.",
    remediation: { text: "Add a rate-limit rule for the login and API paths (operation cdn_store_rate_limit_rule)." },
    references: ["https://owasp.org/www-community/controls/Blocking_Brute_Force_Attacks"],
    requires: ["rateLimits", "dns"],
    since: V,
    appliesTo: (z, ctx) => hasProxied(z, ctx),
    check(z, ctx) {
      const rules = (z.data.rateLimits.ok ? z.data.rateLimits.value : []).filter((r) => r.enabled);
      let pattern: RegExp;
      try {
        pattern = new RegExp(ctx.thresholds.loginPathPattern, "i");
      } catch {
        return skip("invalid loginPathPattern");
      }
      if (rules.some((r) => pattern.test(r.value) || isCatchAll(r.value))) return pass();
      return fail(rules.length === 0 ? "No enabled rate-limit rule" : "No enabled rate-limit rule covers login or API paths", {
        enabledRules: rules.length,
        values: rules.map((r) => r.value).slice(0, 10),
      });
    },
  }),
  defineRule({
    id: "CDN-007",
    title: "Web application firewall is not available on this plan",
    severity: "info",
    category: "security",
    product: "cdn",
    resourceKind: "cdn.zone",
    tags: ["plan"],
    rationale:
      "The zone's plan does not include the ModSecurity web application firewall, so injection and other application-layer attacks reach the origin unfiltered. This is informational: it depends on the plan, not on a setting.",
    remediation: { text: "The WAF is not part of this plan. Upgrade the plan if the site needs one." },
    references: ["https://owasp.org/www-project-modsecurity-core-rule-set/"],
    since: V,
    check(z) {
      const waf = z.data.waf;
      if (waf.ok) return pass();
      if (waf.gap.reason !== "plan_limit") return skip(`WAF settings unavailable: ${waf.gap.reason}`);
      return fail(`The ${z.data.plan || "current"} plan has no WAF`, { plan: z.data.plan || null });
    },
  }),
  defineRule({
    id: "CDN-013",
    title: "DNSSEC is disabled",
    severity: "low",
    category: "security",
    product: "cdn",
    resourceKind: "cdn.zone",
    tags: ["dns"],
    rationale:
      "Without DNSSEC, resolvers cannot verify that answers for the zone are authentic, so a cache-poisoning attack can redirect visitors or mail. Enabling it signs the zone; the DS record at the registrar completes the chain.",
    remediation: (z) => ({
      text: "Enable DNSSEC and add the DS record at the registrar.",
      api: { operation: "cdn_update_dns_sec_status", arguments: { ...zoneArg(z), enabled: true } },
    }),
    references: ["https://www.icann.org/resources/pages/dnssec-what-is-it-why-important-2019-03-05-en"],
    requires: ["dnssec"],
    since: V,
    check(z) {
      const v = z.data.dnssec.ok ? z.data.dnssec.value : undefined;
      if (v?.enabled !== false) return pass();
      return fail("DNSSEC is disabled", { dnssec: false });
    },
  }),
  defineRule({
    id: "CDN-014",
    title: "Mail domain has a missing or weak SPF record",
    severity: "medium",
    tiered: true,
    category: "security",
    product: "cdn",
    resourceKind: "cdn.zone",
    tags: ["email", "dns"],
    rationale:
      "SPF lists the servers allowed to send mail for the domain. Without exactly one valid SPF record, receivers cannot reject forged mail, so the domain is easy to spoof for phishing, and legitimate mail is more likely to land in spam.",
    remediation: { text: "Publish exactly one SPF record ending in -all or ~all." },
    references: ["https://www.rfc-editor.org/rfc/rfc7208"],
    requires: ["dns"],
    since: V,
    appliesTo: (z, ctx) => hasMx(z, ctx),
    check(z, ctx) {
      const spf = txtAt(z, ctx, "@").filter((t) => /^v=spf1(\s|$)/i.test(t.trim()));
      if (spf.length === 0) return fail("No SPF record", { spfRecords: 0 }, { severity: "medium" });
      if (spf.length > 1) return fail("Multiple SPF records", { spfRecords: spf.length, records: spf }, { severity: "medium" });
      const record = spf[0]!;
      const verdict = checkSpf(record);
      if (verdict.problem === "plus_all") return fail(`SPF record allows any sender (${verdict.all})`, { record }, { severity: "high" });
      if (verdict.problem === "soft_question") return fail("SPF record ends with ?all (neutral)", { record }, { severity: "low" });
      if (verdict.problem === "no_all") return fail("SPF record has no all mechanism and no redirect", { record }, { severity: "low" });
      return pass();
    },
  }),
  defineRule({
    id: "CDN-015",
    title: "Mail domain has no DMARC policy or only p=none",
    severity: "medium",
    tiered: true,
    category: "security",
    product: "cdn",
    resourceKind: "cdn.zone",
    tags: ["email", "dns"],
    rationale:
      "DMARC tells receivers what to do with mail that fails SPF and DKIM and where to send reports. Without it, or with p=none, spoofed mail using the domain is still delivered.",
    remediation: { text: "Publish DMARC: start with p=none and reports, then move to quarantine." },
    references: ["https://www.rfc-editor.org/rfc/rfc7489"],
    requires: ["dns"],
    since: V,
    appliesTo: (z, ctx) => hasMx(z, ctx),
    check(z, ctx) {
      const dmarc = txtAt(z, ctx, "_dmarc").filter((t) => /^v=DMARC1/i.test(t.trim()));
      if (dmarc.length === 0) return fail("No DMARC record", { dmarcRecords: 0 }, { severity: "medium" });
      const policy = dmarcPolicy(dmarc[0]!);
      if (policy === "none") return fail("DMARC policy is p=none", { record: dmarc[0]!, policy }, { severity: "low" });
      return pass();
    },
  }),
  defineRule({
    id: "CDN-016",
    title: "Mail domain has no DKIM record",
    severity: "low",
    category: "security",
    product: "cdn",
    resourceKind: "cdn.zone",
    tags: ["email", "dns"],
    rationale:
      "DKIM signs outgoing mail so receivers can verify it was not forged or altered. Without a DKIM key in DNS, DMARC can only rely on SPF, which breaks on forwarding.",
    remediation: { text: "Publish the DKIM key your mail provider gives you." },
    references: ["https://www.rfc-editor.org/rfc/rfc6376"],
    requires: ["dns"],
    since: V,
    appliesTo: (z, ctx) => hasMx(z, ctx),
    check(z, ctx) {
      const dkim = records(z, ctx).some((r) => (r.data.type === "TXT" || r.data.type === "CNAME") && /(^|\.)_domainkey$/.test(r.data.host));
      if (dkim) return pass();
      return fail("No DKIM record (no *._domainkey TXT or CNAME)", { dkimRecords: 0 });
    },
  }),
  defineRule({
    id: "CDN-017",
    title: "CDN connects to the origin over plain HTTP",
    severity: "medium",
    category: "security",
    product: "cdn",
    resourceKind: "cdn.zone",
    tags: ["tls"],
    rationale:
      "With the edge-to-origin connection set to HTTP, traffic between the CDN and the server is unencrypted even when visitors see HTTPS. Anyone on that path can read or change it.",
    remediation: (z) => ({
      text: "Serve HTTPS on the origin and set the connection to https.",
      api: { operation: "cdn_update_edge_to_upstream_connection", arguments: { ...zoneArg(z), type: "https" } },
    }),
    references: ["https://csrc.nist.gov/pubs/sp/800/52/r2/final"],
    requires: ["upstream"],
    since: V,
    check(z) {
      const v = z.data.upstream.ok ? z.data.upstream.value : undefined;
      if (v?.type !== "http") return pass();
      return fail("Edge-to-origin connection is http", { type: "http" });
    },
  }),
  defineRule({
    id: "CDN-018",
    title: "Domain does not use the zone's assigned nameservers",
    severity: "high",
    category: "reliability",
    product: "cdn",
    resourceKind: "cdn.zone",
    tags: ["dns"],
    rationale:
      "The zone only takes effect when the domain's nameservers point at the ones Parspack assigned. Until then DNS records, proxying and every security setting of the zone have no effect.",
    remediation: { text: "Point the domain's nameservers at the assigned ones; until then no CDN setting has any effect." },
    references: [],
    since: V,
    check(z) {
      // Verified against the live API: ns-records often returns current_ns: [] for a zone that IS delegated
      // (public DNS shows the assigned nameservers), so an empty list means "unknown", never "none".
      // The zone's ns_status is the primary signal; current_ns is used only when ns_status is not reported.
      const nsStatus = z.data.service.ok ? z.data.service.value.nsStatus : undefined;
      const ns = z.data.nameservers.ok ? z.data.nameservers.value : undefined;
      const assigned = ns?.assigned ?? [];
      const current = ns?.current ?? [];
      const evidence = { assigned, current, nsStatus: nsStatus ?? null };
      if (nsStatus === false) {
        return fail(`The zone reports its nameservers are not delegated (ns_status false)${assigned.length > 0 ? `; assigned: ${assigned.join(", ")}` : ""}`, evidence);
      }
      if (nsStatus === true) return pass();
      if (current.length > 0 && assigned.length > 0) {
        if (current.some((c) => assigned.includes(c))) return pass();
        return fail(`Current nameservers ${current.join(", ")} are not the assigned ${assigned.join(", ")}`, evidence);
      }
      return unknown("neither ns_status nor current_ns was reported; delegation unknown");
    },
  }),
  defineRule({
    id: "CDN-020",
    title: "Edge certificate expires soon, has expired, or is in error",
    severity: "high",
    tiered: true,
    category: "reliability",
    product: "cdn",
    resourceKind: "cdn.zone",
    tags: ["tls", "expiry"],
    rationale:
      "When the edge certificate expires or fails, browsers show a full-page warning and most visitors and API clients stop. Automatic renewal can fail silently, for example after a DNS change.",
    remediation: { text: "Renew or reissue the certificate." },
    references: [],
    requires: ["certificates"],
    since: V,
    check(z, ctx) {
      const certs = (z.data.certificates.ok ? z.data.certificates.value : []).filter((c) => c.active !== false);
      const { critical, high } = ctx.thresholds.certExpiryDays;
      const problems: string[] = [];
      let worst: "critical" | "high" | undefined;
      let soonest: number | undefined;
      for (const c of certs) {
        const t = parseDate(c.expiresAt);
        if (t !== undefined) {
          const days = daysUntil(t, ctx.now);
          if (days <= critical) {
            worst = "critical";
            problems.push(c.domain);
          } else if (days <= high) {
            worst ??= "high";
            problems.push(c.domain);
          }
          if (days <= high) soonest = soonest === undefined ? days : Math.min(soonest, days);
        }
        if (c.status !== undefined && c.status !== "ok" && !problems.includes(c.domain)) {
          worst ??= "high";
          problems.push(c.domain);
        }
      }
      if (!worst) return pass();
      const message =
        soonest !== undefined
          ? soonest < 0
            ? `A certificate expired ${-soonest} days ago`
            : `A certificate expires in ${soonest} days`
          : "A certificate is in an error state";
      return fail(message, { certificates: [...new Set(problems)], daysLeft: soonest ?? null }, { severity: worst });
    },
  }),
];
