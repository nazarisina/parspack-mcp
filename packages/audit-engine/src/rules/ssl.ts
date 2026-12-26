/** SSL rules (section 7.4), v0.1 subset. */
import { PRODUCT_NAMES } from "@parspack/core";
import type { Resource } from "../types.js";
import { daysSince, daysUntil, parseDate, ymd } from "./helpers/dates.js";
import { closestBase, comparableName, matchesBase } from "./helpers/fuzzy.js";
import { defineRule, fail, pass, skip, type RuleContext } from "./define.js";

const V = "0.1.0";
type Order = Resource<"ssl.order">;

/** Names of an order compared with the account's domains (domain + non-IP SANs). */
export const orderNames = (o: Order): string[] =>
  [...new Set([o.data.domain, ...o.data.sans.filter((s) => !s.isIp).map((s) => s.name)].map(comparableName).filter(Boolean))];

const matchesAnyBase = (o: Order, ctx: RuleContext): boolean => {
  const bases = [...ctx.inv.baseDomains().keys()];
  return orderNames(o).some((n) => bases.some((b) => matchesBase(n, b)));
};

export const SSL_RULES = [
  defineRule({
    id: "SSL-001",
    title: "Certificate order is stuck in a pending state",
    severity: "medium",
    tiered: true,
    category: "reliability",
    product: "ssl",
    resourceKind: "ssl.order",
    tags: [],
    rationale:
      "An order that stays pending never produces a certificate: the CSR was not submitted or domain validation did not complete. A paid order stuck this way is money spent on a certificate that is not protecting anything.",
    remediation: {
      text: "Finish the order: submit the CSR, complete the validation challenge, verify (operations ssl_process_ssl_order_complete_workflow and ssl_verify_domain_ownership_challenge).",
    },
    references: [],
    since: V,
    appliesTo: (o) => o.data.state === "pending",
    check(o, ctx) {
      const created = parseDate(o.data.createdAt);
      if (created === undefined) return skip("the order has no creation date");
      const age = daysSince(created, ctx.now);
      if (age <= ctx.thresholds.sslPendingDays) return pass();
      return fail(
        `Order has been in status "${o.data.rawStatus || "pending"}" for ${age} days${o.data.paid ? " (paid)" : ""}`,
        { rawStatus: o.data.rawStatus, ageDays: age, paid: o.data.paid },
        { severity: o.data.paid ? "high" : "medium" },
      );
    },
  }),
  defineRule({
    id: "SSL-003",
    title: "Certificate expires soon or has expired",
    severity: "high",
    tiered: true,
    category: "reliability",
    product: "ssl",
    resourceKind: "ssl.order",
    tags: ["tls", "expiry"],
    rationale:
      "An expired certificate makes browsers and API clients refuse the connection. Purchased certificates are not renewed automatically: a new order must be issued and installed before the date.",
    remediation: { text: "Renew: create a new order and install the new certificate before the date." },
    references: [],
    since: V,
    appliesTo: (o) => o.data.state === "issued" || o.data.state === "expired",
    check(o, ctx) {
      const t = parseDate(o.data.expiresAt);
      if (t === undefined) return skip("the order has no expiry date");
      const days = daysUntil(t, ctx.now);
      const evidence = { domain: o.data.domain, expiresAt: ymd(t), daysLeft: days, rawStatus: o.data.rawStatus };
      if (o.data.state === "expired") {
        if (!matchesAnyBase(o, ctx)) return pass();
        return fail(`Certificate for ${o.data.domain} expired on ${ymd(t)}`, evidence, { severity: "critical" });
      }
      const { critical, high } = ctx.thresholds.certExpiryDays;
      if (days <= critical) return fail(`Certificate expires in ${days} days (${ymd(t)})`, evidence, { severity: "critical" });
      if (days <= high) return fail(`Certificate expires in ${days} days (${ymd(t)})`, evidence, { severity: "high" });
      return pass();
    },
  }),
  defineRule({
    id: "SSL-004",
    title: "Certificate order domain looks like a typo of a domain you own",
    severity: "high",
    category: "reliability",
    product: "ssl",
    resourceKind: "ssl.order",
    tags: ["cross-product"],
    rationale:
      "The order's domain is one or two characters away from a domain this account owns, and matches none of them. A certificate for a misspelled name does not cover the real site, so the site stays unprotected while the order looks complete.",
    remediation: { text: "The order's domain looks like a typo of a domain you own. A certificate for the wrong name is useless; cancel and reorder with the right name." },
    references: [],
    since: V,
    appliesTo: (o, ctx) => (o.data.state === "issued" || o.data.state === "pending") && ctx.inv.baseDomains().size > 0,
    check(o, ctx) {
      const bases = ctx.inv.baseDomains();
      const names = orderNames(o);
      if (names.length === 0) return skip("the order has no domain");
      if (names.some((n) => [...bases.keys()].some((b) => matchesBase(n, b)))) return pass();
      const near = closestBase(names, [...bases.keys()]);
      if (!near) return pass();
      const max = Math.min(ctx.thresholds.fuzzyMaxDistance, Math.floor(near.base.length / 5));
      if (near.distance < 1 || near.distance > max) return pass();
      const foundIn = (bases.get(near.base) ?? []).map((p) => PRODUCT_NAMES[p]);
      return fail(`Order domain ${o.data.domain} looks like ${near.base} (distance ${near.distance}), found in ${foundIn.join(", ")}`, {
        orderDomain: o.data.domain,
        similarTo: near.base,
        distance: near.distance,
        foundIn,
      });
    },
  }),
];
