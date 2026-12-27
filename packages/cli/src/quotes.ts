/**
 * Price quotes shown before billable operations, from the API's own pricing /
 * cost endpoints. A quote is informational: when it cannot be fetched the
 * user still decides at the confirmation prompt.
 */
import { extractList } from "@parspack/core";
import type { QuoteFn, Runtime } from "./runtime.js";
import { unwrap } from "./runtime.js";

const isObj = (v: unknown): v is Record<string, any> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** Price of a Cloud Server size slug (server_list_all_vm_sizes). */
export const sizeQuote: QuoteFn = async (rt, args) => {
  const slug = String(args.size ?? "");
  if (!slug) return undefined;
  const body = await rt.read("server_list_all_vm_sizes", { per_page: 200 });
  const size = (extractList(body)?.items ?? []).find((s) => isObj(s) && String(s.slug) === slug) as Record<string, any> | undefined;
  if (!size) return undefined;
  const pick = Object.fromEntries(
    Object.entries(size).filter(([k, v]) => /price|cost|memory|vcpus|disk|transfer|slug|currency/i.test(k) && (v === null || typeof v !== "object")),
  );
  return { source: "server_list_all_vm_sizes", details: pick };
};

/** CDN plan packages (cdn_index_order_packages), narrowed to the ordered plan when possible. */
const cdnOrderQuote: QuoteFn = async (rt, args) => {
  const body = await rt.read("cdn_index_order_packages", {});
  const payload = unwrap(body);
  const plan = String(args.plan ?? "").toLowerCase();
  const cycle = String(args.billing_cycle ?? "").toLowerCase();
  // Live shape: data.{package_periods: [...], packages: [{plan, prices: {currency, monthly, quarterly, …}}]}.
  const list = isObj(payload) && Array.isArray(payload.packages) ? payload.packages : extractList(body)?.items;
  if (Array.isArray(list) && plan) {
    const match = list.find((p) => isObj(p) && Object.values(p).some((v) => String(v).toLowerCase() === plan)) as Record<string, any> | undefined;
    if (match) {
      // The price of the chosen billing cycle first, then the full price table.
      const prices = isObj(match.prices) ? match.prices : undefined;
      const selected = prices && cycle && prices[cycle] !== undefined ? { price: prices[cycle], ...(prices.currency !== undefined ? { currency: prices.currency } : {}) } : {};
      return { source: "cdn_index_order_packages", details: { ...selected, ...match, billing_cycle: args.billing_cycle } };
    }
  }
  if (isObj(payload) && plan && payload[plan] !== undefined) return { source: "cdn_index_order_packages", details: { plan, price: payload[plan], billing_cycle: args.billing_cycle } };
  return payload === undefined ? undefined : { source: "cdn_index_order_packages", details: payload };
};

/** Quote endpoints that take the same arguments as the billable call. */
const sameArgs =
  (operation: string, pickArgs: (args: Record<string, unknown>) => Record<string, unknown> = (a) => a): QuoteFn =>
  async (rt, args) => {
    const body = await rt.read(operation, pickArgs(args));
    const payload = unwrap(body);
    return payload === undefined || payload === null ? undefined : { source: operation, details: payload };
  };

/** Domain-like strings anywhere in the arguments. */
function domainsIn(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string" && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(value)) out.push(value.toLowerCase());
  else if (Array.isArray(value)) value.forEach((v) => domainsIn(v, out));
  else if (isObj(value)) Object.values(value).forEach((v) => domainsIn(v, out));
  return out;
}

/** TLD prices for the domains in the arguments (domain_show_tld_pricing). */
const tldQuote: QuoteFn = async (rt, args) => {
  const body = await rt.read("domain_show_tld_pricing", {});
  const payload = unwrap(body) as Record<string, any> | undefined;
  const table = isObj(payload?.tld) ? payload!.tld : payload;
  const domains = domainsIn(args);
  if (!isObj(table) || domains.length === 0) return payload ? { source: "domain_show_tld_pricing", details: payload } : undefined;
  const details: Record<string, unknown> = {};
  for (const domain of domains) {
    const parts = domain.split(".");
    for (let i = 1; i < parts.length; i++) {
      const tld = parts.slice(i).join(".");
      const entry = table[tld] ?? table[`.${tld}`];
      if (entry !== undefined) {
        details[domain] = entry;
        break;
      }
    }
  }
  return Object.keys(details).length > 0 ? { source: "domain_show_tld_pricing", details } : undefined;
};

/** SSL product prices (ssl_get_available_ssl_products), narrowed to the ordered product. */
const sslQuote: QuoteFn = async (rt, args) => {
  const body = await rt.read("ssl_get_available_ssl_products", {});
  const slug = String(args.product_slug ?? "");
  const match = (extractList(body)?.items ?? []).find((p) => isObj(p) && Object.values(p).some((v) => String(v) === slug));
  return match ? { source: "ssl_get_available_ssl_products", details: match } : undefined;
};

/** Billable operation -> quote. Used by curated commands and by `parspack call`. */
export const QUOTES: Record<string, QuoteFn> = {
  server_create_a_new_vm: sizeQuote,
  cdn_order: cdnOrderQuote,
  ssl_create_a_new_ssl_order: sslQuote,
  domain_register_domain: tldQuote,
  domain_renew_domain: tldQuote,
  domain_transfer_domain: tldQuote,
  domain_ir_transfer_domain: tldQuote,
  domain_bulk_register_domain: tldQuote,
  hosting_create_host_order: sameArgs("hosting_get_host_order_price", (a) => ({ data: a.data })),
  hosting_modify_host: sameArgs("hosting_modify_host_cost"),
  hosting_modify_retailer: sameArgs("hosting_modify_retailer_cost"),
  hosting_daily_backup_order: sameArgs("hosting_daily_backup_order_cost", (a) => ({ host_id: a.host_id })),
  hosting_start_new_file_scan: sameArgs("hosting_get_file_scan_price", (a) => ({ host_id: a.host_id, application: a.application })),
};

/** Quote for a VM action: resize is priced by the target size; other billable actions have no endpoint. */
export const vmActionQuote: QuoteFn = async (rt: Runtime, args) => (args.type === "resize" ? sizeQuote(rt, args) : undefined);
