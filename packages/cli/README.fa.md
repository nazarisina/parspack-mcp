<div dir="rtl">

# parspack-cli

[![CI](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/parspack-cli.svg)](https://www.npmjs.com/package/parspack-cli)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](package.json)

**`parspack`: کلاینت خط فرمان برای سرور ابری، CDN، SSL، دامنه، هاست و PaaS پارس‌پک.**

فرمان‌های آماده به‌جای شناسه با نام کار می‌کنند (`parspack server vm reboot web-1`، `parspack cdn dns upsert example.com www A 203.0.113.10`). برای بقیهٔ کارها، `parspack call` به هر یک از ۴۹۰ عملیات API دسترسی دارد. کارهای مخرب و هزینه‌دار اول از شما می‌پرسند، اسکریپت‌ها خروجی JSON و کد خروج پایدار می‌گیرند و `--dry-run` درخواست دقیق را بدون ارسال نشان می‌دهد.

> **سلب مسئولیت:** این پروژه غیررسمی است و هیچ وابستگی‌ای به پارس‌پک ندارد؛ یک پروژهٔ اجتماعی (community) است که از طرف پارس‌پک تأیید یا پشتیبانی نمی‌شود. «Parspack» علامت تجاری مالک آن است. مسئولیت استفاده با خودتان است.

**[English documentation ←](README.md)**

## نصب

</div>

<div dir="ltr">

```bash
npm install -g parspack-cli      # Node.js >= 18
parspack --version
```

</div>

<div dir="rtl">

یا فایل اجرایی مستقل (بدون نیاز به Node.js) را از [releases](https://github.com/nazarisina/parspack-mcp/releases) (تگ‌های `cli-v*`) دانلود کنید: `parspack-linux-x64`، `parspack-linux-arm64`، `parspack-darwin-x64`، `parspack-darwin-arm64`، `parspack-windows-x64.exe`، همراه با `SHA256SUMS`.

## شروع سریع

</div>

<div dir="ltr">

```bash
parspack login                         # paste your API token (hidden); it is checked and saved
parspack whoami                        # which profile and products the token reaches
parspack overview                      # everything on the account at a glance

parspack server vm list
parspack server vm create web-1 --region tehran11 --size s-1vcpu-1gb --image ubuntu24-cloudinit-qcow2 --ssh-key laptop --wait
parspack server vm reboot web-1 --wait

parspack cdn dns list example.com
parspack cdn dns upsert example.com www A 203.0.113.10 203.0.113.11
parspack cdn ddos set example.com js

parspack search snapshot               # find any API operation
parspack call server_list_snapshots_for_a_vm -p id=63e1-971a-654f-6bac --all -o json
```

</div>

<div dir="rtl">

## فرمان‌ها

| بخش | فرمان‌ها |
|---|---|
| حساب | `login`، `logout`، `profiles list\|use\|remove`، `whoami`، `overview` |
| سرور ابری | `server vm list\|show\|create\|delete\|power-on\|power-off\|reboot\|rebuild\|resize\|snapshot`، `server image\|size\|region list`، `server firewall list\|show\|create\|delete\|add-vm\|remove-vm`، `server ssh-key list\|add\|remove`، `server action wait` |
| CDN | `cdn zone list\|show\|create\|delete`، `cdn dns list\|add\|upsert\|delete`، `cdn ddos show\|set`، `cdn ssl show\|set-min-tls\|hsts`، `cdn cache settings\|purge\|set-rule\|set-ttl`، `cdn rule origin\|page\|transform\|rate-limit list\|add\|delete`، `cdn lb list\|add` |
| SSL | `ssl products`، `ssl order list\|show` |
| دامنه | `domain list\|check\|pricing` |
| هاست | `hosting list\|show`، `hosting email\|db\|cron list\|create/add\|delete`، `hosting ssl status\|install-free`، `hosting backup list\|create\|restore` |
| PaaS | `paas app list\|show\|restart\|power-on\|power-off`، `paas env get\|set\|unset`، `paas domain add`، `paas backup list\|create` |
| هر عملیاتی | `search`، `describe`، `call <operation> [-p k=v] [-d @file.json\|-]` |
| شل | `completion bash\|zsh\|fish\|powershell` |

منابع با نام پیدا می‌شوند: ماشین مجازی با نام، شناسه یا IP؛ زون CDN با دامنه (زیردامنه هم زون خودش را پیدا می‌کند)؛ سرویس هاست با دامنه؛ اپلیکیشن PaaS با نام؛ فایروال و کلید SSH با نام. همهٔ فرمان‌ها در `--help` نمونه دارند. [مرجع کامل فرمان‌ها](docs/fa/commands.md) از خود CLI ساخته می‌شود.

## گزینه‌های سراسری

`-o table|json|yaml|raw` (روی ترمینال جدول، در pipe خروجی JSON)، `--query <expr>` (فیلتر به سبک JMESPath)، `--all` (همهٔ صفحه‌ها)، `--wait`، `--dry-run`، `--yes`، `--allow-destructive`، `--allow-billing`، `--profile`، `--products`، `--timeout`، `--debug`، `--show-secrets`، `--no-color`.

## ایمنی

- فرمان‌های **مخرب** (حذف، خاموش‌کردن، rebuild، بازیابی، پاک‌کردن cache و …) از شما می‌خواهند **نام منبع را تایپ کنید**. بدون ترمینال به `--yes` **و** `--allow-destructive` (یا `PARSPACK_ALLOW_DESTRUCTIVE=true`) نیاز دارند.
- فرمان‌های **هزینه‌دار** (ساخت VM، تغییر اندازه، سفارش، تمدید) اگر API نقطهٔ قیمت داشته باشد اول **قیمت** را نشان می‌دهند و بعد می‌پرسند. بدون ترمینال به `--yes` **و** `--allow-billing` نیاز دارند.
- `PARSPACK_DENY_OPERATIONS="server_destroy_*,cdn_order"` عملیات را همیشه و قطعاً مسدود می‌کند.
- فرمان‌های فقط‌خواندنی هیچ‌وقت سؤال نمی‌پرسند. `--dry-run` درخواست را (با توکن پنهان) چاپ می‌کند و چیزی نمی‌فرستد.
- توکن هیچ‌وقت چاپ نمی‌شود: نه در خروجی، نه در خطاها، نه در dry-run و نه در لاگ `--debug`.
- رازهایی که API برمی‌گرداند (کلید خصوصی گواهی CDN، گذرواژهٔ حساب هاست، گذرواژه‌های CMS) در همهٔ قالب‌های خروجی `[REDACTED]` چاپ می‌شوند، مگر با `--show-secrets`.

کدهای خروج: `0` موفق، `1` خطای API، `2` خطای استفاده، `3` مسدود به‌دلیل قاعدهٔ ایمنی، `4` احراز هویت.

## مستندات

| فارسی | English |
|---|---|
| [شروع به کار](docs/fa/getting-started.md) | [Getting started](docs/en/getting-started.md) |
| [مرجع فرمان‌ها](docs/fa/commands.md) | [Command reference](docs/en/commands.md) |
| [پیکربندی و پروفایل‌ها](docs/fa/configuration.md) | [Configuration and profiles](docs/en/configuration.md) |
| [ایمنی](docs/fa/safety.md) | [Safety](docs/en/safety.md) |
| [اسکریپت‌نویسی و CI](docs/fa/scripting.md) | [Scripting and CI](docs/en/scripting.md) |
| [دستورالعمل‌ها](docs/fa/recipes.md) | [Recipes](docs/en/recipes.md) |
| [رفع اشکال](docs/fa/troubleshooting.md) | [Troubleshooting](docs/en/troubleshooting.md) |
| [پرسش‌های متداول](docs/fa/faq.md) | [FAQ](docs/en/faq.md) |

همچنین: [CHANGELOG](CHANGELOG.md) · سرور MCP برای دستیارهای هوش مصنوعی: [parspack-mcp](https://github.com/nazarisina/parspack-mcp/tree/main/packages/mcp#readme)

## توسعه

این بسته در `packages/cli` از [monorepo](https://github.com/nazarisina/parspack-mcp) قرار دارد؛ کاتالوگ API، کلاینت HTTP، لایه‌های ایمنی و پیدا کردن شناسه از روی نام از بستهٔ خصوصی `packages/core` می‌آیند و داخل `dist/index.js` قرار می‌گیرند.

</div>

<div dir="ltr">

```bash
npm install                                # at the repository root
npm run build -w parspack-cli              # typecheck and bundle -> packages/cli/dist/index.js
npm test -w parspack-cli                   # unit, in-process command and e2e (dry-run) tests
npm run docs -w parspack-cli               # regenerate docs/*/commands.md from the commander tree
npm run build:binaries -w parspack-cli     # Bun standalone binaries -> packages/cli/binaries/
```

</div>

<div dir="rtl">

## مجوز

MIT؛ فایل [LICENSE](LICENSE) را ببینید. این پروژه غیررسمی است و هیچ وابستگی‌ای به پارس‌پک ندارد.

</div>
