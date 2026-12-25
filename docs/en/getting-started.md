# Getting started

[فارسی](../fa/getting-started.md) · [Docs home](../../README.md)

This guide takes you from nothing to a first working call: create a Parspack API token, add `parspack-mcp` to your AI client, and ask your first question.

> `parspack-mcp` is an unofficial community project, not affiliated with Parspack.

## 1. Requirements

- **Node.js 18 or newer** (`node --version`). The client starts the server with `npx`, which ships with Node.js.
- **A Parspack account** with at least one product (Cloud Server, CDN, SSL, Domains, Hosting or PaaS).
- **An MCP client**: Claude Desktop, Claude Code, Cursor, VS Code (Copilot agent mode), Windsurf, or any other client that supports MCP.

Docker is an alternative to Node.js; see [Configuration → Docker](configuration.md#docker).

## 2. Create an API token

1. Sign in to the Parspack panel at <https://my.parspack.com>.
2. Open your dashboard and click **Generate API token**. The API docs describe the same flow ("visit your dashboard and click Generate API token").
3. Grant the permissions you need. Domains and Hosting tokens carry **per-route permissions** and an optional **IP allowlist**. A missing permission returns HTTP 403 later, and the server tells you so with a hint.
4. Copy the token and keep it somewhere safe. You will put it in `PARSPACK_API_TOKEN`.

Tips:

- **Least privilege.** For exploration, a token with read permissions plus `PARSPACK_READ_ONLY=true` is the safest setup.
- **One token for everything, or one per product.** `PARSPACK_API_TOKEN` is used for every product. `PARSPACK_CDN_TOKEN`, `PARSPACK_SERVER_TOKEN` and so on override it for a single product.
- **PaaS API keys.** PaaS also accepts an API key from the panel's *Developer settings*, sent as `x-api-key`. Set it in `PARSPACK_PAAS_API_KEY`.
- The token is read **when a tool is called**, not at startup, so the server starts and lists its tools even without one.

## 3. Add the server to your client

The command is always the same:

```bash
npx -y https://github.com/nazarisina/parspack-mcp/releases/latest/download/parspack-mcp.tgz
```

The package is not on npm yet, so `npx` installs the prebuilt package from the latest GitHub release. No git, SSH key or build step is needed. Once the package is published, `npx -y parspack-mcp` will work too.

**Claude Code** (one command):

```bash
claude mcp add parspack -e PARSPACK_API_TOKEN=your-token -e PARSPACK_READ_ONLY=true -- npx -y https://github.com/nazarisina/parspack-mcp/releases/latest/download/parspack-mcp.tgz
```

**Claude Desktop, Cursor, Windsurf** (JSON config):

```json
{
  "mcpServers": {
    "parspack": {
      "command": "npx",
      "args": ["-y", "https://github.com/nazarisina/parspack-mcp/releases/latest/download/parspack-mcp.tgz"],
      "env": {
        "PARSPACK_API_TOKEN": "your-token",
        "PARSPACK_READ_ONLY": "true"
      }
    }
  }
}
```

Config file locations, the VS Code format and the Windows `cmd /c` variant are in the [README](../../README.md#client-setup). Restart the client after you edit its config.

## 4. Check that it works

In your client's MCP / tools panel you should see the `parspack` server. With all six products enabled it runs in **compact mode** and shows about 10 tools: `parspack_search_operations`, `parspack_describe_operation`, `parspack_call_operation`, `parspack_list_products_and_tags` and the curated `parspack_*` tools. With fewer products (for example `PARSPACK_PRODUCTS=server`) it shows one tool per operation. [Tool modes](tool-modes.md) explains why.

## 5. Your first calls

Try these prompts:

- *"Give me an overview of my Parspack account."* The assistant calls `parspack_account_overview` and gets your VMs, CDN zones, SSL orders, domains, hosting services and PaaS apps in one go. If one product fails (say the token lacks Hosting permissions), you still get the rest, plus a hint for the failure.
- *"Which of my domains expire in the next 60 days?"* Uses `domain_list_domains`, or `parspack_list_all` when there are many pages.
- *"Find the VM with IP 192.0.2.10 and show its size and region."* Uses `parspack_find_vm`.
- *"What's the minimum TLS version on example.com's CDN zone?"* Uses `parspack_find_zone`, then `cdn_index_min_tls_version`.

Behind the scenes, in compact mode the assistant searches (`parspack_search_operations {"query": "list domains"}`), inspects (`parspack_describe_operation`), and calls (`parspack_call_operation {"operation": "domain_list_domains", "arguments": {"perpage": 50}}`).

## 6. Turning on changes

When you are comfortable, remove `PARSPACK_READ_ONLY` to allow ordinary changes such as creating DNS records, updating firewall rules or restarting apps. Two more switches unlock the risky parts:

- `PARSPACK_ALLOW_DESTRUCTIVE=true`: deletes, power off, rebuild, restore, password resets.
- `PARSPACK_ALLOW_BILLING=true`: orders, registrations, renewals, new VMs, scaling.

Want to see what a change would do first? Set `PARSPACK_DRY_RUN=true`: tools return the exact HTTP request (with the token redacted) instead of sending it. Read [Safety](safety.md) before you enable anything risky.

## Next steps

- [Configuration](configuration.md): every environment variable and CLI flag
- [Safety](safety.md): what is gated and recommended setups
- [Examples](examples.md): end-to-end scenarios
- Product guides: [Cloud Server](products/cloud-server.md) · [CDN](products/cdn.md) · [SSL](products/ssl.md) · [Domains](products/domains.md) · [Hosting](products/hosting.md) · [PaaS](products/paas.md)
- [Troubleshooting](troubleshooting.md) if something does not work
