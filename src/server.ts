import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { Config } from "./config.js";
import type { FetchLike } from "./http.js";
import { loadOperations } from "./operations.js";
import { CALL_TOOL, createToolset, DESCRIBE_TOOL, SEARCH_TOOL, type Toolset } from "./tools.js";
import type { OperationDef } from "./types.js";
import { VERSION } from "./version.js";

export interface CreatedServer {
  server: Server;
  toolset: Toolset;
}

function instructions(config: Config): string {
  const safety = [
    config.readOnly ? "read-only mode (GET only)" : null,
    config.allowDestructive ? null : "destructive operations disabled",
    config.allowBilling ? null : "billable operations disabled",
  ].filter(Boolean);
  const mode =
    config.toolMode === "compact"
      ? `Compact mode: find operations with ${SEARCH_TOOL}, inspect them with ${DESCRIBE_TOOL}, run them with ${CALL_TOOL}.`
      : "Each tool is one Parspack API operation, named <product>_<operation>.";
  return [
    "Unofficial MCP server for the Parspack public APIs (Cloud Server, CDN, SSL, Domains, Hosting, PaaS).",
    mode,
    `Enabled products: ${config.products.join(", ")}.`,
    safety.length > 0 ? `Safety: ${safety.join("; ")}.` : "Safety: destructive and billable operations are ENABLED.",
  ].join(" ");
}

export function createServer(
  config: Config,
  options: { operations?: OperationDef[]; fetch?: FetchLike } = {},
): CreatedServer {
  const toolset = createToolset(options.operations ?? loadOperations(), config, options.fetch);
  const server = new Server(
    { name: "parspack-mcp", version: VERSION },
    { capabilities: { tools: {} }, instructions: instructions(config) },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: toolset.tools }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    try {
      return await toolset.call(request.params.name, request.params.arguments);
    } catch (error) {
      // Never let an unexpected error (or its stack) reach the client verbatim.
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Internal error: ${message}` }], isError: true };
    }
  });

  return { server, toolset };
}
