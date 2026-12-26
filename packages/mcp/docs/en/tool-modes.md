# Tool modes, curated tools, resources and prompts

[فارسی](../fa/tool-modes.md) · [Docs home](../../README.md)

Parspack's APIs have 490 operations. Sending 490 tool definitions to a model costs a lot of context (roughly 100k+ tokens), slows every request, and makes picking the right tool harder. Many clients also cap the number of tools. `parspack-mcp` therefore has three modes.

## The modes

### `full`: one tool per operation

Every enabled operation is its own tool (`server_list_all_vms`, `cdn_store_dns_record`, …), plus the curated tools. The model sees each tool's schema up front and can call it directly.

- **Pros:** one step per action; each tool has a precise input schema.
- **Cons:** large tool lists. With all products and default safety settings that is 388 operations + 6 curated = 394 tools.

### `compact`: search, describe, call

A fixed, small set of tools:

| Tool | Purpose |
|---|---|
| `parspack_search_operations` | Ranked keyword search over all operations of the enabled products |
| `parspack_describe_operation` | Full details and JSON input schema of one operation |
| `parspack_call_operation` | Run one operation with arguments (same gates as full mode) |
| `parspack_list_products_and_tags` | Products, tags (API sections), counts and what is enabled |
| curated `parspack_*` tools | see below |

That is 10 tools with the defaults (9 in read-only mode, where the DNS upsert tool is not available).

- **Pros:** tiny, constant context cost; works in every client.
- **Cons:** one or two extra calls (search, describe) before running an unfamiliar operation.

**How search ranks.** Each query word is matched against an operation's name, summary, tag, path, parameter names, the values of its enum parameters (so `reboot` finds the VM action tool) and its description. Name and summary count most. Exact words beat prefixes, which beat substrings. A small synonym table helps with everyday words: *vm ~ server*, *delete ~ destroy/remove*, *purge ~ destroy*, *certificate ~ ssl*, *db ~ database*, *app ~ application*, … Operations matching every word come first; if none matches them all, the closest partial matches are returned and flagged `"match": "partial"`. Filters: `product`, `tag` (see `parspack_list_products_and_tags`) and `method`. Operations blocked by the safety settings are hidden and counted in `hidden_disabled`; pass `include_disabled: true` to see them.

```json
{ "query": "rate limit", "product": "cdn" }
{ "tag": "Backup Management" }
{ "query": "restart", "product": "paas", "method": "PUT" }
```

### `auto` (default): pick for me

`auto` counts the generated tools that would be enabled under your settings (products, read-only, destructive, billing):

- **at most `PARSPACK_AUTO_MAX_TOOLS` (default 100):** full mode;
- **more:** compact mode.

| Your settings | Enabled operations | Mode picked |
|---|---:|---|
| all products, defaults | 388 | compact (10 tools) |
| all products, read-only | 229 | compact (9 tools) |
| `PARSPACK_PRODUCTS=server` | 33 | full (37 tools) |
| `PARSPACK_PRODUCTS=cdn` | 94 | full (98 tools) |
| `PARSPACK_PRODUCTS=hosting` | 122 | compact |
| `PARSPACK_PRODUCTS=hosting`, read-only | 73 | full |
| `PARSPACK_PRODUCTS=server,domain,ssl` | 66 | full (70 tools) |
| `PARSPACK_PRODUCTS=server,cdn` | 127 | compact |

**Why `auto` is the default, and why 100.** Most people install the server with all products and never touch `PARSPACK_TOOL_MODE`. Full mode would then push almost 400 tool definitions into every request, which is wasteful and degrades tool selection in most clients. On the other hand, someone who enables one or two products gets the most direct experience from full mode. 100 is roughly where tool lists start to hurt: it keeps a whole product like CDN (94 tools) in full mode and switches larger selections to compact. Set `PARSPACK_TOOL_MODE` explicitly if you prefer one mode, or tune `PARSPACK_AUTO_MAX_TOOLS` (for example `40` for clients with a 40-tool limit).

The server reports the mode it picked in its startup line on stderr and in the MCP `instructions` it sends to the client.

