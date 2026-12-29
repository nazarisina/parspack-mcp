import {
  argGateReason,
  blockedArgValues,
  ConfirmStore,
  credentialsFromEnv,
  effectiveDestructive,
  effectiveInputSchema,
  errorResult,
  executeOperation,
  gateReason,
  isSimulated,
  jsonResult,
  needsConfirmation,
  operationDetails,
  OperationIndex,
  productSummaries,
  PRODUCTS,
  RateLimiter,
  tenantKey as computeTenantKey,
  type Config,
  type CuratedDeps,
  type FetchLike,
  type JsonSchema,
  type OperationDef,
  type ResolvedToolMode,
  type ToolResult,
} from "@parspack/core";
import {
  CANCEL_TOOL,
  cancelAction,
  CONFIRM_TOOL,
  confirmAction,
  confirmToolDefinitions,
  prepareCurated,
  prepareOperation,
  writeLimit,
  type ConfirmEnv,
  type SharedDeps,
} from "./confirmation.js";
import { availableCuratedTools, CURATED_TOOLS, curatedGateReason, type CuratedExtras, type CuratedTool } from "./curated.js";

export interface ToolDefinition {
  name: string;
  title?: string;
  description: string;
  inputSchema: JsonSchema;
  annotations: {
    title?: string;
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint?: boolean;
    openWorldHint: boolean;
  };
  _meta?: Record<string, unknown>;
}

export interface Toolset {
  /** Mode actually in use (`auto` resolved). */
  mode: ResolvedToolMode;
  tools: ToolDefinition[];
  call(name: string, args: Record<string, unknown> | undefined): Promise<ToolResult>;
}

/**
 * Test seams (fetch, sleep, clock) and the process-level dependencies. One
 * toolset per stdio process; one per request over HTTP, all sharing `shared`.
 */
export interface ToolsetOptions extends CuratedDeps {
  /** Confirmation store and rate limiter of the process (created when absent). */
  shared?: SharedDeps;
  /** Owner of confirmation tokens; default: the HMAC of the credentials in config.env. */
  tenantKey?: string;
  /** Rate-limit key; default: the tenant key. */
  bucket?: string;
}

/** Process-level dependencies: one confirmation store and one rate limiter. */
export function createSharedDeps(config: Pick<Config, "confirmSecret">, options: { now?: () => number } = {}): SharedDeps {
  return {
    confirmStore: new ConfirmStore({
      ...(config.confirmSecret ? { secret: Buffer.from(config.confirmSecret, "hex") } : {}),
      ...(options.now ? { now: options.now } : {}),
    }),
    limiter: new RateLimiter(options.now ? { now: options.now } : {}),
  };
}

/** Whether the confirmation tools are registered (every mode except off). */
export const confirmationOn = (config: Config): boolean => (config.confirmMode ?? "off") !== "off";

interface Runtime {
  config: Config;
  options: ToolsetOptions;
  confirm: ConfirmEnv;
}

export const SEARCH_TOOL = "parspack_search_operations";
export const DESCRIBE_TOOL = "parspack_describe_operation";
export const CALL_TOOL = "parspack_call_operation";
export const PRODUCTS_TOOL = "parspack_list_products_and_tags";

/** Operations that may be used under the current config. */
export function enabledOperations(operations: readonly OperationDef[], config: Config): OperationDef[] {
  return operations.filter((op) => gateReason(op, config) === null);
}

/**
 * `auto` mode: full mode when the generated tools that would be registered
 * number at most PARSPACK_AUTO_MAX_TOOLS, compact mode otherwise.
 */
export function resolveToolMode(operations: readonly OperationDef[], config: Config): ResolvedToolMode {
  if (config.toolMode !== "auto") return config.toolMode;
  return enabledOperations(operations, config).length <= config.autoMaxTools ? "full" : "compact";
}

/**
 * One operation call: gates first (a blocked call is refused, never
 * previewed), then the confirmation decision (a risky call returns a preview
 * and sends nothing), then execution.
 */
