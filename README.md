# Parspack tools: MCP server and CLI

[![CI](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Two ways to drive every Parspack public API (Cloud Server, CDN, SSL, Domains, Hosting, PaaS: 490 operations), built on one shared, generated core with the same safety model.

| Package | What it is | Install |
|---|---|---|
| [`parspack-mcp`](packages/mcp#readme) | [Model Context Protocol](https://modelcontextprotocol.io) server: lets Claude, Cursor, VS Code and other AI clients manage your Parspack services | `npx -y parspack-mcp` |
| [`parspack-cli`](packages/cli#readme) | Command-line client `parspack`: curated commands that look resources up by name, plus `call` for any operation; standalone binaries too | `npm i -g parspack-cli` |
| [`parspack-auditor`](packages/auditor#readme) | Read-only account auditor `parspack-audit`: security, reliability, cost and hygiene checks with a score, and terminal, JSON, SARIF, JUnit, Markdown and bilingual HTML reports | `npx parspack-auditor --demo` |

Both are safe by default: destructive and billable operations need an explicit decision, `PARSPACK_DENY_OPERATIONS` hard-blocks operations you never want run, and `--dry-run` / `PARSPACK_DRY_RUN` shows the exact request without sending it.

> **Disclaimer:** unofficial community project, not affiliated with, endorsed by, or supported by Parspack. "Parspack" is a trademark of its owner. Use at your own risk.

**[فارسی: parspack-mcp](packages/mcp/README.fa.md) · [فارسی: parspack-cli](packages/cli/README.fa.md) · [فارسی: parspack-auditor](packages/auditor/README.fa.md)**

## Repository layout

| Path | Contents |
|---|---|
| `packages/core` | `@parspack/core` (private, never published): OpenAPI spec, generator, operation catalog, classification, gating and deny list, HTTP client, search, curated logic, name → id resolution. Bundled into each published package. |
| `packages/mcp` | `parspack-mcp`: the MCP server (stdio and Streamable HTTP), its docs and tests. |
| `packages/cli` | `parspack-cli`: the `parspack` command, its docs, tests and binary build. |
| `packages/audit-engine` | `@parspack/audit-engine` (private): collectors, inventory, rules, scoring and reporters of the auditor. Bundled into `parspack-auditor`. |
| `packages/auditor` | `parspack-auditor`: the `parspack-audit` command, its docs and end-to-end tests. |

## Development

```bash
npm install          # npm workspaces; Node >= 22.12 for development (the packages run on Node >= 18)
npm run build        # generate the catalog, typecheck and bundle every package
npm test             # all workspaces
npm run docs         # regenerate the tools reference (mcp) and the command reference (cli)
npm run docs:check   # what CI runs: fail when generated docs are stale
npm run build:binaries -w parspack-cli   # standalone executables via Bun
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for refreshing the spec and the release process, and [SECURITY.md](SECURITY.md) for reporting vulnerabilities.

## License

MIT, see [LICENSE](LICENSE).
