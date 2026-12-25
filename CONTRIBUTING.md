# Contributing

Thanks for helping improve `parspack-mcp`! Bug reports, documentation fixes (English or Persian) and code changes are all welcome.

> This is an unofficial community project, not affiliated with Parspack.

## Setup

Requirements: Node.js 20+ (the server itself runs on 18+), npm, git.

```bash
git clone https://github.com/nazarisina/parspack-mcp.git
cd parspack-mcp
npm install        # also runs the build through "prepare"
npm test           # builds, then runs the test suite (no network, fetch is mocked)
```

Useful scripts:

| Script | What it does |
|---|---|
| `npm run generate` | Turns `specs/all-api.openapi.yaml` into `generated/operations.json` |
| `npm run stats` | Generates and prints counts per product: read-only, destructive, billable, default-enabled |
| `npm run build` | `generate` + TypeScript compile into `dist/` |
| `npm run docs` | Regenerates `docs/tools-reference.md` and `docs/tools-reference.fa.md` |
| `npm run docs:check` | Fails if the tools reference is out of date (CI runs this) |
| `npm test` | Build + vitest |
| `npm start` / `npm run start:http` | Run the built server over stdio / HTTP |

To try your build in a client, point it at `node /path/to/parspack-mcp/dist/index.js`. The MCP Inspector is handy too: `npx @modelcontextprotocol/inspector node dist/index.js`.

## How the project is organized

| Path | Purpose |
|---|---|
| `specs/all-api.openapi.yaml` | Parspack's public OpenAPI spec (vendored) |
| `scripts/generate.ts` | Build-time generator: names, descriptions, input schemas, pagination, classification |
| `src/classify.ts` | Read-only / destructive / billable rules and hand-maintained overrides |
| `src/gating.ts` | Applies the safety switches to operations and arguments |
| `src/http.ts` | Request building, retries, dry run, errors and hints |
| `src/tools.ts`, `src/search.ts` | Full / compact / auto modes and ranked search |
| `src/curated.ts` | The hand-written `parspack_*` tools |
| `src/resources.ts`, `src/prompts.ts`, `src/catalog.ts` | MCP resources and prompts |
| `src/server.ts`, `src/http-server.ts`, `src/index.ts` | MCP server, Streamable HTTP transport, CLI |
| `scripts/docs.ts` | Tools reference generator (English and Persian headings) |
| `docs/en`, `docs/fa` | Documentation; every page exists in both languages |

## Refreshing the API spec

Parspack publishes the combined spec at <https://docs.parspack.com/api/all-api.openapi>.

1. Download it over the vendored copy:

   ```bash
   curl -fsSL https://docs.parspack.com/api/all-api.openapi -o specs/all-api.openapi.yaml
   ```

2. Regenerate and look at the numbers:

   ```bash
   npm run stats
   git diff --stat generated/
   ```

   New operations get a tool name derived from their `operationId` (or summary), prefixed with the product. Names must stay stable; if an existing name changes, consider whether that breaks users' prompts.

3. **Review the classification of new and changed operations** (next section). This is the important step: a missed destructive or billable endpoint bypasses the safety switches.

4. Update the docs and run everything:

   ```bash
   npm run docs
   npm test
   ```

   Tests pin some counts (total, destructive, billable); update them deliberately when the spec changes and say why in the PR. Update the product pages in `docs/en/products` and `docs/fa/products` if new sections or notable tools appeared.

## Adjusting the classification

Each operation is classified automatically in `src/classify.ts`:

- **read-only:** `GET` and not listed in `MUTATING_GET` (GETs with side effects, such as triggering a scan or restart).
- **destructive:** `DELETE`, or a name containing a word like delete/destroy/remove/rebuild/reset/restore/purge/revoke/terminate/shutdown…; plus `DESTRUCTIVE_INCLUDE`, minus `DESTRUCTIVE_EXCLUDE`.
- **billable:** order/billing tags or `/orders` paths, minus price/cost/check quotes; plus `BILLABLE_INCLUDE`, minus `BILLABLE_EXCLUDE`.
- **per-argument gates:** `ARG_GATES` maps an action endpoint's `type` (or similar) argument values to destructive or billable, for example VM `rebuild`/`restore` or reserved IP `unassign`. The tool stays available, but those values are rejected unless the matching switch is on.

When in doubt, err on the side of flagging. Every override needs a short comment explaining why, and `tests/classify.test.ts` should cover tricky cases. Overrides that name a non-existent operation fail the tests, so stale entries are caught when the spec changes.

## Code and docs guidelines

- TypeScript, strict mode, ES modules. No new runtime dependencies without a good reason.
- Never log to stdout in stdio mode (it is the protocol channel); use `src/log.ts`, which writes to stderr and redacts secrets.
- Tests must not touch the network: pass a mocked `fetch` (see `tests/helpers.ts`).
- Documentation changes should be made in both `docs/en` and `docs/fa` (and `README.md` / `README.fa.md`). If you only write one language, say so in the PR and someone can help with the other. Keep code blocks, env var names and tool names in English in the Persian pages.
- New environment variables must be documented in `docs/en/configuration.md` and `docs/fa/configuration.md`; a test checks this.

## Pull requests

- One topic per PR, with a description of what and why.
- `npm test` and `npm run docs:check` pass.
- Add a line to `CHANGELOG.md` under "Unreleased".

## Reporting security issues

Please do not open public issues for vulnerabilities; see [SECURITY.md](SECURITY.md).
