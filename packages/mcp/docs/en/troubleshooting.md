# Troubleshooting

[فارسی](../fa/troubleshooting.md) · [Docs home](../../README.md)

Start by turning on debug logging: set `PARSPACK_DEBUG=true` and look at your client's MCP log (Claude Desktop: *Settings → Developer → Open logs*; Claude Code: `claude --debug` or `/mcp`). Logs go to stderr only, never into the MCP protocol stream, and your token is redacted.

## The server does not start or shows no tools

| Symptom | Cause and fix |
|---|---|
| `spawn npx ENOENT` | Node.js is not on the PATH the client sees. Install Node.js 18+ (20 or newer recommended) and restart the client. On macOS GUI apps, use the absolute path to `npx` (`which npx`). |
| Windows: server never connects | Some clients cannot start `npx` directly on Windows. Use `"command": "cmd", "args": ["/c", "npx", "-y", "parspack-mcp"]`. |
| First start takes a minute or times out | npx downloads the package on first run. Wait and retry, or install once globally: `npm install -g parspack-mcp`, then use `"command": "parspack-mcp"`. |
| `npx github:nazarisina/parspack-mcp` fails with `Permission denied (publickey)` | npm tries SSH for `github:` shorthands. Use the release URL above instead, which needs no git or SSH. To build from source, clone the repo and run `npm install && npm run build`, then point your client at `node /path/to/parspack-mcp/packages/mcp/dist/index.js`. |
| `Configuration error: …` on stderr | An environment variable has an invalid value (for example `PARSPACK_PRODUCTS=vps`, `PARSPACK_TOOL_MODE=small`, `PARSPACK_HTTP_PORT=abc`). The message names the variable and the valid values; see [configuration](configuration.md). |
| Only about 10 tools appear | That is compact mode, chosen automatically when many operations are enabled. It is expected; see [tool modes](tool-modes.md). Set `PARSPACK_TOOL_MODE=full` or limit `PARSPACK_PRODUCTS` if you want one tool per operation. |
| An operation is missing | It is gated. Destructive operations need `PARSPACK_ALLOW_DESTRUCTIVE=true`, billable ones `PARSPACK_ALLOW_BILLING=true`, and `PARSPACK_READ_ONLY=true` hides all writes. In compact mode, search with `include_disabled: true` to see why. |

## API errors

Every error the assistant sees includes the operation, HTTP status, method and URL, a hint, and the API's own message.

| Status | Meaning and fix |
|---|---|
| `Missing PARSPACK_API_TOKEN` | No token configured. Create one in the Parspack panel (*Profile → API*) and set `PARSPACK_API_TOKEN` in the client's `env` block. |
| 401 Unauthorized | The token is wrong, expired or revoked, or the call came from an IP outside the token's allowed IPs (Parspack answers 401, not 403, for that). Check for extra spaces or quotes; if your token has allowed IPs, add this server's IP; otherwise create a new token. |
| 403 Forbidden | The token is valid but not allowed: the product is not active on your account, the token lacks access, or your IP is not allowed. `parspack_account_overview` shows which products respond. |
| 404 Not Found | The id, uuid or domain does not exist (or belongs to another product). Look it up first with a list or `parspack_find_vm` / `parspack_find_zone`. |
| 422 Unprocessable | Validation failed. The error lists the fields and messages; fix the arguments. `parspack_describe_operation` shows the schema. |
| 429 Too Many Requests | Rate limited. Safe reads are retried automatically (respecting `Retry-After`); if it persists, slow down or raise `PARSPACK_RETRY_MAX_DELAY_MS`. |
| 5xx / timeout | Parspack-side or network issue. Reads are retried with backoff; writes are not (to avoid doing them twice), so check the resource's state before retrying a write. Raise `PARSPACK_TIMEOUT_MS` for slow operations. |

## Responses are cut off

Large responses are truncated at `PARSPACK_MAX_RESPONSE_CHARS` (default 200,000) with a note. Use filters or `per_page`, ask for one page at a time, or raise the limit. `parspack_list_all` returns the merged items and tells you how to continue if it stops at `max_pages`.

## Persian vs English messages

Some APIs return messages in Persian. Set `PARSPACK_LANG=en` (default) or `fa` to choose the `Accept-Language` header.

## HTTP transport

| Symptom | Fix |
|---|---|
| `EADDRINUSE` | The port is taken. Use `--port 3001` or `PARSPACK_HTTP_PORT`. |
| 401 | `PARSPACK_HTTP_AUTH_TOKEN` is set; send `Authorization: Bearer <token>`. |
| 403 | The `Host` or `Origin` header is not loopback while binding to loopback (DNS-rebinding protection). Connect via `127.0.0.1` / `localhost`. |
| Refuses to start on `0.0.0.0` | Binding to a non-loopback address requires `PARSPACK_HTTP_AUTH_TOKEN` (at least 16 characters). |
| 405 on GET `/mcp` | The server is stateless and only accepts POST on `/mcp`. Use a Streamable HTTP client. `/healthz` answers GET. |

## Still stuck?

Open an issue with your client, OS, Node version, the settings you use (never your token) and the debug log: <https://github.com/nazarisina/parspack-mcp/issues>. For security problems see [SECURITY.md](https://github.com/nazarisina/parspack-mcp/blob/main/SECURITY.md).
