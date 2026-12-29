# Multi-tenant mode

[فارسی](../fa/multi-tenant.md) · [Docs home](../../README.md)

New in 0.2.0. One HTTP server serves many users, each with their own Parspack tokens. The server holds **no** Parspack token: every request carries its user's tokens in headers, and gets its own configuration and its own MCP server instance. Nothing tenant-specific outlives the request except pending [confirmations](confirmation.md), which are keyed by a fingerprint of the credential and hold no token.

Use it behind a chat front end (for example LibreChat with per-user MCP variables) or as a shared endpoint for a team. For one person on one machine, the normal stdio mode is simpler.

```bash
PARSPACK_HTTP_AUTH_TOKEN="$(openssl rand -hex 32)" \
  npx -y parspack-mcp --http --multi-tenant --host 0.0.0.0 --port 3000
```

## Headers

| Header | Fills | Notes |
|---|---|---|
| `X-Parspack-Token` | `PARSPACK_API_TOKEN` | the universal token |
| `X-Parspack-Token-Server` | `PARSPACK_SERVER_TOKEN` | per-product tokens win over the universal one |
| `X-Parspack-Token-Cdn` | `PARSPACK_CDN_TOKEN` | |
| `X-Parspack-Token-Ssl` | `PARSPACK_SSL_TOKEN` | |
| `X-Parspack-Token-Domain` | `PARSPACK_DOMAIN_TOKEN` | |
| `X-Parspack-Token-Hosting` | `PARSPACK_HOSTING_TOKEN` | |
| `X-Parspack-Token-Paas` | `PARSPACK_PAAS_TOKEN` | |
| `X-Parspack-Read-Only` | read-only for this request | only `true` counts, and it only narrows; a header can never widen a gate |
| `X-Parspack-Lang` | `Accept-Language` | `fa` or `en`, so API messages come in the user's language |
| `X-Parspack-User` | rate-limit and log key | an opaque id from the front end; never used for authorization |
| `Authorization` | depends on the deployment | see below |

Token values are trimmed and a `Bearer ` prefix is dropped. An empty value, or an unresolved template such as `{{PARSPACK_TOKEN}}`, `${PARSPACK_TOKEN}` or `<token>`, counts as absent, so a front end that sends the placeholder of an empty field is harmless. From 0.2.1 the "no token" words `-`, `none`, `ندارم` and `نیست` (trimmed, any case) count as absent too. A value longer than 4096 characters or with a line break is rejected with HTTP 400; the error names the header, never the value.

A tenant can set nothing else: base URLs, gates, the deny list and every other option come from the server's environment.

