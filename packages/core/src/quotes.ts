/**
 * Quote registry: the price of a billable call, shown in its confirmation
 * preview. A provider only calls the side-effect-free, non-billable pricing
 * operation named in QUOTE_SOURCES, through callOp (so the gates, the
 * redaction and the tenant's credentials apply), within a time budget.
 */
import { QUOTE_SOURCES, UNQUOTED } from "./classify.js";
import { briefError, callOp, isObj, listAll, num, str, type CuratedContext, type Dict } from "./curated.js";

export interface QuoteLine {
  label: string;
  amount: number;
  period?: string;
}

export interface Quote {
  status: "ok" | "unavailable" | "error";
  currency?: "T";
  lines?: QuoteLine[];
  total?: number;
  source_operation?: string;
  suggested_operations?: string[];
  message?: string;
  raw?: unknown;
}

export interface QuoteProvider {
  operation: string;
  quote(ctx: CuratedContext, args: Record<string, unknown>): Promise<Quote>;
}

export const QUOTE_BUDGET_MS = 10_000;

const ok = (source: string, lines: QuoteLine[], extra: Partial<Quote> = {}): Quote => ({
  status: "ok",
  currency: "T",
  lines,
  ...(lines.length > 1 ? { total: lines.reduce((sum, l) => sum + l.amount, 0) } : {}),
  source_operation: source,
  ...extra,
});
const failed = (source: string, message: string): Quote => ({ status: "error", source_operation: source, message });

