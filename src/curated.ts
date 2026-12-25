/**
 * Curated high-level tools (prefix `parspack_`), built on the generated
 * operations. They run every API call through the same gating as the
 * generated tools (products, read-only, destructive, billing, argument gates)
 * and the same HTTP layer (auth, retries, dry-run, redaction).
 */
import type { Config } from "./config.js";
import { argGateReason, gateReason } from "./gating.js";
import {
  callApi,
  defaultSleep,
  errorResult,
  jsonResult,
  type ApiCallResult,
  type DryRunRequest,
  type FetchLike,
  type SleepLike,
  type ToolResult,
} from "./http.js";
import type { ToolDefinition } from "./tools.js";
import { PRODUCT_NAMES, PRODUCTS, type OperationDef, type Product } from "./types.js";

type Dict = Record<string, any>;

export interface CuratedDeps {
  fetch?: FetchLike;
  sleep?: SleepLike;
  /** Clock in milliseconds (injectable for tests). */
  now?: () => number;
}

export interface CuratedContext {
  config: Config;
  byName: ReadonlyMap<string, OperationDef>;
  deps: CuratedDeps;
}

export interface CuratedTool {
  definition: ToolDefinition;
  /** Operations that must be enabled for the tool to be registered. */
  requires: (config: Config) => string[];
  /** Extra registration condition. */
  available?: (config: Config) => boolean;
  /** When the tool can currently do something destructive (sets destructiveHint). */
  destructiveWhen?: (config: Config) => boolean;
  run(ctx: CuratedContext, args: Record<string, unknown>): Promise<ToolResult>;
}

export interface OpOutcome extends ApiCallResult {
  operation: string;
  /** The call was refused by the safety settings; nothing was sent. */
  blocked?: boolean;
}

export const OVERVIEW_TOOL = "parspack_account_overview";
export const LIST_ALL_TOOL = "parspack_list_all";
export const WAIT_TOOL = "parspack_wait_for_action";
export const FIND_VM_TOOL = "parspack_find_vm";
export const FIND_ZONE_TOOL = "parspack_find_zone";
export const UPSERT_DNS_TOOL = "parspack_upsert_dns_record";

// ------------------------------------------------------------------- helpers

const isObj = (v: unknown): v is Dict => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : typeof v === "number" ? String(v) : undefined);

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

/** Keep a JSON result under the response cap by dropping items from the end. */
function fitItems(result: Dict, key: string, max: number): ToolResult {
  let text = JSON.stringify(result, null, 2);
  const all = result[key] as unknown[];
  if (text.length <= max || !Array.isArray(all)) return jsonResult(result, max);
  let shown = all.length;
  while (text.length > max && shown > 1) {
    shown = Math.max(1, Math.floor(shown * 0.7));
    result[key] = all.slice(0, shown);
    result.items_truncated = {
      shown,
      fetched: all.length,
      hint: "Output exceeded PARSPACK_MAX_RESPONSE_CHARS. Narrow the request with filters, lower max_pages, or raise the limit.",
    };
    text = JSON.stringify(result, null, 2);
  }
  return jsonResult(result, max);
}

function dryRunResult(tool: string, planned: DryRunRequest[], note: string): ToolResult {
  return jsonResult({
    dry_run: true,
    tool,
    note: `PARSPACK_DRY_RUN is on: nothing was sent. ${note}`,
    planned_requests: planned,
  });
}

/** Short form of an error message: first lines only (status, hint). */
const briefError = (message: string | undefined): string => (message ?? "failed").split("\n").slice(0, 3).join(" ").slice(0, 600);

interface ListAllOutcome {
  ok: boolean;
  items: unknown[];
  pages: number;
  complete: boolean;
  total?: number;
  listKey?: string;
  nextPage?: number;
  error?: string;
  status?: number;
  dryRun?: DryRunRequest;
  note?: string;
  raw?: unknown;
}

