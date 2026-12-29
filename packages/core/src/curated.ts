/**
 * Curated high-level logic shared by the MCP server (parspack_* tools) and
 * the CLI (`parspack overview`, `--all`, `--wait`, name lookups, `cdn dns
 * upsert`). Every API call goes through the same gating as a single
 * operation (deny list, products, read-only, destructive, billing, argument
 * gates) and the same HTTP layer (auth, retries, dry-run, redaction).
 *
 * The functions return plain data (`CuratedOutcome`); the MCP server turns it
 * into tool results, the CLI into tables / JSON.
 */
import type { Config } from "./config.js";
import { canonicalJson, sha256 } from "./confirm.js";
import { argGateReason, gateReason } from "./gating.js";
import { callApi, defaultSleep, type ApiCallResult, type DryRunRequest, type FetchLike, type SleepLike } from "./http.js";
import { PRODUCT_NAMES, PRODUCTS, type OperationDef, type Product } from "./types.js";

export type Dict = Record<string, any>;

export interface CuratedDeps {
  fetch?: FetchLike;
  sleep?: SleepLike;
  /** Clock in milliseconds (injectable for tests). */
  now?: () => number;
}

/** Names used in hints, so each front end can point at its own commands. */
export interface CuratedLabels {
  overview: string;
  listAll: string;
  findZone: string;
  wait: string;
  search: string;
  /** How to raise the page limit ("max_pages", "--max-pages"). */
  maxPages: string;
  /** Where the output-size limit comes from. */
  sizeLimit: string;
}

export const MCP_LABELS: CuratedLabels = {
  overview: "parspack_account_overview",
  listAll: "parspack_list_all",
  findZone: "parspack_find_zone",
  wait: "parspack_wait_for_action",
  search: "parspack_search_operations",
  maxPages: "max_pages",
  sizeLimit: "PARSPACK_MAX_RESPONSE_CHARS",
};

export interface CuratedContext {
  config: Config;
  byName: ReadonlyMap<string, OperationDef>;
  deps: CuratedDeps;
  labels?: Partial<CuratedLabels>;
}

export interface OpOutcome extends ApiCallResult {
  operation: string;
  /** The call was refused by the safety settings; nothing was sent. */
  blocked?: boolean;
}

/** Result of a curated action. */
export type CuratedOutcome =
  | { status: "error"; message: string; httpStatus?: number; blocked?: boolean }
  | { status: "dry_run"; planned: DryRunRequest[]; note: string }
  | { status: "ok"; result: Dict; failed?: boolean };

const label = (ctx: CuratedContext, key: keyof CuratedLabels): string => ctx.labels?.[key] ?? MCP_LABELS[key];

// ------------------------------------------------------------------- helpers

export const isObj = (v: unknown): v is Dict => Boolean(v) && typeof v === "object" && !Array.isArray(v);
export const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};
export const str = (v: unknown): string | undefined => (typeof v === "string" ? v : typeof v === "number" ? String(v) : undefined);

/** Run one operation with the full gating of the generated tools. */
export async function callOp(ctx: CuratedContext, name: string, args: Record<string, unknown>): Promise<OpOutcome> {
  const op = ctx.byName.get(name);
  if (!op) return { operation: name, ok: false, status: 0, data: null, attempts: 0, error: `Unknown operation "${name}".` };
  const reason = gateReason(op, ctx.config) ?? argGateReason(op, args, ctx.config);
  if (reason) {
    return { operation: name, ok: false, blocked: true, status: 0, data: null, attempts: 0, error: `${name} is blocked: ${reason}.` };
  }
  const result = await callApi(op, args, ctx.config, {
    ...(ctx.deps.fetch ? { fetch: ctx.deps.fetch } : {}),
    ...(ctx.deps.sleep ? { sleep: ctx.deps.sleep } : {}),
  });
  return { operation: name, ...result };
}

/** The main list in a response body and where it was found. */
export function extractList(body: unknown): { items: unknown[]; key: string } | undefined {
  if (Array.isArray(body)) return { items: body, key: "" };
  if (!isObj(body)) return undefined;
  if (Array.isArray(body.data)) return { items: body.data, key: "data" };
  if (isObj(body.data)) {
    if (Array.isArray(body.data.data)) return { items: body.data.data, key: "data.data" };
    const arrays = Object.keys(body.data).filter((k) => Array.isArray(body.data[k]));
    if (arrays.length === 1) return { items: body.data[arrays[0]!], key: `data.${arrays[0]}` };
  }
  const arrays = Object.keys(body).filter((k) => Array.isArray(body[k]) && !["errors", "links"].includes(k));
  if (arrays.length === 1) return { items: body[arrays[0]!], key: arrays[0]! };
  return undefined;
}

