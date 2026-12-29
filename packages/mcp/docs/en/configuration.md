# Configuration

[فارسی](../fa/configuration.md) · [Docs home](../../README.md)

`parspack-mcp` is configured with environment variables, set in your MCP client's `env` block, plus a few CLI flags for the transport. An invalid value stops the server at startup with a clear message on stderr.

Booleans accept `true/false`, `1/0`, `yes/no` and `on/off` (case-insensitive). An unset or empty variable means the default.

## Credentials

`<PRODUCT>` is one of `SERVER`, `CDN`, `SSL`, `DOMAIN`, `HOSTING`, `PAAS`.

| Variable | Default | Description |
|---|---|---|
| `PARSPACK_API_TOKEN` | none | Bearer token used for every product. Needed when a tool is called, not at startup. A pasted `Bearer ` prefix is ignored. |
| `PARSPACK_<PRODUCT>_TOKEN` | none | Bearer token for one product. Overrides `PARSPACK_API_TOKEN` for that product, e.g. `PARSPACK_CDN_TOKEN`. |
| `PARSPACK_PAAS_API_KEY` | none | PaaS API key from *Developer settings*, sent as the `x-api-key` header. Used when `PARSPACK_PAAS_TOKEN` is not set, and preferred over the shared `PARSPACK_API_TOKEN` for PaaS. |

Resolution order for each call: product token → product API key (PaaS only) → shared token. If none is set, the tool returns an error naming the variables to set.

The server never puts a token in tool output. It scrubs every configured token from API responses, error messages, dry-run output and debug logs.

## Products and endpoints

| Variable | Default | Description |
|---|---|---|
| `PARSPACK_PRODUCTS` | all six | Comma-separated products to load: `server,cdn,ssl,domain,hosting,paas`. Unknown names are an error. |
| `PARSPACK_BASE_URL_<PRODUCT>` | from the spec | Replace a product's base URL, e.g. `PARSPACK_BASE_URL_CDN=https://my.parspack.com/cdnapi`. Must be `http(s)://`. Useful for staging or a proxy. |
| `PARSPACK_PAAS_NAMESPACE` | none | Default for the `namespace` header most PaaS operations accept, used when the call does not pass one. (In general, `PARSPACK_<PRODUCT>_<HEADER>` supplies a default for any header parameter.) |
| `PARSPACK_LANG` | `en` | Sent as `Accept-Language`. Use `fa` for Persian messages from the API. |

Default base URLs: Cloud Server `https://my.parspack.com/cserver`, CDN `https://my.parspack.com/cdnapi`, SSL `https://my.parspack.com/sslv2`, Domains and Hosting `https://my.parspack.com`, PaaS `https://my.parspack.com/api/paas`.

## Safety

See [Safety](safety.md) for the full model.

