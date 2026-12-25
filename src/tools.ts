import type { Config } from "./config.js";
import { argGateReason, blockedArgValues, effectiveDestructive, effectiveInputSchema, gateReason } from "./gating.js";
import { errorResult, executeOperation, type FetchLike, type ToolResult } from "./http.js";
import { PRODUCTS, type JsonSchema, type OperationDef } from "./types.js";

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
}

export interface Toolset {
  tools: ToolDefinition[];
  call(name: string, args: Record<string, unknown> | undefined): Promise<ToolResult>;
}

export const SEARCH_TOOL = "parspack_search_operations";
export const DESCRIBE_TOOL = "parspack_describe_operation";
export const CALL_TOOL = "parspack_call_operation";

const json = (value: unknown): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }] });

/** Operations that may be used under the current config. */
export function enabledOperations(operations: OperationDef[], config: Config): OperationDef[] {
  return operations.filter((op) => gateReason(op, config) === null);
}

async function run(op: OperationDef, args: Record<string, unknown>, config: Config, fetchImpl?: FetchLike): Promise<ToolResult> {
  const reason = gateReason(op, config) ?? argGateReason(op, args, config);
  if (reason) return errorResult(`${op.name} is blocked: ${reason}.`);
  return executeOperation(op, args, config, fetchImpl);
}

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
      destructiveHint: effectiveDestructive(op, config),
      openWorldHint: true,
    },
  };
}

function fullToolset(operations: OperationDef[], config: Config, fetchImpl?: FetchLike): Toolset {
  const enabled = enabledOperations(operations, config);
  const byName = new Map(enabled.map((op) => [op.name, op]));
  const all = new Map(operations.map((op) => [op.name, op]));
  return {
    tools: enabled.map((op) => toTool(op, config)),
    async call(name, args) {
      const op = byName.get(name);
      if (!op) {
        const known = all.get(name);
        const reason = known ? gateReason(known, config) : null;
        return errorResult(reason ? `${name} is not available: ${reason}.` : `Unknown tool: ${name}`);
      }
      return run(op, args ?? {}, config, fetchImpl);
    },
  };
}

// ---------------------------------------------------------------- compact mode

function paramList(op: OperationDef): string[] {
  return op.params.map((p) => `${p.name}${p.required ? "*" : ""}`);
}

function searchScore(op: OperationDef, tokens: string[]): number {
  const fields: [string, number][] = [
    [op.name.replace(/_/g, " "), 4],
    [op.summary.toLowerCase(), 4],
    [`${op.tag} ${op.group}`.toLowerCase(), 2],
    [op.path.toLowerCase(), 2],
    [op.description.toLowerCase(), 1],
  ];
  let total = 0;
  for (const token of tokens) {
    let best = 0;
    for (const [text, weight] of fields) if (text.includes(token)) best = Math.max(best, weight);
    if (best === 0) return 0; // every keyword must match somewhere
    total += best;
  }
  return total;
}