/** Whether more pages follow, from Laravel / DigitalOcean-style paging metadata. */
export function pageInfo(body: unknown): { hasMore?: boolean; total?: number } {
  if (!isObj(body)) return {};
  for (const o of [body, isObj(body.data) ? body.data : undefined]) {
    if (!o) continue;
    const meta = isObj(o.meta) ? o.meta : o;
    const total = num(meta.total);
    const current = num(meta.current_page);
    const last = num(meta.last_page);
    if (last !== undefined && current !== undefined) return { hasMore: current < last, ...(total !== undefined ? { total } : {}) };
    if (isObj(o.links) && isObj(o.links.pages)) return { hasMore: Boolean(o.links.pages.next), ...(total !== undefined ? { total } : {}) };
    if (isObj(o.links) && "next" in o.links) return { hasMore: Boolean(o.links.next), ...(total !== undefined ? { total } : {}) };
    if ("next_page_url" in o) return { hasMore: Boolean(o.next_page_url), ...(total !== undefined ? { total } : {}) };
    if (total !== undefined) return { total };
  }
  return {};
}

/** Short form of an error message: first lines only (status, hint). */
/**
 * One line, at most 600 characters. Errors are "summary\nHint: …\n<response body>": every line
 * is kept (flattened) so the API's own message in the body is not lost.
 */
export const briefError = (message: string | undefined): string => {
  const flat = (message ?? "failed").replace(/\s+/g, " ").trim();
  return flat.length > 600 ? `${flat.slice(0, 599)}…` : flat;
};

export interface ListAllOutcome {
  ok: boolean;
  items: unknown[];
  pages: number;
  complete: boolean;
  total?: number;
  listKey?: string;
  nextPage?: number;
  error?: string;
  status?: number;
  blocked?: boolean;
  dryRun?: DryRunRequest;
  note?: string;
  raw?: unknown;
}

/** Fetch pages of a read-only list operation until the last page or maxPages. */
export async function listAll(ctx: CuratedContext, op: OperationDef, args: Record<string, unknown>, maxPages: number): Promise<ListAllOutcome> {
  const pagination = op.pagination;
  const pageArg = pagination?.page;
  const perPageValue = pagination?.perPage ? num(args[pagination.perPage]) : undefined;
  let page = pageArg ? (num(args[pageArg]) ?? 1) : 1;
  const items: unknown[] = [];
  let pages = 0;
  let total: number | undefined;
  let listKey: string | undefined;
  let previous: string | undefined;

  while (pages < maxPages) {
    const callArgs = pageArg ? { ...args, [pageArg]: page } : args;
    const res = await callOp(ctx, op.name, callArgs);
    if (res.dryRun) return { ok: true, items: [], pages: 0, complete: false, dryRun: res.dryRun };
    if (!res.ok) {
      if (pages === 0) {
        return { ok: false, items, pages, complete: false, ...(res.error ? { error: res.error } : {}), status: res.status, ...(res.blocked ? { blocked: true } : {}) };
      }
      return { ok: true, items, pages, complete: false, nextPage: page, error: res.error ?? "request failed", ...(total !== undefined ? { total } : {}) };
    }
    pages++;
    const list = extractList(res.data);
    if (!list) {
      if (pages === 1) return { ok: true, items: [], pages, complete: true, raw: res.data, note: "The response contains no list; returned as `raw`." };
      break;
    }
    listKey = list.key;
    if (list.items.length === 0) return { ok: true, items, pages, complete: true, listKey, ...(total !== undefined ? { total } : {}) };
    const signature = JSON.stringify(list.items);
    if (signature === previous) {
      pages--;
      return { ok: true, items, pages, complete: true, listKey, note: "The API returned the same page twice (it ignores the page parameter); stopped." };
    }
    previous = signature;
    items.push(...list.items);
    const info = pageInfo(res.data);
    total = info.total ?? total;
    const more =
      !pageArg
        ? false
        : info.hasMore !== undefined
          ? info.hasMore
          : total !== undefined
            ? items.length < total
            : perPageValue !== undefined
              ? list.items.length >= perPageValue
              : true;
    if (!more) return { ok: true, items, pages, complete: true, listKey, ...(total !== undefined ? { total } : {}) };
    page++;
  }
  return { ok: true, items, pages, complete: false, nextPage: page, ...(listKey ? { listKey } : {}), ...(total !== undefined ? { total } : {}) };
}

// ------------------------------------------------------------ item summaries

export function vmSummary(vm: unknown): Dict {
  if (!isObj(vm)) return { value: vm };
  const v4: Dict[] = Array.isArray(vm.networks?.v4) ? vm.networks.v4 : [];
  const v6: Dict[] = Array.isArray(vm.networks?.v6) ? vm.networks.v6 : [];
  return {
    id: vm.id,
    name: vm.name,
    status: vm.status,
    vcpus: vm.vcpus,
    memory_mb: vm.memory,
    disk_gb: vm.disk,
    size: vm.size_slug ?? vm.size?.slug,
    region: vm.region?.slug ?? vm.region?.name,
    image: vm.image?.name ?? vm.image?.slug,
    public_ipv4: v4.filter((n) => n.type === "public").map((n) => n.ip_address),
    private_ipv4: v4.filter((n) => n.type === "private").map((n) => n.ip_address),
    ...(v6.length > 0 ? { ipv6: v6.map((n) => n.ip_address) } : {}),
    ...(vm.locked ? { locked: true } : {}),
  };
}

