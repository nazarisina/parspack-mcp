# Getting started

[فارسی](../fa/getting-started.md) · [Docs home](../../README.md)

## 1. Try it without a token

```bash
npx parspack-auditor --demo
```

`--demo` evaluates a built-in sample account (label `demo-agency`, zones such as `mahshid-gallery.ir` and `example-shop.com`). It sends no request and needs no token, so it is the quickest way to see every part of the report.

## 2. Get a token

Create an API token in the Parspack panel. The auditor only reads, so give it read access and nothing else:

| Product | What the auditor reads |
|---|---|
| Cloud Server | VMs, firewalls, SSH keys, snapshots, reserved IPs, actions of stopped VMs |
| CDN | zones, DNS records, DNSSEC, DDoS, HSTS, minimum TLS, HTTPS redirect, origin connection, rate limits, firewall rules, IP reputation, WAF rules, nameservers, edge certificates, cache settings, monthly traffic |
| SSL | certificate orders |
| Domains | domains, domain details, nameservers, WHOIS protection status |

Domains (and Hosting) tokens have per-route permissions and an optional **IP allowlist**. If you use the allowlist, add the address the audit runs from (your workstation or the CI runner). A missing permission shows up as `no access (403)` for that product, not as a crash.

`parspack-audit --plan` prints the exact operations and paths it may call, so you can grant exactly those.

## 3. Give the token to the auditor

The auditor looks in this order:

1. `PARSPACK_<PRODUCT>_TOKEN` for one product (for example `PARSPACK_DOMAIN_TOKEN`), then `PARSPACK_API_TOKEN` for all of them.
2. A saved [parspack-cli](https://github.com/nazarisina/parspack-mcp/tree/main/packages/cli#readme) profile: `--profile <name>`, else `PARSPACK_PROFILE`, else the active profile, else `default`. If you already ran `parspack login`, nothing else is needed.

```bash
export PARSPACK_API_TOKEN=<your-token>
```

There is no `--token` flag, on purpose: tokens do not belong in shell history or process lists. A product with no usable token is skipped and shown as such; if no selected product has one, the run exits with code 4.

## 4. First run

```bash
parspack-audit                         # all supported products
parspack-audit --products cdn,domain   # only some
```

Progress lines go to stderr; the report goes to stdout. On a terminal the default format is `terminal`; when stdout is piped it is `json`. A medium account (a few dozen zones and VMs) takes a few minutes at the default rate of 5 requests per second.

## 5. Reading the report

The terminal report has, from top to bottom:

- **Header**: label, date (UTC), number of resources, requests and seconds.
- **Grade line**: the overall grade (A to F) and score out of 100. With suppressions it also shows the score without them; `[partial]` means some data could not be read. See [Scoring](scoring.md).
- **Score tables**: one row per product (Cloud Server, CDN, SSL, Domains; Hosting and PaaS show `not selected` in v0.1) and per category (Security, Reliability, Cost, Hygiene). A product that could not be read shows why, for example `no access (403)`. A `*` after a grade means that score is partial.
- **Counts**: open findings by severity.
- **Findings**, grouped by severity, most severe first. Each one shows the rule id, the resource, the rule title, a line of evidence and a `fix:` line. When one API operation fixes it, the fix is the exact `parspack call …` command for [parspack-cli](https://github.com/nazarisina/parspack-mcp/tree/main/packages/cli#readme). The auditor never runs it for you.
- **Footer**: coverage problems, checks not available on your CDN plan, suppressions (and those expiring within 30 days), expired waivers, notices, and the exit reason when a gate failed.

Useful flags: `--verbose` adds the rationale and full evidence under each finding; `--quiet` prints only the grade, the counts and the exit reason; `--min-severity high` hides lower findings (display only); `--max-findings 0` shows every finding instead of 20 per severity.

To understand one rule:

```bash
parspack-audit --explain SSL-004
```

It prints the rule's severity, category, product, resource kind, tags, the version it was added in, why it matters, which data it reads, the remediation and references. The full list is `parspack-audit --list-rules`, and the [rule reference](rules.md) has every rule.

## 6. Next steps

- Save a report: `parspack-audit -f html -o audit.html` (add `--lang fa` for Persian). See [Outputs](outputs.md).
- Accept a known risk with an expiry date: [Suppressions](suppressions.md).
- Tune thresholds and pick rules: [Configuration](configuration.md).
- Run it on a schedule or in a pipeline: [CI](ci.md).
