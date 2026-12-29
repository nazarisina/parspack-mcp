# Domains

[فارسی](../../fa/products/domains.md) · [All Domains tools](../../tools-reference.md#domains) · [Docs home](../../../README.md)

Parspack is a domain registrar for international TLDs and for `.ir` domains. The Domains API covers availability checks, pricing, registration, renewal and transfer, plus the settings of domains you already own: name servers, lock, WHOIS and contacts. parspack-mcp is an unofficial project; it exposes the API as tools with the prefix `domain_` against the base URL `https://my.parspack.com`.

There are 34 tools: 14 read-only, 2 destructive and 8 billable. With the default settings 24 of them are enabled (34 minus 2 destructive minus 8 billable).

## What you can do

### Domain (21)

Everything about a domain already in your account. Most tools take a `domainId`.

- **Listing and details:** `domain_list_domains` (paginated) gives each domain with its hash id, status and expiry; `domain_get_domain_details_by_hash` returns one domain; `domain_get_domain_features` shows TLD and registry features, including renewal and redemption pricing where available.
- **Name servers:** `domain_get_name_servers` and `domain_update_name_servers` (`ns1` and `ns2` required, up to `ns4`).
- **Private (child) name servers** such as `ns1.example.com`: `domain_list_private_name_servers`, `domain_add_private_name_server`, `domain_update_private_name_server` and `domain_delete_private_name_server` (destructive).
- **Lock:** `domain_update_domain_lock` turns the registrar transfer lock on or off.
- **WHOIS:** `domain_get_whois_protection` / `domain_update_whois_protection` (privacy), and `domain_get_domain_whois_information` / `domain_update_whois_information` (the registrant data).
- **Transfer out:** `domain_send_domain_epp_code` returns the EPP (authorization) code you give the new registrar.
- **Renewal:** `domain_get_domain_renew_periods` and `domain_get_ir_domain_renew_periods` show periods and prices (free). `domain_renew_domain_invoice` (billable) creates a renewal invoice, and `domain_get_domain_invoice` shows a domain's invoice.
- **Retries:** `domain_retry_register_domain` and `domain_retry_transfer_domain` (both billable) re-run a failed registration or transfer.

### Availability (3)

All free. `domain_domain_availability_check` says whether a domain can be registered, with price and suggestions. `domain_domain_availability_bulk_check` checks a list of names with a given TLD. `domain_domain_transfer_availability_check` says whether a domain can be transferred in, with transfer pricing.

### Pricing (1)

`domain_show_tld_pricing` returns your TLD prices with promotions, EPP support and rules. Free to call.

### Orders (5)

All billable: `domain_register_domain`, `domain_bulk_register_domain`, `domain_renew_domain`, `domain_transfer_domain` and `domain_ir_transfer_domain` (transfer of a `.ir` domain).

### Contacts (4)

Registrant contacts for non-`.ir` domains: `domain_get_contacts`, `domain_create_contact`, `domain_update_contact` and `domain_delete_contact` (destructive).

## Helpful curated tools

- `parspack_list_all`: fetch every page of `domain_list_domains` when you have many domains.
- `parspack_account_overview`: lists your domains with their expiry dates next to the other products; a quick way to see what expires soon.
- `parspack_find_zone`: after pointing a domain to Parspack CDN, confirms that the zone exists and returns its `zone_uuid`.

## Safety notes

- Eight tools spend money and need `PARSPACK_ALLOW_BILLING=true`: register, bulk register, renew, transfer, `.ir` transfer, the renewal invoice, and the two retry tools. Availability checks, TLD pricing and renewal periods stay free and enabled.
- Only two tools are destructive: deleting a private name server and deleting a contact.
- `domain_send_domain_epp_code` is read-only, but the EPP code lets anyone with it transfer the domain away. Treat its output as a secret and do not paste it into shared places. It accepts an optional `otp` argument.
- Several changes are enabled by default and can have large effects: `domain_update_name_servers` moves the whole domain's DNS (wrong values take websites and email offline), and `domain_update_domain_lock` with the lock off makes a transfer possible.
- Domains and Hosting tokens have per-route permissions and an optional IP allowlist. A tool that is missing a permission fails with HTTP 403; add the permission to the token in the Parspack panel. Grant only what you need, for example only read routes for reporting.

## Example prompts

- "Which of my domains expire in the next 60 days?"
  → uses `domain_list_domains` (or `parspack_account_overview`)
- "Is example-shop.com available, and how much does it cost? Also check .net and .ir."
  → uses `domain_domain_availability_check`, `domain_show_tld_pricing`
- "Point example.com to the Parspack CDN name servers."
  → uses `parspack_find_zone`, `cdn_get_ns_records`, `domain_list_domains`, `domain_update_name_servers`
- "Turn on WHOIS privacy and the transfer lock for example.com."
  → uses `domain_list_domains`, `domain_update_whois_protection`, `domain_update_domain_lock`
- "Renew example.org for two years."
  → uses `domain_get_domain_renew_periods`, `domain_renew_domain` (billable)

## Tips

- `domainId` is a hash id such as `SJHGT334hb432` from `domain_list_domains`, not the domain name. `domain_renew_domain` is the exception: it takes the domain name in its `domain` argument plus `reg_period`.
- `domain_list_domains` paginates with `page` and `perpage` (one word).
- The order tools take a single `data` object; ask the assistant to check availability and pricing first so the request uses valid TLDs and periods.
- `.ir` domains follow IRNIC rules: renew periods come from `domain_get_ir_domain_renew_periods` (with the domain and optionally your NIC handle) and transfers use `domain_ir_transfer_domain`.
- If every Domains call returns 401 or 403, check the token's IP allowlist before the permissions. A token with allowed IPs was seen answering **401** (not 403) from an IP outside the list: if your token has allowed IPs, add the IP this server calls from.