A request without any token is valid: `initialize`, `tools/list`, search, describe and resources work, so a client can connect before the user has entered a token. A tool call that needs a token returns the text of `PARSPACK_CREDENTIAL_HINT` (default: *No Parspack token for the &lt;product&gt; API in this session. Add your token in the assistant's settings; …*) and sends nothing.

## Two deployments

- **Gateway** (`PARSPACK_HTTP_AUTH_TOKEN` set): every request must send `Authorization: Bearer <PARSPACK_HTTP_AUTH_TOKEN>`. That header is only ever the gateway secret, never a Parspack token. Use this behind a front end you run.
- **Open** (no gateway secret; on a non-loopback address only with `PARSPACK_HTTP_ALLOW_OPEN=true`): anyone who can reach the port can connect, and `Authorization: Bearer <token>` is accepted as an alias of `X-Parspack-Token`, for clients that cannot send custom headers (claude.ai and Claude Desktop custom connectors). An explicit `X-Parspack-Token` wins.

The role of `Authorization` is fixed by the server's configuration, never guessed per request.

## Startup refusals

The server does not start in multi-tenant mode (exit code 1) when:

- any Parspack credential is in its environment (`PARSPACK_API_TOKEN`, `PARSPACK_<PRODUCT>_TOKEN`, `PARSPACK_PAAS_API_KEY`, …): there is no server-side token. `PARSPACK_HTTP_AUTH_TOKEN` and `PARSPACK_CONFIRM_SECRET` are allowed;
- `PARSPACK_SHOW_SECRETS=true`: redaction cannot be turned off for other people's accounts;
- the transport is stdio (add `--http`);
- `PARSPACK_CONFIRM_MODE=off`;
- the bind address is not loopback and neither `PARSPACK_HTTP_AUTH_TOKEN` nor `PARSPACK_HTTP_ALLOW_OPEN=true` is set.

## Identity, rate limits and logs

Each request's credentials are reduced to a **tenant key**: an HMAC-SHA256 of the tokens with a per-process secret, first 16 hex characters. It identifies the tenant for rate limits, concurrency caps, logs and confirmation ownership, and reveals nothing about the tokens. With `X-Parspack-User`, the user id is added to the rate-limit key, so two users sharing a token do not starve each other.

| Limit | Default | On excess |
|---|---|---|
| `PARSPACK_RATE_CALLS_PER_MIN` | 60 tool calls per tenant per minute | tool error `Rate limit: too many calls from this session; wait N s.` |
| `PARSPACK_RATE_WRITES_PER_MIN` | 20 executed changes per tenant per minute | tool error |
| `PARSPACK_RATE_ANON_PER_MIN` | 30 requests per client IP per minute without a token | HTTP 429 with `Retry-After` |
| `PARSPACK_MAX_CONCURRENT` | 64 in-flight requests, whole process | HTTP 503 with `Retry-After: 1` |
| `PARSPACK_MAX_CONCURRENT_PER_TENANT` | 4 in-flight tool calls per tenant | tool error |
| `PARSPACK_MAX_WAIT_SECONDS` | 120 s for `parspack_wait_for_action` | the wait is shortened and says so |

Rate-limit errors are tool results (JSON-RPC 200), so the client shows them to the model. Behind a reverse proxy you control, set `PARSPACK_TRUST_PROXY=true` so the client IP comes from `X-Real-IP` or the last `X-Forwarded-For` hop.

`PARSPACK_DEBUG=true` is allowed: in multi-tenant mode a debug line carries the method, path, status, duration and tenant key only. Query strings and request bodies are not logged, and tokens never are.

Buckets and confirmations live in memory. One process serves a public instance; several replicas would need a shared store (not supported yet). If you run replicas anyway, set the same `PARSPACK_CONFIRM_SECRET` on each and route a user's requests to one replica.

## Every response

`Cache-Control: no-store` is set on every HTTP response, so no proxy caches one tenant's answer for another.

## Example: a LibreChat-style front end

```yaml
mcpServers:
  parspack:
    type: streamable-http
    url: http://parspack-mcp:3000/mcp
    headers:
      Authorization: "Bearer ${PARSPACK_GATEWAY_TOKEN}"
      X-Parspack-Token: "{{PARSPACK_TOKEN}}"
      X-Parspack-Token-Cdn: "{{PARSPACK_CDN_TOKEN}}"
      X-Parspack-Lang: fa
      X-Parspack-User: "{{LIBRECHAT_USER_ID}}"
```

(The variable syntax depends on the front end; check its documentation.)

LibreChat v0.8.9 has no optional `customUserVars`: if any declared field is empty (saving `""` counts as empty), the server is not initialised at all (`failureReason: missing_custom_user_vars`). Ask users to type `-` in the fields they do not use; the server treats it as no token. `-` and `none` pass through every front end; the Persian words `ندارم` and `نیست` are accepted too, but some HTTP clients (Node's fetch among them) refuse non-Latin characters in a header, so `-` is the safe choice.

## Container image

From 0.2.0 the image is published as `ghcr.io/nazarisina/parspack-mcp:<version>` (amd64 and arm64). Health check: `GET /healthz`.

```bash
docker run --rm -p 127.0.0.1:3000:3000 \
  -e PARSPACK_TRANSPORT=http -e PARSPACK_HTTP_HOST=0.0.0.0 -e PARSPACK_MULTI_TENANT=true \
  -e PARSPACK_HTTP_AUTH_TOKEN="$(openssl rand -hex 32)" \
  ghcr.io/nazarisina/parspack-mcp:0.2.1
```

See also: [Confirmation](confirmation.md) · [Configuration](configuration.md) · [Safety](safety.md)
