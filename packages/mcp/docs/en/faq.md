# FAQ

[فارسی](../fa/faq.md) · [Docs home](../../README.md)

**Is this an official Parspack product?**
No. `parspack-mcp` is an unofficial, community project and is not affiliated with or endorsed by Parspack. It uses Parspack's public APIs as documented at <https://docs.parspack.com>.

**What does it cost?**
The server is free and open source (MIT). API calls are billed by Parspack like any other use of your account; operations that spend money are disabled unless you set `PARSPACK_ALLOW_BILLING=true`.

**Where is my token stored? Is it sent to the AI model?**
The token stays in your MCP client's configuration and in the server process. It is only sent to Parspack's API over HTTPS. It is never included in tool results, error messages, dry-run output or debug logs (they are redacted). The model sees API responses, so treat what your account returns (IPs, domain names, …) as shared with your AI provider.

**Can the assistant delete my servers?**
Not by default. Destructive operations (delete, rebuild, reset, purge, …; 71 in total) are hidden unless you set `PARSPACK_ALLOW_DESTRUCTIVE=true`. Even then, since 0.2.0 a destructive call first returns a preview (what will be deleted, the exact request) and a token, and only `parspack_confirm` executes it after you approve. For a look-only setup use `PARSPACK_READ_ONLY=true`. See [safety](safety.md) and [confirmation](confirmation.md).

**Since 0.2.0 the assistant shows a preview instead of creating my VM. Why?**
Billable and destructive calls now go through prepare → confirm by default (`PARSPACK_CONFIRM_MODE=risky`). The assistant should show you the preview and the price and wait for your yes, then call `parspack_confirm`. To get the 0.1.x behaviour back, set `PARSPACK_CONFIRM_MODE=off`. See [confirmation](confirmation.md#migrating-from-01x).

**Can I see the price before ordering?**
Often, yes: the preview of a billable call carries a `quote` from Parspack's own pricing endpoints (VM sizes, hosting orders, file scans, daily backups, host changes, domain registration, renewal and transfer). For other orders it says that no automatic quote is available and which read operation shows the price.

**Can I try things without changing anything?**
Yes: `PARSPACK_DRY_RUN=true` simulates every call, and `PARSPACK_DRY_RUN=writes` sends real reads but simulates writes. The assistant gets back the exact request that would have been sent.

**Why do I only see about 10 tools?**
With all products enabled, the server uses compact mode (search, describe, call, plus curated tools) to save context. Limit `PARSPACK_PRODUCTS` or set `PARSPACK_TOOL_MODE=full` to get one tool per operation. See [tool modes](tool-modes.md).

**Which clients does it work with?**
Any MCP client that supports stdio servers: Claude Desktop, Claude Code, Cursor, VS Code (Copilot agent mode), Windsurf, Cline, Zed, Continue and others. With `--http` it also serves Streamable HTTP for clients and gateways that need a URL.

**Which Parspack products are covered?**
Cloud Server, CDN (including DNS), SSL, Domains, Hosting and PaaS: all 490 operations in Parspack's public OpenAPI spec. See the [tools reference](../tools-reference.md).

**An API changed or a new endpoint is missing. What do I do?**
Tools are generated from Parspack's OpenAPI spec. Refreshing the spec and regenerating takes a few minutes; see [CONTRIBUTING.md](https://github.com/nazarisina/parspack-mcp/blob/main/CONTRIBUTING.md), or open an issue.

**Can I use several Parspack accounts?**
Yes: add the server twice under different names in your client, each with its own `PARSPACK_API_TOKEN` (and, if you like, different products or safety settings).

**Can I run it on a server for my team?**
Yes, with `--http` or the Docker image. Bind to loopback behind a reverse proxy, or set `PARSPACK_HTTP_AUTH_TOKEN`; everyone who can reach it acts with the configured Parspack token, so treat it like that token. See [configuration](configuration.md#http-transport).

If each person should use their own Parspack token, run it in [multi-tenant mode](multi-tenant.md) (`--http --multi-tenant`): the server holds no token, every request brings its own in headers, and requests never see each other's tokens or data.

**Does it work in Persian?**
The documentation is available in Persian ([README.fa.md](../../README.fa.md)). Set `PARSPACK_LANG=fa` to ask the APIs for Persian messages. Tool descriptions stay in English because they come from the spec, but you can talk to your assistant in Persian.
