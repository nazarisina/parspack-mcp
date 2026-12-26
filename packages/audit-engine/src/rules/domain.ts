/** Domains rules (section 7.5), v0.1 subset. */
import { daysUntil, parseDate, ymd } from "./helpers/dates.js";
import { defineRule, fail, pass, skip } from "./define.js";

const V = "0.1.0";
const isActive = (status: string): boolean => status.trim().toLowerCase() === "active";

export const DOMAIN_RULES = [
  defineRule({
    id: "DOM-001",
    title: "Domain registration expires soon",
    severity: "high",
    tiered: true,
    category: "reliability",
    product: "domain",
    resourceKind: "domain.domain",
    tags: ["expiry"],
    rationale:
      "When a domain registration lapses, the website, mail and every service using the name stop working, and after the grace period someone else can register it. Renewal needs a paid invoice, so it should start well before the date.",
    remediation: (d) => ({ text: `Renew the domain (operation domain_renew_domain with domain "${d.name}" and reg_period; billable).` }),
    references: ["https://www.icann.org/resources/pages/registrant-rights-2013-04-03-en"],
    since: V,
    appliesTo: (d) => isActive(d.data.status),
    check(d, ctx) {
      const t = parseDate(d.data.expiresAt);
      if (t === undefined) return skip("the domain has no expiry date");
      const days = daysUntil(t, ctx.now);
      const { critical, high, medium } = ctx.thresholds.domainExpiryDays;
      const evidence = { expiresAt: ymd(t), daysLeft: days };
      const message = days < 0 ? `Domain expired ${-days} days ago (${ymd(t)})` : `Domain expires in ${days} days (${ymd(t)})`;
      if (days <= critical) return fail(message, evidence, { severity: "critical" });
      if (days <= high) return fail(message, evidence, { severity: "high" });
      if (days <= medium) return fail(message, evidence, { severity: "medium" });
      return pass();
    },
  }),
  defineRule({
    id: "DOM-002",
    title: "Registrar lock is off",
    severity: "medium",
    category: "security",
    product: "domain",
    resourceKind: "domain.domain",
    tags: [],
    rationale:
      "The registrar (transfer) lock prevents the domain from being transferred away without first unlocking it. With it off, a compromised account or a social-engineering request can move the domain to another registrar.",
    remediation: (d) => ({ text: "Turn the registrar lock on.", api: { operation: "domain_update_domain_lock", arguments: { domainId: d.data.hashId, lockstatus: true } } }),
    references: ["https://www.icann.org/resources/pages/locked-2013-05-03-en"],
    requires: ["details"],
    since: V,
    appliesTo: (d, ctx) => !ctx.thresholds.lockExemptTlds.map((t) => t.toLowerCase()).includes(d.data.tld),
    check(d) {
      const details = d.data.details.ok ? d.data.details.value : undefined;
      if (details?.locked !== false) return pass();
      return fail("Registrar lock is off", { locked: false, tld: d.data.tld });
    },
  }),
  defineRule({
    id: "DOM-004",
    title: "Domain does not use the nameservers of its CDN zone",
    severity: "high",
    tiered: true,
    category: "reliability",
    product: "domain",
    resourceKind: "domain.domain",
    tags: ["cross-product", "dns"],
    rationale:
      "The domain has a CDN zone in this account, but its nameservers at the registrar point elsewhere. The zone's records and protections are then not used, or used only by some resolvers when the set is mixed.",
    remediation: { text: "Set the domain's nameservers to the ones assigned to its CDN zone." },
    references: [],
    requires: ["nameservers"],
    requiresProducts: ["cdn"],
    since: V,
    appliesTo: (d, ctx) => ctx.inv.zoneByDomain(d.name) !== undefined,
    check(d, ctx) {
      const zone = ctx.inv.zoneByDomain(d.name)!;
      const assigned = zone.data.nameservers.ok ? zone.data.nameservers.value.assigned : [];
      const fallback = d.data.details.ok ? d.data.details.value.cdnNameservers : [];
      const expected = assigned.length > 0 ? assigned : fallback;
      if (expected.length === 0) return skip("the expected nameservers are unknown");
      const actual = d.data.nameservers.ok ? d.data.nameservers.value : [];
      const inExpected = actual.filter((n) => expected.includes(n));
      if (actual.length > 0 && inExpected.length === actual.length) return pass();
      const ns = expected.slice(0, 4);
      const args: Record<string, unknown> = { domainId: d.data.hashId };
      ns.forEach((n, i) => (args[`ns${i + 1}`] = { ns: n }));
      if (ns.length < 2) args.ns2 = { ns: ns[0] };
      const evidence = { expected, actual, zone: zone.name };
      const remediation = { api: { operation: "domain_update_name_servers", arguments: args } };
      if (inExpected.length === 0) {
        return fail(`Nameservers ${actual.join(", ") || "(none)"} are not the zone's ${expected.join(", ")}`, evidence, { severity: "high", remediation });
      }
      return fail(`Only ${inExpected.length} of ${actual.length} nameservers belong to the zone`, evidence, { severity: "medium", remediation });
    },
  }),
  defineRule({
    id: "DOM-006",
    title: "Domain has fewer than two nameservers",
    severity: "medium",
    category: "reliability",
    product: "domain",
    resourceKind: "domain.domain",
    tags: ["dns"],
    rationale:
      "DNS relies on at least two nameservers so that the domain still resolves when one is down or unreachable. With a single nameserver, any outage of it takes the website and mail offline.",
    remediation: { text: "Configure at least two nameservers." },
    references: ["https://www.rfc-editor.org/rfc/rfc1034"],
    requires: ["nameservers"],
    since: V,
    check(d) {
      const ns = d.data.nameservers.ok ? d.data.nameservers.value : [];
      const distinct = [...new Set(ns)];
      if (distinct.length >= 2) return pass();
      return fail(`Domain has ${distinct.length} nameserver(s)`, { nameservers: distinct });
    },
  }),
];
