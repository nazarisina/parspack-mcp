/** Domains collector: one paged list + details, nameservers and WHOIS protection per domain. */
import { isObj, normalizeDomain, type Dict } from "@parspack/core";
import { notePartial, probeFailed, toFact, type Collector } from "./common.js";
import { bool, isoDateText, nsList, text, tldOf } from "./normalize.js";
import { resourceKey } from "../inventory/model.js";
import type { DomainData } from "../types.js";

const obj = (v: unknown): Dict => (isObj(v) ? v : {});

export const domainCollector: Collector = {
  product: "domain",
  probe: "domain_list_domains",
  plan: [
    { operation: "domain_list_domains", per: "account (paged)" },
    { operation: "domain_get_domain_details_by_hash", per: "1 per domain" },
    { operation: "domain_get_name_servers", per: "1 per domain" },
    { operation: "domain_get_whois_protection", per: "1 per domain" },
  ],
  async collect(client, inv) {
    const domains = await client.list("domain_list_domains");
    if (probeFailed(inv, "domain", domains)) return;
    notePartial(inv, "domain", domains);
    await Promise.all(
      domains.value.filter(isObj).map(async (raw) => {
        const name = normalizeDomain(String(raw.domain ?? ""));
        const hashId = text(raw.id);
        if (!name || !hashId) return;
        const where = resourceKey("domain.domain", name);
        const args = { domainId: hashId };
        const [details, ns, whois] = await Promise.all([
          client.get("domain_get_domain_details_by_hash", args, where),
          client.get("domain_get_name_servers", args, where),
          client.get("domain_get_whois_protection", args, where),
        ]);
        const transferFail = raw.transfer_fail_reason;
        const data: DomainData = {
          hashId,
          status: text(raw.status) ?? "",
          ...(text(raw.regtype) ? { regType: text(raw.regtype)! } : {}),
          ...(isoDateText(raw.regdate) ? { registeredAt: isoDateText(raw.regdate)! } : {}),
          ...(isoDateText(raw.expirydate) || isoDateText(raw.nextduedate) ? { expiresAt: (isoDateText(raw.expirydate) ?? isoDateText(raw.nextduedate))! } : {}),
          ...(text(raw.payment_status) ? { paymentStatus: text(raw.payment_status)! } : {}),
          ...(bool(raw.retryable) !== undefined ? { retryable: bool(raw.retryable)! } : {}),
          ...(transferFail === null || typeof transferFail === "string" ? { transferFailReason: transferFail } : {}),
          tld: tldOf(name),
          details: toFact(inv, "domain", details, (v) => {
            const d = obj(v);
            const defaults = obj(d.default_nameservers);
            const locked = bool(d.lockstatus);
            return { ...(locked !== undefined ? { locked } : {}), cdnNameservers: nsList(defaults.cdn), hostNameservers: nsList(defaults.cloudhost) };
          }),
          nameservers: toFact(inv, "domain", ns, (v) => [...new Set(nsList(v))]),
          whoisProtection: toFact(inv, "domain", whois, (v) => bool(obj(v).is_enabled) ?? bool(v) ?? false),
        };
        inv.add({ kind: "domain.domain", id: name, name, data });
      }),
    );
  },
};