export function vmIps(vm: unknown): string[] {
  if (!isObj(vm)) return [];
  return [...(vm.networks?.v4 ?? []), ...(vm.networks?.v6 ?? [])]
    .map((n: Dict) => String(n?.ip_address ?? "").toLowerCase())
    .filter(Boolean);
}

export function zoneSummary(z: unknown): Dict {
  if (!isObj(z)) return { value: z };
  return { uuid: z.uuid, id: z.id, domain: z.target_domain ?? z.domain, status: z.status, plan: z.plan, expire_at: z.expire_at };
}

export function hostSummary(h: unknown): Dict {
  return isObj(h)
    ? { id: h.id, domain: h.domain, status: h.status, type: h.type, plan: h.plan, location: h.location, next_due: h.nextduedate, billing_cycle: h.billing_cycle }
    : { value: h };
}

export function paasAppSummary(a: unknown): Dict {
  return isObj(a)
    ? {
        name: a.metadata?.name,
        application: a.metadata?.applicationName,
        namespace: a.metadata?.namespace,
        template: a.metadata?.templateSlug ?? a.metadata?.templateName,
        kind: a.kind,
        phase: a.status?.phase,
        ready: a.status?.ready,
        replicas: a.status?.replicas,
        domains: Array.isArray(a.relations?.domains) ? a.relations.domains.map((d: Dict) => d?.domain).filter(Boolean) : undefined,
      }
    : { value: a };
}

export interface ProductProbe {
  operation: string;
  args: Record<string, unknown>;
  noun: [string, string];
  summarize(item: unknown): Dict;
  /** Count shown in the one-line summary, when it differs from the list length. */
  count?(items: unknown[], total: number | undefined): number;
}

export const PROBES: Record<Product, ProductProbe> = {
  server: {
    operation: "server_list_all_vms",
    args: { per_page: 100 },
    noun: ["VM", "VMs"],
    summarize: vmSummary,
  },
  cdn: {
    operation: "cdn_get_service_list",
    args: {},
    noun: ["zone", "zones"],
    summarize: zoneSummary,
  },
  ssl: {
    operation: "ssl_list_all_ssl_orders",
    args: { per_page: 100 },
    noun: ["certificate order", "certificate orders"],
    summarize: (o) => (isObj(o) ? { id: o.id, domain: o.domain, status: o.status, wildcard: Boolean(o.wildcard), paid: o.invoice_status } : { value: o }),
  },
  domain: {
    operation: "domain_list_domains",
    args: { perpage: 100 },
    noun: ["domain", "domains"],
    summarize: (d) =>
      isObj(d)
        ? { id: d.id, domain: d.domain, status: d.status, expires: d.expirydate || d.nextduedate, registration: d.regtype, payment_status: d.payment_status }
        : { value: d },
  },
  hosting: {
    operation: "hosting_retrieve_client_hosts",
    args: {},
    noun: ["hosting service", "hosting services"],
    summarize: hostSummary,
  },
  paas: {
    operation: "paas_list_applications",
    args: {},
    noun: ["application", "applications"],
    summarize: paasAppSummary,
    // One row per deployment; the main row of an application has name === applicationName.
    count: (items) => {
      const main = items.filter((a) => isObj(a) && a.metadata?.name !== undefined && a.metadata?.name === a.metadata?.applicationName);
      return main.length > 0 ? main.length : items.length;
    },
  },
};

// ------------------------------------------------------------ account overview

export interface OverviewInput {
  products?: readonly string[];
  /** Max items listed per product (default 50). 0 = counts only. */
  maxItems?: number;
  /** Reason given for products that are not enabled (default: the MCP server's wording). */
  disabledReason?: string;
}

