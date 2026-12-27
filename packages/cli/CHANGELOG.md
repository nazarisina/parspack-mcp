# Changelog

All notable changes to `parspack-cli` are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.2] - 2026-12-27

### Security
- Secrets returned by the API were printed in clear text: `cdn ssl show` dumped the private key of every edge certificate (base64-encoded PEM), `hosting show` printed the hosting account password, and `call` printed CMS passwords, VM root passwords and webhook secrets. Every API response is now redacted in every output format (`table`, `json`, `yaml`, `raw`) and in error messages: values of fields named like a private key, password, secret, token, API key or credential print as `"[REDACTED]"` (the key stays), at any depth, and so does any string containing a PEM private key, also base64-encoded. Public certificates stay visible.
- `--show-secrets` (or `PARSPACK_SHOW_SECRETS=true`) prints them, with a warning on stderr. Default: redacted.

### Changed
- `cdn ssl show` in table mode prints one summary row per certificate (domains, type, status, expiry, active) followed by the minimum TLS version and HSTS, instead of the raw certificate objects. `-o json|yaml|raw` keep the full (redacted) objects.
- Price quotes format every price consistently: billing-cycle prices such as `quarterly`, `semiannually` and `biennially` were printed without separators (for example the CDN plan prices from `cdn_index_order_packages`). Toman (`T`, `Toman`, `IRT`) is shown as `T`, e.g. `prices.quarterly  4,050,000 T`. The `cdn zone create` quote shows only the ordered plan, with the price of the chosen billing cycle first.
- `cdn zone create` and `hosting_create_host_order` wait up to 120 s by default (was 30 s); `--timeout` / `PARSPACK_TIMEOUT_MS` still apply when set.
- New error hints from the shared core: hosting orders under 150,000 T that need a quarterly or longer cycle (a 403 that is a validation rule, now exit code 1 instead of 4), PaaS "Project Not Found." (464), the `cdn_order` apex-record rule (422) and CDN "Operation failed!" (400). A timed-out write says "the request may have been applied; check before retrying".

### Fixed
- `login`, `whoami` and `profiles` printed `config_file` as an MSYS path (`\c\Users\…\parspack\config.json`) when run from Git Bash on Windows, where `HOME` (and variables set in the shell) are `/c/Users/…`. Such paths (`/c/…`, `/cygdrive/c/…`, `/mnt/c/…`) are now turned into normal Windows paths (`C:\Users\…`).

## [0.1.1] - 2026-12-27

### Added
- `parspack call` / `describe` suggest the closest operation ids for a mistyped one ("Did you mean server_list_all_vms?").
- From the shared core: `PARSPACK_MAX_RESPONSE_BYTES` (default 16 MiB) caps how much of a response is read; safe reads are retried after connection errors; network errors and redirects come with a hint (timeout: raise `--timeout`; DNS; TLS; `PARSPACK_BASE_URL_<PRODUCT>`).

