# Limitations

[فارسی](../fa/limitations.md) · [Docs home](../../README.md)

## Scope of v0.1

- **Products:** Cloud Server, CDN, SSL and Domains. Hosting and PaaS are planned for v0.2 (`--products hosting` is an error until then).
- **Rules:** 36 of the 85 catalogued rules. The rest (more server, CDN, SSL and domain rules, plus the Hosting and PaaS rules) come in v0.2; `--deep` rules that need many extra requests come in v0.3.
- **Front ends:** the `parspack-audit` binary only. The `parspack audit` subcommand, the `parspack_audit` MCP tool and a Docker image are planned for v0.2.
- **No baselines** yet (v0.2): use [waivers](suppressions.md) with expiry dates.
- **No custom rules** and no programmatic npm API. The supported interfaces are the command and the JSON report.
- **No compliance mapping** (CIS, ISO) of rules.

## Only what the API shows

The auditor never probes from outside: no port scans, TLS handshakes or DNS lookups against public resolvers. That keeps it safe for CI and makes runs reproducible, but it means it only knows what the Parspack API returns. Things the API does not expose, and that the auditor therefore cannot check:

- the age of an SSH key (only its type and size);
- whether a domain renews automatically;
- what actually listens on a VM's ports, or a host firewall inside the VM (only cloud firewalls are seen);
- the certificate a site really serves (only the CDN's edge certificate and SSL orders in your account);
- FTP account usage and the state of PaaS backup schedules (relevant for v0.2 rules).

## Plan limits

Some CDN features are not part of every plan, for example the web application firewall on the free plan. The API answers 403 for them. The auditor records these checks as *not evaluated* with the reason `plan_limit`, notes them in the coverage section, and does not count them against the score or mark it partial. CDN-007 reports a missing WAF as `info`.

## Details not yet confirmed against live data

A few API details could not be fully confirmed from the specification. Each has a cautious default that leads to "not evaluated" or a notice, never to a wrong finding:

| Item | What happens |
|---|---|
| SSL order status names | Unknown statuses count as pending and add an `unknown_status` notice. You can extend `sslIssuedStatuses` and `sslInactiveStatuses`. |
| VM status values | Unknown values are treated as "other"; the backup and stopped-VM rules (SRV-006, SRV-007, SRV-008) do not apply to them. |
| Firewall port syntax | A port value that cannot be parsed is not checked, so it gives no false positive. |
| Registrar lock and WHOIS protection for `.ir` | `.ir` is exempt by default (`lockExemptTlds`); set the list to `[]` to check it. |
| Whether backups are enabled | If the API returns neither `features` nor `next_backup_window`, SRV-006 and SRV-007 are skipped for that VM. |
| Nameserver formats | Normalized (trailing dots, case). |
| Invoice status type | Both boolean and text forms are accepted; anything else counts as unpaid. |

## Scale

- Default rate 5 requests per second, 4 in parallel, at most 5000 requests and 15 minutes of collection. An agency account with 100 zones, 50 domains and 30 VMs needs about 1800 requests, roughly six minutes. Raise `--rps` only after a small run.
- Lists are read page by page, up to 50 pages per list.
- When the budget (`--max-requests`) or the deadline (`--deadline`) is reached, collection stops, the rest becomes `budget` gaps, the affected products are marked partial, and the report is still produced.