| Variable | Default | Description |
|---|---|---|
| `PARSPACK_READ_ONLY` | `false` | `true`: only side-effect-free GET operations are available. Wins over the two `ALLOW` flags. |
| `PARSPACK_ALLOW_DESTRUCTIVE` | `false` | `true`: enable destructive operations (deletes, power off, rebuild, restore, resets, password changes, …). |
| `PARSPACK_ALLOW_BILLING` | `false` | `true`: enable operations that spend money (orders, registrations, renewals, new VMs, scaling, …). |
| `PARSPACK_DRY_RUN` | `false` | `true` (or `all`): send nothing; every call returns the request it would send (method, URL, headers with credentials redacted, JSON body). `writes`: side-effect-free GETs are sent for real, everything else is simulated, which lets curated tools such as `parspack_upsert_dns_record` plan a change from live data. The safety gates still apply in dry-run mode. |
| `PARSPACK_DENY_OPERATIONS` | empty | Comma-separated operation names or globs (`*`, `?`), e.g. `server_destroy_*,cdn_order`. Matching operations are always blocked, before every other switch (also read-only ones, also inside curated tools). Patterns that match nothing are reported on stderr at startup. See [Deny list](safety.md#deny-list). |

## Confirmation (prepare → confirm)

New in 0.2.0. See [Confirmation](confirmation.md) for the full flow.

| Variable | Default | Description |
|---|---|---|
| `PARSPACK_CONFIRM_MODE` | `risky` | `risky`: billable, destructive and a few disruptive calls (`domain_update_name_servers`, `paas_update_environment_variables`) return a preview and a `confirmation_token` and send nothing; only `parspack_confirm` executes them. `writes`: every call that is not read-only does. `off`: the 0.1.x behaviour (execute directly). Multi-tenant mode refuses `off`. |
| `PARSPACK_CONFIRM_TTL_SECONDS` | `300` | Lifetime of a confirmation token, 30 to 900 seconds. |
| `PARSPACK_CONFIRM_MIN_AGE_MS` | `3000` | Earliest confirmation after the preview, 0 to 30000 ms (`0` disables). Stops a model from previewing and confirming in one breath. |
| `PARSPACK_CONFIRM_MAX_PENDING` | `20` | Live tokens per tenant; the oldest is dropped beyond it. |
| `PARSPACK_CONFIRM_SECRET` | random per process | Key for tenant keys and credential fingerprints, 32+ bytes in hex (`openssl rand -hex 32`). Set it only when several replicas must agree. |

**Changed default in 0.2.0:** `PARSPACK_CONFIRM_MODE=risky` applies in every transport. If you run with `PARSPACK_ALLOW_BILLING=true` or `PARSPACK_ALLOW_DESTRUCTIVE=true`, those calls now return a preview first. To keep the 0.1.x behaviour, set `PARSPACK_CONFIRM_MODE=off` (not allowed in multi-tenant mode).

## Tool mode

See [Tool modes](tool-modes.md).

| Variable | Default | Description |
|---|---|---|
| `PARSPACK_TOOL_MODE` | `auto` | `full`: one tool per operation plus the curated tools. `compact`: search / describe / call / list-products meta-tools plus the curated tools. `auto`: `full` when the number of generated tools that would be enabled is at most `PARSPACK_AUTO_MAX_TOOLS`, otherwise `compact`. |
| `PARSPACK_AUTO_MAX_TOOLS` | `100` | Threshold for `auto`. `0` always picks compact; a large number always picks full. |

## Requests

| Variable | Default | Description |
|---|---|---|
| `PARSPACK_TIMEOUT_MS` | `30000` | Timeout of a single HTTP attempt, in milliseconds. |
| `PARSPACK_MAX_RETRIES` | `3` | Retries on 429/502/503/504 for idempotent requests (0–10). See [Retries](#retries). |
| `PARSPACK_RETRY_BASE_MS` | `500` | Base delay of the exponential backoff, in milliseconds. |
| `PARSPACK_RETRY_MAX_DELAY_MS` | `30000` | Longest wait between attempts. A `Retry-After` longer than this is not waited for; the error is returned with the hint instead. |
| `PARSPACK_MAX_RESPONSE_CHARS` | `200000` | Longer responses are truncated (with a note) before they reach the model. Curated list tools drop items instead of cutting JSON in half. |
| `PARSPACK_MAX_RESPONSE_BYTES` | `16777216` | Largest API response body that is read (16 MiB). A bigger body is abandoned with an error and a hint, so a runaway response cannot exhaust memory. |
| `PARSPACK_DEBUG` | `false` | `true`: log each request, response status, duration, retry and tool call to **stderr**, with tokens redacted. stdout is never used, because it carries the MCP protocol in stdio mode. |
| `PARSPACK_SHOW_SECRETS` | `false` | Secrets in API responses are replaced with `"[REDACTED]"` before a tool result reaches the model: values of fields named like a private key, password, secret, token, API key or credential, and any PEM private key (also base64-encoded) in any string. Examples: the private key of a CDN edge certificate, the hosting account password from `hosting_host_detail`, CMS database passwords. Public certificates stay visible. `true` returns them in clear text and logs a warning to stderr at startup; only use it when the model really needs the secret. |

### Retries

Only requests that are safe to repeat are retried, with exponential backoff and jitter (a random delay between d/2 and d, where d = base × 2^attempt, capped), or exactly the `Retry-After` the API sends:

- side-effect-free GETs: on 429, 502, 503, 504;
- PUT and DELETE: only on 429 and 503, where the server signals it did not process the request (a 502/504 from a gateway may hide a request that was applied, and several PUT endpoints are actions such as restarts);
- POST, GETs with side effects, and billable operations: never.

A side-effect-free GET whose connection fails before any response (ECONNRESET, ECONNREFUSED, EPIPE, ETIMEDOUT, EAI_AGAIN) is retried the same way. Timeouts are not retried: the server may still be working on the request. Redirects are never followed, so the token is never sent to another address.

## Transport

| Variable | Flag | Default | Description |
|---|---|---|---|
| `PARSPACK_TRANSPORT` | `--stdio` / `--http` | `stdio` | `stdio` for clients that launch the server; `http` for Streamable HTTP. |
| `PARSPACK_HTTP_HOST` | `--host H` | `127.0.0.1` | Address to bind in HTTP mode. |
| `PARSPACK_HTTP_PORT` | `--port N` | `3000` | Port in HTTP mode. `0` picks a free port (printed on stderr). |
| `PARSPACK_HTTP_AUTH_TOKEN` | none | none | When set (16+ characters), every HTTP request must send `Authorization: Bearer <value>`. Required for any non-loopback host (in multi-tenant mode, unless `PARSPACK_HTTP_ALLOW_OPEN=true`). |
| `PARSPACK_MULTI_TENANT` | `--multi-tenant` | `false` | Tokens come from request headers only, one tenant per request. HTTP only. See [Multi-tenant mode](multi-tenant.md). |

Other flags: `--help` / `-h` prints usage, `--version` / `-v` prints the version, `--catalog` prints the operation catalog as JSON (`name`, `product`, `method`, `path`, `server`, `readOnly`, `destructive`, `billable`) and exits. CLI flags win over environment variables.

### Multi-tenant mode and rate limits

These apply to the HTTP transport. The rate limits are off by default in single-tenant mode and on in multi-tenant mode; see [Multi-tenant mode](multi-tenant.md).

| Variable | Default (single / multi-tenant) | Description |
|---|---|---|
| `PARSPACK_HTTP_ALLOW_OPEN` | `false` | Multi-tenant only: allow a non-loopback bind without `PARSPACK_HTTP_AUTH_TOKEN`. `Authorization: Bearer <token>` is then accepted as the tenant's Parspack token. |
| `PARSPACK_CREDENTIAL_HINT` | none / a default text | Text of the error when a call needs a token the request did not send. `<product>` is replaced with the product name. |
| `PARSPACK_MAX_WAIT_SECONDS` | `3600` / `120` | Upper bound for `parspack_wait_for_action`'s `timeout_seconds`; longer requests are lowered and say so. |
| `PARSPACK_RATE_CALLS_PER_MIN` | `0` / `60` | Tool calls per tenant per minute (`0` = off). |
| `PARSPACK_RATE_WRITES_PER_MIN` | `0` / `20` | Executed non-read-only calls per tenant per minute. |
| `PARSPACK_RATE_ANON_PER_MIN` | `0` / `30` | Requests per client IP per minute when no token is sent (HTTP 429 beyond it). |
| `PARSPACK_MAX_CONCURRENT` | `0` / `64` | In-flight HTTP requests for the whole process (HTTP 503 with `Retry-After: 1` beyond it). |
| `PARSPACK_MAX_CONCURRENT_PER_TENANT` | `0` / `4` | In-flight tool calls per tenant. |
| `PARSPACK_TRUST_PROXY` | `false` | Take the client IP from `X-Real-IP` or the last `X-Forwarded-For` hop. Only behind a proxy you control. |

### HTTP transport

```bash
npx -y parspack-mcp --http --port 3000
# MCP endpoint: http://127.0.0.1:3000/mcp   health check: GET /healthz
```

The HTTP server is stateless: each POST to `/mcp` is handled by a fresh MCP server instance and answered with JSON. There are no sessions, no server-initiated stream, and GET/DELETE on `/mcp` return 405.

**Security implications.** Over HTTP, the server acts with *your* Parspack token for whoever can reach the port.

- **Loopback by default.** It binds to `127.0.0.1`, so only processes on the same machine can connect.
- **Remote binding requires a token.** It refuses to start on any other address (for example `0.0.0.0`) unless `PARSPACK_HTTP_AUTH_TOKEN` is set. Use a long random value, e.g. `openssl rand -hex 32`. The comparison is constant-time.
- **DNS-rebinding protection.** On a loopback address, requests whose `Host` header is not a loopback name, or that come from a non-loopback browser `Origin`, are rejected with 403. A malicious web page therefore cannot drive the server through your browser.
- **No TLS.** The server speaks plain HTTP. To expose it beyond localhost, put it behind a TLS-terminating reverse proxy, keep `PARSPACK_HTTP_AUTH_TOKEN` set, and combine it with `PARSPACK_READ_ONLY=true` or a least-privilege Parspack token where you can.
- The safety gates work the same over HTTP as over stdio.

## Docker

```bash
docker build -t parspack-mcp .

# stdio: the client launches the container
docker run -i --rm -e PARSPACK_API_TOKEN=your-token parspack-mcp

# HTTP: publish on localhost only; inside the container bind 0.0.0.0 (an auth token is then required)
docker run --rm -p 127.0.0.1:3000:3000 \
  -e PARSPACK_API_TOKEN=your-token \
  -e PARSPACK_TRANSPORT=http -e PARSPACK_HTTP_HOST=0.0.0.0 \
  -e PARSPACK_HTTP_AUTH_TOKEN="$(openssl rand -hex 32)" \
  parspack-mcp
```

Client config for the stdio container:

```json
{
  "mcpServers": {
    "parspack": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "-e", "PARSPACK_API_TOKEN", "-e", "PARSPACK_READ_ONLY", "parspack-mcp"],
      "env": { "PARSPACK_API_TOKEN": "your-token", "PARSPACK_READ_ONLY": "true" }
    }
  }
}
```

(`-e NAME` without a value passes the variable through from the client's `env`, which keeps the token out of the argument list.)

The image is multi-stage (build on `node:22-slim`, run on `node:22-alpine`), contains only production dependencies and the compiled output, and runs as the unprivileged `node` user.

## Examples

Read-only exploration of everything:

```bash
PARSPACK_API_TOKEN=… PARSPACK_READ_ONLY=true
```

Day-to-day CDN and DNS work, no deletes, no spending:

```bash
PARSPACK_API_TOKEN=… PARSPACK_PRODUCTS=cdn,domain
```

Cloud Server operations including power off and rebuild, with request logging:

```bash
PARSPACK_API_TOKEN=… PARSPACK_PRODUCTS=server PARSPACK_ALLOW_DESTRUCTIVE=true PARSPACK_DEBUG=true
```

Plan changes against live data without applying them:

```bash
PARSPACK_API_TOKEN=… PARSPACK_DRY_RUN=writes PARSPACK_ALLOW_DESTRUCTIVE=true
```

Separate tokens per product, PaaS with an API key and a default namespace:

```bash
PARSPACK_CDN_TOKEN=… PARSPACK_HOSTING_TOKEN=… PARSPACK_PAAS_API_KEY=… PARSPACK_PAAS_NAMESPACE=my-project
```