### Changed
- `overview -o table`: failed products show a short status cell (`unauthorized (401)`, `no access (403)`, `plan limit (403)`, `not found (404)`, `rate limited (429)`, `error 500`, `timeout`, `unreachable`) instead of the whole error message and hint; a note on stderr points to `-o json` / `--debug`, which keep the full details (`--debug` prints them on stderr).
- `overview`: products turned off by `--products` / `PARSPACK_PRODUCTS` are reported as "product disabled (--products / PARSPACK_PRODUCTS)" (was the MCP server's "not enabled on this server").
- Price quotes in the confirmation prompt show prices with thousands separators and the currency unit when the API sends one (e.g. `price_monthly 3,500,000 IRR`); nested quotes (TLD tables) are flattened to `domain.register`-style keys.
- `FORCE_COLOR` forces colors even when output is piped (`FORCE_COLOR=0` turns them off); `NO_COLOR` and `--no-color` still win. stdout and stderr now decide separately, so `parspack … -o table | less` gets plain data while warnings on the terminal stay colored (previously one stream being a terminal colored both). Commander's help / error output follows the same rules.

### Fixed
- The value of a misspelled secret option (`--tokn=…`, `--api-key …`, `--password=…`, any unknown option whose name looks like a token, secret, password, key or auth) was echoed in the "unknown option" error; it is now redacted.
- `overview -o json`: a product's error lost the API's own message (it was cut after the hint line); errors are now flattened to one line of up to 600 characters.
- Billable and destructive calls with missing or invalid arguments (or no credentials) fetched a price quote and asked for confirmation before failing with "Missing required argument(s)". Arguments and credentials are now checked first.
- `--param __proto__.x=1` (and `constructor` / `prototype` key parts) polluted `Object.prototype` for the rest of the process; such keys are now rejected as a usage error.
- `profiles use|remove` and `logout --profile` accepted names such as `constructor` or `toString` (and reported success); a `__proto__` profile in a hand-edited config lent its token to every profile name.
- `--query` read inherited object properties (for example `--query constructor`); only an item's own fields are read now.
- `--debug` printed request-body passwords in clear (for example `hosting email create`); secret fields are now masked, as in `--dry-run`.
- Commander's own messages (for example "unknown option '--tokn=…'") and top-level errors now redact every `PARSPACK_*` token, API key and secret from the environment, not only the API token.
- `cdn` commands given a host inside nested zones (e.g. `a.shop.example.com` with zones `shop.example.com` and `example.com`) failed as ambiguous; the most specific zone now wins.
- `parspack search VMs` matched nothing useful (plural acronyms were split); `parspack search constructor` crashed.
- A token or header value with line breaks or non-Latin characters failed with a misleading network error; it is now an authentication / usage error with a hint.

## [0.1.0] - 2026-12-26

First release.

### Added

- `parspack` command for every Parspack public API (Cloud Server, CDN, SSL, Domains, Hosting, PaaS), built on the same generated core as `parspack-mcp` (490 operations).
- Account: `login` (hidden prompt or `--with-token`, validated with one cheap read per product), `logout`, `profiles list|use|remove`, `whoami` (masked token, reachable products). Token order: `--token` (with a warning), `PARSPACK_API_TOKEN`, the selected profile. Config in `$XDG_CONFIG_HOME/parspack/config.json` or `%APPDATA%\parspack\config.json`, written atomically with mode 0600.
- Curated commands that resolve names to ids: `overview`; `server vm|image|size|region|firewall|ssh-key|action`; `cdn zone|dns|ddos|ssl|cache|rule origin|page|transform|rate-limit|lb`; `ssl products|order`; `domain list|check|pricing`; `hosting list|show|email|db|cron|ssl|backup`; `paas app|env|domain|backup`. Every command has examples in `--help`.
- Generic access: `search`, `describe`, `call <operation> [-p key=value] [-d @file.json|-]`, with `--all` pagination and `--wait` for VM actions.
- Output: `-o table|json|yaml|raw` (table on a terminal, JSON when piped), column views that show the fields telling rows apart (e.g. network speed and availability for sizes, prices with thousands separators), truncated to the terminal width. `--query` uses a JMESPath-style syntax; on list output a path that starts with a field name is mapped over the items. YAML output quotes strings such as `"off"` or `"yes"` that YAML 1.1 parsers would misread.
- Safety: destructive commands ask you to type the resource name; billable commands show a price quote from the API's pricing endpoints and ask; non-interactive runs need `--yes` plus `--allow-destructive` / `--allow-billing`; `PARSPACK_DENY_OPERATIONS` is always enforced; read-only commands never prompt; `--dry-run` prints the exact requests (read-only name lookups are sent for real so the preview shows the resolved id; secret body fields are masked); the token is redacted everywhere, including `--debug`.
- Exit codes: 0 ok, 1 API, 2 usage, 3 safety, 4 authentication.
- `completion bash|zsh|fish|powershell`.
- Standalone binaries built with Bun for linux-x64, linux-arm64, darwin-x64, darwin-arm64 and windows-x64, attached to `cli-v*` releases with `SHA256SUMS`.
- Documentation in English and Persian, with a command reference generated from the CLI.

[0.1.2]: https://github.com/nazarisina/parspack-mcp/releases/tag/cli-v0.1.2
[0.1.1]: https://github.com/nazarisina/parspack-mcp/releases/tag/cli-v0.1.1
[0.1.0]: https://github.com/nazarisina/parspack-mcp/releases/tag/cli-v0.1.0