/** Fetch pages of a read-only list operation until the last page or max_pages. */
async function listAll(ctx: CuratedContext, op: OperationDef, args: Record<string, unknown>, maxPages: number): Promise<ListAllOutcome> {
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
      if (pages === 0) return { ok: false, items, pages, complete: false, ...(res.error ? { error: res.error } : {}), status: res.status };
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

function vmSummary(vm: unknown): Dict {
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

function vmIps(vm: unknown): string[] {
  if (!isObj(vm)) return [];
  return [...(vm.networks?.v4 ?? []), ...(vm.networks?.v6 ?? [])]
    .map((n: Dict) => String(n?.ip_address ?? "").toLowerCase())
    .filter(Boolean);
}

function zoneSummary(z: unknown): Dict {
  if (!isObj(z)) return { value: z };
  return { uuid: z.uuid, id: z.id, domain: z.target_domain ?? z.domain, status: z.status, plan: z.plan, expire_at: z.expire_at };
}

interface ProductProbe {
  operation: string;
  args: Record<string, unknown>;
  noun: [string, string];
  summarize(item: unknown): Dict;
  /** Count shown in the one-line summary, when it differs from the list length. */
  count?(items: unknown[], total: number | undefined): number;
}

const PROBES: Record<Product, ProductProbe> = {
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
    summarize: (h) =>
      isObj(h)
        ? { id: h.id, domain: h.domain, status: h.status, type: h.type, plan: h.plan, location: h.location, next_due: h.nextduedate, billing_cycle: h.billing_cycle }
        : { value: h },
  },
  paas: {
    operation: "paas_list_applications",
    args: {},
    noun: ["application", "applications"],
    summarize: (a) =>
      isObj(a)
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
        : { value: a },
    // One row per deployment; the main row of an application has name === applicationName.
    count: (items) => {
      const main = items.filter((a) => isObj(a) && a.metadata?.name !== undefined && a.metadata?.name === a.metadata?.applicationName);
      return main.length > 0 ? main.length : items.length;
    },
  },
};

// --------------------------------------------------------------- the tools

const READ_ONLY_ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function overviewTool(): CuratedTool {
  return {
    definition: {
      name: OVERVIEW_TOOL,
      title: "Parspack account overview",
      description:
        "One-call summary of the whole Parspack account: Cloud Server VMs (count, status, IPs), CDN zones, SSL orders, domains (with expiry), " +
        "hosting services and PaaS applications. Products are queried in parallel; a product that fails (not enabled on the account, missing " +
        "token permission / 403, network error) is reported with a hint instead of failing the whole call. Read-only. Start here to get ids for other tools.",
      inputSchema: {
        type: "object",
        properties: {
          products: {
            type: "array",
            items: { type: "string", enum: [...PRODUCTS] },
            description: "Only these products (default: every product enabled on this server).",
          },
          max_items: {
            type: "integer",
            minimum: 0,
            maximum: 500,
            description: "Max items listed per product (default 50; counts are always complete when the API reports them). 0 = counts only.",
          },
        },
      },
      annotations: { title: "Parspack account overview", ...READ_ONLY_ANNOTATIONS },
    },
    requires: () => [],
    available: (config) => config.products.length > 0,
    async run(ctx, args) {
      const wanted = Array.isArray(args.products) ? args.products.map(String) : [...PRODUCTS];
      const maxItems = num(args.max_items) ?? 50;
      const results: Partial<Record<Product, Dict>> = {};
      const summary: string[] = [];
      const planned: DryRunRequest[] = [];

      await Promise.all(
        PRODUCTS.filter((p) => wanted.includes(p)).map(async (product) => {
          const probe = PROBES[product];
          if (!ctx.config.products.includes(product)) {
            results[product] = { status: "skipped", reason: "product not enabled on this server (PARSPACK_PRODUCTS)" };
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
            ...(info.hasMore ? { more_pages: `the API reports more than ${items.length}; use ${LIST_ALL_TOOL} with ${probe.operation}` } : {}),
          };
        }),
      );

      for (const product of PRODUCTS) {
        const r = results[product];
        if (!r) continue;
        const [one, many] = PROBES[product].noun;
        const label = PRODUCT_NAMES[product];
        if (r.status === "ok") summary.push(`${label}: ${r.count} ${r.count === 1 ? one : many}`);
        else if (r.status === "error") summary.push(`${label}: error${r.http_status ? ` (HTTP ${r.http_status})` : ""}`);
        else if (r.status === "skipped") summary.push(`${label}: skipped`);
      }
      const attempted = Object.values(results).filter((r) => r?.status !== "skipped");
      if (planned.length > 0 && attempted.every((r) => r?.status === "dry_run")) {
        return dryRunResult(OVERVIEW_TOOL, planned, "These list requests would be sent, one per product.");
      }
      const errors = Object.values(results).filter((r) => r?.status === "error").length;
      return fitItemsDeep(
        {
          summary: summary.join(" · "),
          ...(errors > 0 ? { errors, hint: "Products with errors are listed with the HTTP status and a hint; the others are complete." } : {}),
          products: results,
        },
        ctx.config.maxResponseChars,
      );
    },
  };
}

/** Overview output can be big (many VMs): shrink each product's item list until it fits. */
function fitItemsDeep(result: Dict, max: number): ToolResult {
  let text = JSON.stringify(result, null, 2);
  let cap = 50;
  while (text.length > max && cap > 0) {
    cap = Math.floor(cap / 2);
    for (const r of Object.values<Dict>(result.products)) {
      if (Array.isArray(r?.items) && r.items.length > cap) {
        r.items_truncated = `${cap} of ${r.items.length} shown (response size cap)`;
        r.items = r.items.slice(0, cap);
      }
    }
    text = JSON.stringify(result, null, 2);
  }
  return jsonResult(result, max);
}

function listAllTool(): CuratedTool {
  return {
    definition: {
      name: LIST_ALL_TOOL,
      title: "Fetch every page of a Parspack list",
      description:
        "Auto-paginate any read-only (GET) list operation: calls it page by page and merges the items into one array. Pass the operation id " +
        "(the generated tool name, e.g. server_list_all_vms, cdn_index_firewall_rules, domain_list_domains) and its arguments. Stops at the last " +
        "page (from the API's paging metadata), an empty page, or max_pages. Operations without paging are called once.",
      inputSchema: {
        type: "object",
        properties: {
          operation: { type: "string", description: "Operation id of a GET list operation, e.g. server_list_all_vms." },
          arguments: { type: "object", additionalProperties: true, description: "Arguments of that operation (path ids, filters). The page argument is managed for you." },
          max_pages: { type: "integer", minimum: 1, maximum: 100, default: 10, description: "Stop after this many pages (default 10)." },
          per_page: { type: "integer", minimum: 1, maximum: 500, description: "Page size, when the operation supports one (fewer requests with larger pages)." },
        },
        required: ["operation"],
      },
      annotations: { title: "Fetch every page of a Parspack list", ...READ_ONLY_ANNOTATIONS },
    },
    requires: () => [],
    async run(ctx, args) {
      const name = str(args.operation)?.trim();
      if (!name) return errorResult('Argument "operation" is required.');
      const op = ctx.byName.get(name);
      if (!op) return errorResult(`Unknown operation "${name}". Use parspack_search_operations or the tool list to find list operations.`);
      if (op.method !== "GET" || !op.readOnly) {
        return errorResult(`${LIST_ALL_TOOL} only runs side-effect-free GET operations; ${name} is ${op.method}${op.method === "GET" ? " with side effects" : ""}.`);
      }
      const reason = gateReason(op, ctx.config);
      if (reason) return errorResult(`${name} is not available: ${reason}.`);
      const opArgs = args.arguments ?? {};
      if (!isObj(opArgs)) return errorResult('"arguments" must be an object.');
      const maxPages = Math.min(100, Math.max(1, num(args.max_pages) ?? 10));
      const callArgs: Record<string, unknown> = { ...opArgs };
      const perPage = num(args.per_page);
      if (perPage !== undefined) {
        if (!op.pagination?.perPage) return errorResult(`${name} has no page-size argument; omit per_page.`);
        callArgs[op.pagination.perPage] = perPage;
      }

      const out = await listAll(ctx, op, callArgs, maxPages);
      if (out.dryRun) return dryRunResult(LIST_ALL_TOOL, [out.dryRun], "This is the first page request; later pages repeat it with the next page number.");
      if (!out.ok) return errorResult(out.error ?? `${name} failed`);
      const result: Dict = {
        operation: name,
        paginated: Boolean(op.pagination),
        pages_fetched: out.pages,
        item_count: out.items.length,
        ...(out.total !== undefined ? { total_reported: out.total } : {}),
        complete: out.complete,
        ...(out.listKey !== undefined ? { list_key: out.listKey } : {}),
        ...(out.nextPage !== undefined && !out.complete
          ? { next_page: out.nextPage, hint: `Stopped after ${out.pages} page(s). Call again with arguments.${op.pagination?.page ?? "page"}=${out.nextPage} or a higher max_pages for the rest.` }
          : {}),
        ...(out.error ? { error: briefError(out.error) } : {}),
        ...(out.note ? { note: out.note } : {}),
        ...(out.raw !== undefined ? { raw: out.raw } : {}),
        items: out.items,
      };
      return fitItems(result, "items", ctx.config.maxResponseChars);
    },
  };
}

const DONE = new Set(["completed", "complete", "success", "succeeded", "successful", "done", "finished"]);
const FAILED = new Set(["errored", "error", "failed", "failure", "canceled", "cancelled", "aborted", "timeout"]);

function waitTool(): CuratedTool {
  return {
    definition: {
      name: WAIT_TOOL,
      title: "Wait for a Cloud Server action",
      description:
        "Poll a Cloud Server action until it completes or errors, or until the timeout. Use after server_initiate_a_vm_action, " +
        "server_create_a_new_vm or server_initiate_a_reserved_ip_action, which return an action id. Pass vm_id for a VM action, reserved_ip for a " +
        "reserved-IP action, or neither for the account-wide actions endpoint. Returns outcome completed / errored / timeout with the last action object.",
      inputSchema: {
        type: "object",
        properties: {
          action_id: { type: ["integer", "string"], description: "Action id (action.id in the response of the call that started it)." },
          vm_id: { type: "string", description: "VM id, to poll server_retrieve_a_vm_action." },
          reserved_ip: { type: "string", description: "Reserved IP address, to poll server_retrieve_a_reserved_ip_action." },
          timeout_seconds: { type: "integer", minimum: 1, maximum: 3600, default: 300, description: "Give up after this many seconds (default 300)." },
          poll_interval_seconds: { type: "integer", minimum: 1, maximum: 120, default: 5, description: "Seconds between polls (default 5)." },
        },
        required: ["action_id"],
      },
      annotations: { title: "Wait for a Cloud Server action", ...READ_ONLY_ANNOTATIONS },
    },
    requires: () => ["server_retrieve_an_action"],
    async run(ctx, args) {
      const actionId = str(args.action_id)?.trim();
      if (!actionId) return errorResult('Argument "action_id" is required.');
      const vmId = str(args.vm_id)?.trim();
      const reservedIp = str(args.reserved_ip)?.trim();
      if (vmId && reservedIp) return errorResult("Pass vm_id or reserved_ip, not both.");
      const [operation, opArgs] = reservedIp
        ? ["server_retrieve_a_reserved_ip_action", { reservedIp, actionId }]
        : vmId
          ? ["server_retrieve_a_vm_action", { id: vmId, actionId }]
          : ["server_retrieve_an_action", { actionId }];
      const timeoutMs = Math.min(3600, Math.max(1, num(args.timeout_seconds) ?? 300)) * 1000;
      const intervalMs = Math.min(120, Math.max(1, num(args.poll_interval_seconds) ?? 5)) * 1000;
      const now = ctx.deps.now ?? Date.now;
      const sleep = ctx.deps.sleep ?? defaultSleep;
      const started = now();
      let polls = 0;
      const statuses: string[] = [];

      for (;;) {
        const res = await callOp(ctx, operation, opArgs);
        polls++;
        if (res.dryRun) return dryRunResult(WAIT_TOOL, [res.dryRun], "This poll request would be repeated until the action finishes.");
        if (!res.ok) return errorResult(res.error ?? `${operation} failed`);
        const body = res.data;
        const action: Dict = isObj(body) ? (isObj(body.action) ? body.action : isObj(body.data) ? body.data : body) : {};
        const status = String(action.status ?? "").toLowerCase();
        if (statuses[statuses.length - 1] !== status) statuses.push(status || "(none)");
        const waited = Math.round((now() - started) / 1000);
        const base = { action_id: actionId, operation, polls, waited_seconds: waited, status_history: statuses, action };
        if (DONE.has(status)) return jsonResult({ outcome: "completed", status, ...base });
        if (FAILED.has(status)) {
          return jsonResult({ outcome: "errored", status, ...base, hint: "The action failed on the Parspack side; inspect the action and the resource before retrying." });
        }
        if (now() - started + intervalMs > timeoutMs) {
          return jsonResult({
            outcome: "timeout",
            status: status || null,
            ...base,
            hint: `Still ${status || "pending"} after ${waited} s. Call ${WAIT_TOOL} again to keep waiting.`,
          });
        }
        await sleep(intervalMs);
      }
    },
  };
}

function normalizeDomain(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
}

function findVmTool(): CuratedTool {
  return {
    definition: {
      name: FIND_VM_TOOL,
      title: "Find a Cloud Server VM",
      description:
        "Find Cloud Server VMs by name (exact or partial, case-insensitive), id, or IP address (public, private, IPv6, or a reserved IP assigned to " +
        "the VM). Lists every VM (all pages) and returns the matches with id, status, size, region and IPs. Read-only.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "VM name, part of a name, VM id, or IP address." },
          max_pages: { type: "integer", minimum: 1, maximum: 50, default: 20, description: "Max VM list pages to scan (100 VMs per page)." },
        },
        required: ["query"],
      },
      annotations: { title: "Find a Cloud Server VM", ...READ_ONLY_ANNOTATIONS },
    },
    requires: () => ["server_list_all_vms"],
    async run(ctx, args) {
      const query = str(args.query)?.trim();
      if (!query) return errorResult('Argument "query" is required.');
      const q = query.toLowerCase();
      const op = ctx.byName.get("server_list_all_vms")!;
      const out = await listAll(ctx, op, { per_page: 100 }, Math.min(50, Math.max(1, num(args.max_pages) ?? 20)));
      if (out.dryRun) return dryRunResult(FIND_VM_TOOL, [out.dryRun], "The VM list would be fetched and filtered locally.");
      if (!out.ok) return errorResult(out.error ?? "Listing VMs failed");

      const rank = { id: 0, ip: 1, name: 2, reserved_ip: 3, name_partial: 4 } as const;
      const matches: { match: keyof typeof rank; vm: Dict }[] = [];
      for (const vm of out.items) {
        if (!isObj(vm)) continue;
        const name = String(vm.name ?? "").toLowerCase();
        let match: keyof typeof rank | undefined;
        if (String(vm.id ?? "").toLowerCase() === q) match = "id";
        else if (vmIps(vm).includes(q)) match = "ip";
        else if (name === q) match = "name";
        else if (name.includes(q)) match = "name_partial";
        if (match) matches.push({ match, vm: vmSummary(vm) });
      }
      const looksLikeIp = /^[0-9.]+$/.test(q) || q.includes(":");
      if (matches.length === 0 && looksLikeIp && gateReason(ctx.byName.get("server_list_reserved_ips")!, ctx.config) === null) {
        const reserved = await listAll(ctx, ctx.byName.get("server_list_reserved_ips")!, { per_page: 100 }, 10);
        for (const r of reserved.items) {
          if (isObj(r) && String(r.ip ?? "").toLowerCase() === q) {
            matches.push({ match: "reserved_ip", vm: r.vm ? vmSummary(r.vm) : { reserved_ip: r.ip, assigned: false } });
          }
        }
      }
      matches.sort((a, b) => rank[a.match] - rank[b.match]);
      return jsonResult(
        {
          query,
          match_count: matches.length,
          vms_scanned: out.items.length,
          complete: out.complete,
          ...(out.complete ? {} : { hint: "Not every VM page was scanned; raise max_pages." }),
          ...(matches.length === 0 ? { hint: "No VM matched. Check the spelling, or call parspack_account_overview to see all VMs." } : {}),
          matches,
        },
        ctx.config.maxResponseChars,
      );
    },
  };
}

