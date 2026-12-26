# Hardening report: parspack-mcp and parspack-cli

Branch `test/hardening`. Scope: deep testing of the shared core (`packages/core`), the MCP server (`packages/mcp`) and the CLI (`packages/cli`), with mocks only (no live API access, no real tokens).

## Summary

| | Before | After |
|---|---|---|
| Tests | 207 (core 10, mcp 122, cli 75) | 3,544 (core 2,771, mcp 141, cli 632) |
| core coverage (lines / statements / branches / functions) | 42.4 / 38.7 / 25.7 / 40.3 % | 99.1 / 96.8 / 88.6 / 95.7 % |
| mcp coverage | 81.9 / 80.9 / 70.1 / 91.5 % (incl. `index.ts`) | 98.6 / 96.4 / 81.9 / 99.2 % |
| cli coverage | 66.9 / 62.5 / 50.4 / 63.2 % | 94.5 / 90.9 / 77.4 / 95.6 % |
| Findings fixed | | 25 (19 from the hardening pass: 16 bugs, 2 UX gaps, 1 doc error; 6 follow-ups from live testing, 20–25), each with a test |

Coverage is measured with `@vitest/coverage-v8` (`npm run coverage` at the root). Thresholds live in each package's `vitest.config.ts` and CI runs `npm run coverage` (Node 22), so a drop fails the build. The process entry points (`src/index.ts` of mcp and cli, `src/io.ts` of the cli) are excluded: they run only in child processes (stdio / e2e / pack tests), which in-process coverage cannot see; `core/src/index.ts` only re-exports.

New commands: `npm run coverage`, `npm run test:pack` (also in CI, on Linux and Windows).

## New test suites

| Suite | File | What it checks |
|---|---|---|
| Catalog contract | `core/tests/contract.test.ts` | All 490 operations × 5 (`describe.each`): method; URL with the per-product base and a base-URL override; path params substituted and URL-encoded (`ä`, `/`); mirrored params; query; JSON body; headers (Accept, Authorization / `x-api-key`, User-Agent, Accept-Language, header params); dry-run preview (secret fields masked, token absent); missing required args; gates (read-only, destructive, billable, deny list exact / glob, product list). Expectations are computed independently from the catalog, not by calling the code under test. |
| Schema fuzzing | `core/tests/fuzz.test.ts` | fast-check on origin rule, page rule, load balancer (+ server), VM create, hosting order and order price, and arbitrary args for every operation: never throws, either a clean `RequestError` or a complete request (no partial request), body round-trips; wrong-type path params, header values with CR/LF / non-Latin text, malformed tokens, `__proto__` keys; search over prototype words. `FUZZ_RUNS` (default 150) raises the run count. |
| HTTP resilience | `core/tests/http-resilience.test.ts` | Table of timeouts, ECONNRESET / ECONNREFUSED / DNS / TLS errors, 429 with and without `Retry-After` (seconds and date, above the ceiling), 500 / 502 / 503 / 504, malformed JSON, HTML error pages, empty bodies, oversized bodies (declared and streamed, multi-byte), redirects (never followed). Retries only for idempotent methods (never POST, billable, or mutating GETs), backoff ceiling and jitter, hints, no token in any message. Also against a real local `node:http` server (socket reset, hang, redirect, 32 MiB body, HTML). |
| Curated logic | `core/tests/curated.test.ts` | List extraction and page info, `listAll` (pages, cursors, max pages, errors), account overview (incl. the 401 note), action waiting, VM / zone lookups, DNS upsert scenarios, resolvers. |
| Config and gating | `core/tests/config-gating.test.ts` | `loadConfig` parsing and errors, secrets from env, redaction, debug logging (body masked), gate details, request building edge cases, classification consistency for every operation, tokenizer. |
| MCP protocol | `mcp/tests/protocol.test.ts` | Built server over stdio with a local fake API: initialize, tools/list in full (388 generated tools + curated) / compact (exact 10 tools) / auto, tools/call success and errors, compact meta tools, resources list/read, prompts list/get, 10 parallel calls with per-product credentials asserted on every request. |
| MCP concurrency | `mcp/tests/concurrency.test.ts` | 200 in-flight calls with random latency across products: each request carries its own product's credentials; two servers with different configs in one process; env snapshot isolation. |
| MCP redaction | `mcp/tests/redaction.test.ts` | A canary token, PaaS key and password through tool results, API errors that echo them, HTML pages, redirects, curated tools, resources, `PARSPACK_DEBUG` stderr, dry-run previews, and internal errors. |
| CLI help examples | `cli/tests/examples.test.ts` | Every example in every `--help` (≈100 commands) runs against a fake of the whole API (requests routed to catalog operations): exits 0, output parses, sends the documented operation, every request is a catalog operation; the same with `--dry-run` sends only side-effect-free GETs. |
| CLI UX | `cli/tests/ux.test.ts` | `--help` for every command (exit 0, examples on every leaf), unknown commands / options / operations with suggestions (exit 2), usage-error table, output modes table / json / yaml / raw / `--query` / `--all` for 13 list commands, TTY vs piped default, NO_COLOR / `--no-color`, Windows (`%APPDATA%` and the roaming-profile fallback) and XDG config paths, profile switching end to end (login, list, use, remove, logout, precedence of `--token` / env / `--profile` / `PARSPACK_PROFILE`), login and whoami probes, completion scripts for 4 shells (`bash -n` and sourcing), `__complete`, table renderers, price quotes, prompts (typed name, y/N, Ctrl-C, backspace), regressions, and a canary audit of stdout, stderr and `--debug` output. |
| CLI follow-ups | `cli/tests/followups.test.ts` | Compact overview cells (every status), full details in json / yaml / `--debug`; CLI wording for disabled products (and the unchanged MCP default); the color rule table and FORCE_COLOR / NO_COLOR / `--no-color` on every color path, per stream; redaction of misspelled secret options; price-quote formatting. |
| Packaging | `scripts/test-pack.mjs` (`npm run test:pack`) | `npm pack` both packages; tarballs ship no sources / tests / config files and do not depend on `@parspack/*`; install into a clean temp project; run the installed binaries: `parspack-mcp --version`, initialize + tools/list + tools/call over stdio; `parspack --version`, `search`, `call --dry-run` (dummy token absent), unknown-command suggestion, `completion bash`. Cross-platform (CI runs it on Ubuntu and Windows); strips every `PARSPACK_*` variable from the environment. |

