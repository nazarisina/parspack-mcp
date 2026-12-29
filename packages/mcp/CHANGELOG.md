# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.1] - 2026-12-29

### Fixed
- **Multi-tenant mode: "no token" words count as absent.** LibreChat v0.8.9 has no optional `customUserVars`: every declared field must hold a non-empty value (saving `""` counts as missing), or the server is not initialised (`failureReason: missing_custom_user_vars`). Users can now type `-`, `none`, `ندارم` or `نیست` (trimmed, case-insensitive) in the token fields they do not use; like empty values and unresolved templates, these count as no token for that header. A Persian word sent as raw UTF-8 bytes (which Node decodes as Latin-1) is recognised too. `-` is the recommended value, since some HTTP clients refuse non-Latin characters in headers. See `docs/en/multi-tenant.md`.
- **The HTTP 401 hint names the token's IP allowlist.** A Parspack token with allowed IPs answers 401 (not 403) from any other IP; the hint now says "if your token has allowed IPs, add this assistant's IP", and the 403 hint no longer blames the allowlist.

## [0.2.0] - 2026-12-29

### Changed (default): risky calls need confirmation
- **`PARSPACK_CONFIRM_MODE=risky` is the new default, in every transport.** Billable calls, destructive calls, `domain_update_name_servers` and `paas_update_environment_variables` no longer execute on the first call: they return a preview (`confirmation_required`, the exact request with credentials redacted, a price quote where one is available, what is about to change, live-API notes) and a single-use `confirmation_token`, and send nothing. Only the new tool `parspack_confirm` executes them. If you ran 0.1.x with `PARSPACK_ALLOW_BILLING=true` or `PARSPACK_ALLOW_DESTRUCTIVE=true`, those calls now take two steps. **To keep the 0.1.x behaviour, set `PARSPACK_CONFIRM_MODE=off`.** See `docs/en/confirmation.md`.

### Added
- Confirmation protocol (prepare → confirm). `parspack_confirm { confirmation_token, user_approval_quote }` executes exactly the previewed request; a token is bound to the Parspack credential that prepared it, expires (`PARSPACK_CONFIRM_TTL_SECONDS`, default 300), is accepted only after a minimum age (`PARSPACK_CONFIRM_MIN_AGE_MS`, default 3000) and works once (the entry is deleted before the request is sent). Unknown, expired and foreign tokens get one indistinguishable error; more than 5 failed lookups per minute are refused. The safety gates are checked at preview and again at confirmation; the arguments must still build the same request. `parspack_cancel` discards a token. Both tools are registered whenever confirmation is on. `parspack_confirm` carries `destructiveHint: true` and `_meta["anthropic/requiresUserInteraction"] = true` so clients can require human approval for it.
- `PARSPACK_CONFIRM_MODE=writes`: every non-read-only call needs confirmation. `PARSPACK_CONFIRM_MAX_PENDING` (default 20 per tenant), `PARSPACK_CONFIRM_SECRET` (shared fingerprint key for several replicas).
- Price quotes in previews from Parspack's own pricing endpoints: new VMs and resizes (`server_list_all_vm_sizes`), hosting orders, file scans, daily backups and host changes, and domain registration, renewal and transfer (`domain_show_tld_pricing`). Every other billable operation reports `unavailable` with the read operations that show its price.
- For PUT / PATCH / DELETE previews, a short summary of the resource about to change, read from the GET with the same path.
- `parspack_upsert_dns_record`: a plan that deletes records is previewed (`planned_requests`) and needs confirmation; on confirmation the zone is read again and the plan runs only if it is unchanged.
- **Multi-tenant HTTP mode** (`--multi-tenant` / `PARSPACK_MULTI_TENANT=true`): tokens come only from request headers (`X-Parspack-Token`, `X-Parspack-Token-<Product>`; `X-Parspack-Read-Only`, `X-Parspack-Lang`, `X-Parspack-User`), one configuration and one MCP server per request. Empty values and unresolved templates (`{{X}}`, `${X}`, `<X>`) count as absent; oversize or line-break values are rejected with 400 naming the header. In an open deployment (`PARSPACK_HTTP_ALLOW_OPEN=true`, no gateway secret) `Authorization: Bearer <token>` is accepted as the tenant's token. The server refuses to start with a server-side Parspack token, with `PARSPACK_SHOW_SECRETS=true`, over stdio, with `PARSPACK_CONFIRM_MODE=off`, or on a non-loopback address without a gateway secret or `PARSPACK_HTTP_ALLOW_OPEN`. See `docs/en/multi-tenant.md`.
- Rate limits and concurrency caps keyed by a tenant key (an HMAC of the credentials): `PARSPACK_RATE_CALLS_PER_MIN`, `PARSPACK_RATE_WRITES_PER_MIN`, `PARSPACK_RATE_ANON_PER_MIN`, `PARSPACK_MAX_CONCURRENT`, `PARSPACK_MAX_CONCURRENT_PER_TENANT` (off in single-tenant mode, on in multi-tenant mode), `PARSPACK_TRUST_PROXY`.
- `PARSPACK_MAX_WAIT_SECONDS` bounds `parspack_wait_for_action.timeout_seconds` (default 3600; 120 in multi-tenant mode).
- `PARSPACK_CREDENTIAL_HINT`: the text of the "no token" error (a multi-tenant default explains where users enter their token).
- `--catalog` prints the operation catalog as JSON (`name`, `product`, `method`, `path`, `server`, `readOnly`, `destructive`, `billable`) and exits.
- Container image published to `ghcr.io/nazarisina/parspack-mcp:<version>` (amd64 and arm64) on `mcp-v*` releases.

