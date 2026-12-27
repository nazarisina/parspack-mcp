#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ConfigError, loadConfig, loadOperations, matchingNames, type Config, type Env } from "@parspack/core";
import { startHttpServer } from "./http-server.js";
import { createServer } from "./server.js";
import { USER_AGENT, VERSION } from "./version.js";

const HELP = `parspack-mcp ${VERSION} - unofficial MCP server for the Parspack public APIs.

Usage: parspack-mcp [--stdio | --http [--port N] [--host H]] [--help] [--version]

Transport:
  --stdio                       stdio transport (default)
  --http                        Streamable HTTP transport on http://HOST:PORT/mcp
  --port N                      HTTP port (default 3000; 0 = any free port)
  --host H                      HTTP bind address (default 127.0.0.1)

Environment (see docs/en/configuration.md for all of them):
  PARSPACK_API_TOKEN            API token (needed when a tool is called)
  PARSPACK_PRODUCTS             server,cdn,ssl,domain,hosting,paas (default: all)
  PARSPACK_TOOL_MODE            auto (default) | full | compact
  PARSPACK_AUTO_MAX_TOOLS       auto mode: full mode up to this many tools (default 100)
  PARSPACK_READ_ONLY            true = side-effect-free GET tools only
  PARSPACK_ALLOW_DESTRUCTIVE    true = enable destructive tools
  PARSPACK_ALLOW_BILLING        true = enable tools that spend money
  PARSPACK_DENY_OPERATIONS      operation names / globs that are always blocked, e.g. domain_register_*,ssl_create_*
  PARSPACK_DRY_RUN              true = return requests instead of sending them; writes = simulate writes only
  PARSPACK_DEBUG                true = log requests to stderr (token redacted)
  PARSPACK_SHOW_SECRETS         true = return private keys / passwords from API responses (default: [REDACTED])
  PARSPACK_TIMEOUT_MS           request timeout (default 30000)
  PARSPACK_MAX_RETRIES          retries for idempotent requests on 429/502/503/504 (default 3)
  PARSPACK_LANG                 Accept-Language (default en)
  PARSPACK_TRANSPORT            stdio (default) | http
  PARSPACK_HTTP_HOST / _PORT    HTTP bind address / port
  PARSPACK_HTTP_AUTH_TOKEN      require "Authorization: Bearer <token>" on HTTP requests`;

/** CLI flags become their environment-variable equivalents (flags win). */
function parseArgs(argv: string[]): { env: Env; action?: "help" | "version" } {
  const env: Env = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const [flag, inline] = arg.includes("=") ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)] : [arg, undefined];
    const value = (): string => {
      const v = inline ?? argv[++i];
      if (v === undefined || v.startsWith("--")) throw new ConfigError(`${flag} needs a value`);
      return v;
    };
    switch (flag) {
      case "--help":
      case "-h":
        return { env, action: "help" };
      case "--version":
      case "-v":
        return { env, action: "version" };
      case "--http":
        env.PARSPACK_TRANSPORT = "http";
        break;
      case "--stdio":
        env.PARSPACK_TRANSPORT = "stdio";
        break;
      case "--port":
        env.PARSPACK_HTTP_PORT = value();
        break;
      case "--host":
        env.PARSPACK_HTTP_HOST = value();
        break;
      default:
        throw new ConfigError(`Unknown argument "${arg}". Run with --help for usage.`);
    }
  }
  return { env };
}

function describe(config: Config, tools: number, mode: string): string {
  return (
    `${tools} tools (mode=${mode}${config.toolMode === "auto" ? " via auto" : ""}, products=${config.products.join(",")}, ` +
    `readOnly=${config.readOnly}, destructive=${config.allowDestructive}, billing=${config.allowBilling}, dryRun=${config.dryRun})`
  );
}

async function main(): Promise<void> {
  const { env: flags, action } = parseArgs(process.argv.slice(2));
  if (action === "version") {
    console.log(VERSION);
    return;
  }
  if (action === "help") {
    console.log(HELP);
    return;
  }

  const config = loadConfig({ ...process.env, ...flags }, { userAgent: USER_AGENT });
  const operations = loadOperations();
  const names = operations.map((o) => o.name);
  for (const pattern of config.denyOperations) {
    if (matchingNames(pattern, names).length === 0) {
      console.error(`parspack-mcp: warning: PARSPACK_DENY_OPERATIONS pattern "${pattern}" matches no operation`);
    }
  }
  if (config.showSecrets) {
    console.error("parspack-mcp: warning: PARSPACK_SHOW_SECRETS=true: private keys and passwords in API responses are returned to the model in clear text.");
  }

  if (config.transport === "http") {
    // Stateless HTTP: one MCP server instance per request.
    const handle = await startHttpServer(config, () => createServer(config, { operations }).server);
    const { toolset } = createServer(config, { operations });
    const summary = describe(config, toolset.tools.length, toolset.mode);
    // stdout stays clean in every mode; diagnostics go to stderr.
    console.error(`parspack-mcp ${VERSION}: listening on ${handle.url} (auth ${config.httpAuthToken ? "required" : "off"}); ${summary}`);
    const shutdown = (): void => {
      handle.close().finally(() => process.exit(0));
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
    return;
  }

  const { server, toolset } = createServer(config, { operations });
  await server.connect(new StdioServerTransport());
  // stdout carries the protocol; diagnostics go to stderr.
  console.error(`parspack-mcp ${VERSION}: ${describe(config, toolset.tools.length, toolset.mode)}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof ConfigError ? `parspack-mcp: ${error.message}` : error);
  process.exit(1);
});
