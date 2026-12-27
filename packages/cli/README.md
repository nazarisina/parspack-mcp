# parspack-cli

[![CI](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/parspack-cli.svg)](https://www.npmjs.com/package/parspack-cli)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](package.json)

**`parspack`: a command-line client for Parspack Cloud Server, CDN, SSL, Domains, Hosting and PaaS.**

Curated commands work with names instead of ids (`parspack server vm reboot web-1`, `parspack cdn dns upsert example.com www A 203.0.113.10`). For everything else, `parspack call` reaches any of the 490 API operations. Destructive and billable actions ask first, scripts get stable JSON and exit codes, and `--dry-run` shows the exact request without sending it.

> **Disclaimer:** this is an unofficial community project. It is not affiliated with, endorsed by, or supported by Parspack. "Parspack" is a trademark of its owner. Use it at your own risk.

**[مستندات فارسی ←](README.fa.md)**

## Install

```bash
npm install -g parspack-cli      # Node.js >= 18
parspack --version
```

Or download a standalone binary (no Node.js needed) from the [releases](https://github.com/nazarisina/parspack-mcp/releases) (tags `cli-v*`): `parspack-linux-x64`, `parspack-linux-arm64`, `parspack-darwin-x64`, `parspack-darwin-arm64`, `parspack-windows-x64.exe`, with `SHA256SUMS`.

## Quick start

```bash
parspack login                         # paste your API token (hidden); it is checked and saved
parspack whoami                        # which profile and products the token reaches
parspack overview                      # everything on the account at a glance

parspack server vm list
parspack server vm create web-1 --region tehran11 --size s-1vcpu-1gb --image ubuntu24-cloudinit-qcow2 --ssh-key laptop --wait
parspack server vm reboot web-1 --wait

parspack cdn dns list example.com
parspack cdn dns upsert example.com www A 203.0.113.10 203.0.113.11
parspack cdn ddos set example.com js

parspack search snapshot               # find any API operation
parspack call server_list_snapshots_for_a_vm -p id=63e1-971a-654f-6bac --all -o json
```

## Commands

| Area | Commands |
|---|---|
| Account | `login`, `logout`, `profiles list\|use\|remove`, `whoami`, `overview` |
| Cloud Server | `server vm list\|show\|create\|delete\|power-on\|power-off\|reboot\|rebuild\|resize\|snapshot`, `server image\|size\|region list`, `server firewall list\|show\|create\|delete\|add-vm\|remove-vm`, `server ssh-key list\|add\|remove`, `server action wait` |
| CDN | `cdn zone list\|show\|create\|delete`, `cdn dns list\|add\|upsert\|delete`, `cdn ddos show\|set`, `cdn ssl show\|set-min-tls\|hsts`, `cdn cache settings\|purge\|set-rule\|set-ttl`, `cdn rule origin\|page\|transform\|rate-limit list\|add\|delete`, `cdn lb list\|add` |
| SSL | `ssl products`, `ssl order list\|show` |
| Domains | `domain list\|check\|pricing` |
| Hosting | `hosting list\|show`, `hosting email\|db\|cron list\|create/add\|delete`, `hosting ssl status\|install-free`, `hosting backup list\|create\|restore` |
| PaaS | `paas app list\|show\|restart\|power-on\|power-off`, `paas env get\|set\|unset`, `paas domain add`, `paas backup list\|create` |
| Any operation | `search`, `describe`, `call <operation> [-p k=v] [-d @file.json\|-]` |
| Shell | `completion bash\|zsh\|fish\|powershell` |

Resources are looked up by name: VMs by name, id or IP; CDN zones by domain (a subdomain finds its zone); hosting services by domain; PaaS apps by name; firewalls and SSH keys by name. Every command has examples in `--help`. The full [command reference](docs/en/commands.md) is generated from the CLI.

## Global options

`-o table|json|yaml|raw` (table on a terminal, JSON when piped), `--query <expr>` (JMESPath-style filter), `--all` (every page), `--wait`, `--dry-run`, `--yes`, `--allow-destructive`, `--allow-billing`, `--profile`, `--products`, `--timeout`, `--debug`, `--show-secrets`, `--no-color`.

## Safety

- **Destructive** commands (delete, power off, rebuild, restore, purge, …) ask you to **type the resource name**. Without a terminal they need `--yes` **and** `--allow-destructive` (or `PARSPACK_ALLOW_DESTRUCTIVE=true`).
- **Billable** commands (new VMs, resizes, orders, renewals) show a **price quote** when the API has a price endpoint, then ask. Without a terminal they need `--yes` **and** `--allow-billing`.
- `PARSPACK_DENY_OPERATIONS="server_destroy_*,cdn_order"` hard-blocks operations, always.
- Read-only commands never prompt. `--dry-run` prints the request (token redacted) and sends nothing.
- The token is never printed: not in output, errors, dry runs or `--debug` logs.
- Secrets the API returns (CDN certificate private keys, the hosting account password, CMS passwords) print as `[REDACTED]` in every output format unless you pass `--show-secrets`.

Exit codes: `0` ok, `1` API error, `2` usage error, `3` blocked by a safety rule, `4` authentication.

## Documentation

| English | فارسی |
|---|---|
| [Getting started](docs/en/getting-started.md) | [شروع به کار](docs/fa/getting-started.md) |
| [Command reference](docs/en/commands.md) | [مرجع فرمان‌ها](docs/fa/commands.md) |
| [Configuration and profiles](docs/en/configuration.md) | [پیکربندی و پروفایل‌ها](docs/fa/configuration.md) |
| [Safety](docs/en/safety.md) | [ایمنی](docs/fa/safety.md) |
| [Scripting and CI](docs/en/scripting.md) | [اسکریپت‌نویسی و CI](docs/fa/scripting.md) |
| [Recipes](docs/en/recipes.md) | [دستورالعمل‌ها](docs/fa/recipes.md) |
| [Troubleshooting](docs/en/troubleshooting.md) | [رفع اشکال](docs/fa/troubleshooting.md) |
| [FAQ](docs/en/faq.md) | [پرسش‌های متداول](docs/fa/faq.md) |

Also: [CHANGELOG](CHANGELOG.md) · the MCP server for AI clients: [parspack-mcp](https://github.com/nazarisina/parspack-mcp/tree/main/packages/mcp#readme)

## Development

This package lives in `packages/cli` of the [monorepo](https://github.com/nazarisina/parspack-mcp); the API catalog, HTTP client, safety gates and name resolution come from the private `packages/core` and are bundled into `dist/index.js`.

```bash
npm install                                # at the repository root
npm run build -w parspack-cli              # typecheck and bundle -> packages/cli/dist/index.js
npm test -w parspack-cli                   # unit, in-process command and e2e (dry-run) tests
npm run docs -w parspack-cli               # regenerate docs/*/commands.md from the commander tree
npm run build:binaries -w parspack-cli     # Bun standalone binaries -> packages/cli/binaries/
```

## License

MIT, see [LICENSE](LICENSE). Unofficial and not affiliated with Parspack.
