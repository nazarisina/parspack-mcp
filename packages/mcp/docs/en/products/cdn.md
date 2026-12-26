# CDN

[فارسی](../../fa/products/cdn.md) · [All CDN tools](../../tools-reference.md#cdn) · [Docs home](../../../README.md)

Parspack CDN puts your domain behind Parspack's edge network: authoritative DNS, caching, HTTPS, a web application firewall, rate limiting, load balancing and traffic reports. parspack-mcp is an unofficial project; it exposes the CDN API as tools with the prefix `cdn_` against the base URL `https://my.parspack.com/cdnapi`.

There are 108 tools: 49 read-only, 13 destructive and 1 billable. With the default settings 94 of them are enabled (108 minus 13 destructive minus 1 billable). Each domain you add is a "zone" (the API also calls it a "service"), and almost every tool works on one zone through its `zone_uuid`.

## What you can do

### Service (3) and Order (3)

`cdn_get_service_list` lists your zones with their uuid, domain, status and plan; `cdn_get_service` returns one zone. `cdn_destroy_service` (destructive) removes a zone from the CDN. To add a new domain, `cdn_index_order_packages` lists the plans and `cdn_order` (billable) creates the zone with its plan, billing cycle and initial DNS records. `cdn_get_ns_records` returns the Parspack name servers to set at your registrar.

### Dns (6)

`cdn_index_dns_record` lists the zone's records, grouped by host and type. `cdn_store_dns_record` adds a record (if records with the same host and type exist, it appends to them). `cdn_update_dns_record` rewrites the records of one host + type (content, TTL, proxy mode) but cannot add or remove records: the record count stays the same. `cdn_delete_dns_record` (destructive) deletes records by host, type and content. `cdn_index_dns_sec_status` and `cdn_update_dns_sec_status` read and toggle DNSSEC; the DS record is returned when it is enabled.

### Cache Management (7)

`cdn_index_cache_settings`, `cdn_index_cache` and `cdn_show_cache_management` show the cache configuration. `cdn_update_cache_ttl`, `cdn_update_cache_rule` and `cdn_update_cache_per_user_agent` change edge TTL, caching rules and per-user-agent caching. `cdn_destroy_cache` purges the cache and is classified destructive.

### Service Settings (4)

Zone-wide switches: `cdn_update_developer_mode` (bypass the cache while you work), `cdn_update_maintenance_mode`, `cdn_update_query_string_status` (ignore query strings in the cache key) and `cdn_update_origin_offline` (serve cached content when the origin is down).

### Firewall (9), Country (1) and Bulklist (5)

`cdn_index_firewall_rules` and `cdn_show_firewall_rule` list access rules; `cdn_store_firewall_rule` and `cdn_update_firewall_rule` create and change them; `cdn_destroy_firewall_rule` is destructive. The same tag covers IP reputation (`cdn_index_ip_reputation`, `cdn_update_ip_reputation`) and the DDoS action (`cdn_index_ddos_action`, `cdn_update_ddos_action`). `cdn_index_countries` lists country codes for geo rules. Bulklists are reusable account-level lists of IPs/CIDRs, user agents, countries or referrers for use in rules: `cdn_get_all_bulklist`, `cdn_get_a_specific_bulklist`, `cdn_create_a_new_bulklist`, `cdn_update_a_bulklist` and `cdn_delete_a_bulklist` (destructive).

### ModSec (12)

The ModSecurity web application firewall. `cdn_index_modsec_rules` and `cdn_set_zone_modsecrules` read and set the zone's rule sets. Custom rules: `cdn_index_modsec_custom_rule`, `cdn_show_modsec_custom_rule`, `cdn_store_modsec_custom_rule`, `cdn_update_modsec_custom_rule`, `cdn_delete_modsec_custom_rule` (destructive). ModSec data files: `cdn_data_index`, `cdn_data_show`, `cdn_data_store`, `cdn_data_update`, `cdn_data_delete` (destructive). Rule values and data are base64-encoded in responses.

### Rate Limit Rule (6)

Limit requests per client: `cdn_index_rate_limit_rule`, `cdn_show_rate_limit_rule`, `cdn_store_rate_limit_rule`, `cdn_update_rate_limit_rule`, `cdn_update_priority_rate_limit_rule` (rule order) and `cdn_delete_rate_limit_rule` (destructive).

### Antivirus (2)

`cdn_get_antivirus_status` and `cdn_update_antivirus_status` read and toggle the zone's antivirus scanning.

### Page Rules (5), Origin Rules (6) and Transform Rules (6)

Per-path behaviour. Page rules (`cdn_index_page_rules`, `cdn_store_page_rule`, `cdn_update_page_rule`, `cdn_destroy_page_rule`) change settings for matching URLs. Origin rules (`cdn_index_origin_rules`, `cdn_store_origin_rule`, `cdn_update_origin_rule`, `cdn_update_origin_rule_status`, `cdn_delete_origin_rule`) route requests to a different origin. Transform rules (`cdn_index_transform_rules`, `cdn_store_transform_rule`, `cdn_update_transform_rule`, `cdn_update_transform_rule_status`, `cdn_delete_transform_rule`) rewrite requests and headers. Each has a `show` tool; the delete/destroy tools are destructive, and the `_status` tools enable or disable a rule without deleting it.

Origin and transform rules match requests with `rule_items`: an array of **OR groups**, each an array of **AND items** `{field, operation, value}`. The fields seen in the API's examples are `full_url`, `country_code` (a numeric country id) and `user_agent`; the operations are `equals`, `contains`, `list` (the value is an array) and `from_list` (the value is a bulk list id). For example, "URL contains `/api` and the visitor is in country 105, or the user agent contains `bot`":

```json
[
  [{ "field": "full_url", "operation": "contains", "value": "/api" }, { "field": "country_code", "operation": "equals", "value": 105 }],
  [{ "field": "user_agent", "operation": "contains", "value": "bot" }]
]
```

### Load Balance (10)

Load balancers and their servers. `cdn_index_load_balance`, `cdn_show_load_balance`, `cdn_store_load_balance`, `cdn_update_load_balance` and `cdn_destroy_load_balance` manage the pools; `cdn_index_load_balance_servers`, `cdn_show_load_balance_server`, `cdn_store_load_balance_server`, `cdn_update_load_balance_server` and `cdn_destroy_load_balance_server` manage the origin servers in them. A DNS record can point to a pool through `load_balance_id`. Both destroy tools are destructive.

### Network (8)

On/off settings, each with an `index` (read) and `update` tool: HTTPS convertor (`cdn_index_https_convertor`), the protocol the edge uses to reach your origin, `auto`, `http` or `https` (`cdn_index_edge_to_upstream_connection`), WWW redirection (`cdn_index_www_redirection`) and WebSocket support (`cdn_index_websocket`).

### SSL (5)

TLS at the edge: `cdn_index_min_tls_version` / `cdn_update_min_tls_version`, `cdn_index_hsts` / `cdn_update_hsts`, and `cdn_index_ssl_certificate`, which lists the zone's certificates. Note that its response includes the certificate, private key and CA bundle. To buy a certificate, see the [SSL](ssl.md) product.

### Optimization (2) and Upstream Errors (2)

`cdn_get_optimization_status` / `cdn_update_optimization_status` toggle content optimization. `cdn_index_upstream_errors` / `cdn_update_upstream_errors` read and toggle the zone's upstream-errors setting (on/off).

### Report (6)

All read-only: `cdn_index_access_log`, `cdn_index_security_log`, `cdn_index_error_log`, `cdn_index_waf_log`, `cdn_get_top_visitors` and `cdn_get_monthly_traffic_usage`.

## Helpful curated tools

- `parspack_find_zone`: turns a domain, subdomain or URL into the zone and its `zone_uuid` (`https://www.example.com/shop` resolves to `example.com`). Use it first whenever the user names a site.
- `parspack_upsert_dns_record`: sets the records for one host + type in a single call. It lists the zone's records, then creates (`cdn_store_dns_record`) or updates (`cdn_update_dns_record`) as needed. `mode: replace` (default) makes the set exactly what you pass; `mode: append` only adds missing values. The `zone` argument accepts a domain, so no separate lookup is needed.
- `parspack_list_all`: fetch every page of a CDN list such as `cdn_index_firewall_rules` or `cdn_index_access_log`.
- `parspack_account_overview`: lists your CDN zones next to the other products.

## Safety notes

- Every `DELETE` in the CDN API is destructive and hidden unless `PARSPACK_ALLOW_DESTRUCTIVE=true`: DNS records, rules, load balancers, bulklists, ModSec data and the zone itself.
- `cdn_destroy_cache` (cache purge) is also a `DELETE` and therefore destructive. It does not lose data, but a full purge sends all traffic to your origin until the cache warms up again.
- `cdn_order` is the only billable CDN tool (even the `free` plan goes through it). It needs `PARSPACK_ALLOW_BILLING=true`.
- `parspack_upsert_dns_record` in `replace` mode deletes extra records only when destructive operations are allowed. Otherwise it stops with an explanation instead of deleting, and you can use `mode: append` or pass as many records as exist now.
- Many ordinary updates are enabled by default and can still take a site down: changing an A record, enabling maintenance mode, a firewall rule that blocks everyone, raising the minimum TLS version, or turning on HSTS. Ask the assistant to show the current value before changing it.
- `cdn_index_ssl_certificate` returns private keys. It is read-only, but treat the output as secret.

## Example prompts

- "Show me the DNS records of example.com."
  → uses `parspack_find_zone`, `cdn_index_dns_record`
- "Point staging.example.com to 203.0.113.40 with CDN smart caching."
  → uses `parspack_upsert_dns_record` (`host: staging`, `type: A`, `proxy: cdn-smart-caching`)
- "Add a TXT record `v=spf1 include:_spf.example.net ~all` on the apex of example.com without touching the existing TXT records."
  → uses `parspack_upsert_dns_record` (`host: @`, `mode: append`)
- "Block all traffic from 192.0.2.0/24 on example.com and show me the security log for the last hits."
  → uses `parspack_find_zone`, `cdn_store_firewall_rule`, `cdn_index_security_log`
- "How much traffic did example.com use this month, and who are the top visitors?"
  → uses `parspack_find_zone`, `cdn_get_monthly_traffic_usage`, `cdn_get_top_visitors`

## Tips

- Nearly every tool needs `zone_uuid`. Get it with `parspack_find_zone` (accepts a domain, subdomain or URL) or from `cdn_get_service_list`.
- DNS hosts are relative to the zone: use `@` for the apex and `www`, `api` and so on for subdomains.
- `cdn_store_dns_record` and `cdn_update_dns_record` require `ttl` (from a fixed list such as 300, 3600, 86400) and a `proxy` mode: `direct`, `cdn-no-caching`, `cdn-static-caching`, `cdn-smart-caching` or `cdn-always-caching`.
- To change the number of records for a host + type, `cdn_update_dns_record` is not enough: add with `cdn_store_dns_record` or remove with `cdn_delete_dns_record`. `parspack_upsert_dns_record` handles this for you.
- After `cdn_order`, set the name servers from `cdn_get_ns_records` at your registrar (for a domain registered at Parspack, `domain_update_name_servers`).
- Logs can be long. `cdn_index_access_log`, for example, accepts filters such as `from`, `to`, `status_code`, `uri` and `remote_ip`; combine them with `parspack_list_all` and a sensible `max_pages`.