function compactToolset(operations: OperationDef[], config: Config, fetchImpl?: FetchLike): Toolset {
  const inScope = operations.filter((op) => config.products.includes(op.product));
  const byName = new Map(inScope.map((op) => [op.name, op]));
  const productEnum = PRODUCTS.filter((p) => config.products.includes(p));

  const find = (value: unknown): OperationDef | string => {
    if (typeof value !== "string" || value.trim() === "") return 'Argument "operation" is required.';
    const op = byName.get(value.trim());
    if (op) return op;
    if (operations.some((o) => o.name === value.trim())) {
      return `Operation "${value}" belongs to a product that is not enabled (PARSPACK_PRODUCTS).`;
    }
    return `Unknown operation "${value}". Use ${SEARCH_TOOL} to find operation ids.`;
  };

  const tools: ToolDefinition[] = [
    {
      name: SEARCH_TOOL,
      title: "Search Parspack API operations",
      description:
        `Search the ${inScope.length} Parspack API operations (${productEnum.join(", ")}) by keyword and/or product. ` +
        `Returns operation ids with method, path and parameter names (* = required). ` +
        `Then use ${DESCRIBE_TOOL} for the full input schema and ${CALL_TOOL} to run one.`,
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: 'Keywords, all must match (e.g. "dns record", "vm snapshot"). Omit to list a product.' },
          product: { type: "string", enum: productEnum, description: "Limit to one product." },
          method: { type: "string", enum: ["GET", "POST", "PUT", "PATCH", "DELETE"], description: "Limit to one HTTP method." },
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
      description: `Full details and JSON input schema of one operation id returned by ${SEARCH_TOOL}.`,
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
        "Destructive, billable and non-GET operations are blocked unless the server's safety settings allow them.",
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
        destructiveHint: !config.readOnly && config.allowDestructive,
        openWorldHint: true,
      },
    },
  ];

  const search = (args: Record<string, unknown>): ToolResult => {
    const product = typeof args.product === "string" ? args.product.trim().toLowerCase() : undefined;
    if (product && !(productEnum as string[]).includes(product)) {
      return errorResult(`Unknown or disabled product "${args.product}". Enabled: ${productEnum.join(", ")}`);
    }
    const method = typeof args.method === "string" ? args.method.trim().toUpperCase() : undefined;
    const tokens = (typeof args.query === "string" ? args.query : "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean);
    const includeDisabled = args.include_disabled === true;
    const limit = Math.min(100, Math.max(1, Number.isInteger(args.limit) ? (args.limit as number) : 20));
    const offset = Math.max(0, Number.isInteger(args.offset) ? (args.offset as number) : 0);

    let hiddenDisabled = 0;
    const matches: { op: OperationDef; score: number; reason: string | null }[] = [];
    for (const op of inScope) {
      if (product && op.product !== product) continue;
      if (method && op.method !== method) continue;
      const score = tokens.length === 0 ? 1 : searchScore(op, tokens);
      if (score === 0) continue;
      const reason = gateReason(op, config);
      if (reason && !includeDisabled) {
        hiddenDisabled++;
        continue;
      }
      matches.push({ op, score, reason });
    }
    matches.sort((a, b) => b.score - a.score); // stable: spec order within a score

    return json({
      total: matches.length,
      offset,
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
        ...(op.destructive ? { destructive: true } : {}),
        ...(op.billable ? { billable: true } : {}),
        ...(reason ? { enabled: false, disabled_reason: reason } : {}),
      })),
    });
  };

  const describe = (args: Record<string, unknown>): ToolResult => {
    const op = find(args.operation);
    if (typeof op === "string") return errorResult(op);
    const reason = gateReason(op, config);
    const blocked = blockedArgValues(op, config);
    return json({
      operation: op.name,
      product: op.product,
      tag: `${op.group} / ${op.tag}`,
      method: op.method,
      path: op.path,
      server: op.server,
      description: op.description,
      read_only: op.readOnly,
      destructive: op.destructive,
      billable: op.billable,
      deprecated: op.deprecated,
      enabled: reason === null,
      ...(reason ? { disabled_reason: reason } : {}),
      ...(blocked.size > 0 ? { blocked_values: { [op.argGate!.arg]: Object.fromEntries(blocked) } } : {}),
      parameters: op.params.map((p) => ({ name: p.name, in: p.in, required: p.required })),
      inputSchema: effectiveInputSchema(op, config),
    });
  };

  return {
    tools,
    async call(name, rawArgs) {
      const args = rawArgs ?? {};
      if (name === SEARCH_TOOL) return search(args);
      if (name === DESCRIBE_TOOL) return describe(args);
      if (name === CALL_TOOL) {
        const op = find(args.operation);
        if (typeof op === "string") return errorResult(op);
        const opArgs = args.arguments ?? {};
        if (typeof opArgs !== "object" || opArgs === null || Array.isArray(opArgs)) {
          return errorResult('"arguments" must be an object.');
        }
        return run(op, opArgs as Record<string, unknown>, config, fetchImpl);
      }
      return errorResult(`Unknown tool: ${name}`);
    },
  };
}

export function createToolset(operations: OperationDef[], config: Config, fetchImpl?: FetchLike): Toolset {
  return config.toolMode === "compact"
    ? compactToolset(operations, config, fetchImpl)
    : fullToolset(operations, config, fetchImpl);
}
