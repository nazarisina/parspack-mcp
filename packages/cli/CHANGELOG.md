# Changelog

All notable changes to `parspack-cli` are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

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

[0.1.0]: https://github.com/nazarisina/parspack-mcp/releases/tag/cli-v0.1.0