## Findings

Severity: **high** = security / data exposure or wrong resource changed; **medium** = crash, wrong result or resource exhaustion; **low** = misleading behaviour, UX.

| # | Severity | Component | Finding | Fix | Test |
|---|---|---|---|---|---|
| 1 | medium | core (MCP, CLI) | **Debug logs printed secrets in request bodies.** `PARSPACK_DEBUG` / `--debug` logged the JSON body verbatim, e.g. the mailbox password of `hosting_create_email_account`. The MCP dry-run preview also echoed password fields (the CLI masked them separately). | Shared `redactSecretFields` in `core/src/log.ts` (password / passwd / passphrase / secret / token / api_key / private_key, any depth); used for the debug log and every dry-run preview; the CLI now uses the same function. | `config-gating.test.ts` (debug logging), `contract.test.ts` (dry-run for 490 ops), `mcp/tests/redaction.test.ts`, `cli/tests/ux.test.ts` (canary) |
| 2 | medium | cli | **Prototype pollution via `--param`.** `--param __proto__.polluted=1` (or `constructor.prototype.x`) wrote to `Object.prototype` for the rest of the process. | `parseParams` rejects `__proto__`, `constructor`, `prototype` and empty key parts as a usage error and only descends into own properties. | `ux.test.ts` › regressions |
| 3 | medium | core | **Unbounded response bodies.** A huge or endless response was read completely into memory (only the character cap after reading). | Streaming read with a byte cap `PARSPACK_MAX_RESPONSE_BYTES` (default 16 MiB; `Content-Length` checked first); the error has a hint. Documented in both packages (en / fa). | `http-resilience.test.ts` (declared, streamed, multi-byte, real 32 MiB server) |
| 4 | medium | core (MCP, CLI) | **Header values were not validated.** An object header param (PaaS `namespace`) was sent as `[object Object]`; CR/LF or non-Latin text in a header param, a token, an API key or a `PARSPACK_<P>_<HEADER>` default made `fetch` throw, reported as a misleading "network error" (and retried). | Header params must be scalars and header-safe (`RequestError` with a clear message); credentials are checked with the variable name in the message; the CLI maps them to usage / auth errors. | `fuzz.test.ts`, `config-gating.test.ts`, `ux.test.ts` (canary: bad header value) |
| 5 | medium | core (CLI `cdn …`, MCP curated) | **Nested CDN zones were "ambiguous".** A host such as `a.shop.example.com` with zones `shop.example.com` and `example.com` failed to resolve, although the more specific zone is the right one. | `resolveZone` prefers the longest matching zone; equally specific duplicates are still ambiguous. | `curated.test.ts`, `ux.test.ts` › regressions |
| 6 | medium | core (MCP, CLI) | **Search crashed on prototype words.** `parspack_search_operations` / `parspack search` threw "… is not iterable" for queries containing `constructor`, `toString`, etc. (synonym lookup on a plain object). | `Object.hasOwn` lookup. | `fuzz.test.ts`, `protocol.test.ts`, `ux.test.ts` |
| 7 | low | cli | **Billable / destructive calls confirmed before validating.** With a missing argument (or no credentials) the CLI fetched a price quote and asked "Continue? [y/N]", then failed with "Missing required argument(s)". | `execute` builds the request (validates arguments and credentials) before quoting and prompting. | `ux.test.ts` › "checks arguments and credentials before quoting…" |
| 8 | low | cli | **Profiles accepted `Object.prototype` names.** `profiles use constructor` reported success (and wrote `active: "constructor"`); `remove` / `logout --profile toString` likewise; a `__proto__` profile in a hand-edited `config.json` replaced the prototype of the profile map, lending its token to every profile name. | `getProfile` (own properties only), `__proto__` skipped when reading the config. | `ux.test.ts` › "rejects unknown, prototype and invalid profile names", "ignores a __proto__ profile" |
| 9 | low | cli | **`--query` read inherited properties** (`--query constructor` on an object returned `Object`). | Field access uses own properties only; object keys are defined, not assigned. | `ux.test.ts` › regressions |
| 10 | low | cli | **Not every secret was redacted from commander output and top-level errors.** Only `PARSPACK_API_TOKEN` / `--token` were known; e.g. `PARSPACK_PAAS_API_KEY` echoed in an "unknown option" message or an error was printed. | `secretsFromEnv` (every `PARSPACK_*` token / key / secret) plus `--token` values, applied to commander's `writeOut` / `writeErr` and to errors. | `ux.test.ts` (canary) |
| 11 | low | mcp | **"Internal error" messages were not redacted** (an unexpected exception text containing the token would reach the client). | Redacted with the configured secrets. | `redaction.test.ts` |
| 12 | low | core | **No retry or hint for connection errors.** A single `ECONNRESET` on a safe GET failed the call; network errors had no hint, and timeouts and DNS / TLS failures all read the same. | Safe reads (read-only, non-billable GETs) are retried with backoff after connection errors (never timeouts or writes); hints for timeout, DNS, refused, TLS; writes add "the request may still have been applied". | `http-resilience.test.ts` |
| 13 | low | core | **Large HTML error pages returned verbatim** (proxy / gateway pages, thousands of characters of markup to the model or terminal). | HTML bodies over 500 characters are summarised (title + text excerpt, length). Short ones are unchanged (existing behaviour). | `http-resilience.test.ts` |
| 14 | low | core | **Redirects had no explanation.** A 3xx (wrong base URL, proxy) produced a bare status. | Hint pointing at `PARSPACK_BASE_URL_<PRODUCT>`; redirects are still never followed, so the token never goes to another host. | `http-resilience.test.ts` |
| 15 | low | core | **`__proto__` argument silently dropped** from a JSON body (assigned to a plain object). | Bodies are built on `Object.create(null)`. | `fuzz.test.ts` |
| 16 | low | core | **Search tokenizer split plural acronyms**: "VMs" became "v" + "ms", so `search VMs` ranked poorly. | Plural acronyms are kept whole. | `config-gating.test.ts` (tokenizer) |
| 17 | low | cli | **No suggestion for mistyped operation ids** in `call` / `describe` (commander suggests only for commands and options). | "Did you mean …?" from edit distance, falling back to the search index. | `ux.test.ts` |
| 18 | low | core (MCP) | **Overview 401 without context** (see the 401 investigation below). | When one product answers 401 while others accept the same credentials, the overview adds a note that the token is valid and the product's permission / a transient response is the likely cause. | `curated.test.ts` |
| 19 | doc | mcp docs | Troubleshooting (en / fa) gave `PARSPACK_MAX_RESPONSE_CHARS` default 50,000; it is 200,000. | Fixed. | `docs:check` |

