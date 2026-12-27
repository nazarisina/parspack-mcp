# Changelog

All notable changes to `parspack-auditor` are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/). Rule additions are minor releases; a change to a rule's default severity or a new major version of the JSON report schema is listed under "Changed".

## 0.1.1 - 2026-12-27

### Security

- API responses now go through the shared core's secret redaction before the auditor's own sanitizer: any value under a field named like a private key, password, secret, token, API key or credential, and any string holding a PEM private key (also base64-encoded), becomes `"[REDACTED]"`. This also covers secrets under names the sanitizer's key list does not know, so they can no longer reach findings' evidence, `--inventory-out` files or reports. `PARSPACK_SHOW_SECRETS` is ignored: reports and inventories are always redacted.

### Changed

- `FORCE_COLOR` is supported with the same rules as `parspack-cli`: colours even when stdout is not a terminal (`FORCE_COLOR=0` or `false` turns them off); `NO_COLOR` and `--no-color` still win. Previously colours were only ever on for a terminal.

## 0.1.0 - 2026-12-26

First release.

### Added

- `parspack-audit` command: a read-only audit of a Parspack account, with a 0 to 100 score and an A to F grade overall, per product and per category (security, reliability, cost, hygiene).
- Products: Cloud Server (`server`), CDN (`cdn`), SSL (`ssl`) and Domains (`domain`).
- 36 rules: SRV-001 to SRV-009, SRV-012, SRV-013, SRV-015; CDN-001, CDN-003 to CDN-007, CDN-009 to CDN-018, CDN-020; SSL-001, SSL-003, SSL-004; DOM-001, DOM-002, DOM-004, DOM-006. Each has a rationale, remediation (with the exact command when one API operation fixes it: the curated `parspack-cli` command naming the zone by its domain where one exists, such as `parspack cdn ddos set example.ir js`, else `parspack call`), references, and Persian text. `--list-rules` and `--explain <RULE-ID>`; generated [rule reference](docs/en/rules.md) in both languages.
- Read-only guarantee in five layers: an allowlist of 28 `GET` operations, catalog assertions before the first request, a `NEVER_CALL` list of 22 side-effecting or secret-returning `GET`s, core gating in read-only mode, and a fetch guard that refuses anything but a body-less `GET` to a known Parspack base URL (exit 3). Secret fields (private keys, passwords, certificates) are deleted from responses before any other code sees them; tokens are redacted from all output.
- Reporters: `terminal`, `json` (schema `1.0`, [`schema/report-v1.schema.json`](schema/report-v1.schema.json)), `sarif` (2.1.0, for GitHub code scanning), `junit`, `markdown` and `html` (one self-contained file, no external requests). HTML and Markdown in English and Persian (`--lang en|fa`); the HTML file has a language toggle and a right-to-left layout. `-f`/`-o` for the main report, `--report format=path` (repeatable) for more.
- Suppressions in `.parspack-audit.yml`: `ignore` (a whole rule) and `waivers` (a rule on resources matching a glob), each with a required reason and expiry date. Expired entries stop suppressing and raise a notice; unused entries raise a notice; `--no-suppressions` turns them off. Scores also report the value without suppressions.
- Configuration file `.parspack-audit.yml` (validated, unknown keys rejected): label, products, rule selection and severity overrides, thresholds, gates, suppressions and limits. Precedence: flags, environment, config file, defaults.
- Gates and exit codes: `0` ok, `1` runtime, `2` usage or config, `3` safety, `4` authentication, `10` findings at or above `--fail-on`, `11` score below `--min-score`, `12` incomplete audit with `--strict`.
- `--demo` (a built-in sample account, no token, no API calls), `--plan` (the operations that would be called, no network), `--inventory-out` (save the collected, sanitized inventory) and `--inventory-in` (evaluate a saved inventory without API calls).
- Rate limiting and budgets: `--concurrency`, `--rps`, `--max-requests`, `--timeout`, `--deadline`; a 429 halves the request rate; collection that hits the budget produces a partial report instead of failing.
- Token from `PARSPACK_API_TOKEN`, `PARSPACK_<PRODUCT>_TOKEN` or a `parspack-cli` profile (`--profile`). There is deliberately no `--token` flag.
- Documentation in English and Persian.

### Fixed (from a read-only run against the live API)

- CDN-018 no longer reports a delegated zone as "Current nameservers (none)": the API returns `current_ns: []` for such zones. The zone's `ns_status` decides. An empty `current_ns` means unknown, and with neither signal the check is "not evaluated" (`insufficient_data`) instead of a finding.
- SRV-008 says "powered off; the API does not report since when" when the stop date is unknown.

### Planned

- v0.2: Hosting and PaaS collectors and their rules; the remaining Cloud Server, CDN, SSL and Domains rules; the `parspack audit` subcommand in `parspack-cli`; the `parspack_audit` MCP tool in `parspack-mcp`; a Docker image; baselines (`--baseline`, `--new-only`).
- v0.3: `--deep` (rules that need many extra requests).

[0.1.1]: https://github.com/nazarisina/parspack-mcp/releases/tag/auditor-v0.1.1
[0.1.0]: https://github.com/nazarisina/parspack-mcp/releases/tag/auditor-v0.1.0