/** One-call summary of the account: every product queried in parallel, per-product errors tolerated. */
export async function accountOverview(ctx: CuratedContext, input: OverviewInput = {}): Promise<CuratedOutcome> {
  const wanted = input.products ? input.products.map(String) : [...PRODUCTS];
  const maxItems = input.maxItems ?? 50;
  const results: Partial<Record<Product, Dict>> = {};
  const summary: string[] = [];
  const planned: DryRunRequest[] = [];

  await Promise.all(
    PRODUCTS.filter((p) => wanted.includes(p)).map(async (product) => {
      const probe = PROBES[product];
      if (!ctx.config.products.includes(product)) {
        results[product] = { status: "skipped", reason: input.disabledReason ?? "product not enabled on this server (PARSPACK_PRODUCTS)" };
        return;
      }
      const res = await callOp(ctx, probe.operation, probe.args);
      if (res.dryRun) {
        planned.push(res.dryRun);
        results[product] = { status: "dry_run", request: res.dryRun };
        return;
      }
      if (!res.ok) {
        results[product] = {
          status: "error",
          operation: probe.operation,
          ...(res.status ? { http_status: res.status } : {}),
          error: briefError(res.error),
        };
        return;
      }
      const list = extractList(res.data);
      const items = list?.items ?? [];
      const info = pageInfo(res.data);
      const total = info.total ?? items.length;
      const count = probe.count ? probe.count(items, info.total) : total;
      const shown = items.slice(0, maxItems).map(probe.summarize);
      results[product] = {
        status: "ok",
        operation: probe.operation,
        count,
        ...(product === "paas" ? { deployments: items.length } : {}),
        ...(maxItems > 0 ? { items: shown } : {}),
        ...(items.length > shown.length && maxItems > 0 ? { items_truncated: `${shown.length} of ${items.length} shown` } : {}),
        ...(info.hasMore ? { more_pages: `the API reports more than ${items.length}; use ${label(ctx, "listAll")} with ${probe.operation}` } : {}),
      };
    }),
  );

  for (const product of PRODUCTS) {
    const r = results[product];
    if (!r) continue;
    const [one, many] = PROBES[product].noun;
    const name = PRODUCT_NAMES[product];
    if (r.status === "ok") summary.push(`${name}: ${r.count} ${r.count === 1 ? one : many}`);
    else if (r.status === "error") summary.push(`${name}: error${r.http_status ? ` (HTTP ${r.http_status})` : ""}`);
    else if (r.status === "skipped") summary.push(`${name}: skipped`);
  }
  const attempted = Object.values(results).filter((r) => r?.status !== "skipped");
  if (planned.length > 0 && attempted.every((r) => r?.status === "dry_run")) {
    return { status: "dry_run", planned, note: "These list requests would be sent, one per product." };
  }
  const errors = Object.values(results).filter((r) => r?.status === "error").length;
  // The same credentials went to every product: a 401 next to successes is not a bad token.
  const someOk = Object.values(results).some((r) => r?.status === "ok");
  for (const r of Object.values(results)) {
    if (r?.status === "error" && r.http_status === 401 && someOk) {
      r.note =
        "Other products accepted the same credentials, so the token itself is valid: this product's API rejected it (no permission for this product on the token, a product-specific token / API key that is wrong, or a transient API error). Retry once; if it persists, check the token's permissions for this product.";
    }
  }
  return {
    status: "ok",
    result: {
      summary: summary.join(" · "),
      ...(errors > 0 ? { errors, hint: "Products with errors are listed with the HTTP status and a hint; the others are complete." } : {}),
      products: results,
    },
  };
}

// ------------------------------------------------------------- list all pages

export interface ListAllInput {
  operation: string;
  arguments?: Record<string, unknown>;
  maxPages?: number;
  perPage?: number;
}

/** Auto-paginate a read-only list operation and merge the items. */
export async function listAllPages(ctx: CuratedContext, input: ListAllInput): Promise<CuratedOutcome> {
  const name = input.operation.trim();
  const op = ctx.byName.get(name);
  if (!op) return { status: "error", message: `Unknown operation "${name}". Use ${label(ctx, "search")} or the tool list to find list operations.` };
  if (op.method !== "GET" || !op.readOnly) {
    return {
      status: "error",
      message: `${label(ctx, "listAll")} only runs side-effect-free GET operations; ${name} is ${op.method}${op.method === "GET" ? " with side effects" : ""}.`,
    };
  }
  const reason = gateReason(op, ctx.config);
  if (reason) return { status: "error", message: `${name} is not available: ${reason}.`, blocked: true };
  const maxPages = Math.min(100, Math.max(1, input.maxPages ?? 10));
  const callArgs: Record<string, unknown> = { ...(input.arguments ?? {}) };
  if (input.perPage !== undefined) {
    if (!op.pagination?.perPage) return { status: "error", message: `${name} has no page-size argument; omit per_page.` };
    callArgs[op.pagination.perPage] = input.perPage;
  }

  const out = await listAll(ctx, op, callArgs, maxPages);
  if (out.dryRun) return { status: "dry_run", planned: [out.dryRun], note: "This is the first page request; later pages repeat it with the next page number." };
  if (!out.ok) return { status: "error", message: out.error ?? `${name} failed`, ...(out.status ? { httpStatus: out.status } : {}) };
  return {
    status: "ok",
    result: {
      operation: name,
      paginated: Boolean(op.pagination),
      pages_fetched: out.pages,
      item_count: out.items.length,
      ...(out.total !== undefined ? { total_reported: out.total } : {}),
      complete: out.complete,
      ...(out.listKey !== undefined ? { list_key: out.listKey } : {}),
      ...(out.nextPage !== undefined && !out.complete
        ? {
            next_page: out.nextPage,
            hint: `Stopped after ${out.pages} page(s). Call again with arguments.${op.pagination?.page ?? "page"}=${out.nextPage} or a higher ${label(ctx, "maxPages")} for the rest.`,
          }
        : {}),
      ...(out.error ? { error: briefError(out.error) } : {}),
      ...(out.note ? { note: out.note } : {}),
      ...(out.raw !== undefined ? { raw: out.raw } : {}),
      items: out.items,
    },
  };
}

// ------------------------------------------------------------ wait for action

const DONE = new Set(["completed", "complete", "success", "succeeded", "successful", "done", "finished"]);
const FAILED = new Set(["errored", "error", "failed", "failure", "canceled", "cancelled", "aborted", "timeout"]);

