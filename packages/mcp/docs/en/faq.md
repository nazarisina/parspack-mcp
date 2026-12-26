# FAQ

[فارسی](../fa/faq.md) · [Docs home](../../README.md)

**Is this an official Parspack product?**
No. `parspack-mcp` is an unofficial, community project and is not affiliated with or endorsed by Parspack. It uses Parspack's public APIs as documented at <https://docs.parspack.com>.

**What does it cost?**
The server is free and open source (MIT). API calls are billed by Parspack like any other use of your account; operations that spend money are disabled unless you set `PARSPACK_ALLOW_BILLING=true`.

**Where is my token stored? Is it sent to the AI model?**
The token stays in your MCP client's configuration and in the server process. It is only sent to Parspack's API over HTTPS. It is never included in tool results, error messages, dry-run output or debug logs (they are redacted). The model sees API responses, so treat what your account returns (IPs, domain names, …) as shared with your AI provider.

**Can the assistant delete my servers?**
Not by default. Destructive operations (delete, rebuild, reset, purge, …; 71 in total) are hidden unless you set `PARSPACK_ALLOW_DESTRUCTIVE=true`. Even then, each tool is marked with `destructiveHint` so clients can ask for confirmation. For a look-only setup use `PARSPACK_READ_ONLY=true`. See [safety](safety.md).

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

**Does it work in Persian?**
The documentation is available in Persian ([README.fa.md](../../README.fa.md)). Set `PARSPACK_LANG=fa` to ask the APIs for Persian messages. Tool descriptions stay in English because they come from the spec, but you can talk to your assistant in Persian.
