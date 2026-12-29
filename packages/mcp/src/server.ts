import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema,
  ListToolsRequestSchema,
  McpError,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { debug, loadOperations, redact, secretsFromEnv, type Config, type OperationDef, type ResolvedToolMode } from "@parspack/core";
import { availablePrompts } from "./prompts.js";
import { listResources, listResourceTemplates, readResource, ResourceNotFound } from "./resources.js";
import { CANCEL_TOOL, CONFIRM_TOOL } from "./confirmation.js";
import { CALL_TOOL, createToolset, DESCRIBE_TOOL, PRODUCTS_TOOL, SEARCH_TOOL, type Toolset, type ToolsetOptions } from "./tools.js";
import { VERSION } from "./version.js";

export interface CreatedServer {
  server: Server;
  toolset: Toolset;
}

function instructions(config: Config, mode: ResolvedToolMode, curated: string[]): string {
  const safety = [
    config.readOnly ? "read-only mode (side-effect-free GET only)" : null,
    config.allowDestructive ? null : "destructive operations disabled",
    config.allowBilling ? null : "billable operations disabled",
    config.dryRun === "all" ? "DRY RUN: no request is sent, tools return the request they would send" : null,
    config.dryRun === "writes" ? "DRY RUN for writes: reads are sent, every other request is only simulated" : null,
    config.denyOperations.length > 0 ? `operations matching ${config.denyOperations.join(", ")} are denied (PARSPACK_DENY_OPERATIONS)` : null,
  ].filter(Boolean);
  const modeText =
    mode === "compact"
      ? `Compact mode: find operations with ${SEARCH_TOOL} (ranked keyword search; ${PRODUCTS_TOOL} lists products and tags), inspect them with ${DESCRIBE_TOOL}, run them with ${CALL_TOOL}.`
      : "Each generated tool is one Parspack API operation, named <product>_<operation>.";
  const confirmMode = config.confirmMode ?? "off";
  const confirmation =
    confirmMode === "off"
      ? ""
      : `Confirmation (PARSPACK_CONFIRM_MODE=${confirmMode}): ${confirmMode === "writes" ? "every call that changes something" : "billable, destructive and other risky calls"} ` +
        `return a preview with a confirmation_token and send nothing. Show the preview (what changes, the price, what cannot be undone) to the user ` +
        `in their language and ask for an explicit yes. Only after the user's reply approves it, call ${CONFIRM_TOOL} with the token and the user's words ` +
        `in user_approval_quote; if they decline or change anything, call ${CANCEL_TOOL} and prepare again. Never confirm in the same turn as the preview.`;
  return [
    "Unofficial MCP server for the Parspack public APIs (Cloud Server, CDN, SSL, Domains, Hosting, PaaS).",
    modeText,
    curated.length > 0
      ? `High-level tools: ${curated.join(", ")}. Start with parspack_account_overview to see what the account has and to get ids.`
      : "",
    `Enabled products: ${config.products.join(", ")}.`,
    safety.length > 0 ? `Safety: ${safety.join("; ")}.` : "Safety: destructive and billable operations are ENABLED.",
    confirmation,
    "Resources: parspack://products, parspack://operations/{product}, parspack://operation/{id}.",
  ]
    .filter(Boolean)
    .join(" ");
}

export function createServer(
  config: Config,
  options: { operations?: OperationDef[] } & ToolsetOptions = {},
): CreatedServer {
  const operations = options.operations ?? loadOperations();
  const { operations: _ops, ...toolsetOptions } = options;
  const toolset = createToolset(operations, config, toolsetOptions);
  const curated = toolset.tools
    .map((t) => t.name)
    .filter((n) => n.startsWith("parspack_") && ![SEARCH_TOOL, DESCRIBE_TOOL, CALL_TOOL, PRODUCTS_TOOL, CONFIRM_TOOL, CANCEL_TOOL].includes(n));
  const tenant = config.multiTenant ? ` [tenant ${config.tenantKey ?? "-"}]` : "";
  const server = new Server(
    { name: "parspack-mcp", version: VERSION },
    {
      capabilities: { tools: {}, resources: {}, prompts: {} },
      instructions: instructions(config, toolset.mode, curated),
    },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: toolset.tools }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const started = Date.now();
    try {
      const result = await toolset.call(request.params.name, request.params.arguments);
      debug(config, `tool ${request.params.name} ${result.isError ? "failed" : "ok"} in ${Date.now() - started} ms${tenant}`);
      return result;
    } catch (error) {
      // Never let an unexpected error (or its stack) reach the client verbatim.
      const message = redact(error instanceof Error ? error.message : String(error), secretsFromEnv(config.env));
      debug(config, `tool ${request.params.name} threw: ${error instanceof Error ? (error.stack ?? message) : message}${tenant}`);
      return { content: [{ type: "text", text: `Internal error: ${message}` }], isError: true };
    }
  });

  server.setRequestHandler(ListResourcesRequestSchema, async () => ({ resources: listResources(operations, config) }));
  server.setRequestHandler(ListResourceTemplatesRequestSchema, async () => ({ resourceTemplates: listResourceTemplates() }));
  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    try {
      return { contents: [readResource(request.params.uri, operations, config)] };
    } catch (error) {
      if (error instanceof ResourceNotFound) throw new McpError(ErrorCode.InvalidParams, error.message, { uri: request.params.uri });
      throw error;
    }
  });

  server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: availablePrompts(config).map((p) => ({ name: p.name, title: p.title, description: p.description, arguments: p.arguments })),
  }));
  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    const prompt = availablePrompts(config).find((p) => p.name === request.params.name);
    if (!prompt) throw new McpError(ErrorCode.InvalidParams, `Unknown prompt "${request.params.name}"`);
    const args = request.params.arguments ?? {};
    const missing = prompt.arguments.filter((a) => a.required && !args[a.name]?.trim()).map((a) => a.name);
    if (missing.length > 0) throw new McpError(ErrorCode.InvalidParams, `Missing required prompt argument(s): ${missing.join(", ")}`);
    return {
      description: prompt.description,
      messages: [{ role: "user" as const, content: { type: "text" as const, text: prompt.render(args, toolset.mode) } }],
    };
  });

  return { server, toolset };
}
