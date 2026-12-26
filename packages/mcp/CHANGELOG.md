# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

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

[0.1.3]: https://github.com/nazarisina/parspack-mcp/releases/tag/mcp-v0.1.3
[0.1.2]: https://github.com/nazarisina/parspack-mcp/releases/tag/mcp-v0.1.2
[0.1.1]: https://github.com/nazarisina/parspack-mcp/releases/tag/v0.1.1
[0.1.0]: https://github.com/nazarisina/parspack-mcp/releases/tag/v0.1.0