export interface WaitInput {
  actionId: string;
  vmId?: string;
  reservedIp?: string;
  /** Default 300. */
  timeoutSeconds?: number;
  /** Default 5. */
  pollIntervalSeconds?: number;
  /** Called after every poll (progress output). */
  onPoll?: (status: string, waitedSeconds: number) => void;
}

/** Poll a Cloud Server action until it completes or errors, or until the timeout. */
export async function waitForAction(ctx: CuratedContext, input: WaitInput): Promise<CuratedOutcome> {
  const actionId = input.actionId.trim();
  if (!actionId) return { status: "error", message: 'Argument "action_id" is required.' };
  const vmId = input.vmId?.trim();
  const reservedIp = input.reservedIp?.trim();
  if (vmId && reservedIp) return { status: "error", message: "Pass vm_id or reserved_ip, not both." };
  const [operation, opArgs] = reservedIp
    ? ["server_retrieve_a_reserved_ip_action", { reservedIp, actionId }]
    : vmId
      ? ["server_retrieve_a_vm_action", { id: vmId, actionId }]
      : ["server_retrieve_an_action", { actionId }];
  const timeoutMs = Math.min(3600, Math.max(1, input.timeoutSeconds ?? 300)) * 1000;
  const intervalMs = Math.min(120, Math.max(1, input.pollIntervalSeconds ?? 5)) * 1000;
  const now = ctx.deps.now ?? Date.now;
  const sleep = ctx.deps.sleep ?? defaultSleep;
  const started = now();
  let polls = 0;
  const statuses: string[] = [];

  for (;;) {
    const res = await callOp(ctx, operation, opArgs);
    polls++;
    if (res.dryRun) return { status: "dry_run", planned: [res.dryRun], note: "This poll request would be repeated until the action finishes." };
    if (!res.ok) return { status: "error", message: res.error ?? `${operation} failed`, ...(res.status ? { httpStatus: res.status } : {}), ...(res.blocked ? { blocked: true } : {}) };
    const body = res.data;
    const action: Dict = isObj(body) ? (isObj(body.action) ? body.action : isObj(body.data) ? body.data : body) : {};
    const status = String(action.status ?? "").toLowerCase();
    if (statuses[statuses.length - 1] !== status) statuses.push(status || "(none)");
    const waited = Math.round((now() - started) / 1000);
    input.onPoll?.(status, waited);
    const base = { action_id: actionId, operation, polls, waited_seconds: waited, status_history: statuses, action };
    if (DONE.has(status)) return { status: "ok", result: { outcome: "completed", status, ...base } };
    if (FAILED.has(status)) {
      return {
        status: "ok",
        failed: true,
        result: { outcome: "errored", status, ...base, hint: "The action failed on the Parspack side; inspect the action and the resource before retrying." },
      };
    }
    if (now() - started + intervalMs > timeoutMs) {
      return {
        status: "ok",
        failed: true,
        result: {
          outcome: "timeout",
          status: status || null,
          ...base,
          hint: `Still ${status || "pending"} after ${waited} s. Call ${label(ctx, "wait")} again to keep waiting.`,
        },
      };
    }
    await sleep(intervalMs);
  }
}

// ------------------------------------------------------------------- find VM

export function normalizeDomain(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
}

export type VmMatchKind = "id" | "ip" | "name" | "reserved_ip" | "name_partial";
export interface VmMatch {
  match: VmMatchKind;
  vm: Dict;
}

/** Find VMs by id, IP (also reserved IPs), exact name or part of a name; best matches first. */
export async function findVms(ctx: CuratedContext, input: { query: string; maxPages?: number }): Promise<CuratedOutcome> {
  const query = input.query.trim();
  if (!query) return { status: "error", message: 'Argument "query" is required.' };
  const q = query.toLowerCase();
  const op = ctx.byName.get("server_list_all_vms")!;
  const out = await listAll(ctx, op, { per_page: 100 }, Math.min(50, Math.max(1, input.maxPages ?? 20)));
  if (out.dryRun) return { status: "dry_run", planned: [out.dryRun], note: "The VM list would be fetched and filtered locally." };
  if (!out.ok) return { status: "error", message: out.error ?? "Listing VMs failed", ...(out.status ? { httpStatus: out.status } : {}), ...(out.blocked ? { blocked: true } : {}) };

  const rank: Record<VmMatchKind, number> = { id: 0, ip: 1, name: 2, reserved_ip: 3, name_partial: 4 };
  const matches: VmMatch[] = [];
  for (const vm of out.items) {
    if (!isObj(vm)) continue;
    const name = String(vm.name ?? "").toLowerCase();
    let match: VmMatchKind | undefined;
    if (String(vm.id ?? "").toLowerCase() === q) match = "id";
    else if (vmIps(vm).includes(q)) match = "ip";
    else if (name === q) match = "name";
    else if (name.includes(q)) match = "name_partial";
    if (match) matches.push({ match, vm: vmSummary(vm) });
  }
  const looksLikeIp = /^[0-9.]+$/.test(q) || q.includes(":");
  const reservedOp = ctx.byName.get("server_list_reserved_ips");
  if (matches.length === 0 && looksLikeIp && reservedOp && gateReason(reservedOp, ctx.config) === null) {
    const reserved = await listAll(ctx, reservedOp, { per_page: 100 }, 10);
    for (const r of reserved.items) {
      if (isObj(r) && String(r.ip ?? "").toLowerCase() === q) {
        matches.push({ match: "reserved_ip", vm: r.vm ? vmSummary(r.vm) : { reserved_ip: r.ip, assigned: false } });
      }
    }
  }
  matches.sort((a, b) => rank[a.match] - rank[b.match]);
  return {
    status: "ok",
    result: {
      query,
      match_count: matches.length,
      vms_scanned: out.items.length,
      complete: out.complete,
      ...(out.complete ? {} : { hint: `Not every VM page was scanned; raise ${label(ctx, "maxPages")}.` }),
      ...(matches.length === 0 ? { hint: `No VM matched. Check the spelling, or call ${label(ctx, "overview")} to see all VMs.` } : {}),
      matches,
    },
  };
}

