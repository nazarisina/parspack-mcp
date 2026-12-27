/** RULES: every rule of this version, in registry order (product order, then id). */
import { PRODUCTS } from "@parspack/core";
import { CDN_DNS_RULES } from "./cdn-dns.js";
import { CDN_ZONE_RULES } from "./cdn.js";
import type { AnyRule } from "./define.js";
import { DOMAIN_RULES } from "./domain.js";
import { SERVER_RULES } from "./server.js";
import { SSL_RULES } from "./ssl.js";

export const RULE_ID = /^(SRV|CDN|SSL|DOM|HST|PAAS)-\d{3}$/;
export const ID_PREFIX = { server: "SRV", cdn: "CDN", ssl: "SSL", domain: "DOM", hosting: "HST", paas: "PAAS" } as const;

const all = [...SERVER_RULES, ...CDN_ZONE_RULES, ...CDN_DNS_RULES, ...SSL_RULES, ...DOMAIN_RULES] as unknown as AnyRule[];

export const RULES: readonly AnyRule[] = [...all].sort(
  (a, b) => PRODUCTS.indexOf(a.product) - PRODUCTS.indexOf(b.product) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
);

const seen = new Set<string>();
for (const r of RULES) {
  if (seen.has(r.id)) throw new Error(`Duplicate rule id ${r.id}`);
  seen.add(r.id);
}

export const RULES_BY_ID: ReadonlyMap<string, AnyRule> = new Map(RULES.map((r) => [r.id, r]));
