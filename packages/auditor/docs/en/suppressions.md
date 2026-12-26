# Suppressions and waivers

[فارسی](../fa/suppressions.md) · [Docs home](../../README.md)

Some findings are accepted risks: SSH open on a bastion host, DNSSEC on a TLD whose registrar does not support DS records. Suppressions record that decision in the config file (`.parspack-audit.yml`), with a reason and an expiry date, so the report stays clean without hiding anything for good.

## Two kinds

```yaml
version: 1

ignore:                         # a whole rule, on every resource
  - rule: CDN-013
    reason: Registrar does not support DS records for .ir
    expires: 2027-06-30

waivers:                        # one rule, on resources matching a glob
  - rule: SRV-002
    resource: "server.firewall:fw-bastion*"
    reason: Bastion firewall; SSH is the service. Reviewed on 2026-12-01
    expires: 2027-03-01
    approvedBy: security-team   # optional, free text
```

| Field | Required | Rules |
|---|---|---|
| `rule` | yes | An exact rule id (no globs: a suppression names what it suppresses). Unknown ids are an error. |
| `resource` | waivers only | A glob (`*`, `?`), matched case-insensitively against the resource key (`kind:id`) and against `kind:name`. |
| `reason` | yes | At least 10 characters. |
| `expires` | yes | `YYYY-MM-DD`, read as the end of that day (UTC). More than 366 days after the run date is an error unless `allowLongWaivers: true` is set at the top level. |
| `approvedBy` | no | Free text, shown in reports. |

A missing or invalid field is a config error (exit 2) with the path, for example `waivers[0].reason: must be at least 10 characters`.

## Naming resources in a waiver

A waiver names the resource the rule checks. SRV-002 checks firewalls, so its waiver names a firewall, not a VM. If the prefix before `:` names a different kind than the rule checks, that is a config error. The rule's resource kind is in the [rule reference](rules.md) and in `parspack-audit --explain <RULE-ID>`.

| Kind | Key (`kind:id`) | Name form (`kind:name`) |
|---|---|---|
| `server.vm`, `server.firewall`, `server.ssh_key`, `server.snapshot` | `server.vm:<id>` | `server.vm:web-1`, `server.firewall:fw-default` |
| `server.reserved_ip` | `server.reserved_ip:203.0.113.40` | same |
| `cdn.zone` | `cdn.zone:example-shop.com` | same |
| `cdn.dns_record` | `cdn.dns_record:example-shop.com/mail/A` | `cdn.dns_record:mail.example-shop.com A` |
| `ssl.order` | `ssl.order:<order id>` | `ssl.order:example-shop.com` |
| `domain.domain` | `domain.domain:mahshid-gallery.ir` | same |

Every finding in the JSON report carries `resource.key`, `resource.kind` and `resource.name`, so the easiest way to write a waiver is to copy them from there.

## What happens

- A matching, unexpired entry turns the finding into a *suppressed* finding. It leaves the open list, the gates (`--fail-on`) and the grade caps, and counts as passing in the score. It stays visible: every report lists suppressed findings with their reason and expiry, and gives the score without suppressions next to the score ([Scoring](scoring.md)).
- The terminal footer counts suppressions and how many expire within 30 days.
- **Expired** entries suppress nothing. The finding is open again, and a notice `expired_suppression` appears in every report.
- An entry that matches no failing check adds a notice `unused_suppression`, so stale entries are easy to clean up.
- When several entries match one finding, the one with the latest expiry is recorded.
- `--no-suppressions` ignores both lists for display, scores and gates, so you can see the account as it is.

In SARIF, suppressed findings are included with a `suppressions` entry (kind `external`, with the reason as justification), so GitHub code scanning shows them as dismissed. In JUnit, a rule with no open findings and no passing checks, only suppressed ones, is reported as skipped; with some passing checks it passes.

## Baselines

Baselines (`--baseline <report.json>` to mark findings as new or existing, and `--new-only` to gate on new findings only) are planned for v0.2. Until then, use waivers with an expiry date to adopt the tool on an account that already has many findings.