### Follow-ups from live testing of the published CLI

| # | Severity | Component | Finding | Fix | Test |
|---|---|---|---|---|---|
| 20 | low | cli | **`overview -o table` printed the full error and hint in the ITEMS cell** (hundreds of characters per failed product), which broke the table layout. | Compact STATUS cell (`unauthorized (401)`, `no access (403)`, `plan limit (403)`, `not found (404)`, `rate limited (429)`, `error 500`, `redirect (302)`, `timeout`, `unreachable`, `response too large`); a stderr note points to `-o json`; `--debug` prints the full messages on stderr; json / yaml unchanged. | `followups.test.ts` › 1 |
| 21 | low | core (MCP, CLI) | **Overview errors lost the API's message.** `briefError` kept the first 3 lines of "summary / Hint / body", so the response body (the API's own message) was cut to `{`. Found while checking that json keeps the full details. | Errors are flattened to one line (≤ 600 characters, `…` when cut). | `curated.test.ts` › "keeps the API's own message…", `followups.test.ts` › 1 |
| 22 | low | cli | **Skipped products used the MCP wording** "product not enabled on this server (PARSPACK_PRODUCTS)". | `accountOverview` takes a `disabledReason`; the CLI passes "product disabled (--products / PARSPACK_PRODUCTS)"; the MCP default is unchanged. | `followups.test.ts` › 2 |
| 23 | low | cli | **`FORCE_COLOR` was ignored**, and one color decision covered both streams: with only stderr on a terminal, `-o table` data piped to a file got ANSI codes. Commander decided on its own from the real process streams. | One rule in `src/colors.ts` (`--no-color` > `NO_COLOR` > `FORCE_COLOR` (`0`/`false` = off) > `TERM=dumb` > TTY), applied per stream to table data, write confirmations, dry-run previews, warnings, prompts, price quotes, the error prefix and commander's help / errors; stderr messages styled with stdout colors are stripped when stderr is plain. | `followups.test.ts` › 3 (rule table + every path) |
| 24 | low (security) | cli | **Misspelled secret options were echoed**: `--tokn=SECRET` → "unknown option '--tokn=SECRET'". | Values of options the CLI does not know whose name looks like a secret (`tok`, `secret`, `pass`, `pwd`, `key`, `auth`, `cred`), in `--x=value` and `--x value` form, are added to the redaction list before parsing. Known options (e.g. `--public-key`) are unaffected. | `followups.test.ts` › 4 |
| 25 | low | cli | **Price quotes showed raw numbers** (`price_monthly 3500000`, TLD entries as JSON). | Prices (price / cost / amount / fee / total / register / renew / …; `transfer` only in TLD tables) get thousands separators and the currency unit when the API sends one (`currency`, `currency_code`, `unit` on the object or an enclosing one; no unit is guessed); nested objects are flattened; sizes, ids, memory etc. stay as they are. | `followups.test.ts` › 5, `ux.test.ts` › price quotes |