async function run(op: OperationDef, args: Record<string, unknown>, rt: Runtime): Promise<ToolResult> {
  const { config, options } = rt;
  const reason = gateReason(op, config) ?? argGateReason(op, args, config);
  if (reason) return errorResult(`${op.name} is blocked: ${reason}.`);
  const risk = needsConfirmation(op, args, config);
  if (risk) return prepareOperation(rt.confirm, op, args, risk);
  if (!op.readOnly && !isSimulated(op, config)) {
    const limited = writeLimit(rt.confirm);
    if (limited) return limited;
  }
  return executeOperation(op, args, config, {
    ...(options.fetch ? { fetch: options.fetch } : {}),
    ...(options.sleep ? { sleep: options.sleep } : {}),
  });
}

function curatedDefinition(tool: CuratedTool, config: Config): ToolDefinition {
  const def = tool.definition;
  // With confirmation on, the destructive part of a curated tool only prepares.
  if (confirmationOn(config) || !tool.destructiveWhen?.(config)) return def;
  return { ...def, annotations: { ...def.annotations, destructiveHint: true } };
}

interface CuratedSet {
  tools: CuratedTool[];
  call(name: string, args: Record<string, unknown>): Promise<ToolResult> | undefined;
}

function curatedSet(operations: readonly OperationDef[], rt: Runtime): CuratedSet {
  const { config, options } = rt;
  const byName = new Map(operations.map((op) => [op.name, op]));
  const tools = availableCuratedTools(config, byName);
  const ctx = { config, byName, deps: options };
  const extras: CuratedExtras = {
    needsConfirmation: (op, args) => needsConfirmation(op, args, config),
    prepare: (preview) => prepareCurated(rt.confirm, preview),
  };
  rt.confirm.runCurated = async (name, args, planHash) => {
    const tool = tools.find((t) => t.definition.name === name);
    if (!tool) return errorResult(`${name} is not available under the current settings. Prepare again.`);
    return tool.run(ctx, args, { ...extras, confirmedPlanHash: planHash });
  };
  return {
    tools,
    call(name, args) {
      const tool = tools.find((t) => t.definition.name === name);
      if (tool) return tool.run(ctx, args, extras);
      const known = CURATED_TOOLS.find((t) => t.definition.name === name);
      if (known) return Promise.resolve(errorResult(`${name} is not available: ${curatedGateReason(known, config, byName) ?? "disabled"}.`));
      return undefined;
    },
  };
}

/** parspack_confirm / parspack_cancel, when confirmation is on. */
function confirmCall(name: string, args: Record<string, unknown>, rt: Runtime): Promise<ToolResult> | undefined {
  if (!confirmationOn(rt.config)) return undefined;
  if (rt.config.readOnly && (name === CONFIRM_TOOL || name === CANCEL_TOOL)) {
    return Promise.resolve(errorResult(`${name} is not available in read-only mode.`));
  }
  if (name === CONFIRM_TOOL) return confirmAction(rt.confirm, args);
  if (name === CANCEL_TOOL) return Promise.resolve(cancelAction(rt.confirm, args));
  return undefined;
}

/** Read-only sessions never prepare anything, so they get no confirm tools. */
const confirmTools = (config: Config): ToolDefinition[] =>
  confirmationOn(config) && !config.readOnly ? confirmToolDefinitions() : [];

// ------------------------------------------------------------------- full mode

function toTool(op: OperationDef, config: Config): ToolDefinition {
  return {
    name: op.name,
    title: op.summary,
    description: op.description,
    inputSchema: effectiveInputSchema(op, config),
    annotations: {
      title: op.summary,
      readOnlyHint: op.readOnly,
      // With confirmation on, a risky generated tool can only prepare: parspack_confirm carries the hint.
      destructiveHint: !confirmationOn(config) && effectiveDestructive(op, config),
      openWorldHint: true,
    },
  };
}

function fullToolset(operations: readonly OperationDef[], rt: Runtime): Toolset {
  const { config } = rt;
  const enabled = enabledOperations(operations, config);
  const byName = new Map(enabled.map((op) => [op.name, op]));
  const all = new Map(operations.map((op) => [op.name, op]));
  const curated = curatedSet(operations, rt);
  return {
    mode: "full",
    tools: [...curated.tools.map((t) => curatedDefinition(t, config)), ...confirmTools(config), ...enabled.map((op) => toTool(op, config))],
    async call(name, args) {
      const confirmed = confirmCall(name, args ?? {}, rt);
      if (confirmed) return confirmed;
      const curatedCall = curated.call(name, args ?? {});
      if (curatedCall) return curatedCall;
      const op = byName.get(name);
      if (!op) {
        const known = all.get(name);
        const reason = known ? gateReason(known, config) : null;
        return errorResult(reason ? `${name} is not available: ${reason}.` : `Unknown tool: ${name}`);
      }
      return run(op, args ?? {}, rt);
    },
  };
}