// ------------------------------------------------------------------ find zone

export interface ZoneMatch {
  match: "uuid" | "domain" | "parent_zone" | "partial";
  zone: Dict;
}

export async function findZones(
  ctx: CuratedContext,
  query: string,
): Promise<{ ok: boolean; matches: ZoneMatch[]; scanned: number; error?: string; status?: number; blocked?: boolean; dryRun?: DryRunRequest }> {
  const res = await callOp(ctx, "cdn_get_service_list", {});
  if (res.dryRun) return { ok: true, matches: [], scanned: 0, dryRun: res.dryRun };
  if (!res.ok) return { ok: false, matches: [], scanned: 0, error: res.error ?? "Listing CDN zones failed", status: res.status, ...(res.blocked ? { blocked: true } : {}) };
  const zones = extractList(res.data)?.items ?? [];
  const raw = query.trim().toLowerCase();
  const domain = normalizeDomain(query);
  const matches: ZoneMatch[] = [];
  for (const z of zones) {
    if (!isObj(z)) continue;
    const target = normalizeDomain(String(z.target_domain ?? z.domain ?? ""));
    let match: ZoneMatch["match"] | undefined;
    if (String(z.uuid ?? "").toLowerCase() === raw || String(z.id ?? "").toLowerCase() === raw) match = "uuid";
    else if (target && target === domain) match = "domain";
    else if (target && domain.endsWith(`.${target}`)) match = "parent_zone";
    else if (target && domain.length >= 3 && target.includes(domain)) match = "partial";
    if (match) matches.push({ match, zone: zoneSummary(z) });
  }
  const order = { uuid: 0, domain: 1, parent_zone: 2, partial: 3 };
  matches.sort((a, b) => order[a.match] - order[b.match] || String(b.zone.domain ?? "").length - String(a.zone.domain ?? "").length);
  return { ok: true, matches, scanned: zones.length };
}

/** The CDN zone for a domain, subdomain, URL or uuid. */
export async function findZone(ctx: CuratedContext, input: { query: string }): Promise<CuratedOutcome> {
  const query = input.query.trim();
  if (!query) return { status: "error", message: 'Argument "query" is required.' };
  const out = await findZones(ctx, query);
  if (out.dryRun) return { status: "dry_run", planned: [out.dryRun], note: "The zone list would be fetched and filtered locally." };
  if (!out.ok) return { status: "error", message: out.error ?? "Listing CDN zones failed", ...(out.status ? { httpStatus: out.status } : {}), ...(out.blocked ? { blocked: true } : {}) };
  const best = out.matches[0];
  return {
    status: "ok",
    result: {
      query,
      match_count: out.matches.length,
      zones_scanned: out.scanned,
      ...(best && best.match !== "partial" ? { zone_uuid: best.zone.uuid } : {}),
      ...(out.matches.length === 0
        ? { hint: "No CDN zone matched. The domain may not be added to Parspack CDN yet (see cdn_order), or the token may lack CDN access." }
        : {}),
      matches: out.matches,
    },
  };
}

// --------------------------------------------------------------- upsert DNS

export const DNS_TYPES = ["A", "CNAME", "NS", "MX", "TXT", "SRV", "CAA"];
export const DNS_TTLS = [1, 2, 5, 10, 30, 60, 120, 180, 300, 600, 900, 1800, 2700, 3600, 7200, 10800, 18000, 36000, 43200, 86400, 259200, 604800, 864000, 1296000, 2592000];
export const DNS_PROXY = ["direct", "cdn-no-caching", "cdn-static-caching", "cdn-smart-caching", "cdn-always-caching"];
const RECORD_FIELDS = ["content", "port", "weight", "priority", "flags", "tag"] as const;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function cleanRecord(r: unknown): Dict {
  const out: Dict = {};
  if (!isObj(r)) return out;
  for (const f of RECORD_FIELDS) if (r[f] !== undefined && r[f] !== null && r[f] !== "") out[f] = r[f];
  return out;
}
export const normHost = (h: unknown): string => {
  const s = String(h ?? "").trim().toLowerCase().replace(/\.$/, "");
  return s === "" ? "@" : s;
};
const sameContent = (a: Dict, b: Dict): boolean => String(a.content).replace(/\.$/, "") === String(b.content).replace(/\.$/, "");

