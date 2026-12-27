# Contributing

Thanks for helping improve `parspack-mcp` and `parspack-cli`! Bug reports, documentation fixes (English or Persian) and code changes are all welcome.

> This is an unofficial community project, not affiliated with Parspack.

## Setup

Requirements: Node.js 22.12+ for development (the test runner, vitest 5, does not start on older versions), npm, git. The published packages still run on Node.js 18+: CI runs the build, tests, docs check and coverage on Node 22 and 24, and a separate "Runtime smoke" job installs the packed tarballs on Node 18 and 20 and runs both binaries (`node scripts/test-pack.mjs --tarballs <dir>`). Keep runtime code compatible with Node 18. Bun is only needed to build the standalone CLI binaries.

```bash
git clone https://github.com/nazarisina/parspack-mcp.git
cd parspack-mcp
npm install        # npm workspaces: packages/core, packages/mcp, packages/cli
npm run build      # catalog + typecheck + bundles for every package
npm test           # builds, then runs every workspace's tests (no network, fetch is mocked)
```

Useful scripts (run at the root; add `-w <package>` for one package):

| Script | What it does |
|---|---|
| `npm run build` | `@parspack/core`: spec → `packages/core/generated/operations.json` + typecheck. `parspack-mcp` / `parspack-cli`: typecheck + esbuild bundle into `dist/index.js` (core is inlined) |
| `npm test` | Build + vitest in every workspace |
| `npm run docs` | Regenerates the MCP tools reference and the CLI command reference |
| `npm run docs:check` | Fails if a generated reference is out of date (CI runs this) |
| `npm run stats -w @parspack/core` | Counts per product: read-only, destructive, billable, default-enabled |
| `npm run build:binaries -w parspack-cli` | Bun standalone binaries into `packages/cli/binaries/` (`-- --target windows-x64 --smoke` to build one and smoke-test it) |
| `npm start -w parspack-mcp` | Run the built MCP server over stdio (`start:http` for HTTP) |
| `npm start -w parspack-cli -- <args>` | Run the built CLI |

To try the MCP server in a client, point it at `node /path/to/parspack-mcp/packages/mcp/dist/index.js`, or use the MCP Inspector: `npx @modelcontextprotocol/inspector node packages/mcp/dist/index.js`. For the CLI, `npm link -w parspack-cli` puts `parspack` on your PATH.

## How the project is organized

| Path | Purpose |
|---|---|
| `packages/core` | `@parspack/core`, **private, never published**. Consumed as TypeScript source by the other workspaces and bundled into their `dist/index.js`. |
| `packages/core/specs/all-api.openapi.yaml` | Parspack's public OpenAPI spec (vendored) |
| `packages/core/scripts/generate.ts` | Build-time generator: names, descriptions, input schemas (including the `rule_items` override), pagination, classification |
| `packages/core/src/classify.ts` | Read-only / destructive / billable rules and hand-maintained overrides |
| `packages/core/src/gating.ts`, `deny.ts` | Safety switches, per-argument gates and the `PARSPACK_DENY_OPERATIONS` deny list |
| `packages/core/src/http.ts` | Request building, retries, dry run, errors and hints |
| `packages/core/src/curated.ts`, `resolve.ts` | Shared multi-step logic (overview, list all, wait for action, find VM / zone, DNS upsert) and name → id resolution |
| `packages/core/src/search.ts` | Ranked operation search |
| `packages/mcp/src` | MCP tools (full / compact / auto), curated tool definitions, resources, prompts, stdio and Streamable HTTP server |
| `packages/mcp/scripts/docs.ts` | Tools reference generator |
| `packages/cli/src` | The `parspack` command: commander tree (`program.ts`, `commands/`), runtime and safety flow (`runtime.ts`), output, query, profiles, quotes |
| `packages/cli/scripts/docs.ts`, `build-binaries.mjs` | Command reference generator; Bun binaries |
| `packages/audit-engine/src` | The auditor: read-only client and allowlist (`client/`), collectors, inventory, rules (`rules/`), scoring and suppressions (`engine/`), reporters (`report/`), the `parspack-audit` CLI (`cli/`) |
| `packages/auditor` | `parspack-auditor`: the published entry point, docs, `DECISIONS.md`, end-to-end tests |
| `packages/*/docs/en`, `packages/*/docs/fa` | Documentation; every page exists in both languages |
| `scripts/bundle.mjs` | Shared esbuild bundling step |

## Refreshing the API spec

Parspack publishes the combined spec at <https://docs.parspack.com/api/all-api.openapi>.

1. Download it over the vendored copy:

   ```bash
   curl -fsSL https://docs.parspack.com/api/all-api.openapi -o packages/core/specs/all-api.openapi.yaml
   ```

