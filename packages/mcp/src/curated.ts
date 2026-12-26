/**
 * Curated high-level tools (prefix `parspack_`). The logic lives in
 * @parspack/core (shared with parspack-cli); this module only defines the MCP
 * tool schemas and turns core outcomes into tool results. Every API call
 * runs through the same gating as the generated tools.
 */
import {
  accountOverview,
  errorResult,
  findVms,
  findZone,
  gateReason,
  jsonResult,
  listAllPages,
  num,
  PRODUCTS,
  str,
  upsertDnsRecord,
  waitForAction,
  DNS_PROXY,
  DNS_TTLS,
  DNS_TYPES,
  type Config,
  type CuratedContext,
  type CuratedOutcome,
  type Dict,
  type DryRunRequest,
  type OperationDef,
  type ToolResult,
} from "@parspack/core";
import type { ToolDefinition } from "./tools.js";

export { extractList, pageInfo, type CuratedContext, type CuratedDeps } from "@parspack/core";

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

export const OVERVIEW_TOOL = "parspack_account_overview";
export const LIST_ALL_TOOL = "parspack_list_all";
export const WAIT_TOOL = "parspack_wait_for_action";
export const FIND_VM_TOOL = "parspack_find_vm";
export const FIND_ZONE_TOOL = "parspack_find_zone";
export const UPSERT_DNS_TOOL = "parspack_upsert_dns_record";

const isObj = (v: unknown): v is Dict => Boolean(v) && typeof v === "object" && !Array.isArray(v);

function dryRunResult(tool: string, planned: DryRunRequest[], note: string): ToolResult {
  return jsonResult({
    dry_run: true,
    tool,
    note: `PARSPACK_DRY_RUN is on: nothing was sent. ${note}`,
    planned_requests: planned,
  });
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

/** Core outcome -> MCP tool result. */
function toResult(tool: string, outcome: CuratedOutcome, ok: (result: Dict) => ToolResult = (r) => jsonResult(r), failedIsError = true): ToolResult {
  if (outcome.status === "error") return errorResult(outcome.message);
  if (outcome.status === "dry_run") return dryRunResult(tool, outcome.planned, outcome.note);
  const result = ok(outcome.result);
  return outcome.failed && failedIsError ? { ...result, isError: true } : result;
}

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
      const outcome = await accountOverview(ctx, {
        ...(Array.isArray(args.products) ? { products: args.products.map(String) } : {}),
        maxItems: num(args.max_items) ?? 50,
      });
      return toResult(OVERVIEW_TOOL, outcome, (r) => fitItemsDeep(r, ctx.config.maxResponseChars));
    },
  };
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
      const opArgs = args.arguments ?? {};
      if (ctx.byName.has(name) && !isObj(opArgs)) {
        const op = ctx.byName.get(name)!;
        if (op.method === "GET" && op.readOnly && gateReason(op, ctx.config) === null) return errorResult('"arguments" must be an object.');
      }
      const perPage = num(args.per_page);
      const outcome = await listAllPages(ctx, {
        operation: name,
        arguments: isObj(opArgs) ? opArgs : {},
        maxPages: num(args.max_pages) ?? 10,
        ...(perPage !== undefined ? { perPage } : {}),
      });
      return toResult(LIST_ALL_TOOL, outcome, (r) => fitItems(r, "items", ctx.config.maxResponseChars));
    },
  };
}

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
      const vmId = str(args.vm_id);
      const reservedIp = str(args.reserved_ip);
      const timeout = num(args.timeout_seconds);
      const interval = num(args.poll_interval_seconds);
      const outcome = await waitForAction(ctx, {
        actionId,
        ...(vmId !== undefined ? { vmId } : {}),
        ...(reservedIp !== undefined ? { reservedIp } : {}),
        ...(timeout !== undefined ? { timeoutSeconds: timeout } : {}),
        ...(interval !== undefined ? { pollIntervalSeconds: interval } : {}),
      });
      // errored / timeout are reported in the result, not as a tool error.
      return toResult(WAIT_TOOL, outcome, undefined, false);
    },
  };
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
      const maxPages = num(args.max_pages);
      const outcome = await findVms(ctx, { query, ...(maxPages !== undefined ? { maxPages } : {}) });
      return toResult(FIND_VM_TOOL, outcome, (r) => jsonResult(r, ctx.config.maxResponseChars));
    },
  };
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
      return toResult(FIND_ZONE_TOOL, await findZone(ctx, { query }));
    },
  };
}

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
      const ttl = num(args.ttl);
      const proxy = str(args.proxy);
      const content = str(args.content);
      const outcome = await upsertDnsRecord(ctx, {
        zone: str(args.zone) ?? "",
        host: str(args.host) ?? "",
        type: str(args.type) ?? "",
        ...(Array.isArray(args.records) ? { records: args.records } : {}),
        ...(content ? { content } : {}),
        ...(ttl !== undefined ? { ttl } : {}),
        ...(proxy !== undefined ? { proxy } : {}),
        mode: str(args.mode) === "append" ? "append" : "replace",
      });
      return toResult(UPSERT_DNS_TOOL, outcome);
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
