# parspack-mcp

[![CI](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](package.json)
[![npm](https://img.shields.io/npm/v/parspack-mcp.svg)](https://www.npmjs.com/package/parspack-mcp)
[![MCP](https://img.shields.io/badge/MCP-stdio%20%7C%20Streamable%20HTTP-6f42c1.svg)](https://modelcontextprotocol.io)

**Manage your Parspack Cloud Server, CDN, SSL, Domains, Hosting and PaaS services from Claude, Cursor, VS Code or any other [Model Context Protocol](https://modelcontextprotocol.io) client.**

`parspack-mcp` turns all 490 operations of the Parspack public APIs into MCP tools. It adds a few high-level tools (account overview, auto-pagination, waiting on actions, DNS upsert) and safety gates that keep destructive and money-spending operations off unless you turn them on.

> **Disclaimer:** this is an unofficial community project. It is not affiliated with, endorsed by, or supported by Parspack. "Parspack" is a trademark of its owner. Use it at your own risk.

**[مستندات فارسی ←](README.fa.md)**

---

## Contents

- [Features](#features)
- [Quick start](#quick-start)
- [Client setup](#client-setup): Claude Desktop, Claude Code, Cursor, VS Code, Windsurf, others
- [Safety at a glance](#safety-at-a-glance)
- [Tool modes](#tool-modes)
- [Curated tools](#curated-tools)
- [Products](#products)
- [Docker and HTTP](#docker-and-http)
- [Documentation](#documentation)
- [Development](#development)

## Features

- **Complete coverage.** One tool per operation in Parspack's OpenAPI spec: 490 operations across Cloud Server (44), CDN (108), SSL (11), Domains (34), Hosting (162) and PaaS (131). Nothing is skipped.
- **Descriptions a model can act on.** Each tool description says what the operation does, which product and section it belongs to, what it returns, which parameters are required, and whether it is paginated. Parameter descriptions include enum values, defaults and examples from the spec.
- **Curated high-level tools.** `parspack_account_overview`, `parspack_list_all`, `parspack_wait_for_action`, `parspack_find_vm`, `parspack_find_zone` and `parspack_upsert_dns_record` turn common multi-step tasks into single calls.
- **Safe by default.** Destructive operations (71) and billable operations (31) stay disabled until you set `PARSPACK_ALLOW_DESTRUCTIVE=true` or `PARSPACK_ALLOW_BILLING=true`. `PARSPACK_READ_ONLY=true` exposes only side-effect-free reads. `PARSPACK_DRY_RUN=true` shows the exact request without sending it.
- **Fits any client.** `auto` mode (the default) registers one tool per operation when you enable a few products, and switches to a compact mode (ranked search, describe, call) when you enable many, so 490 tool definitions never flood the model's context.
- **Robust.** Retries idempotent requests on 429/502/503/504 with exponential backoff and `Retry-After`. Errors come with actionable hints and 422 validation errors are listed field by field. Responses are size-capped and redirects are never followed. The token is redacted everywhere.
- **Resources and prompts.** Browse the catalog as MCP resources (`parspack://products`, `parspack://operations/{product}`, `parspack://operation/{id}`) and use built-in prompts for CDN security audits, VM creation, DNS setup and hosting backup checks.
- **stdio or Streamable HTTP**, plus a non-root Docker image.
- **Offline catalog.** The spec ships with the package and is compiled at build time. The server never downloads anything except your API calls.

Requires Node.js 18 or newer.

## Quick start

1. **Create an API token** in the Parspack panel at <https://my.parspack.com> (dashboard → **Generate API token**) and grant it the permissions you need. Details: [Getting started](docs/en/getting-started.md).
2. **Add the server to your client.** The command is `npx -y parspack-mcp`, with your token in `PARSPACK_API_TOKEN`. See [Client setup](#client-setup) below.
3. **Ask something**, for example *"Give me an overview of my Parspack account"* or *"Which of my domains expire in the next 60 days?"*

> Published on npm as [`parspack-mcp`](https://www.npmjs.com/package/parspack-mcp). If npm is unreachable for you, the same prebuilt package is attached to every GitHub release: `npx -y https://github.com/nazarisina/parspack-mcp/releases/latest/download/parspack-mcp.tgz`.

Start read-only while you explore:

```bash
claude mcp add parspack -e PARSPACK_API_TOKEN=your-token -e PARSPACK_READ_ONLY=true -- npx -y parspack-mcp
```

## Client setup

All clients run the same command. Only the config format differs. Replace `your-token` with your API token. Every environment variable is listed in [Configuration](docs/en/configuration.md).

### Claude Desktop

Edit `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/`, Windows: `%APPDATA%\Claude\`) and restart Claude Desktop:

```json
{
  "mcpServers": {
    "parspack": {
      "command": "npx",
      "args": ["-y", "parspack-mcp"],
      "env": {
        "PARSPACK_API_TOKEN": "your-token"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add parspack -e PARSPACK_API_TOKEN=your-token -- npx -y parspack-mcp

# only CDN and Cloud Server, available in every project:
claude mcp add parspack --scope user \
  -e PARSPACK_API_TOKEN=your-token \
  -e PARSPACK_PRODUCTS=cdn,server \
  -- npx -y parspack-mcp
```

### Cursor

`~/.cursor/mcp.json` (global) or `.cursor/mcp.json` (project):

```json
{
  "mcpServers": {
    "parspack": {
      "command": "npx",
      "args": ["-y", "parspack-mcp"],
      "env": { "PARSPACK_API_TOKEN": "your-token" }
    }
  }
}
```

### VS Code (GitHub Copilot agent mode)

`.vscode/mcp.json`. VS Code prompts for the token once and stores it securely:

```json
{
  "inputs": [
    { "type": "promptString", "id": "parspack-token", "description": "Parspack API token", "password": true }
  ],
  "servers": {
    "parspack": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "parspack-mcp"],
      "env": { "PARSPACK_API_TOKEN": "${input:parspack-token}" }
    }
  }
}
```

### Windsurf

`~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "parspack": {
      "command": "npx",
      "args": ["-y", "parspack-mcp"],
      "env": { "PARSPACK_API_TOKEN": "your-token" }
    }
  }
}
```

### Other MCP clients

- **stdio** (most clients): command `npx`, arguments `-y parspack-mcp`, environment `PARSPACK_API_TOKEN=…`.
- **Streamable HTTP**: run `npx -y parspack-mcp --http` and point the client at `http://127.0.0.1:3000/mcp`. Read [Docker and HTTP](#docker-and-http) and the [security notes](docs/en/configuration.md#http-transport) first.
- **Windows:** if your client cannot start `npx`, use `"command": "cmd"` with `"args": ["/c", "npx", "-y", "parspack-mcp"]`.

## Safety at a glance

| Setting | Default | Effect |
|---|---|---|
| `PARSPACK_READ_ONLY=true` | off | Only side-effect-free GET operations. Wins over everything else. |
| `PARSPACK_ALLOW_DESTRUCTIVE=true` | off | Enables the 71 destructive operations: deletes, power off, rebuild, restore, reset, password changes, … |
| `PARSPACK_ALLOW_BILLING=true` | off | Enables the 31 operations that spend money: orders, registrations, renewals, new VMs, scaling, … |
| `PARSPACK_DRY_RUN=true` | off | Nothing is sent. Tools return the request (method, URL, headers with the token redacted, body). `writes` sends reads and simulates everything else. |
| `PARSPACK_DENY_OPERATIONS` | empty | Comma-separated operation names or globs (e.g. `server_destroy_*,cdn_order`) that are always blocked, whatever else is allowed. |
| `PARSPACK_PRODUCTS` | all | Load only some products, e.g. `cdn,server`. |

Some operations are gated by argument instead: `server_initiate_a_vm_action` always allows `reboot`, but `rebuild` needs the destructive flag and `resize` needs the billing flag. Six GET endpoints change state (for example `hosting_restore_backup`), and they are treated as writes. Classification is a guard rail, not a guarantee. Give your token only the permissions it needs. Full details: [Safety](docs/en/safety.md).

## Tool modes

| Mode | Tools exposed | Best for |
|---|---|---|
| `auto` (default) | `full` if at most `PARSPACK_AUTO_MAX_TOOLS` (100) generated tools would be enabled, otherwise `compact` | Everyone. You get the right mode without thinking about it. |
| `full` | One tool per operation, plus the curated tools: 394 with defaults and all products | A few products, or clients that handle big tool lists well |
| `compact` | 10: `parspack_search_operations`, `parspack_describe_operation`, `parspack_call_operation`, `parspack_list_products_and_tags` and the 6 curated tools | All products at once, clients with tool limits, small contexts |

With the default settings and all six products, `auto` picks compact mode (388 operations would be enabled). `PARSPACK_PRODUCTS=server` gives full mode (33 tools plus curated tools). The reasoning is in [Tool modes](docs/en/tool-modes.md).

## Curated tools

| Tool | What it does |
|---|---|
| `parspack_account_overview` | One call that summarises VMs, CDN zones, SSL orders, domains, hosting services and PaaS apps. A product that fails (for example a 403) is reported with a hint. The rest still come back. |
| `parspack_list_all` | Fetches every page of any read-only list operation and merges the results. |
| `parspack_wait_for_action` | Polls a Cloud Server (or reserved-IP) action until it completes or errors, with a timeout. |
| `parspack_find_vm` | Finds VMs by name, id or IP (including reserved IPs). |
| `parspack_find_zone` | Resolves a domain, subdomain or URL to its CDN zone and `zone_uuid`. |
| `parspack_upsert_dns_record` | Creates or updates a CDN DNS record set in one call. Removing extra records needs the destructive flag. |

Curated tools go through the same gates as the operations they call. In read-only mode, for example, `parspack_upsert_dns_record` is not registered.

## Products

| Product | Prefix | Tools | Read-only | Destructive | Billable | Guide |
|---|---|---:|---:|---:|---:|---|
| Cloud Server | `server_` | 44 | 24 | 9 | 2 | [cloud-server.md](docs/en/products/cloud-server.md) |
| CDN | `cdn_` | 108 | 49 | 13 | 1 | [cdn.md](docs/en/products/cdn.md) |
| SSL | `ssl_` | 11 | 6 | 1 | 1 | [ssl.md](docs/en/products/ssl.md) |
| Domains | `domain_` | 34 | 14 | 2 | 8 | [domains.md](docs/en/products/domains.md) |
| Hosting | `hosting_` | 162 | 73 | 25 | 15 | [hosting.md](docs/en/products/hosting.md) |
| PaaS | `paas_` | 131 | 63 | 21 | 4 | [paas.md](docs/en/products/paas.md) |
| **Total** | | **490** | **229** | **71** | **31** | [tools reference](docs/tools-reference.md) |

Every tool, grouped by product and section, is listed in the auto-generated [tools reference](docs/tools-reference.md).

## Docker and HTTP

```bash
# from the repository root
docker build -t parspack-mcp .

# stdio (for clients that launch the container themselves):
docker run -i --rm -e PARSPACK_API_TOKEN=your-token parspack-mcp

# Streamable HTTP on localhost only, with a bearer token for clients:
docker run --rm -p 127.0.0.1:3000:3000 \
  -e PARSPACK_API_TOKEN=your-token \
  -e PARSPACK_TRANSPORT=http -e PARSPACK_HTTP_HOST=0.0.0.0 \
  -e PARSPACK_HTTP_AUTH_TOKEN=a-long-random-secret \
  parspack-mcp
```

The image is multi-stage and runs as the unprivileged `node` user. Over HTTP, anyone who can reach the port can act with your Parspack token, so the server binds to `127.0.0.1` by default and refuses to listen on any other address without `PARSPACK_HTTP_AUTH_TOKEN`. See [Configuration → HTTP transport](docs/en/configuration.md#http-transport).

## Documentation

| English | فارسی |
|---|---|
| [Getting started](docs/en/getting-started.md) | [شروع به کار](docs/fa/getting-started.md) |
| [Configuration](docs/en/configuration.md) | [پیکربندی](docs/fa/configuration.md) |
| [Safety model](docs/en/safety.md) | [مدل ایمنی](docs/fa/safety.md) |
| [Tool modes and curated tools](docs/en/tool-modes.md) | [حالت‌های ابزار](docs/fa/tool-modes.md) |
| [Examples](docs/en/examples.md) | [نمونه‌ها](docs/fa/examples.md) |
| [Troubleshooting](docs/en/troubleshooting.md) | [رفع اشکال](docs/fa/troubleshooting.md) |
| [FAQ](docs/en/faq.md) | [پرسش‌های متداول](docs/fa/faq.md) |
| Products: [Cloud Server](docs/en/products/cloud-server.md), [CDN](docs/en/products/cdn.md), [SSL](docs/en/products/ssl.md), [Domains](docs/en/products/domains.md), [Hosting](docs/en/products/hosting.md), [PaaS](docs/en/products/paas.md) | محصولات: [سرور ابری](docs/fa/products/cloud-server.md)، [CDN](docs/fa/products/cdn.md)، [SSL](docs/fa/products/ssl.md)، [دامنه](docs/fa/products/domains.md)، [هاست](docs/fa/products/hosting.md)، [PaaS](docs/fa/products/paas.md) |
| [Tools reference](docs/tools-reference.md) | [مرجع ابزارها](docs/tools-reference.fa.md) |

Also: [CHANGELOG](CHANGELOG.md) · [CONTRIBUTING](https://github.com/nazarisina/parspack-mcp/blob/main/CONTRIBUTING.md) · [SECURITY](https://github.com/nazarisina/parspack-mcp/blob/main/SECURITY.md) · the companion command-line client [parspack-cli](https://github.com/nazarisina/parspack-mcp/tree/main/packages/cli#readme)

## Development

The repository is an npm-workspaces monorepo. This package lives in `packages/mcp`; the spec, generator, HTTP client, safety gates and curated logic live in the private `packages/core` and are bundled into `dist/index.js` at build time.

```bash
npm install                    # at the repository root
npm run build -w parspack-mcp  # spec -> operations.json, typecheck, bundle -> packages/mcp/dist/
npm test -w parspack-mcp       # unit, mocked-API, stdio and HTTP tests
npm run docs -w parspack-mcp   # regenerates docs/tools-reference.md and .fa.md
npm start -w parspack-mcp      # stdio server;  npm run start:http -w parspack-mcp for Streamable HTTP
```

| Path | Contents |
|---|---|
| `packages/core/specs/all-api.openapi.yaml` | Parspack's merged OpenAPI 3.0.3 spec (source of truth) |
| `packages/core/scripts/generate.ts` | Spec → `generated/operations.json` (names, schemas, descriptions, classification) |
| `packages/core/src/classify.ts` | Destructive, billable and read-only rules with reviewed override lists |
| `packages/core/src/http.ts`, `gating.ts`, `curated.ts` | Requests, auth, retries, dry-run, error hints; safety gates and deny list; curated logic shared with the CLI |
| `packages/mcp/scripts/docs.ts` | Catalog → `docs/tools-reference*.md` |
| `packages/mcp/src/tools.ts`, `curated.ts` | Full / compact / auto tool sets and the curated tool definitions |
| `packages/mcp/src/resources.ts`, `prompts.ts` | MCP resources and prompts |
| `packages/mcp/src/server.ts`, `http-server.ts`, `index.ts` | MCP server, Streamable HTTP transport, entry point |

To refresh the spec and adjust the classification, see [CONTRIBUTING.md](https://github.com/nazarisina/parspack-mcp/blob/main/CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE). Unofficial and not affiliated with Parspack.
