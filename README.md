# parspack-mcp

Unofficial [Model Context Protocol](https://modelcontextprotocol.io) server for the [Parspack](https://parspack.com) public APIs: **Cloud Server, CDN, SSL, Domains, Hosting and PaaS**.

> **Disclaimer:** this is an unofficial community project. It is not affiliated with, endorsed by, or supported by Parspack. Use it at your own risk.

<div dir="rtl">

## فارسی

`parspack-mcp` یک سرور MCP غیررسمی برای APIهای عمومی پارس‌پک است (سرور ابری، CDN، SSL، دامنه، هاست و PaaS). با آن می‌توانید از داخل Claude، Cursor و هر کلاینت MCP دیگری سرویس‌های پارس‌پک خود را مدیریت کنید. هر عملیات API به یک ابزار (tool) تبدیل شده است: در مجموع ۴۹۰ ابزار.

- **توکن:** از پنل کاربری پارس‌پک یک API Token بسازید و در متغیر `PARSPACK_API_TOKEN` قرار دهید.
- **نصب در Claude Code:** `claude mcp add parspack -e PARSPACK_API_TOKEN=... -- npx -y parspack-mcp`
- **ایمنی:** ابزارهای مخرب (حذف، خاموش‌کردن، بازنشانی، بازگردانی) و ابزارهای هزینه‌دار (سفارش، خرید و تمدید) به‌صورت پیش‌فرض غیرفعال‌اند و فقط با `PARSPACK_ALLOW_DESTRUCTIVE=true` و `PARSPACK_ALLOW_BILLING=true` فعال می‌شوند. با `PARSPACK_READ_ONLY=true` فقط ابزارهای خواندنی (GET) ثبت می‌شوند.
- **تعداد ابزار زیاد است؟** با `PARSPACK_PRODUCTS=cdn,server` فقط محصولات لازم را بارگذاری کنید یا با `PARSPACK_TOOL_MODE=compact` به‌جای ۴۹۰ ابزار فقط ۳ ابزار جست‌وجو، توضیح و فراخوانی داشته باشید.
- این پروژه غیررسمی است و هیچ وابستگی‌ای به شرکت پارس‌پک ندارد.

</div>

## What it does

- **Spec-driven.** Every operation in Parspack's merged OpenAPI spec (`specs/all-api.openapi.yaml`, 490 operations) becomes one MCP tool named `<product>_<operation>`, for example `server_list_all_vms`, `cdn_store_dns_record` or `domain_domain_availability_check`.
- **Offline catalog.** The spec ships with the package and is compiled to `generated/operations.json` at build time. The server never downloads a spec.
- **Correct base URL per product.** Each operation uses the `servers` entry the spec gives it (`/cserver`, `/cdnapi`, `/sslv2`, `/api/paas`, or the root host for Domains and Hosting).
- **Safe by default.** Destructive and billable tools are not registered unless you opt in. See [Safety](#safety).
- **Two tool modes.** `full` (one tool per operation) or `compact` (three meta-tools). See [Tool modes](#tool-modes).

Requires Node.js 18 or newer. Transport: stdio.

## Getting a token

Create an API token in your Parspack panel at <https://my.parspack.com> (the API docs describe it as "visit your dashboard and click **Generate API token**"), and enable the permissions for the endpoints you plan to use. Domains and Hosting tokens carry per-route permissions and an optional IP allowlist; a missing permission returns `403`.

All six products use `Authorization: Bearer <token>`. PaaS alternatively accepts an API key from the panel's *Developer settings*, sent as an `x-api-key` header (`PARSPACK_PAAS_API_KEY`).

The token is read when a tool is called, not at startup, so `tools/list` works without one. The server never includes the token in tool output, and scrubs it from API responses and error messages.

## Setup

### Claude Code

```bash
claude mcp add parspack -e PARSPACK_API_TOKEN=your-token -- npx -y parspack-mcp
```

With options, for example read-only CDN and Cloud Server:

```bash
claude mcp add parspack \
  -e PARSPACK_API_TOKEN=your-token \
  -e PARSPACK_PRODUCTS=cdn,server \
  -e PARSPACK_READ_ONLY=true \
  -- npx -y parspack-mcp
```

### Claude Desktop

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "parspack": {
      "command": "npx",
      "args": ["-y", "parspack-mcp"],
      "env": {
        "PARSPACK_API_TOKEN": "your-token",
        "PARSPACK_TOOL_MODE": "compact"
      }
    }
  }
}
```

### Cursor

Add to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project):

```json
{
  "mcpServers": {
    "parspack": {
      "command": "npx",
      "args": ["-y", "parspack-mcp"],
      "env": {
        "PARSPACK_API_TOKEN": "your-token",
        "PARSPACK_PRODUCTS": "cdn,server"
      }
    }
  }
}
```

Cursor and some other clients cap the number of tools they will use. Limit the products or use compact mode there.

## Environment variables

`<PRODUCT>` is one of `SERVER`, `CDN`, `SSL`, `DOMAIN`, `HOSTING`, `PAAS`.

| Variable | Default | Purpose |
|---|---|---|
| `PARSPACK_API_TOKEN` | none | Bearer token used for every product. Required when a tool is called. |
| `PARSPACK_<PRODUCT>_TOKEN` | none | Bearer token for one product; overrides `PARSPACK_API_TOKEN` for it. |
| `PARSPACK_PAAS_API_KEY` | none | PaaS API key, sent as `x-api-key`. Used when no `PARSPACK_PAAS_TOKEN` is set; takes precedence over the shared `PARSPACK_API_TOKEN`. |
| `PARSPACK_PAAS_NAMESPACE` | none | Default for the `namespace` header that most PaaS operations accept, when the tool call does not pass one. |
| `PARSPACK_BASE_URL_<PRODUCT>` | from the spec | Replaces the base URL for one product, e.g. `PARSPACK_BASE_URL_CDN=https://my.parspack.com/cdnapi`. |
| `PARSPACK_PRODUCTS` | all | Comma-separated products to load: `server,cdn,ssl,domain,hosting,paas`. |
| `PARSPACK_TOOL_MODE` | `full` | `full` = one tool per operation; `compact` = three meta-tools. |
| `PARSPACK_READ_ONLY` | `false` | `true` registers only GET tools. Wins over the two `ALLOW` flags. |
| `PARSPACK_ALLOW_DESTRUCTIVE` | `false` | `true` registers destructive tools. |
| `PARSPACK_ALLOW_BILLING` | `false` | `true` registers tools that spend money. |
| `PARSPACK_TIMEOUT_MS` | `30000` | Per-request timeout in milliseconds. |
| `PARSPACK_LANG` | `en` | Value of the `Accept-Language` header (e.g. `fa`). |
| `PARSPACK_MAX_RESPONSE_CHARS` | `200000` | Longer API responses are truncated before they are returned. |

Booleans accept `true/false`, `1/0`, `yes/no`, `on/off`. An invalid value stops the server at startup with a message on stderr.

## Tool modes

| | `full` (default) | `compact` |
|---|---|---|
| Tools exposed | One per operation: 390 by default, up to 490 | 3 |
| Use it when | The client handles large tool lists, or you load only a few products with `PARSPACK_PRODUCTS` | The client has a tool limit, you want all six products at once, or you want to keep the context small |
| Cost | Each tool's name, description and schema are sent to the model up front | One or two extra calls to find and inspect an operation before running it |

Compact mode tools:

- `parspack_search_operations`: keyword and/or product search. Returns operation ids with method, path and parameter names (`*` marks required ones). Gated operations are hidden unless `include_disabled` is `true`.
- `parspack_describe_operation`: the full input schema and safety flags of one operation id.
- `parspack_call_operation`: runs an operation id with `arguments`. The same read-only, destructive and billing rules apply as in full mode; a blocked call returns an error that names the setting.

Operation ids in compact mode are the tool names of full mode.

## Safety

Three independent switches decide which operations are available. In full mode a blocked operation is not registered at all; in compact mode calling it returns an error.

- **Destructive** (69 operations), off unless `PARSPACK_ALLOW_DESTRUCTIVE=true`: every `DELETE`, plus operations that delete, destroy, remove, uninstall, terminate, restore, roll back, reset, rebuild or power off something, or that change a password. Examples: `server_destroy_an_existing_vm`, `cdn_destroy_cache`, `hosting_reset_host`, `paas_power_off_an_application`, `paas_restore_a_backup`.
- **Billable** (31 operations), off unless `PARSPACK_ALLOW_BILLING=true`: placing orders, registering, renewing and transferring domains, ordering hosting or SSL, generating invoices, creating VMs and other paid resources, scaling PaaS resources, charging the wallet. Pricing, availability and "quote only" cost endpoints stay available.
- **Read-only**, `PARSPACK_READ_ONLY=true`: only GET tools are registered (229), whatever the other two flags say.

Things worth knowing:

- **Six GET endpoints change state** and are therefore not treated as read-only: `hosting_restore_backup`, `hosting_terminate_retailer_hosts`, `hosting_suspend_retailer_hosts` (these three are also destructive), `hosting_activate_retailer_hosts`, `hosting_active_memcached_extension` and `hosting_find_user_cms`. That is why read-only mode registers 229 tools although the spec has 235 GET operations.
- **`server_initiate_a_vm_action` is gated by its `type` argument.** `reboot`, `power_on`, `rename` and `enable_ipv6` always work. `power_off`, `restore`, `rebuild`, `password_reset` and `disable_backups` need `PARSPACK_ALLOW_DESTRUCTIVE=true`. `enable_backups`, `resize`, `snapshot` and `change_backup_policy` need `PARSPACK_ALLOW_BILLING=true`. Blocked values are removed from the advertised enum and rejected at call time.
- Tools carry MCP annotations: `readOnlyHint` for read-only GETs and `destructiveHint` for destructive tools.
- Classification is a heuristic plus reviewed override lists in [`src/classify.ts`](src/classify.ts). It is a guard rail, not a guarantee: an ordinary update (DNS records, firewall rules, name servers, environment variables) can still break a service, and Parspack may charge for operations this project does not flag. Give the token only the permissions you need, and prefer `PARSPACK_READ_ONLY=true` for exploration.
- Requests time out after 30 seconds by default. Redirects are not followed. Non-2xx responses are returned as tool errors with the status and body.

## Products and tools

| Product | Prefix | Base URL | Tools | Read-only | Destructive | Billable |
|---|---|---|---:|---:|---:|---:|
| Cloud Server | `server_` | `https://my.parspack.com/cserver` | 44 | 24 | 9 | 2 |
| CDN | `cdn_` | `https://my.parspack.com/cdnapi` | 108 | 49 | 13 | 1 |
| SSL | `ssl_` | `https://my.parspack.com/sslv2` | 11 | 6 | 1 | 1 |
| Domains | `domain_` | `https://my.parspack.com` | 34 | 14 | 2 | 8 |
| Hosting | `hosting_` | `https://my.parspack.com` | 162 | 73 | 25 | 15 |
| PaaS | `paas_` | `https://my.parspack.com/api/paas` | 131 | 63 | 19 | 4 |
| **Total** | | | **490** | **229** | **69** | **31** |

With the default settings 390 tools are registered (490 minus 69 destructive and 31 billable).

Tag groups (tool count per tag):

- **Cloud Server:** Actions (2), Firewalls (9), Images (1), Regions (1), Reserved IP Actions (2), Reserved IPs (4), SSH Keys (5), Sizes (1), Snapshots (3), VM Actions (4), VMs (7), VPCs (5)
- **CDN:** Antivirus (2), Bulklist (5), Cache Management (7), Country (1), Dns (6), Firewall (9), Load Balance (10), ModSec (12), Network (8), Optimization (2), Order (3), Origin Rules (6), Page Rules (5), Rate Limit Rule (6), Report (6), SSL (5), Service (3), Service Settings (4), Transform Rules (6), Upstream Errors (2)
- **SSL:** General Information (3), SSL Certificate Management (2), SSL Order Processing (4), SSL Orders (2)
- **Domains:** Domain (21), Availability (3), Contacts (4), Orders (5), Pricing (1)
- **Hosting:** Addon Domains (5), Availability (2), Backup Management (9), CMS Manager (25), Cron Jobs (6), DNS Records Management (3), Database Management (13), Domain Pointers (3), Email (6), FTP Accounts (3), Host Management (14), Invoices (2), Logs (1), Orders (16), PHP Setting (12), Pricing (11), Retailers (9), SMTPIP (1), SSL (7), Scan (7), Scripts (1), Settings (1), Subdomains (4), Translations (1)
- **PaaS:** Applications (55), Account (8), Backups (11), Billing (6), Catalog (11), Environment (10), Jobs (3), Networking (10), Registries (4), Source control (12), System (1)

Run `npm run stats` to print these numbers and the full destructive and billable lists from the current spec.

## How tools map to the API

- **Name:** `<product>_<operationId in snake_case>`, at most 64 characters, `[a-z0-9_]` only. If an operationId were missing or duplicated the name would fall back to method plus path; that does not happen in the current spec.
- **Arguments:** path parameters, query parameters, header parameters and the properties of the JSON request body, flattened into one object. Required ones are marked required.
- **Description:** the spec's summary and a shortened description, followed by `[METHOD /path]`.
- **Result:** the response body as JSON text. A non-2xx status gives `isError: true` with the status and body.
- Arguments that the spec does not list are passed through (query string for GET, JSON body otherwise), so a gap in the spec does not block a call.

The spec is generated by Scribe and has some quirks that the generator corrects:

- Path parameters that are declared but absent from the URL template are dropped.
- GET operations documented with a JSON body send those fields as query parameters.
- Body fields that repeat a path parameter (`action_id` next to `{actionId}`) are not exposed twice; they are filled from the path argument.
- Flattened body keys such as `readinessProbe[command]` are folded back into nested objects.
- Booleans in query strings are sent as `1`/`0`.

## Development

```bash
npm install
npm run build   # generate the catalog from the spec, then compile to dist/
npm test        # builds, then runs vitest (unit, mocked-fetch and stdio end-to-end tests)
npm start       # run the server on stdio
```

To update the API surface, replace `specs/all-api.openapi.yaml` and run `npm test`. The generator fails if an override in `src/classify.ts` names an operation that no longer exists, and the tests pin the operation counts, so review both after a spec change.

| Path | Contents |
|---|---|
| `specs/all-api.openapi.yaml` | Parspack's merged OpenAPI 3.0.3 spec (source of truth) |
| `scripts/generate.ts` | Spec to `generated/operations.json` |
| `src/classify.ts` | Destructive, billable and read-only rules with override lists |
| `src/http.ts` | Request building, auth, timeout, error handling |
| `src/tools.ts` | Full and compact tool sets, gating |
| `src/server.ts`, `src/index.ts` | MCP server and stdio entry point |

## License

MIT, see [LICENSE](LICENSE). Not affiliated with Parspack. "Parspack" is a trademark of its owner.
