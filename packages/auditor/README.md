# parspack-auditor

[![CI](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/parspack-auditor.svg)](https://www.npmjs.com/package/parspack-auditor)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js >= 18.3](https://img.shields.io/badge/node-%3E%3D18.3-brightgreen.svg)](package.json)

**`parspack-audit`: a read-only auditor for Parspack accounts.**

It reads your Cloud Server, CDN, SSL and Domains setup through the public API and reports what is misconfigured, at risk, wasteful or untidy: open database ports, origins exposed behind the CDN, certificates and domains about to expire, missing SPF/DMARC, weak SSH keys, idle reserved IPs and more (36 rules). Every finding has evidence and an exact fix. The output is a score and grade, plus reports for people (terminal, HTML and Markdown, in English and Persian) and for machines (JSON, SARIF, JUnit) with CI exit codes.

> **Disclaimer:** this is an unofficial community project. It is not affiliated with, endorsed by, or supported by Parspack. "Parspack" is a trademark of its owner. Use it at your own risk.

**[مستندات فارسی ←](README.fa.md)**

## The read-only promise

`parspack-audit` can only send `GET` requests, and only for 28 named operations; five independent layers enforce this, and any attempt to do otherwise stops the run with exit code 3. It never calls endpoints that are technically `GET` but have side effects or return secrets (EPP codes, logs, download links), and it removes private keys and passwords from responses before any other code sees them. It never fixes anything for you: each finding tells you the command to run, and you decide. Details: [Safety](docs/en/safety.md).

## Install

```bash
npx parspack-auditor --demo          # run without installing
npm install -g parspack-auditor      # installs the parspack-audit command; Node.js >= 18.3
parspack-audit --version
```

The package is `parspack-auditor`; the command it installs is `parspack-audit`. A Docker image is planned for v0.2.

## Quick start (60 seconds)

```bash
# 1. See a full report on a built-in sample account: no token, no API calls
parspack-audit --demo

# 2. Audit your account (the token needs read access to each product)
export PARSPACK_API_TOKEN=<your-token>   # or run `parspack login` once with parspack-cli
parspack-audit

# 3. A report to share, in Persian
parspack-audit -f html -o audit.html --lang fa
```

Sample terminal report (`parspack-audit --demo --no-color`):

```text
Parspack audit  ·  demo-agency  ·  2026-12-26 23:18 UTC  ·  45 resources, 0 requests, 0 s

  Grade  D      Score 66/100

  Product        Score  Grade          Category     Score  Grade
  Cloud Server      72  D              Security        61  D
  CDN               58  D              Reliability     76  C
  SSL               59  D              Cost            12  F
  Domains           77  C              Hygiene          0  F
  Hosting            -  not selected
  PaaS               -  not selected

  1 critical   7 high   6 medium   7 low   1 info

CRITICAL (1)
  SRV-004  fw-default            Database or cache port open to the internet
           tcp 3306, 6379 from 0.0.0.0/0; attached to web-1, db-1
           fix: Remove the rule; reach databases over the VPC private network

HIGH (7)
  SRV-002  fw-default            SSH (port 22) is open to the internet
           tcp 22 from 0.0.0.0/0; attached to web-1, db-1
           fix: Restrict SSH to office or VPN addresses, or reach the VM through a bastion
  CDN-003  mahshid-gallery.ir    Minimum TLS version is below 1.2
           Minimum TLS version is 1.0
           fix: parspack cdn ssl set-min-tls mahshid-gallery.ir 1.2
  CDN-009  mail.mahshid-gallery.ir A  Unproxied record exposes the IP of a proxied origin
           mail.mahshid-gallery.ir (direct) resolves to 203.0.113.10, the IP of proxied mahshid-gal…
           fix: The origin behind the CDN can be found through this record. Proxy it, or move the s…
  CDN-010  example-shop.com MX   Mail server record is proxied through the CDN
           MX target mx.example-shop.com is proxied (cdn-no-caching)
           fix: parspack cdn dns upsert example-shop.com mx A 203.0.113.50 --ttl 3600 --proxy direct
  SSL-001  mahashid-gallery.ir   Certificate order is stuck in a pending state
           Order has been in status "first" for 12 days (paid)
           fix: Finish the order: submit the CSR, complete the validation challenge, verify (operat…
  SSL-004  mahashid-gallery.ir   Certificate order domain looks like a typo of a domain you own
           Order domain mahashid-gallery.ir looks like mahshid-gallery.ir (distance 1), found in CD…
           fix: The order's domain looks like a typo of a domain you own. A certificate for the wro…
  DOM-001  example-shop.com      Domain registration expires soon
           Domain expires in 20 days (2027-01-15)
           fix: Renew the domain (operation domain_renew_domain with domain "example-shop.com" and …

MEDIUM (6)
  SRV-013  old-laptop            SSH key uses a weak algorithm or key size
           RSA key has 1024 bits (minimum 2048)
           fix: Replace it with an ed25519 key and remove the weak one
  CDN-005  mahshid-gallery.ir    DDoS protection action is set to none
           DDoS action is none
           fix: parspack cdn ddos set mahshid-gallery.ir js
  CDN-014  mahshid-gallery.ir    Mail domain has a missing or weak SPF record
           No SPF record
           fix: Publish exactly one SPF record ending in -all or ~all
  CDN-015  mahshid-gallery.ir    Mail domain has no DMARC policy or only p=none
           No DMARC record
           fix: Publish DMARC: start with p=none and reports, then move to quarantine
  SSL-001  old-client.com        Certificate order is stuck in a pending state
           Order has been in status "on_hold" for 30 days
           fix: Finish the order: submit the CSR, complete the validation challenge, verify (operat…
  DOM-001  old-client.com        Domain registration expires soon
           Domain expires in 45 days (2027-02-09)
           fix: Renew the domain (operation domain_renew_domain with domain "old-client.com" and re…

LOW (7)
  SRV-008  legacy-app            Powered-off VM is still billed
           VM has been powered off for 41 days
           fix: A powered-off VM is still billed. Snapshot and delete it, or power it on
  SRV-012  203.0.113.40          Reserved IP is not assigned to any VM
           Reserved IP 203.0.113.40 is not assigned
           fix: Assign it to a VM or release it; unassigned reserved IPs are billed
  CDN-012  _acme-challenge.example-shop.com TXT  Stale ACME validation record
           _acme-challenge.example-shop.com TXT is not needed by any pending SSL order
           fix: The validation it served is finished. Delete it (operation cdn_delete_dns_record, d…
  CDN-013  client-portal.ir      DNSSEC is disabled
           DNSSEC is disabled
           fix: parspack call cdn_update_dns_sec_status --param zone_uuid=123e4567-e89b-12d3-a456-4…
  CDN-013  mahshid-gallery.ir    DNSSEC is disabled
           DNSSEC is disabled
           fix: parspack call cdn_update_dns_sec_status --param zone_uuid=123e4567-e89b-12d3-a456-4…
  CDN-015  example-shop.com      Mail domain has no DMARC policy or only p=none
           DMARC policy is p=none
           fix: Publish DMARC: start with p=none and reports, then move to quarantine
  CDN-016  mahshid-gallery.ir    Mail domain has no DKIM record
           No DKIM record (no *._domainkey TXT or CNAME)
           fix: Publish the DKIM key your mail provider gives you

INFO (1)
  CDN-007  mahshid-gallery.ir    Web application firewall is not available on this plan
           The free plan has no WAF
           fix: The WAF is not part of this plan. Upgrade the plan if the site needs one

Coverage: CDN: 1 check not available on the current plan.
Notice: Unknown SSL order status "on_hold" was treated as pending
```

Want to know why a rule fired? `parspack-audit --explain SSL-004`. All rules: `parspack-audit --list-rules`.

## In CI

```bash
parspack-audit --report sarif=audit.sarif --report junit=audit.xml --report markdown=audit.md --fail-on high
```

Exit codes: `0` ok, `1` runtime error, `2` usage or config error, `3` blocked by a safety rule, `4` authentication, `10` findings at or above `--fail-on`, `11` score below `--min-score`, `12` incomplete audit with `--strict`. See [CI](docs/en/ci.md).

## Documentation

| English | فارسی |
|---|---|
| [Getting started](docs/en/getting-started.md) | [شروع به کار](docs/fa/getting-started.md) |
| [Rule reference](docs/en/rules.md) | [مرجع قاعده‌ها](docs/fa/rules.md) |
| [Scoring and grades](docs/en/scoring.md) | [امتیاز و نمره](docs/fa/scoring.md) |
| [Configuration, flags and environment](docs/en/configuration.md) | [پیکربندی، گزینه‌ها و متغیرهای محیطی](docs/fa/configuration.md) |
| [Suppressions and waivers](docs/en/suppressions.md) | [نادیده‌گیری و استثنا](docs/fa/suppressions.md) |
| [Output formats](docs/en/outputs.md) | [قالب‌های خروجی](docs/fa/outputs.md) |
| [CI and scheduled audits](docs/en/ci.md) | [CI و بررسی زمان‌بندی‌شده](docs/fa/ci.md) |
| [Safety](docs/en/safety.md) | [ایمنی](docs/fa/safety.md) |
| [Limitations](docs/en/limitations.md) | [محدودیت‌ها](docs/fa/limitations.md) |
| [Troubleshooting](docs/en/troubleshooting.md) | [رفع اشکال](docs/fa/troubleshooting.md) |
| [FAQ](docs/en/faq.md) | [پرسش‌های متداول](docs/fa/faq.md) |

Also: [CHANGELOG](CHANGELOG.md) · JSON report schema: [`schema/report-v1.schema.json`](schema/report-v1.schema.json) · Command-line client: [parspack-cli](https://github.com/nazarisina/parspack-mcp/tree/main/packages/cli#readme) · MCP server: [parspack-mcp](https://github.com/nazarisina/parspack-mcp/tree/main/packages/mcp#readme)

## Development

This package lives in `packages/auditor` of the [monorepo](https://github.com/nazarisina/parspack-mcp). The logic is in the private `packages/audit-engine`, which uses `packages/core` for the API catalog, HTTP client and safety gating; both are bundled into `dist/index.js`.

```bash
npm install                                  # at the repository root
npm run build -w parspack-auditor            # typecheck and bundle -> packages/auditor/dist/index.js
npm test -w parspack-auditor                 # e2e tests of the built binary
npm run docs -w parspack-auditor             # regenerate docs/*/rules.md and schema/report-v1.schema.json
```

## License

MIT; see [LICENSE](LICENSE). This is an unofficial project, not affiliated with Parspack.