Also: `packages/cli/package.json` was missing a newline between two scripts (cosmetic); fetch now gets a fresh copy of the headers on every attempt (defensive, see below).

## The one-off HTTP 401 on `parspack_account_overview` in parallel

Investigation: the overview runs one probe per product in parallel. Looked for shared mutable state that could put the wrong (or no) credentials on a request:

- headers are built per call from the config; nothing is cached between calls;
- token resolution is a pure function of the config env (product token → product API key → shared token);
- the MCP server snapshots the environment once (`{...process.env, ...flags}`) and never mutates it; the CLI copies the env into its runtime;
- the deny-list regex cache uses non-global regexes (no `lastIndex` state);
- the retry loop reused the same headers object between attempts; it now passes a fresh copy to `fetch` on each attempt (defensive: no code path mutated it, but a `fetch` implementation could).

Tests: 10 parallel calls over stdio against a fake API, and 200 in-flight calls in-process with random latency, assert the exact credentials of every request (bearer per product, `x-api-key` for PaaS). No mix-up was reproduced.

Conclusion: the client sends the right credentials in parallel; the 401 most likely came from the API side (a product-specific permission on the token, or a transient edge / rate-limit response reported as 401). The overview now says so when it happens (finding 18), so the user knows the token itself is fine. If it recurs, run with `PARSPACK_DEBUG=true` (tokens are redacted) to see which product and response.

## Suspicious, not fixed

- **`call <mutating GET> --all`** would go through the pagination path, which does not ask for confirmation. Latent only: none of the 6 mutating GETs is paginated, so `--all` never applies to them. Worth a guard if the spec changes.
- **Bash completion and `COMP_WORDBREAKS`**: words containing `=` or `:` (e.g. `--output=js`) are split by bash before `__complete` sees them, so completion of `--opt=value` forms is incomplete. Cosmetic.
- **Misspelled secret flags** whose name does not look like a secret (e.g. `--tk=SECRET`) are still echoed by commander; secret-looking names are redacted since finding 24. Commander also gives no "Did you mean" for the `--opt=value` form of an unknown option (only for `--opt value`).
- **`loadConfig()` without arguments reads `process.env` by reference**: config is a snapshot of values at load time, but callers that mutate `process.env` later and reload get the new values. By design; the MCP server and CLI pass explicit env snapshots.
- **Price quotes without a currency field** show no unit: the unit is shown only when the API sends one (finding 25), and the CLI does not guess Rial vs Toman. Whether the live pricing endpoints include a currency field could not be checked without API access.
- **Coverage gaps that remain** are mainly defensive branches (unknown API envelope shapes, Windows-only `chmod` failures, interactive TTY raw-mode corner cases).