### Changed
- Every HTTP response carries `Cache-Control: no-store`.
- With confirmation on, generated risky tools and `parspack_call_operation` no longer carry `destructiveHint: true` (they can only prepare); `parspack_confirm` does.
- The server instructions and the built-in prompts describe the prepare → confirm flow.
- In multi-tenant mode, `PARSPACK_DEBUG` lines carry method, path, status, duration and the tenant key only (no query strings, no bodies).

### Notes
- Still on `@modelcontextprotocol/sdk` 1.x (spec 2025-11-25, stateless JSON responses). Clients on the 2026-07-28 revision fall back to `initialize`.

## [0.1.4] - 2026-12-27

### Security
- Tool results returned secrets from the API to the model in clear text: the private key of every CDN edge certificate (`cdn_index_ssl_certificate`, base64-encoded PEM), the hosting account password (`hosting_host_detail`), CMS admin and database passwords (`hosting_list_cms`, `hosting_get_cms_detail`), a VM root password (`server_reset_vm_password_using_otp`), a PaaS backup archive password (`paas_prepare_a_backup_download`) and a CI webhook secret (`paas_generate_the_ci_cd_webhook`). Every API response is now redacted before it reaches a tool result or an error message: values of fields named like a private key, password, secret, token, API key or credential become `"[REDACTED]"` (the key stays), at any depth and in arrays, and so does any string containing a PEM private key, also when it is base64-encoded. Public certificates (`BEGIN CERTIFICATE`) stay visible. The curated tools get the same treatment.
- `PARSPACK_SHOW_SECRETS=true` turns redaction off; the server then logs a warning to stderr at startup. Default: redacted.

### Added
- Error hints for failures seen against the live API: hosting orders rejected with HTTP 403 "at least Quarterly" / "under 150000" (a pricing rule: orders under 150,000 T need a quarterly or longer billing cycle; not a token problem); PaaS HTTP 464 "Project Not Found." (create the project / namespace first); `cdn_order` HTTP 422 "There must be one apex A or CNAME record" (include an `@` A or CNAME record in `records`); CDN HTTP 400 "Operation failed!" (no details from Parspack: a plan limit such as rate limiting on the free plan, or an API bug).
- `cdn_order`: the `records` argument now documents that exactly one apex (`@`) A or CNAME record is required.

### Changed
- `cdn_order` and `hosting_create_host_order` wait up to 120 s by default (was 30 s) because orders often take longer; `PARSPACK_TIMEOUT_MS`, when set, still applies to every operation.
- The hint after a timeout or connection error of a write now reads "The request may have been applied; check before retrying", and for billable operations points to the Parspack panel so nothing is ordered twice.

## [0.1.3] - 2026-12-27

### Added
- `PARSPACK_MAX_RESPONSE_BYTES` (default 16 MiB): responses larger than this are not read into memory; the tool returns an error with a hint instead. Previously a huge or endless response body was read completely.
- Safe reads (read-only, non-billable GETs) are retried with backoff after connection errors (`ECONNRESET`, `ECONNREFUSED`, `ETIMEDOUT`, DNS `EAI_AGAIN`, socket closed), like 429 / 502 / 503 / 504. Timeouts and writes are never retried.
- Network errors now carry a hint: timeout (raise `PARSPACK_TIMEOUT_MS`), DNS failure, connection refused, TLS / certificate problems (`NODE_EXTRA_CA_CERTS`), and for writes a reminder that the request may still have been applied.
- Redirects (301 / 302 / 303 / 307 / 308) are reported with a hint about `PARSPACK_BASE_URL_<PRODUCT>`; they are still never followed (the token is never sent to another host).
- `parspack_account_overview`: when one product answers 401 while others accept the same credentials, the result explains that the token is valid and the problem is that product's permission (or a transient API response), instead of a bare 401.