interface ZoneMatch {
  match: "uuid" | "domain" | "parent_zone" | "partial";
  zone: Dict;
}

async function findZones(ctx: CuratedContext, query: string): Promise<{ ok: boolean; matches: ZoneMatch[]; scanned: number; error?: string; dryRun?: DryRunRequest }> {
  const res = await callOp(ctx, "cdn_get_service_list", {});
  if (res.dryRun) return { ok: true, matches: [], scanned: 0, dryRun: res.dryRun };
  if (!res.ok) return { ok: false, matches: [], scanned: 0, error: res.error ?? "Listing CDN zones failed" };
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

function findZoneTool(): CuratedTool {
  return {
    definition: {
      name: FIND_ZONE_TOOL,
      title: "Find a CDN zone",
      description:
        "Find the CDN zone (service) for a domain, subdomain, URL or zone uuid. A subdomain or URL resolves to its parent zone " +
        "(www.example.com -> example.com). Returns the zone uuid needed by every cdn_* tool (zone_uuid), plus status and plan. Read-only.",
      inputSchema: {
        type: "object",
        properties: { query: { type: "string", description: "Domain, subdomain, URL, or zone uuid / id." } },
        required: ["query"],
      },
      annotations: { title: "Find a CDN zone", ...READ_ONLY_ANNOTATIONS },
    },
    requires: () => ["cdn_get_service_list"],
    async run(ctx, args) {
      const query = str(args.query)?.trim();
      if (!query) return errorResult('Argument "query" is required.');
      const out = await findZones(ctx, query);
      if (out.dryRun) return dryRunResult(FIND_ZONE_TOOL, [out.dryRun], "The zone list would be fetched and filtered locally.");
      if (!out.ok) return errorResult(out.error ?? "Listing CDN zones failed");
      const best = out.matches[0];
      return jsonResult({
        query,
        match_count: out.matches.length,
        zones_scanned: out.scanned,
        ...(best && best.match !== "partial" ? { zone_uuid: best.zone.uuid } : {}),
        ...(out.matches.length === 0 ? { hint: "No CDN zone matched. The domain may not be added to Parspack CDN yet (see cdn_order), or the token may lack CDN access." } : {}),
        matches: out.matches,
      });
    },
  };
}

const DNS_TYPES = ["A", "CNAME", "NS", "MX", "TXT", "SRV", "CAA"];
const DNS_TTLS = [1, 2, 5, 10, 30, 60, 120, 180, 300, 600, 900, 1800, 2700, 3600, 7200, 10800, 18000, 36000, 43200, 86400, 259200, 604800, 864000, 1296000, 2592000];
const DNS_PROXY = ["direct", "cdn-no-caching", "cdn-static-caching", "cdn-smart-caching", "cdn-always-caching"];
const RECORD_FIELDS = ["content", "port", "weight", "priority", "flags", "tag"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanRecord(r: unknown): Dict {
  const out: Dict = {};
  if (!isObj(r)) return out;
  for (const f of RECORD_FIELDS) if (r[f] !== undefined && r[f] !== null && r[f] !== "") out[f] = r[f];
  return out;
}
const normHost = (h: unknown): string => {
  const s = String(h ?? "").trim().toLowerCase().replace(/\.$/, "");
  return s === "" ? "@" : s;
};
const sameContent = (a: Dict, b: Dict): boolean => String(a.content).replace(/\.$/, "") === String(b.content).replace(/\.$/, "");

function upsertDnsTool(): CuratedTool {
  return {
    definition: {
      name: UPSERT_DNS_TOOL,
      title: "Create or update a CDN DNS record",
      description:
        "Create or update the DNS records for one host + type in a Parspack CDN zone, in one call. Lists the zone's records, then creates them " +
        "(cdn_store_dns_record) when none exist for that host and type, or updates them (cdn_update_dns_record) when they do. mode=replace (default) makes " +
        "the record set exactly `records` (removing extra records needs PARSPACK_ALLOW_DESTRUCTIVE=true); mode=append only adds missing contents. " +
        "Unchanged records are left alone. zone accepts a zone uuid or a domain.",
      inputSchema: {
        type: "object",
        properties: {
          zone: { type: "string", description: "Zone uuid, or the zone's domain (resolved like parspack_find_zone)." },
          host: { type: "string", description: 'Record host relative to the zone: "@" for the apex, "www", "api", …' },
          type: { type: "string", enum: DNS_TYPES, description: "Record type." },
          records: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              properties: {
                content: { type: "string", description: "Record value: IP for A, target for CNAME, mail server for MX, text for TXT, …" },
                priority: { type: "integer", description: "MX and SRV." },
                weight: { type: "integer", description: "SRV." },
                port: { type: "integer", minimum: 1, maximum: 65535, description: "SRV." },
                flags: { type: "integer", description: "CAA (0)." },
                tag: { type: "string", enum: ["issue", "issuewild", "iodef"], description: "CAA." },
              },
              required: ["content"],
            },
            description: "Desired records for this host + type. Use `content` instead for a single plain value.",
          },
          content: { type: "string", description: "Shorthand for records: [{content}] (one record)." },
          ttl: { type: "integer", enum: DNS_TTLS, description: "TTL in seconds. Default: the existing TTL, or 3600 for new records." },
          proxy: { type: "string", enum: DNS_PROXY, description: 'Proxy / CDN mode. Default: the existing mode, or "direct" for new records.' },
          mode: { type: "string", enum: ["replace", "append"], default: "replace", description: "replace (default) or append." },
        },
        required: ["zone", "host", "type"],
      },
      annotations: { title: "Create or update a CDN DNS record", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    requires: () => ["cdn_get_service_list", "cdn_index_dns_record", "cdn_store_dns_record", "cdn_update_dns_record"],
    // Extra records are removed with cdn_delete_dns_record only when destructive operations are allowed.
    destructiveWhen: (config) => config.allowDestructive && !config.readOnly,
    async run(ctx, args) {
      const zoneInput = str(args.zone)?.trim();
      const host = str(args.host)?.trim();
      const type = str(args.type)?.trim().toUpperCase();
      if (!zoneInput || !host || !type) return errorResult('Arguments "zone", "host" and "type" are required.');
      if (!DNS_TYPES.includes(type)) return errorResult(`type must be one of ${DNS_TYPES.join(", ")}.`);
      const mode = str(args.mode) === "append" ? "append" : "replace";
      const desired = (Array.isArray(args.records) ? args.records.map(cleanRecord) : str(args.content) ? [{ content: str(args.content) }] : []).filter(
        (r: Dict) => r.content !== undefined,
      );
      if (desired.length === 0) return errorResult('Pass "records" (array of {content, …}) or "content".');
      const ttl = num(args.ttl);
      const proxy = str(args.proxy);
      if (ttl !== undefined && !DNS_TTLS.includes(ttl)) return errorResult(`ttl must be one of ${DNS_TTLS.join(", ")}.`);
      if (proxy !== undefined && !DNS_PROXY.includes(proxy)) return errorResult(`proxy must be one of ${DNS_PROXY.join(", ")}.`);

      // 1. Zone uuid.
      let zoneUuid = zoneInput;
      if (!UUID.test(zoneInput)) {
        const found = await findZones(ctx, zoneInput);
        if (found.dryRun) return dryRunResult(UPSERT_DNS_TOOL, [found.dryRun], "The zone would be resolved first; the record changes depend on the current records.");
        if (!found.ok) return errorResult(found.error ?? "Resolving the zone failed");
        const exact = found.matches.filter((m) => m.match === "uuid" || m.match === "domain" || m.match === "parent_zone");
        if (exact.length === 0) return errorResult(`No CDN zone found for "${zoneInput}". Call ${FIND_ZONE_TOOL} to see candidates.`);
        zoneUuid = String(exact[0]!.zone.uuid);
      }

      // 2. Current records.
      const listed = await callOp(ctx, "cdn_index_dns_record", { zone_uuid: zoneUuid });
      if (listed.dryRun) {
        return dryRunResult(UPSERT_DNS_TOOL, [listed.dryRun], "The current records would be listed first; the create/update requests depend on them.");
      }
      if (!listed.ok) return errorResult(listed.error ?? "Listing DNS records failed");
      const entries = extractList(listed.data)?.items ?? [];
      const existing = entries.find((e) => isObj(e) && normHost(e.host) === normHost(host) && String(e.type).toUpperCase() === type) as Dict | undefined;
      const current: Dict[] = existing && Array.isArray(existing.records) ? existing.records.map(cleanRecord) : [];
      const effectiveTtl = ttl ?? num(existing?.ttl) ?? 3600;
      const effectiveProxy = proxy ?? str(existing?.proxy) ?? "direct";

      const steps: Dict[] = [];
      const planned: DryRunRequest[] = [];
      const run = async (operation: string, opArgs: Record<string, unknown>): Promise<OpOutcome> => {
        const res = await callOp(ctx, operation, opArgs);
        if (res.dryRun) planned.push(res.dryRun);
        steps.push({ operation, ok: res.ok, ...(res.dryRun ? { dry_run: true } : {}), ...(res.ok ? {} : { error: briefError(res.error) }) });
        return res;
      };
      const finish = (action: string, extra: Dict = {}): ToolResult => {
        const failed = steps.find((s) => !s.ok);
        const result = {
          action,
          zone_uuid: zoneUuid,
          host,
          type,
          ttl: effectiveTtl,
          proxy: effectiveProxy,
          records: action === "unchanged" ? current : desired,
          ...(current.length > 0 && action !== "unchanged" ? { previous_records: current } : {}),
          steps,
          ...(planned.length > 0 ? { dry_run: true, note: "PARSPACK_DRY_RUN is on: the write requests below were NOT sent.", planned_requests: planned } : {}),
          ...extra,
        };
        return failed ? { ...jsonResult(result), isError: true } : jsonResult(result);
      };
      const base = { zone_uuid: zoneUuid, host, type, ttl: effectiveTtl, proxy: effectiveProxy };
      const store = async (records: Dict[]): Promise<boolean> => {
        for (const record of records) if (!(await run("cdn_store_dns_record", { ...base, record })).ok) return false;
        return true;
      };

      // 3a. Nothing yet: create.
      if (!existing || current.length === 0) {
        await store(desired);
        return finish("created");
      }
      const settingsChanged = (ttl !== undefined && ttl !== num(existing.ttl)) || (proxy !== undefined && proxy !== existing.proxy);

      // 3b. Append missing contents.
      if (mode === "append") {
        const missing = desired.filter((d) => !current.some((c) => sameContent(c, d)));
        if (missing.length === 0 && !settingsChanged) return finish("unchanged");
        if (settingsChanged) {
          if (!(await run("cdn_update_dns_record", { ...base, records: current })).ok) return finish("failed");
        }
        await store(missing);
        return finish(missing.length > 0 ? "appended" : "updated");
      }

      // 3c. Replace: make the set exactly `desired`.
      const identical =
        current.length === desired.length && desired.every((d) => current.some((c) => sameContent(c, d) && JSON.stringify({ ...c, content: "" }) === JSON.stringify({ ...d, content: "" })));
      if (identical && !settingsChanged) return finish("unchanged");

      if (desired.length < current.length) {
        // The update endpoint keeps the record count; extra records must be deleted first.
        const extras = current.filter((c) => !desired.some((d) => sameContent(c, d))).slice(0, current.length - desired.length);
        const deleteOp = ctx.byName.get("cdn_delete_dns_record");
        const reason = deleteOp ? gateReason(deleteOp, ctx.config) : "operation missing";
        if (reason) {
          return errorResult(
            `Replacing ${current.length} ${type} record(s) for "${host}" with ${desired.length} requires deleting ${current.length - desired.length} record(s) ` +
              `(${extras.map((e) => e.content).join(", ")}), and cdn_delete_dns_record is not available: ${reason}. ` +
              `Use mode=append, pass as many records as exist now, or enable destructive operations.`,
          );
        }
        for (const extra of extras) {
          if (!(await run("cdn_delete_dns_record", { zone_uuid: zoneUuid, host, type, record: { content: extra.content } })).ok) return finish("failed");
        }
        await run("cdn_update_dns_record", { ...base, records: desired });
        return finish("replaced");
      }
      const head = desired.slice(0, current.length);
      const tail = desired.slice(current.length);
      if (!(await run("cdn_update_dns_record", { ...base, records: head })).ok) return finish("failed");
      await store(tail);
      return finish("updated");
    },
  };
}

export const CURATED_TOOLS: readonly CuratedTool[] = [overviewTool(), listAllTool(), waitTool(), findVmTool(), findZoneTool(), upsertDnsTool()];

/** Curated tools whose required operations are all enabled under the config. */
export function availableCuratedTools(config: Config, byName: ReadonlyMap<string, OperationDef>): CuratedTool[] {
  return CURATED_TOOLS.filter((tool) => {
    if (tool.available && !tool.available(config)) return false;
    return tool.requires(config).every((name) => {
      const op = byName.get(name);
      return op !== undefined && gateReason(op, config) === null;
    });
  });
}

/** Why a curated tool is not registered, or null. */
export function curatedGateReason(tool: CuratedTool, config: Config, byName: ReadonlyMap<string, OperationDef>): string | null {
  if (tool.available && !tool.available(config)) return "no product is enabled";
  for (const name of tool.requires(config)) {
    const op = byName.get(name);
    const reason = op ? gateReason(op, config) : "operation missing from the catalog";
    if (reason) return `it needs ${name}, which is unavailable: ${reason}`;
  }
  return null;
}
