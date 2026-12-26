/** Inventory model helpers (section 5.1): resource keys, kinds per product, Fact field names. */
import type { Product } from "@parspack/core";
import type { Fact, Gap, ResourceKind } from "../types.js";

export const resourceKey = (kind: ResourceKind, id: string): string => `${kind}:${id}`;

export const productOfKind = (kind: ResourceKind): Product => kind.split(".")[0] as Product;

export const factOk = <T>(value: T): Fact<T> => ({ ok: true, value });
export const factGap = <T>(gap: Gap): Fact<T> => ({ ok: false, gap });

/** Data fields of each kind whose type is Fact<...> (used by `requires` validation and evaluation). */
export const FACT_FIELDS: Partial<Record<ResourceKind, readonly string[]>> = {
  "server.vm": ["stoppedSince"],
  "cdn.zone": [
    "service",
    "dnssec",
    "ddos",
    "hsts",
    "minTls",
    "httpsRedirect",
    "upstream",
    "rateLimits",
    "accessRules",
    "ipReputation",
    "waf",
    "nameservers",
    "certificates",
    "cache",
    "traffic",
    "dns",
  ],
  "domain.domain": ["details", "nameservers", "whoisProtection"],
};

/** True when the value has the shape of a Fact. */
export const isFact = (v: unknown): v is Fact<unknown> =>
  Boolean(v) && typeof v === "object" && typeof (v as { ok?: unknown }).ok === "boolean" && ("value" in (v as object) || "gap" in (v as object));
