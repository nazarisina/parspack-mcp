# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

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

[0.1.0]: https://github.com/nazarisina/parspack-mcp/releases/tag/v0.1.0