### Fixed
- Passwords and other secret fields (`password`, `passwd`, `passphrase`, `secret`, `token`, `api_key`, `private_key`) in request bodies are masked in dry-run previews and in `PARSPACK_DEBUG` logs. Previously `PARSPACK_DEBUG=true` logged the body of, for example, `hosting_create_email_account` with the password in clear.
- Unexpected internal errors are redacted like every other error (the token could appear in an "Internal error" message).
- `parspack_search_operations` crashed with "is not iterable" for queries containing words such as `constructor` or `toString`.
- Searching for "VMs" (and other plural acronyms) now matches VM operations; the word was split into "v" and "ms".
- Header parameters (for example the PaaS `namespace`) that are objects were sent as `[object Object]`; values with line breaks or non-Latin characters, and tokens that contain such characters, failed with a misleading "network error". They are now rejected up front with a clear message.
- A `__proto__` key in tool arguments was silently dropped from the request body.
- Large HTML error pages (from a proxy or the API's web server) are summarised (title and text excerpt) instead of being returned verbatim.
- CDN zone lookup by host name picked no zone ("ambiguous") when the host is inside nested zones (e.g. `a.shop.example.com` with zones `shop.example.com` and `example.com`); the most specific zone now wins.
- `parspack_account_overview` (and other curated tools that report a step's error) dropped the API's own message from errors: only the first three lines were kept, which ended before the response body. Errors are now flattened to one line of up to 600 characters.
- Troubleshooting docs gave a stale default for `PARSPACK_MAX_RESPONSE_CHARS` (50,000; it is 200,000).

## [0.1.2] - 2026-12-26

### Added
- `PARSPACK_DENY_OPERATIONS`: comma-separated operation names or globs (`*`, `?`) that are always blocked, before every other safety switch, also in dry-run mode and inside curated tools. Patterns that match no operation are reported on stderr at startup; invalid patterns stop the server.

### Changed
- `rule_items` of the CDN origin and transform rule operations (`cdn_store_origin_rule`, `cdn_update_origin_rule`, `cdn_store_transform_rule`, `cdn_update_transform_rule`) now has a precise schema: an array of OR groups, each an array of AND items `{field, operation, value}`. The descriptions list the fields (`country_code`, `full_url`, `user_agent`) and operations (`equals`, `contains`, `list`, `from_list`) seen in the API examples. Previously the schema was a loose array, so models often sent a flat list.
- The repository is now a monorepo: the spec, generator, HTTP client, safety gates and curated logic moved to a private shared package (`packages/core`) that is bundled into `dist/index.js`. The published package has the same name, binary, environment variables, tool names and behaviour; it now ships a single bundled file and depends only on `@modelcontextprotocol/sdk`.
- The npm package no longer includes the OpenAPI spec or `SECURITY.md` (both stay in the repository).

## [0.1.1] - 2026-12-25

### Changed
- Clearer error hint when a CDN feature is not included in the zone's plan (Parspack replies 403 "service hasn't access to this action"), instead of suggesting a token problem.
- Verified against the live Parspack API (Cloud Server, CDN, SSL read-only endpoints).

## [0.1.0] - unreleased

First release.

### Added

- MCP server generated from Parspack's public OpenAPI spec: 490 operations across Cloud Server, CDN, SSL, Domains, Hosting and PaaS, each with a JSON input schema and MCP annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`).
- Tool descriptions written for LLMs: cleaned text, product and API section, what the call returns, required parameters, pagination hints, safety flags and `[METHOD path]`. Parameter descriptions include allowed values, defaults and examples.
- Safety gates: `PARSPACK_READ_ONLY`, `PARSPACK_ALLOW_DESTRUCTIVE`, `PARSPACK_ALLOW_BILLING`, with per-argument gates for action endpoints (for example VM `type: "rebuild"`), plus `PARSPACK_DRY_RUN` (`true` / `writes`).
- Tool modes: `full`, `compact` (ranked search, describe, call, products and tags) and `auto` (default; full up to `PARSPACK_AUTO_MAX_TOOLS`, default 100, otherwise compact).
- Curated tools: `parspack_account_overview`, `parspack_list_all`, `parspack_wait_for_action`, `parspack_find_vm`, `parspack_find_zone`, `parspack_upsert_dns_record`.
- MCP resources (`parspack://products`, `parspack://operations/{product}`, `parspack://operation/{id}`) and prompts (`audit_cdn_security`, `create_vm`, `setup_dns_for_domain`, `check_hosting_backups`).
- Robust HTTP client: retries with exponential backoff and jitter for safe requests on 429/502/503/504, `Retry-After` support, status-specific hints (including 422 validation errors), response size cap, request timeout, debug logging to stderr with secrets redacted.
- Streamable HTTP transport (`--http`, `PARSPACK_TRANSPORT=http`): loopback by default, optional bearer token (required for non-loopback binds), Host/Origin checks, `/healthz`.
- Multi-stage Dockerfile running as a non-root user.
- Documentation in English and Persian, and an auto-generated tools reference (`npm run docs`).

[0.1.4]: https://github.com/nazarisina/parspack-mcp/releases/tag/mcp-v0.1.4
[0.1.3]: https://github.com/nazarisina/parspack-mcp/releases/tag/mcp-v0.1.3
[0.1.2]: https://github.com/nazarisina/parspack-mcp/releases/tag/mcp-v0.1.2
[0.1.1]: https://github.com/nazarisina/parspack-mcp/releases/tag/v0.1.1
[0.1.0]: https://github.com/nazarisina/parspack-mcp/releases/tag/v0.1.0