2. Regenerate and look at the numbers:

   ```bash
   npm run stats -w @parspack/core
   ```

   New operations get a tool name derived from their `operationId` (or summary), prefixed with the product. Names must stay stable: they are MCP tool names, `parspack call` ids and deny-list entries.

3. **Review the classification of new and changed operations** (next section). This is the important step: a missed destructive or billable endpoint bypasses the safety switches and the CLI's confirmations.

4. Update the docs and run everything:

   ```bash
   npm run docs
   npm test
   ```

   Tests pin some counts (total, destructive, billable); update them deliberately when the spec changes and say why in the PR. Update the product pages in `packages/mcp/docs/*/products` if new sections or notable tools appeared.

## Adjusting the classification

Each operation is classified automatically in `packages/core/src/classify.ts`:

- **read-only:** `GET` and not listed in `MUTATING_GET` (GETs with side effects, such as triggering a scan or restart).
- **destructive:** `DELETE`, or a name containing a word like delete/destroy/remove/rebuild/reset/restore/purge/revoke/terminate/shutdown…; plus `DESTRUCTIVE_INCLUDE`, minus `DESTRUCTIVE_EXCLUDE`.
- **billable:** order/billing tags or `/orders` paths, minus price/cost/check quotes; plus `BILLABLE_INCLUDE`, minus `BILLABLE_EXCLUDE`.
- **per-argument gates:** `ARG_GATES` maps an action endpoint's `type` (or similar) argument values to destructive or billable, for example VM `rebuild`/`restore` or reserved IP `unassign`.

When in doubt, err on the side of flagging. Every override needs a short comment explaining why, and `packages/mcp/tests/classify.test.ts` should cover tricky cases. Overrides that name a non-existent operation fail the tests, so stale entries are caught when the spec changes.

## Adding an auditor rule

1. Add the rule with `defineRule` to the product file in `packages/audit-engine/src/rules/` (`server.ts`, `cdn.ts`, `ssl.ts`, `domain.ts`) and list it in `registry.ts`. Ids are permanent: never reuse or renumber one. Give it a title (80 characters at most), rationale, remediation (a `remediation.api` operation must exist in the catalog and its arguments must match the schema) and `since`.
2. If it needs data that is not collected yet, add the GET operation to `AUDIT_OPERATIONS` in `src/client/allowlist.ts` and to the collector. Only read-only operations are allowed, and the safety tests enforce this.
3. Add the Persian title, rationale and remediation in `src/report/i18n/fa.ts`.
4. Add pass, fail and skip cases (and boundaries for thresholds) to `tests/rules/cases.ts`. The registry test fails for rules without them.
5. Run `npm run docs -w parspack-auditor` to regenerate `docs/*/rules.md` and the schema, and update the reporter snapshots with `npx vitest run -u` in `packages/audit-engine` if the demo changes.

## Code and docs guidelines

- TypeScript, strict mode, ES modules. No new runtime dependencies without a good reason; core must stay dependency-free at runtime (it is bundled).
- Never log to stdout in the MCP server's stdio mode (it is the protocol channel); use core's `log.ts`, which writes to stderr and redacts secrets. In the CLI, data goes to stdout and everything else to stderr.
- Tests must not touch the network: pass a mocked `fetch` (see `packages/mcp/tests/helpers.ts` and `packages/cli/tests/harness.ts`).
- CLI commands need examples (a test checks every command), and changes to the commander tree need `npm run docs -w parspack-cli`.
- Documentation changes should be made in both `docs/en` and `docs/fa` (and `README.md` / `README.fa.md`) of the package. If you only write one language, say so in the PR. Keep code blocks, env var names and command names in English in the Persian pages.
- New environment variables must be documented in the configuration pages of both languages; tests check this.

## Releases

Each package is versioned and released on its own, from a GitHub release whose tag picks the package (`.github/workflows/publish.yml`, npm Trusted Publishing with provenance):

| Tag | Publishes |
|---|---|
| `mcp-vX.Y.Z` (or the legacy `vX.Y.Z`) | `parspack-mcp` from `packages/mcp` |
| `cli-vX.Y.Z` | `parspack-cli` from `packages/cli`, then builds the Bun binaries and attaches them with `SHA256SUMS` |
| `auditor-vX.Y.Z` | `parspack-auditor` from `packages/auditor` (also bump `ENGINE_VERSION` in `packages/audit-engine/src/version.ts`) |

Bump the version in the package's `package.json` and `src/version.ts`, add the `CHANGELOG.md` entry, then create the release. The tag version must match `package.json`.

## Pull requests

- One topic per PR, with a description of what and why.
- `npm test` and `npm run docs:check` pass.
- Add a line to the package's `CHANGELOG.md` under "Unreleased".

## Reporting security issues

Please do not open public issues for vulnerabilities; see [SECURITY.md](SECURITY.md).