// ---------------------------------------------------------------- compact mode

function paramList(op: OperationDef): string[] {
  return op.params.map((p) => `${p.name}${p.required ? "*" : ""}`);
}

/**
 * Search indexes, cached per catalog and gate signature: tools/list is built
 * per request over HTTP, and rebuilding the index each time would be wasted work.
 */
const INDEX_CACHE = new WeakMap<readonly OperationDef[], Map<string, OperationIndex>>();

export function gateSignature(config: Config): string {
  return [config.readOnly, config.allowDestructive, config.allowBilling, config.products.join(","), config.denyOperations.join(",")].join("|");
}

function cachedIndex(operations: readonly OperationDef[], inScope: OperationDef[], config: Config): OperationIndex {
  let byGate = INDEX_CACHE.get(operations);
  if (!byGate) INDEX_CACHE.set(operations, (byGate = new Map()));
  const key = gateSignature(config);
  let index = byGate.get(key);
  if (!index) byGate.set(key, (index = new OperationIndex(inScope)));
  return index;
}

function compactToolset(operations: readonly OperationDef[], rt: Runtime): Toolset {
  const { config } = rt;
  const inScope = operations.filter((op) => config.products.includes(op.product));
  const byName = new Map(inScope.map((op) => [op.name, op]));
  const productEnum = PRODUCTS.filter((p) => config.products.includes(p));
  const tagEnum = [...new Set(inScope.map((op) => op.tag))];
  const index = cachedIndex(operations, inScope, config);
  const curated = curatedSet(operations, rt);
  const curatedNames = curated.tools.map((t) => t.definition.name);

  const find = (value: unknown): OperationDef | string => {
    if (typeof value !== "string" || value.trim() === "") return 'Argument "operation" is required.';
    const op = byName.get(value.trim());
    if (op) return op;
    if (operations.some((o) => o.name === value.trim())) {
      return `Operation "${value}" belongs to a product that is not enabled (PARSPACK_PRODUCTS).`;
    }
    return `Unknown operation "${value}". Use ${SEARCH_TOOL} to find operation ids.`;
  };

  const metaTools: ToolDefinition[] = [
    {
      name: SEARCH_TOOL,
      title: "Search Parspack API operations",
      description:
        `Ranked keyword search over the ${inScope.length} Parspack API operations (${productEnum.join(", ")}): matches operation names, summaries, ` +
        `tags, paths and parameter names; best matches first. Filter by product, tag or HTTP method; omit query to list a product or tag. ` +
        `Returns operation ids with method, path and parameter names (* = required). Then use ${DESCRIBE_TOOL} for the input schema and ` +
        `${CALL_TOOL} to run one. ${PRODUCTS_TOOL} lists the products and tags.`,
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: 'Keywords, e.g. "dns record", "vm snapshot", "hosting backup restore", "ssl order". Omit to list by filters.' },
          product: { type: "string", enum: productEnum, description: "Limit to one product." },
          tag: { type: "string", description: `Limit to one tag (see ${PRODUCTS_TOOL}), e.g. "Firewall", "VMs", "Backup Management".` },
          method: { type: "string", enum: ["GET", "POST", "PUT", "PATCH", "DELETE"], description: "Limit to one HTTP method (GET = reads)." },
          include_disabled: {
            type: "boolean",
            description: "Also list operations blocked by the safety settings (read-only / destructive / billing).",
          },
          limit: { type: "integer", minimum: 1, maximum: 100, description: "Max results (default 20)." },
          offset: { type: "integer", minimum: 0, description: "Skip this many results (paging)." },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    {
      name: DESCRIBE_TOOL,
      title: "Describe a Parspack API operation",
      description: `Full details and JSON input schema of one operation id returned by ${SEARCH_TOOL}: parameters, what it returns, pagination and safety flags.`,
      inputSchema: {
        type: "object",
        properties: { operation: { type: "string", description: "Operation id, e.g. server_list_all_vms." } },
        required: ["operation"],
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    {
      name: CALL_TOOL,
      title: "Call a Parspack API operation",
      description:
        `Call one Parspack API operation by id with its arguments (see ${DESCRIBE_TOOL}). ` +
        "Destructive, billable and non-GET operations are blocked unless the server's safety settings allow them." +
        (confirmationOn(config)
          ? ` Risky calls are not executed: they return a preview with a confirmation_token; show it to the user and, after an explicit yes, call ${CONFIRM_TOOL}.`
          : ""),
      inputSchema: {
        type: "object",
        properties: {
          operation: { type: "string", description: "Operation id, e.g. cdn_get_service_list." },
          arguments: { type: "object", description: "Arguments matching the operation's input schema.", additionalProperties: true },
        },
        required: ["operation"],
      },
      annotations: {
        readOnlyHint: config.readOnly,
        // With confirmation on, this tool can only prepare risky calls.
        destructiveHint: !confirmationOn(config) && !config.readOnly && config.allowDestructive,
        openWorldHint: true,
      },
    },
    {
      name: PRODUCTS_TOOL,
      title: "List Parspack products and tags",
      description:
        "Lists the Parspack products (Cloud Server, CDN, SSL, Domains, Hosting, PaaS) with their operation counts, which are enabled under the " +
        `current safety settings, and every tag (API section) with its count. Use a tag as the tag filter of ${SEARCH_TOOL}.` +
        (curatedNames.length > 0 ? ` Also lists the curated tools (${curatedNames.join(", ")}).` : ""),
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
  ];

  const search = (args: Record<string, unknown>): ToolResult => {
    const product = typeof args.product === "string" ? args.product.trim().toLowerCase() : undefined;
    if (product && !(productEnum as string[]).includes(product)) {
      return errorResult(`Unknown or disabled product "${args.product}". Enabled: ${productEnum.join(", ")}`);
    }
    const tag = typeof args.tag === "string" && args.tag.trim() ? args.tag.trim() : undefined;
    if (tag && !tagEnum.some((t) => t.toLowerCase() === tag.toLowerCase() || t.toLowerCase().includes(tag.toLowerCase()))) {
      return errorResult(`Unknown tag "${tag}". Call ${PRODUCTS_TOOL} for the list of tags.`);
    }
    const method = typeof args.method === "string" ? args.method.trim().toUpperCase() : undefined;
    const includeDisabled = args.include_disabled === true;
    const limit = Math.min(100, Math.max(1, Number.isInteger(args.limit) ? (args.limit as number) : 20));
    const offset = Math.max(0, Number.isInteger(args.offset) ? (args.offset as number) : 0);

    const outcome = index.search(typeof args.query === "string" ? args.query : "", {
      ...(product ? { product } : {}),
      ...(tag ? { tag } : {}),
      ...(method ? { method } : {}),
    });

    let hiddenDisabled = 0;
    const matches: { op: OperationDef; reason: string | null }[] = [];
    for (const { op } of outcome.hits) {
      const reason = gateReason(op, config);
      if (reason && !includeDisabled) {
        hiddenDisabled++;
        continue;
      }
      matches.push({ op, reason });
    }

    return jsonResult({
      total: matches.length,
      offset,
      ...(outcome.partial ? { match: "partial", note: "No operation matched every keyword; showing the closest matches." } : {}),
      ...(hiddenDisabled > 0
        ? { hidden_disabled: hiddenDisabled, hint: "Some matches are blocked by the safety settings; pass include_disabled=true to see them." }
        : {}),
      results: matches.slice(offset, offset + limit).map(({ op, reason }) => ({
        operation: op.name,
        method: op.method,
        path: op.path,
        summary: op.summary,
        tag: `${op.group} / ${op.tag}`,
        params: paramList(op),
        ...(op.pagination ? { paginated: true } : {}),
        ...(op.destructive ? { destructive: true } : {}),
        ...(op.billable ? { billable: true } : {}),
        ...(reason ? { enabled: false, disabled_reason: reason } : {}),
      })),
    });
  };

  const describe = (args: Record<string, unknown>): ToolResult => {
    const op = find(args.operation);
    if (typeof op === "string") return errorResult(op);
    const blocked = blockedArgValues(op, config);
    return jsonResult(operationDetails(op, config, blocked.size > 0 ? { [op.argGate!.arg]: Object.fromEntries(blocked) } : undefined));
  };

  const products = (): ToolResult =>
    jsonResult({
      products: productSummaries(operations, config).map((p) => ({
        product: p.product,
        name: p.name,
        enabled: p.enabled,
        operations: p.operations,
        enabled_operations: p.enabled ? p.enabled_operations : 0,
        read_only: p.read_only,
        destructive: p.destructive,
        billable: p.billable,
        tags: p.enabled ? p.tags.map((t) => `${t.tag} (${t.enabled}/${t.operations})`) : [],
      })),
      safety: {
        read_only: config.readOnly,
        allow_destructive: config.allowDestructive,
        allow_billing: config.allowBilling,
        dry_run: config.dryRun,
        confirm_mode: config.confirmMode ?? "off",
      },
      curated_tools: curated.tools.map((t) => ({ name: t.definition.name, title: t.definition.title })),
      hint: `Tags are shown as "Tag (enabled/total)". Search a tag with ${SEARCH_TOOL} {"tag": "..."}.`,
    });

  return {
    mode: "compact",
    tools: [...metaTools, ...curated.tools.map((t) => curatedDefinition(t, config)), ...confirmTools(config)],
    async call(name, rawArgs) {
      const args = rawArgs ?? {};
      if (name === SEARCH_TOOL) return search(args);
      if (name === DESCRIBE_TOOL) return describe(args);
      if (name === PRODUCTS_TOOL) return products();
      if (name === CALL_TOOL) {
        const op = find(args.operation);
        if (typeof op === "string") return errorResult(op);
        const opArgs = args.arguments ?? {};
        if (typeof opArgs !== "object" || opArgs === null || Array.isArray(opArgs)) {
          return errorResult('"arguments" must be an object.');
        }
        return run(op, opArgs as Record<string, unknown>, rt);
      }
      const confirmed = confirmCall(name, args, rt);
      if (confirmed) return confirmed;
      const curatedCall = curated.call(name, args);
      if (curatedCall) return curatedCall;
      return errorResult(`Unknown tool: ${name}`);
    },
  };
}

export function createToolset(
  operations: readonly OperationDef[],
  config: Config,
  fetchOrOptions?: FetchLike | ToolsetOptions,
): Toolset {
  const options: ToolsetOptions = typeof fetchOrOptions === "function" ? { fetch: fetchOrOptions } : (fetchOrOptions ?? {});
  const shared = options.shared ?? createSharedDeps(config, options.now ? { now: options.now } : {});
  const key = options.tenantKey ?? computeTenantKey(credentialsFromEnv(config.env), shared.confirmStore.secret);
  const bucket = options.bucket ?? key;
  const rt: Runtime = {
    config,
    options,
    confirm: { config, byName: new Map(operations.map((op) => [op.name, op])), deps: options, shared, tenantKey: key, bucket },
  };
  const toolset = resolveToolMode(operations, config) === "compact" ? compactToolset(operations, rt) : fullToolset(operations, rt);
  return { ...toolset, call: limited(toolset, rt) };
}

/** Per-tenant call rate and concurrency caps around every tool call (both off unless configured). */
function limited(toolset: Toolset, rt: Runtime): Toolset["call"] {
  const { config } = rt;
  const { limiter } = rt.confirm.shared;
  const { bucket } = rt.confirm;
  return async (name, args) => {
    const wait = limiter.consume("calls", bucket, config.rateCallsPerMin ?? 0);
    if (wait > 0) return errorResult(`Rate limit: too many calls from this session; wait ${wait} s.`);
    const release = limiter.acquire(`tenant\0${bucket}`, config.maxConcurrentPerTenant ?? 0);
    if (!release) return errorResult("Rate limit: too many calls from this session are still running; wait for them to finish.");
    try {
      return await toolset.call(name, args);
    } finally {
      release();
    }
  };
}