## Curated tools

Curated tools exist in both modes. Every API call they make goes through the same gates as the generated tools, and the same retries, dry-run handling and redaction.

| Tool | Use it to | Needs |
|---|---|---|
| `parspack_account_overview` | Get one summary of everything: VM count and list (status, size, region, IPs), CDN zones, SSL orders, domains (with expiry), hosting services and PaaS applications. Products are queried in parallel. A failing product (not active, 403, network) is reported with the HTTP status and a hint, and the others still return. Options: `products`, `max_items`. | any product |
| `parspack_list_all` | Fetch every page of a read-only list operation (`operation`, `arguments`, `max_pages` default 10, `per_page`) and merge the items. It understands Laravel (`meta.last_page`, `data.data`) and DigitalOcean-style (`links.pages.next`) paging, stops on an empty or repeated page, and tells you where to continue if `max_pages` is reached. Refuses non-GET and side-effect GETs. | the operation must be enabled |
| `parspack_wait_for_action` | Poll a Cloud Server action until it is completed or errored, with `timeout_seconds` (default 300) and `poll_interval_seconds` (default 5). Pass `vm_id` for a VM action or `reserved_ip` for a reserved-IP action. Returns `outcome`: `completed`, `errored` or `timeout`, plus the status history. | Cloud Server |
| `parspack_find_vm` | Find VMs by exact or partial name, id, or any IP (public, private, IPv6, or a reserved IP pointing at the VM). Scans all pages. | Cloud Server |
| `parspack_find_zone` | Turn a domain, subdomain or URL into the CDN zone and its `zone_uuid` (`www.example.com/path` → zone `example.com`). | CDN |
| `parspack_upsert_dns_record` | Make the records for one host + type in a CDN zone match what you want. It lists the zone's records, then creates (`cdn_store_dns_record`) or updates (`cdn_update_dns_record`), and leaves unchanged records alone. `mode: "replace"` (default) or `"append"`. Accepts a zone uuid or domain, and `content` as a shorthand for one record. Keeps the existing TTL and proxy mode unless you pass new ones. Shrinking a record set requires deleting records, which needs `PARSPACK_ALLOW_DESTRUCTIVE=true`. | CDN, not read-only |

## Resources

MCP resources let clients (and users) browse the catalog without calling the API:

| URI | Content |
|---|---|
| `parspack://products` | Every product with base URL, total / enabled / read-only / destructive / billable counts and per-tag counts |
| `parspack://operations/{product}` | All operations of one product: id, method, path, summary, tag, parameters (`*` = required), safety flags, and whether each is enabled |
| `parspack://operation/{id}` | One operation in full: description, returns, pagination, parameters, the effective input schema, and blocked argument values |

`resources/list` returns `parspack://products` and one `parspack://operations/…` entry per enabled product; the two URI templates are listed in `resources/templates/list`.

## Prompts

Prompts are reusable instructions that clients show as slash commands or menu entries. Each one tells the assistant which tools to use in which order, to read before changing anything, and to ask before making changes.

| Prompt | Arguments | What it does |
|---|---|---|
| `audit_cdn_security` | `domain` (optional) | Read-only review of TLS, HSTS, HTTPS redirect, certificates, WAF, firewall, rate limits, DDoS, DNSSEC and origin exposure, with a severity-ranked table and suggested fixes |
| `create_vm` | `name`, `region`, `size`, `image` (all optional) | Shows options and prices, proposes a configuration, creates the VM after confirmation (billable), waits for it and reports the IP, then suggests a firewall |
| `setup_dns_for_domain` | `domain` (required), `target`, `mail` | Finds where the DNS is served (CDN zone, hosting, registrar), proposes records, applies them with `parspack_upsert_dns_record` after confirmation and verifies |
| `check_hosting_backups` | `host` (optional) | Lists backups and daily-backup status per host, flags hosts at risk, offers (but does not run) a manual backup or daily backups |

Prompts are listed only when the products they need are enabled. In compact mode their text tells the assistant to run operations through `parspack_call_operation`.