export interface UpsertDnsInput {
  zone: string;
  host: string;
  type: string;
  records?: unknown[];
  content?: string;
  ttl?: number;
  proxy?: string;
  mode?: "replace" | "append";
}

/** Resolve a zone uuid from a uuid or a domain (exact, or the parent zone of a subdomain). */
export async function resolveZoneUuid(ctx: CuratedContext, zone: string): Promise<{ uuid: string; domain?: string } | CuratedOutcome> {
  if (UUID.test(zone)) return { uuid: zone };
  const found = await findZones(ctx, zone);
  if (found.dryRun) return { status: "dry_run", planned: [found.dryRun], note: "The zone would be resolved first." };
  if (!found.ok) return { status: "error", message: found.error ?? "Resolving the zone failed", ...(found.status ? { httpStatus: found.status } : {}), ...(found.blocked ? { blocked: true } : {}) };
  const exact = found.matches.filter((m) => m.match === "uuid" || m.match === "domain" || m.match === "parent_zone");
  if (exact.length === 0) return { status: "error", message: `No CDN zone found for "${zone}". Call ${label(ctx, "findZone")} to see candidates.` };
  return { uuid: String(exact[0]!.zone.uuid), domain: exact[0]!.zone.domain };
}

/** One write of a DNS upsert plan. */
export interface DnsPlanStep {
  operation: string;
  args: Record<string, unknown>;
  /** Result `action` when this step fails (default: the plan's action). Execution stops at the first failure. */
  abortAs?: string;
}

/** What a DNS upsert will do, computed from the zone's current records before anything is written. */
export interface DnsPlan {
  zoneUuid: string;
  host: string;
  type: string;
  ttl: number;
  proxy: string;
  current: Dict[];
  desired: Dict[];
  /** created / appended / updated / replaced / unchanged. */
  action: string;
  steps: DnsPlanStep[];
}

/**
 * Create or update the DNS records for one host + type in a CDN zone: create
 * when none exist, update otherwise; mode=replace makes the set exactly
 * `records` (deleting extras needs destructive operations), mode=append
 * only adds missing contents.
 */
export async function upsertDnsRecord(ctx: CuratedContext, args: UpsertDnsInput): Promise<CuratedOutcome> {
  const planned = await planDnsUpsert(ctx, args);
  return "plan" in planned ? executeDnsPlan(ctx, planned.plan) : planned;
}

/**
 * Resolve the zone, read its records and compute the writes of an upsert,
 * without writing anything. Returns an outcome instead of a plan for
 * invalid input, errors, dry-run and refusals.
 */
