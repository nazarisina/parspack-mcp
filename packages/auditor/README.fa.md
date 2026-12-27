<div dir="rtl">

# parspack-auditor

[![CI](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/parspack-auditor.svg)](https://www.npmjs.com/package/parspack-auditor)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js >= 18.3](https://img.shields.io/badge/node-%3E%3D18.3-brightgreen.svg)](package.json)

**`parspack-audit`: ممیزی فقط‌خواندنی برای حساب‌های پارس‌پک.**

این ابزار تنظیمات سرور ابری، CDN، SSL و دامنه‌های شما را از راه API عمومی می‌خواند و گزارش می‌دهد چه چیزی اشتباه پیکربندی شده، در معرض خطر است، هزینهٔ بی‌جا دارد یا نامرتب است: پورت پایگاه داده‌ای که به اینترنت باز است، IP مبدأیی که پشت CDN لو رفته، گواهی و دامنه‌ای که نزدیک انقضاست، نبود SPF یا DMARC، کلید SSH ضعیف، IP رزروشدهٔ بی‌استفاده و موارد دیگر (۳۶ قاعده). هر یافته شاهد و راه‌حل دقیق دارد. خروجی یک امتیاز و نمره است، به‌همراه گزارش برای انسان (ترمینال، HTML و Markdown، به فارسی و انگلیسی) و برای ماشین (JSON، SARIF، JUnit) با کد خروج مناسب CI.

> **سلب مسئولیت:** این پروژه غیررسمی است و هیچ وابستگی‌ای به پارس‌پک ندارد؛ یک پروژهٔ اجتماعی (community) است که از طرف پارس‌پک تأیید یا پشتیبانی نمی‌شود. «Parspack» علامت تجاری مالک آن است. مسئولیت استفاده با خودتان است.

**[English documentation ←](README.md)**

## تعهد فقط‌خواندنی

`parspack-audit` فقط می‌تواند درخواست `GET` بفرستد، آن هم فقط برای ۲۸ عملیات مشخص؛ پنج لایهٔ مستقل این را تضمین می‌کنند و هر تلاشی خلاف آن اجرا را با کد خروج ۳ متوقف می‌کند. نقطه‌هایی را که از نظر فنی `GET` هستند ولی اثر جانبی دارند یا راز برمی‌گردانند (کد EPP، لاگ‌ها، لینک دانلود) هرگز صدا نمی‌زند و کلید خصوصی و رمز عبور را پیش از آن‌که به بقیهٔ کد برسد از پاسخ‌ها حذف می‌کند. هیچ چیزی را خودش اصلاح نمی‌کند: هر یافته فرمان لازم را می‌گوید و تصمیم با شماست. جزئیات: [ایمنی](docs/fa/safety.md).

## نصب

</div>

<div dir="ltr">

```bash
npx parspack-auditor --demo          # run without installing
npm install -g parspack-auditor      # installs the parspack-audit command; Node.js >= 18.3
parspack-audit --version
```

</div>

<div dir="rtl">

نام بسته `parspack-auditor` است و فرمانی که نصب می‌کند `parspack-audit`. ایمیج Docker برای نسخهٔ ۰٫۲ برنامه‌ریزی شده است.

## شروع سریع (۶۰ ثانیه)

</div>

<div dir="ltr">

```bash
# 1. See a full report on a built-in sample account: no token, no API calls
parspack-audit --demo

# 2. Audit your account (the token needs read access to each product)
export PARSPACK_API_TOKEN=<your-token>   # or run `parspack login` once with parspack-cli
parspack-audit

# 3. A report to share, in Persian
parspack-audit -f html -o audit.html --lang fa
```

</div>

<div dir="rtl">

نمونهٔ گزارش ترمینال (`parspack-audit --demo --no-color`؛ گزارش ترمینال همیشه انگلیسی است و برای فارسی از HTML یا Markdown استفاده کنید):

</div>

<div dir="ltr">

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

</div>

<div dir="rtl">

می‌خواهید بدانید چرا قاعده‌ای فعال شده؟ `parspack-audit --explain SSL-004`. فهرست همهٔ قاعده‌ها: `parspack-audit --list-rules --lang fa -f markdown`.

## در CI

</div>

<div dir="ltr">

```bash
parspack-audit --report sarif=audit.sarif --report junit=audit.xml --report markdown=audit.md --fail-on high
```

</div>

<div dir="rtl">

کدهای خروج: `0` موفق، `1` خطای اجرا، `2` خطای استفاده یا پیکربندی، `3` مسدود به‌دلیل قاعدهٔ ایمنی، `4` احراز هویت، `10` یافته‌ای هم‌سطح یا بالاتر از `--fail-on`، `11` امتیاز کمتر از `--min-score`، `12` ممیزی ناقص با `--strict`. [CI](docs/fa/ci.md) را ببینید.

## مستندات

| فارسی | English |
|---|---|
| [شروع به کار](docs/fa/getting-started.md) | [Getting started](docs/en/getting-started.md) |
| [مرجع قاعده‌ها](docs/fa/rules.md) | [Rule reference](docs/en/rules.md) |
| [امتیاز و نمره](docs/fa/scoring.md) | [Scoring and grades](docs/en/scoring.md) |
| [پیکربندی، گزینه‌ها و متغیرهای محیطی](docs/fa/configuration.md) | [Configuration, flags and environment](docs/en/configuration.md) |
| [نادیده‌گیری و استثنا](docs/fa/suppressions.md) | [Suppressions and waivers](docs/en/suppressions.md) |
| [قالب‌های خروجی](docs/fa/outputs.md) | [Output formats](docs/en/outputs.md) |
| [CI و بررسی زمان‌بندی‌شده](docs/fa/ci.md) | [CI and scheduled audits](docs/en/ci.md) |
| [ایمنی](docs/fa/safety.md) | [Safety](docs/en/safety.md) |
| [محدودیت‌ها](docs/fa/limitations.md) | [Limitations](docs/en/limitations.md) |
| [رفع اشکال](docs/fa/troubleshooting.md) | [Troubleshooting](docs/en/troubleshooting.md) |
| [پرسش‌های متداول](docs/fa/faq.md) | [FAQ](docs/en/faq.md) |

همچنین: [CHANGELOG](CHANGELOG.md) · شِمای گزارش JSON: [`schema/report-v1.schema.json`](schema/report-v1.schema.json) · کلاینت خط فرمان: [parspack-cli](https://github.com/nazarisina/parspack-mcp/tree/main/packages/cli#readme) · سرور MCP: [parspack-mcp](https://github.com/nazarisina/parspack-mcp/tree/main/packages/mcp#readme)

## توسعه

این بسته در `packages/auditor` از [monorepo](https://github.com/nazarisina/parspack-mcp) قرار دارد. منطق اصلی در بستهٔ خصوصی `packages/audit-engine` است که کاتالوگ API، کلاینت HTTP و لایه‌های ایمنی را از `packages/core` می‌گیرد؛ هر دو داخل `dist/index.js` قرار می‌گیرند.

</div>

<div dir="ltr">

```bash
npm install                                  # at the repository root
npm run build -w parspack-auditor            # typecheck and bundle -> packages/auditor/dist/index.js
npm test -w parspack-auditor                 # e2e tests of the built binary
npm run docs -w parspack-auditor             # regenerate docs/*/rules.md and schema/report-v1.schema.json
```

</div>

<div dir="rtl">

## مجوز

MIT؛ فایل [LICENSE](LICENSE) را ببینید. این پروژه غیررسمی است و هیچ وابستگی‌ای به پارس‌پک ندارد.

</div>
