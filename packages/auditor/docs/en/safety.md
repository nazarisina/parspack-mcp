# Safety

[فارسی](../fa/safety.md) · [Docs home](../../README.md)

`parspack-audit` reads; it never changes anything. There is no "fix" or "apply" mode. When one API operation fixes a finding, the report shows it as a `parspack call …` command for you to review and run.

## Five layers

Each layer works on its own; a request has to pass all of them.

1. **Allowlist.** The auditor can name only 28 operations, all `GET` (list below). Nothing else exists for it.
2. **Catalog assertions.** Before the first request, every allowlisted operation is checked against the API catalog: it exists, its method is `GET`, it is classified read-only, not destructive, not billable, has no argument gate, and is not in `NEVER_CALL`. Any failure stops the run with exit 3.
3. **`NEVER_CALL`.** Some endpoints are `GET` but are still unsafe for an auditor: they have side effects, return secrets or return personal data. They are listed by name and added to the deny list given to the API client, so they are refused even if something asked for them.
4. **Core gating.** The shared API client runs in read-only mode (`PARSPACK_READ_ONLY=true`, destructive and billable actions off, dry run off). It refuses any operation not classified read-only, whatever the auditor asks for. Your own `PARSPACK_DENY_OPERATIONS` is applied too.
5. **Fetch guard.** The last line, independent of the catalog: every request goes through a guard that refuses anything that is not a `GET`, has a body, or is not under a known Parspack base URL. A refusal stops the run with exit 3. Redirects are never followed, so the token cannot be sent to another host. The guard also enforces the rate limit, the request budget and the deadline.

Each layer has tests, including a static scan of the source (no operation name outside the allowlist, no network call outside the client), a full audit on a mocked account that checks every recorded request, and tests that send `POST`, a body or another host to the guard and expect exit 3.

## The allowlist (v0.1)

| Product | Operations | Calls |
|---|---|---|
| Cloud Server | `server_list_all_vms`, `server_list_of_all_firewalls_for_a_user`, `server_list_all_ssh_keys`, `server_list_all_snapshots`, `server_list_reserved_ips` | once per account (paged) |
| | `server_list_vm_actions` | once per stopped VM |
| CDN | `cdn_get_service_list` | once per account |
| | `cdn_get_service`, `cdn_index_dns_record`, `cdn_index_dns_sec_status`, `cdn_index_ddos_action`, `cdn_index_hsts`, `cdn_index_min_tls_version`, `cdn_index_https_convertor`, `cdn_index_edge_to_upstream_connection`, `cdn_index_rate_limit_rule`, `cdn_index_firewall_rules`, `cdn_index_ip_reputation`, `cdn_index_modsec_rules`, `cdn_get_ns_records`, `cdn_index_ssl_certificate`, `cdn_index_cache_settings`, `cdn_get_monthly_traffic_usage` | once per zone |
| SSL | `ssl_list_all_ssl_orders` | once per account (paged) |
| Domains | `domain_list_domains` | once per account (paged) |
| | `domain_get_domain_details_by_hash`, `domain_get_name_servers`, `domain_get_whois_protection` | once per domain |

## `NEVER_CALL`

| Operation | Why |
|---|---|
| `domain_send_domain_epp_code` | returns (and may send) the transfer authorization code |
| `domain_get_domain_whois_information` | personal data, not needed |
| `ssl_get_ssl_certificate` | asks the SSL provider to fetch the certificate: a side effect |
| `hosting_generate_backup_download_link`, `hosting_generate_daily_backup_download_link_for_suspended_host`, `hosting_download_database` | create download links |
| `hosting_get_word_press_admin_url` | returns a login link |
| `hosting_email_account_messages_list` | mail log |
| `hosting_check_delete_cms` | part of a delete flow |
| `paas_prepare_a_backup_download` | returns a link and a password |
| `paas_preview_a_restore`, `paas_start_the_github_redirect`, `paas_get_the_ai_response`, `paas_get_source_code_info` | side effects or out of scope |
| `paas_get_the_ci_cd_webhook` | returns the webhook secret |
| `paas_get_pod_logs`, `paas_list_api_keys`, `paas_get_environment_variables` | logs, keys and secret values |
| `cdn_index_access_log`, `cdn_index_security_log`, `cdn_index_error_log`, `cdn_index_waf_log` | logs with visitors' data |

A test asserts that the allowlist and `NEVER_CALL` never overlap.

## What is read, and what is never stored

The auditor reads configuration and metadata: resource names and ids, IPs, firewall rules, DNS records, zone settings, certificate and domain dates and statuses, plan names. It does not read logs, mailboxes, WHOIS contact data, database dumps, backups or file contents. It does not probe anything from outside either: no port scans, TLS handshakes or DNS lookups; every finding comes from what the API returns.

Some read-only responses carry secrets (the CDN certificate endpoint returns the private key). Inside the API client, before any other code sees a response, a sanitizer **deletes** every property named `private_key`, `credentials`, `certificate`, `ca_bundle`, `cab`, `password`, `admin_password`, `db_password`, `epp_code`, `secret` or `token`, at any depth. Raw responses are dropped after normalization. So secrets never reach the rules, the reports, the `--inventory-out` file or the `--debug` log.

The token is redacted from everything written to stdout, stderr and files. There is no `--token` flag, so it never lands in shell history or process lists. Labels in reports come from `--label`, the config file or the profile name, never from the token.

## Verify it yourself

```bash
parspack-audit --plan                  # every operation, method, path and how often; no network, no token
parspack-audit --plan -f json
parspack-audit --products cdn --debug  # every request on stderr: operation, method, URL, status, time
```

`--plan` starts with `Read-only plan: these GET operations are the only ones parspack-audit can call.` and lists, per product, the method, operation, multiplicity (`account (paged)`, `1 per zone`, `1 per domain`, `1 per stopped VM`) and path. `--debug` shows each request as it is sent (`→ <operation> GET <url>`) and each response (`← <operation> HTTP 200 in … ms (… bytes)`), never response bodies, with tokens redacted, so the log is safe to share. Every line should be a `GET` to a Parspack API host.

To block more operations on top of the built-in lists, set `PARSPACK_DENY_OPERATIONS` (comma-separated, globs allowed). The blocked data shows up in the report as a `denied` gap and nothing is sent for it.

Found a way around any of this? Please report it privately: see [SECURITY.md](https://github.com/nazarisina/parspack-mcp/blob/main/SECURITY.md).
