#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ConfigError, loadConfig } from "./config.js";
import { createServer } from "./server.js";
import { VERSION } from "./version.js";

async function main(): Promise<void> {
  const arg = process.argv[2];
  if (arg === "--version" || arg === "-v") {
    console.log(VERSION);
    return;
  }
  if (arg === "--help" || arg === "-h") {
    console.log(
      [
        `parspack-mcp ${VERSION} - unofficial MCP server for the Parspack public APIs (stdio).`,
        "",
        "Configure with environment variables (see README.md):",
        "  PARSPACK_API_TOKEN            API token (needed when a tool is called)",
        "  PARSPACK_PRODUCTS             server,cdn,ssl,domain,hosting,paas (default: all)",
        "  PARSPACK_TOOL_MODE            full (default) | compact",
        "  PARSPACK_READ_ONLY            true = GET tools only",
        "  PARSPACK_ALLOW_DESTRUCTIVE    true = register destructive tools",
        "  PARSPACK_ALLOW_BILLING        true = register tools that spend money",
        "  PARSPACK_TIMEOUT_MS           request timeout (default 30000)",
        "  PARSPACK_LANG                 Accept-Language (default en)",
      ].join("\n"),
    );
    return;
  }

  const config = loadConfig();
  const { server, toolset } = createServer(config);
  await server.connect(new StdioServerTransport());
  // stdout carries the protocol; diagnostics go to stderr.
  console.error(
    `parspack-mcp ${VERSION}: ${toolset.tools.length} tools (mode=${config.toolMode}, products=${config.products.join(",")}, ` +
      `readOnly=${config.readOnly}, destructive=${config.allowDestructive}, billing=${config.allowBilling})`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof ConfigError ? `parspack-mcp: ${error.message}` : error);
  process.exit(1);
});