export async function planDnsUpsert(ctx: CuratedContext, args: UpsertDnsInput): Promise<{ plan: DnsPlan } | CuratedOutcome> {
  const zoneInput = args.zone?.trim();
  const host = args.host?.trim();
  const type = args.type?.trim().toUpperCase();
  if (!zoneInput || !host || !type) return { status: "error", message: 'Arguments "zone", "host" and "type" are required.' };
  if (!DNS_TYPES.includes(type)) return { status: "error", message: `type must be one of ${DNS_TYPES.join(", ")}.` };
  const mode = args.mode === "append" ? "append" : "replace";
  const desired = (Array.isArray(args.records) ? args.records.map(cleanRecord) : args.content ? [{ content: args.content }] : []).filter(
    (r: Dict) => r.content !== undefined,
  );
  if (desired.length === 0) return { status: "error", message: 'Pass "records" (array of {content, …}) or "content".' };
  const ttl = args.ttl;
  const proxy = args.proxy;
  if (ttl !== undefined && !DNS_TTLS.includes(ttl)) return { status: "error", message: `ttl must be one of ${DNS_TTLS.join(", ")}.` };
  if (proxy !== undefined && !DNS_PROXY.includes(proxy)) return { status: "error", message: `proxy must be one of ${DNS_PROXY.join(", ")}.` };

  // 1. Zone uuid.
  const zone = await resolveZoneUuid(ctx, zoneInput);
  if ("status" in zone) {
    if (zone.status === "dry_run") return { ...zone, note: "The zone would be resolved first; the record changes depend on the current records." };
    return zone;
  }
  const zoneUuid = zone.uuid;

  // 2. Current records.
  const listed = await callOp(ctx, "cdn_index_dns_record", { zone_uuid: zoneUuid });
  if (listed.dryRun) {
    return { status: "dry_run", planned: [listed.dryRun], note: "The current records would be listed first; the create/update requests depend on them." };
  }
  if (!listed.ok) return { status: "error", message: listed.error ?? "Listing DNS records failed", httpStatus: listed.status, ...(listed.blocked ? { blocked: true } : {}) };
  const entries = extractList(listed.data)?.items ?? [];
  const existing = entries.find((e) => isObj(e) && normHost(e.host) === normHost(host) && String(e.type).toUpperCase() === type) as Dict | undefined;
  const current: Dict[] = existing && Array.isArray(existing.records) ? existing.records.map(cleanRecord) : [];
  const effectiveTtl = ttl ?? num(existing?.ttl) ?? 3600;
  const effectiveProxy = proxy ?? str(existing?.proxy) ?? "direct";

  const base = { zone_uuid: zoneUuid, host, type, ttl: effectiveTtl, proxy: effectiveProxy };
  const plan = (action: string, steps: DnsPlanStep[]): { plan: DnsPlan } => ({
    plan: { zoneUuid, host, type, ttl: effectiveTtl, proxy: effectiveProxy, current, desired, action, steps },
  });
  const stores = (records: Dict[]): DnsPlanStep[] => records.map((record) => ({ operation: "cdn_store_dns_record", args: { ...base, record } }));

  // 3a. Nothing yet: create.
  if (!existing || current.length === 0) return plan("created", stores(desired));
  const settingsChanged = (ttl !== undefined && ttl !== num(existing.ttl)) || (proxy !== undefined && proxy !== existing.proxy);

  // 3b. Append missing contents.
  if (mode === "append") {
    const missing = desired.filter((d) => !current.some((c) => sameContent(c, d)));
    if (missing.length === 0 && !settingsChanged) return plan("unchanged", []);
    const update: DnsPlanStep[] = settingsChanged ? [{ operation: "cdn_update_dns_record", args: { ...base, records: current }, abortAs: "failed" }] : [];
    return plan(missing.length > 0 ? "appended" : "updated", [...update, ...stores(missing)]);
  }

  // 3c. Replace: make the set exactly `desired`.
  const identical =
    current.length === desired.length && desired.every((d) => current.some((c) => sameContent(c, d) && JSON.stringify({ ...c, content: "" }) === JSON.stringify({ ...d, content: "" })));
  if (identical && !settingsChanged) return plan("unchanged", []);

  if (desired.length < current.length) {
    // The update endpoint keeps the record count; extra records must be deleted first.
    const extras = current.filter((c) => !desired.some((d) => sameContent(c, d))).slice(0, current.length - desired.length);
    const deleteOp = ctx.byName.get("cdn_delete_dns_record");
    const reason = deleteOp ? gateReason(deleteOp, ctx.config) : "operation missing";
    if (reason) {
      return {
        status: "error",
        blocked: true,
        message:
          `Replacing ${current.length} ${type} record(s) for "${host}" with ${desired.length} requires deleting ${current.length - desired.length} record(s) ` +
          `(${extras.map((e) => e.content).join(", ")}), and cdn_delete_dns_record is not available: ${reason}. ` +
          `Use mode=append, pass as many records as exist now, or enable destructive operations.`,
      };
    }
    return plan("replaced", [
      ...extras.map((extra) => ({ operation: "cdn_delete_dns_record", args: { zone_uuid: zoneUuid, host, type, record: { content: extra.content } }, abortAs: "failed" })),
      { operation: "cdn_update_dns_record", args: { ...base, records: desired } },
    ]);
  }
  const head = desired.slice(0, current.length);
  const tail = desired.slice(current.length);
  return plan("updated", [{ operation: "cdn_update_dns_record", args: { ...base, records: head }, abortAs: "failed" }, ...stores(tail)]);
}

/** Hash of what a plan will write (zone and steps); a confirmation runs a plan only if this is unchanged. */
export function dnsPlanHash(dns: DnsPlan): string {
  return sha256(canonicalJson({ zone: dns.zoneUuid, steps: dns.steps.map((s) => ({ operation: s.operation, args: s.args })) }));
}

/** Run the writes of a plan in order, stopping at the first failure. */
export async function executeDnsPlan(ctx: CuratedContext, dns: DnsPlan): Promise<CuratedOutcome> {
  const steps: Dict[] = [];
  const planned: DryRunRequest[] = [];
  let action = dns.action;
  for (const step of dns.steps) {
    const res = await callOp(ctx, step.operation, step.args);
    if (res.dryRun) planned.push(res.dryRun);
    steps.push({ operation: step.operation, ok: res.ok, ...(res.dryRun ? { dry_run: true } : {}), ...(res.ok ? {} : { error: briefError(res.error) }) });
    if (!res.ok) {
      action = step.abortAs ?? dns.action;
      break;
    }
  }
  const failed = steps.some((s) => !s.ok);
  const result = {
    action,
    zone_uuid: dns.zoneUuid,
    host: dns.host,
    type: dns.type,
    ttl: dns.ttl,
    proxy: dns.proxy,
    records: action === "unchanged" ? dns.current : dns.desired,
    ...(dns.current.length > 0 && action !== "unchanged" ? { previous_records: dns.current } : {}),
    steps,
    ...(planned.length > 0 ? { dry_run: true, note: "PARSPACK_DRY_RUN is on: the write requests below were NOT sent.", planned_requests: planned } : {}),
  };
  return { status: "ok", result, ...(failed ? { failed: true } : {}) };
}