/** A price as a number: 163000, "163000.00", "10000" or "180000 T". */
function amount(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const n = Number(value.replace(/[^\d.]/g, ""));
    return value.trim() !== "" && Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/** The `data` object of a Parspack envelope, or the body itself. */
const data = (body: unknown): Dict => (isObj(body) && isObj(body.data) ? body.data : isObj(body) ? body : {});

// ------------------------------------------------------------------ Cloud Server

async function vmSizePrice(ctx: CuratedContext, slug: string | undefined, count: number, label: string): Promise<Quote> {
  const source = "server_list_all_vm_sizes";
  if (!slug) return failed(source, "no size slug in the arguments");
  const op = ctx.byName.get(source);
  if (!op) return failed(source, "pricing operation missing from the catalog");
  const out = await listAll(ctx, op, { per_page: 100 }, 5);
  if (!out.ok) return failed(source, briefError(out.error));
  const size = out.items.find((s) => isObj(s) && String(s.slug) === slug) as Dict | undefined;
  if (!size) return failed(source, `size "${slug}" is not in the size list`);
  const lines: QuoteLine[] = [];
  const monthly = amount(size.price_monthly);
  const hourly = amount(size.price_hourly);
  const times = count > 1 ? ` × ${count}` : "";
  if (monthly !== undefined) lines.push({ label: `${label} ${slug}${times}`, amount: monthly * count, period: "month" });
  if (hourly) lines.push({ label: `${label} ${slug}${times} (hourly rate)`, amount: hourly * count, period: "hour" });
  if (lines.length === 0) return failed(source, `size "${slug}" has no price`);
  // Monthly and hourly are two ways to state one price, not two charges: no total.
  return { ...ok(source, lines), total: lines[0]!.amount };
}

const createVm: QuoteProvider = {
  operation: "server_create_a_new_vm",
  quote: (ctx, args) => {
    const names = Array.isArray(args.names) ? args.names.length : 0;
    return vmSizePrice(ctx, str(args.size), Math.max(1, names), "VM size");
  },
};

const resizeVm: QuoteProvider = {
  operation: "server_initiate_a_vm_action",
  quote: async (ctx, args) => {
    if (str(args.type)?.trim().toLowerCase() !== "resize") {
      return { status: "unavailable", message: `no automatic quote for type=${str(args.type) ?? "?"}`, suggested_operations: ["server_list_all_vm_sizes"] };
    }
    return vmSizePrice(ctx, str(args.size), 1, "New size");
  },
};

// ----------------------------------------------------------------------- Hosting

/** A provider that calls the pricing operation with the same arguments and reads `data.<field>`. */
function sameArgs(operation: string, source: string, pick: (args: Record<string, unknown>) => Record<string, unknown>, read: (d: Dict) => QuoteLine[]): QuoteProvider {
  return {
    operation,
    async quote(ctx, args) {
      const res = await callOp(ctx, source, pick(args));
      if (!res.ok) return failed(source, briefError(res.error));
      const lines = read(data(res.data));
      if (lines.length === 0) return { ...failed(source, "the pricing answer has no amount"), raw: res.data };
      return ok(source, lines);
    },
  };
}

const hostOrder = sameArgs(
  "hosting_create_host_order",
  "hosting_get_host_order_price",
  (args) => ({ data: args.data }),
  (d) => {
    const lines: QuoteLine[] = [];
    for (const p of Array.isArray(d.products) ? d.products : []) {
      const value = amount(p?.payable ?? p?.total);
      if (value !== undefined) lines.push({ label: `Host product ${p?.product_id ?? ""}`.trim(), amount: value });
    }
    for (const t of Array.isArray(d.tlds) ? d.tlds : []) {
      const value = amount(t?.payable ?? t?.total);
      if (value !== undefined) lines.push({ label: `Domain .${t?.tld ?? "?"}`, amount: value });
    }
    const payable = amount(d.payable ?? d.total_amount);
    if (lines.length === 0 && payable !== undefined) lines.push({ label: "Order total", amount: payable });
    return lines;
  },
);

const fileScan = sameArgs(
  "hosting_start_new_file_scan",
  "hosting_get_file_scan_price",
  (args) => ({ host_id: args.host_id, application: args.application }),
  (d) => {
    const value = amount(d.price);
    return value === undefined ? [] : [{ label: "File scan", amount: value }];
  },
);

const dailyBackup = sameArgs(
  "hosting_daily_backup_order",
  "hosting_daily_backup_order_cost",
  (args) => ({ ...args }),
  (d) => {
    const value = amount(d.cost);
    return value === undefined ? [] : [{ label: "Daily backups", amount: value }];
  },
);

const modifyHost = sameArgs(
  "hosting_modify_host",
  "hosting_modify_host_cost",
  (args) => ({ serviceId: args.serviceId, product_id: args.product_id, billing_cycle: args.billing_cycle, plan_id: args.plan_id, config_options: args.config_options }),
  (d) => {
    const value = amount(d.cost);
    return value === undefined ? [] : [{ label: "Host change", amount: value }];
  },
);

// ----------------------------------------------------------------------- Domains

type DomainAction = "register" | "renew" | "transfer";

/** The longest TLD in the price list that the domain ends with ("example.co.ir" -> "co.ir" when listed). */
export function tldOf(domain: string, prices: Dict): string | undefined {
  const labels = domain.trim().toLowerCase().replace(/\.$/, "").split(".");
  for (let i = 1; i < labels.length; i++) {
    const tld = labels.slice(i).join(".");
    if (tld in prices) return tld;
  }
  return undefined;
}

function domainProvider(operation: string, action: DomainAction, items: (args: Record<string, unknown>) => { domain: string; period: string }[]): QuoteProvider {
  const source = "domain_show_tld_pricing";
  return {
    operation,
    async quote(ctx, args) {
      const wanted = items(args);
      if (wanted.length === 0) return failed(source, "no domain in the arguments");
      const res = await callOp(ctx, source, {});
      if (!res.ok) return failed(source, briefError(res.error));
      const prices = isObj(data(res.data).tld) ? (data(res.data).tld as Dict) : {};
      const lines: QuoteLine[] = [];
      const missing: string[] = [];
      for (const { domain, period } of wanted) {
        const tld = tldOf(domain, prices);
        const value = tld ? amount(prices[tld]?.[action]?.[period]) : undefined;
        if (value === undefined) missing.push(`${domain} (${period} year${period === "1" ? "" : "s"})`);
        else lines.push({ label: `${action} ${domain}`, amount: value, period: `${period} year${period === "1" ? "" : "s"}` });
      }
      if (missing.length > 0) return failed(source, `no ${action} price for ${missing.join(", ")}`);
      return ok(source, lines);
    },
  };
}

/** `data.domains[]` of a register / transfer order. */
const orderDomains = (args: Record<string, unknown>): { domain: string; period: string }[] => {
  const list = isObj(args.data) && Array.isArray(args.data.domains) ? args.data.domains : [];
  return list
    .filter(isObj)
    .map((d) => ({ domain: str(d.domain) ?? "", period: String(num(d.register_period) ?? 1) }))
    .filter((d) => d.domain);
};

export const QUOTE_PROVIDERS: readonly QuoteProvider[] = [
  createVm,
  resizeVm,
  hostOrder,
  fileScan,
  dailyBackup,
  modifyHost,
  domainProvider("domain_register_domain", "register", orderDomains),
  domainProvider("domain_bulk_register_domain", "register", orderDomains),
  domainProvider("domain_transfer_domain", "transfer", orderDomains),
  domainProvider("domain_ir_transfer_domain", "transfer", orderDomains),
  domainProvider("domain_renew_domain", "renew", (args) => (str(args.domain) ? [{ domain: str(args.domain)!, period: String(num(args.reg_period) ?? 1) }] : [])),
];

/**
 * The quote for one billable call. Never throws: a provider that fails or
 * runs past the budget gives status "error"; an operation without a provider
 * gives "unavailable" with the read operations that show its price.
 */
export async function quoteFor(ctx: CuratedContext, operation: string, args: Record<string, unknown>, budgetMs = QUOTE_BUDGET_MS): Promise<Quote> {
  const provider = QUOTE_PROVIDERS.find((p) => p.operation === operation);
  if (!provider) {
    const unquoted = UNQUOTED[operation];
    return {
      status: "unavailable",
      message: unquoted ? `No automatic quote: ${unquoted.reason}.` : "No automatic quote for this operation.",
      suggested_operations: [...(unquoted?.suggested ?? [])],
    };
  }
  const source = QUOTE_SOURCES[operation];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Quote>((resolve) => {
    timer = setTimeout(() => resolve(failed(source ?? operation, `the price lookup took longer than ${Math.round(budgetMs / 1000)} s`)), budgetMs);
  });
  try {
    return await Promise.race([
      provider.quote(ctx, args).catch((error: unknown) => failed(source ?? operation, error instanceof Error ? error.message : String(error))),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}
