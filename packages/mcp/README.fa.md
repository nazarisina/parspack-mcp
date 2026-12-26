<div dir="rtl">

# parspack-mcp

[![CI](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/nazarisina/parspack-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](package.json)
[![npm](https://img.shields.io/npm/v/parspack-mcp.svg)](https://www.npmjs.com/package/parspack-mcp)
[![MCP](https://img.shields.io/badge/MCP-stdio%20%7C%20Streamable%20HTTP-6f42c1.svg)](https://modelcontextprotocol.io)

**سرور ابری، CDN، SSL، دامنه، هاست و PaaS پارس‌پک را مستقیم از Claude، Cursor، VS Code یا هر کلاینت دیگری که از [Model Context Protocol](https://modelcontextprotocol.io) پشتیبانی می‌کند مدیریت کنید.**

`parspack-mcp` همهٔ ۴۹۰ عملیات APIهای عمومی پارس‌پک را به ابزارهای MCP تبدیل می‌کند. چند ابزار سطح‌بالا هم به آن اضافه شده (نمای کلی حساب، صفحه‌بندی خودکار، انتظار برای تمام‌شدن اکشن‌ها، upsert رکورد DNS) و یک لایهٔ ایمنی دارد که عملیات مخرب و عملیاتی را که هزینه ایجاد می‌کنند، تا خودتان روشنشان نکنید، غیرفعال نگه می‌دارد.

> **سلب مسئولیت:** این پروژه غیررسمی است و هیچ وابستگی‌ای به پارس‌پک ندارد؛ یک پروژهٔ اجتماعی (community) است که از طرف پارس‌پک تأیید یا پشتیبانی نمی‌شود. «Parspack» علامت تجاری مالک آن است. مسئولیت استفاده با خودتان است.

**[English documentation ←](README.md)**

---

## فهرست

- [ویژگی‌ها](#features)
- [شروع سریع](#quick-start)
- [راه‌اندازی کلاینت](#client-setup): Claude Desktop، Claude Code، Cursor، VS Code، Windsurf و بقیه
- [ایمنی در یک نگاه](#safety-at-a-glance)
- [حالت‌های ابزار](#tool-modes)
- [ابزارهای سطح‌بالا](#curated-tools)
- [محصولات](#products)
- [Docker و HTTP](#docker-and-http)
- [مستندات](#documentation)
- [توسعه](#development)

<a id="features"></a>

## ویژگی‌ها

- **پوشش کامل.** برای هر عملیات در OpenAPI spec پارس‌پک یک ابزار وجود دارد: ۴۹۰ عملیات در سرور ابری (۴۴)، CDN (۱۰۸)، SSL (۱۱)، دامنه (۳۴)، هاست (۱۶۲) و PaaS (۱۳۱). هیچ عملیاتی جا نیفتاده است.
- **توضیحاتی که مدل بتواند با آن‌ها کار کند.** توضیح هر ابزار می‌گوید عملیات چه کاری انجام می‌دهد، به کدام محصول و بخش تعلق دارد، چه چیزی برمی‌گرداند، کدام پارامترها اجباری‌اند و آیا صفحه‌بندی دارد یا نه. توضیح پارامترها هم شامل مقادیر enum، مقادیر پیش‌فرض و مثال‌های خود spec است.
- **ابزارهای سطح‌بالای آماده.** `parspack_account_overview`، `parspack_list_all`، `parspack_wait_for_action`، `parspack_find_vm`، `parspack_find_zone` و `parspack_upsert_dns_record` کارهای رایج چندمرحله‌ای را به یک فراخوانی تبدیل می‌کنند.
- **ایمن به‌صورت پیش‌فرض.** عملیات مخرب (۷۱ مورد) و عملیات هزینه‌دار (۳۱ مورد) تا وقتی `PARSPACK_ALLOW_DESTRUCTIVE=true` یا `PARSPACK_ALLOW_BILLING=true` را تنظیم نکنید غیرفعال می‌مانند. `PARSPACK_READ_ONLY=true` فقط عملیات خواندنیِ بی‌اثر را در اختیار می‌گذارد. `PARSPACK_DRY_RUN=true` درخواست دقیق را نشان می‌دهد، بدون این‌که ارسالش کند.
- **سازگار با هر کلاینتی.** حالت `auto` (پیش‌فرض) وقتی فقط چند محصول را فعال کرده باشید برای هر عملیات یک ابزار ثبت می‌کند و وقتی محصولات زیادی فعال باشند به حالت فشرده (جست‌وجوی رتبه‌بندی‌شده، describe، call) می‌رود؛ به این ترتیب ۴۹۰ تعریف ابزار هیچ‌وقت context مدل را پر نمی‌کند.
- **مقاوم.** درخواست‌های idempotent در صورت 429/502/503/504 با backoff نمایی و رعایت `Retry-After` دوباره ارسال می‌شوند. خطاها همراه با راهنمایی‌های کاربردی برمی‌گردند و خطاهای اعتبارسنجی 422 فیلدبه‌فیلد فهرست می‌شوند. اندازهٔ پاسخ‌ها محدود است و ریدایرکت‌ها هرگز دنبال نمی‌شوند. توکن همه‌جا پنهان (redact) می‌شود.
- **Resourceها و promptها.** کاتالوگ را به‌شکل resourceهای MCP مرور کنید (`parspack://products`، `parspack://operations/{product}`، `parspack://operation/{id}`) و از promptهای آماده برای ممیزی امنیتی CDN، ساخت ماشین مجازی، تنظیم DNS و بررسی بکاپ هاست استفاده کنید.
- **stdio یا Streamable HTTP**، به‌علاوهٔ یک ایمیج Docker که با کاربر غیر root اجرا می‌شود.
- **کاتالوگ آفلاین.** spec همراه پکیج عرضه می‌شود و هنگام build کامپایل می‌شود. سرور به‌جز فراخوانی‌های API خودتان هیچ چیزی دانلود نمی‌کند.

به Node.js نسخهٔ ۱۸ یا بالاتر نیاز دارد.

<a id="quick-start"></a>

## شروع سریع

1. **یک توکن API بسازید**: در پنل پارس‌پک به آدرس <https://my.parspack.com> (داشبورد ← **Generate API token**) و دسترسی‌های لازم را به آن بدهید. جزئیات: [شروع به کار](docs/fa/getting-started.md).
2. **سرور را به کلاینت خود اضافه کنید.** دستور اجرا `npx -y parspack-mcp` است و توکن در `PARSPACK_API_TOKEN` قرار می‌گیرد. بخش [راه‌اندازی کلاینت](#client-setup) را در ادامه ببینید.
3. **یک سؤال بپرسید**، مثلاً *«یک نمای کلی از حساب پارس‌پک من بده»* یا *«کدام دامنه‌هایم در ۶۰ روز آینده منقضی می‌شوند؟»*

> این پکیج با نام [`parspack-mcp`](https://www.npmjs.com/package/parspack-mcp) روی npm منتشر شده است. اگر به npm دسترسی ندارید، همین پکیج از قبل build‌شده به هر release در GitHub هم پیوست شده است: `npx -y https://github.com/nazarisina/parspack-mcp/releases/latest/download/parspack-mcp.tgz`

تا وقتی در حال آشنایی هستید، در حالت فقط‌خواندنی شروع کنید:

</div>

<div dir="ltr">

```bash
claude mcp add parspack -e PARSPACK_API_TOKEN=your-token -e PARSPACK_READ_ONLY=true -- npx -y parspack-mcp
```

</div>

<div dir="rtl">

<a id="client-setup"></a>

## راه‌اندازی کلاینت

همهٔ کلاینت‌ها یک دستور را اجرا می‌کنند و فقط قالب فایل تنظیمات فرق دارد. به‌جای `your-token` توکن API خودتان را بگذارید. فهرست کامل متغیرهای محیطی در [پیکربندی](docs/fa/configuration.md) آمده است.

### Claude Desktop

فایل `claude_desktop_config.json` را ویرایش کنید (macOS: `~/Library/Application Support/Claude/`، ویندوز: `%APPDATA%\Claude\`) و Claude Desktop را دوباره اجرا کنید:

</div>

<div dir="ltr">

```json
{
  "mcpServers": {
    "parspack": {
      "command": "npx",
      "args": ["-y", "parspack-mcp"],
      "env": {
        "PARSPACK_API_TOKEN": "your-token"
      }
    }
  }
}
```

</div>

<div dir="rtl">

### Claude Code

</div>

<div dir="ltr">

```bash
claude mcp add parspack -e PARSPACK_API_TOKEN=your-token -- npx -y parspack-mcp

# only CDN and Cloud Server, available in every project:
claude mcp add parspack --scope user \
  -e PARSPACK_API_TOKEN=your-token \
  -e PARSPACK_PRODUCTS=cdn,server \
  -- npx -y parspack-mcp
```

</div>

<div dir="rtl">

دستور دوم فقط CDN و سرور ابری را بارگذاری می‌کند و سرور را در همهٔ پروژه‌ها در دسترس قرار می‌دهد.

### Cursor

`~/.cursor/mcp.json` (سراسری) یا `.cursor/mcp.json` (برای یک پروژه):

</div>

<div dir="ltr">

```json
{
  "mcpServers": {
    "parspack": {
      "command": "npx",
      "args": ["-y", "parspack-mcp"],
      "env": { "PARSPACK_API_TOKEN": "your-token" }
    }
  }
}
```

</div>

<div dir="rtl">

### VS Code (حالت agent در GitHub Copilot)

فایل `.vscode/mcp.json`. VS Code یک بار توکن را از شما می‌پرسد و آن را به‌شکل امن ذخیره می‌کند:

</div>

<div dir="ltr">

```json
{
  "inputs": [
    { "type": "promptString", "id": "parspack-token", "description": "Parspack API token", "password": true }
  ],
  "servers": {
    "parspack": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "parspack-mcp"],
      "env": { "PARSPACK_API_TOKEN": "${input:parspack-token}" }
    }
  }
}
```

</div>

<div dir="rtl">

### Windsurf

`~/.codeium/windsurf/mcp_config.json`:

</div>

<div dir="ltr">

```json
{
  "mcpServers": {
    "parspack": {
      "command": "npx",
      "args": ["-y", "parspack-mcp"],
      "env": { "PARSPACK_API_TOKEN": "your-token" }
    }
  }
}
```

</div>

<div dir="rtl">

### سایر کلاینت‌های MCP

- **stdio** (بیشتر کلاینت‌ها): دستور `npx`، آرگومان‌ها `-y parspack-mcp`، متغیر محیطی `PARSPACK_API_TOKEN=…`.
- **Streamable HTTP**: دستور `npx -y parspack-mcp --http` را اجرا کنید و کلاینت را به `http://127.0.0.1:3000/mcp` وصل کنید. قبلش حتماً بخش [Docker و HTTP](#docker-and-http) و [نکات امنیتی](docs/fa/configuration.md#http-transport) را بخوانید.
- **ویندوز:** اگر کلاینت‌تان نمی‌تواند `npx` را اجرا کند، از `"command": "cmd"` همراه با `"args": ["/c", "npx", "-y", "parspack-mcp"]` استفاده کنید.

<a id="safety-at-a-glance"></a>

## ایمنی در یک نگاه

| تنظیم | پیش‌فرض | اثر |
|---|---|---|
| `PARSPACK_READ_ONLY=true` | خاموش | فقط عملیات GET بی‌اثر. بر همهٔ تنظیمات دیگر اولویت دارد. |
| `PARSPACK_ALLOW_DESTRUCTIVE=true` | خاموش | ۷۱ عملیات مخرب را فعال می‌کند: حذف، خاموش‌کردن، rebuild، بازگردانی، ریست، تغییر رمز عبور و … |
| `PARSPACK_ALLOW_BILLING=true` | خاموش | ۳۱ عملیاتی را که هزینه دارند فعال می‌کند: سفارش، ثبت دامنه، تمدید، ساخت ماشین مجازی جدید، تغییر مقیاس و … |
| `PARSPACK_DRY_RUN=true` | خاموش | هیچ درخواستی ارسال نمی‌شود. ابزارها خود درخواست را برمی‌گردانند (متد، URL، هدرها با توکن پنهان‌شده، body). مقدار `writes` درخواست‌های خواندنی را واقعاً ارسال و بقیه را شبیه‌سازی می‌کند. |
| `PARSPACK_DENY_OPERATIONS` | خالی | نام عملیات یا الگوهایی (مثلاً `server_destroy_*,cdn_order`) که با کاما جدا شده‌اند و همیشه مسدودند، هر چیز دیگری هم که مجاز باشد. |
| `PARSPACK_PRODUCTS` | همه | فقط بعضی محصولات را بارگذاری می‌کند، مثلاً `cdn,server`. |

بعضی عملیات بر اساس آرگومان محدود می‌شوند: `server_initiate_a_vm_action` همیشه `reboot` را اجازه می‌دهد، ولی `rebuild` به پرچم destructive و `resize` به پرچم billing نیاز دارد. شش endpoint از نوع GET وضعیت را تغییر می‌دهند (مثلاً `hosting_restore_backup`) و با آن‌ها مثل عملیات نوشتنی رفتار می‌شود. این دسته‌بندی یک حفاظ است، نه تضمین؛ به توکن‌تان فقط همان دسترسی‌هایی را بدهید که لازم دارد. جزئیات کامل: [مدل ایمنی](docs/fa/safety.md).

<a id="tool-modes"></a>

## حالت‌های ابزار

| حالت | ابزارهای در دسترس | مناسب برای |
|---|---|---|
| `auto` (پیش‌فرض) | اگر حداکثر `PARSPACK_AUTO_MAX_TOOLS` (۱۰۰) ابزار تولیدشده فعال شود `full`، در غیر این صورت `compact` | همه. بدون فکر کردن، حالت مناسب را می‌گیرید. |
| `full` | یک ابزار برای هر عملیات به‌علاوهٔ ابزارهای سطح‌بالا: با تنظیمات پیش‌فرض و همهٔ محصولات ۳۹۴ ابزار | چند محصول محدود، یا کلاینت‌هایی که با فهرست بلند ابزارها مشکلی ندارند |
| `compact` | ۱۰ ابزار: `parspack_search_operations`، `parspack_describe_operation`، `parspack_call_operation`، `parspack_list_products_and_tags` و ۶ ابزار سطح‌بالا | همهٔ محصولات با هم، کلاینت‌هایی با محدودیت تعداد ابزار، contextهای کوچک |

با تنظیمات پیش‌فرض و هر شش محصول، `auto` حالت compact را انتخاب می‌کند (۳۸۸ عملیات فعال می‌شد). با `PARSPACK_PRODUCTS=server` حالت full انتخاب می‌شود (۳۳ ابزار به‌علاوهٔ ابزارهای سطح‌بالا). دلیل این طراحی در [حالت‌های ابزار](docs/fa/tool-modes.md) توضیح داده شده است.

<a id="curated-tools"></a>

## ابزارهای سطح‌بالا

| ابزار | کاربرد |
|---|---|
| `parspack_account_overview` | با یک فراخوانی خلاصه‌ای از ماشین‌های مجازی، zoneهای CDN، سفارش‌های SSL، دامنه‌ها، سرویس‌های هاست و اپ‌های PaaS می‌دهد. اگر محصولی خطا بدهد (مثلاً 403) همراه با راهنمایی گزارش می‌شود و بقیه همچنان برمی‌گردند. |
| `parspack_list_all` | همهٔ صفحه‌های هر عملیات فهرست‌گیری فقط‌خواندنی را می‌گیرد و نتایج را یکجا می‌کند. |
| `parspack_wait_for_action` | وضعیت یک اکشن سرور ابری (یا IP رزروشده) را تا تمام‌شدن یا خطا، با یک timeout، بررسی می‌کند. |
| `parspack_find_vm` | ماشین‌های مجازی را با نام، شناسه یا IP (از جمله IPهای رزروشده) پیدا می‌کند. |
| `parspack_find_zone` | یک دامنه، زیردامنه یا URL را به zone مربوط در CDN و `zone_uuid` آن تبدیل می‌کند. |
| `parspack_upsert_dns_record` | یک رکورد DNS در CDN را با یک فراخوانی می‌سازد یا به‌روز می‌کند. حذف رکوردهای اضافه به پرچم destructive نیاز دارد. |

ابزارهای سطح‌بالا از همان محدودیت‌های عملیاتی عبور می‌کنند که صدا می‌زنند. مثلاً در حالت فقط‌خواندنی، `parspack_upsert_dns_record` اصلاً ثبت نمی‌شود.

<a id="products"></a>

## محصولات

| محصول | پیشوند | ابزارها | فقط‌خواندنی | مخرب | هزینه‌دار | راهنما |
|---|---|---:|---:|---:|---:|---|
| سرور ابری | `server_` | 44 | 24 | 9 | 2 | [cloud-server.md](docs/fa/products/cloud-server.md) |
| CDN | `cdn_` | 108 | 49 | 13 | 1 | [cdn.md](docs/fa/products/cdn.md) |
| SSL | `ssl_` | 11 | 6 | 1 | 1 | [ssl.md](docs/fa/products/ssl.md) |
| دامنه | `domain_` | 34 | 14 | 2 | 8 | [domains.md](docs/fa/products/domains.md) |
| هاست | `hosting_` | 162 | 73 | 25 | 15 | [hosting.md](docs/fa/products/hosting.md) |
| PaaS | `paas_` | 131 | 63 | 21 | 4 | [paas.md](docs/fa/products/paas.md) |
| **مجموع** | | **490** | **229** | **71** | **31** | [مرجع ابزارها](docs/tools-reference.fa.md) |

فهرست همهٔ ابزارها، به تفکیک محصول و بخش، در [مرجع ابزارها](docs/tools-reference.fa.md) آمده است که به‌طور خودکار تولید می‌شود.

<a id="docker-and-http"></a>

## Docker و HTTP

</div>

<div dir="ltr">

```bash
# from the repository root
docker build -t parspack-mcp .

# stdio (for clients that launch the container themselves):
docker run -i --rm -e PARSPACK_API_TOKEN=your-token parspack-mcp

# Streamable HTTP on localhost only, with a bearer token for clients:
docker run --rm -p 127.0.0.1:3000:3000 \
  -e PARSPACK_API_TOKEN=your-token \
  -e PARSPACK_TRANSPORT=http -e PARSPACK_HTTP_HOST=0.0.0.0 \
  -e PARSPACK_HTTP_AUTH_TOKEN=a-long-random-secret \
  parspack-mcp
```

</div>

<div dir="rtl">

دستور اول برای کلاینت‌هایی است که خودشان کانتینر را اجرا می‌کنند (stdio)؛ دستور دوم Streamable HTTP را فقط روی localhost و با یک bearer token برای کلاینت‌ها بالا می‌آورد.

ایمیج به‌صورت multi-stage ساخته می‌شود و با کاربر کم‌دسترسی `node` اجرا می‌شود. روی HTTP، هر کسی که به پورت دسترسی داشته باشد می‌تواند با توکن پارس‌پک شما کار کند؛ به همین دلیل سرور به‌طور پیش‌فرض روی `127.0.0.1` گوش می‌دهد و بدون `PARSPACK_HTTP_AUTH_TOKEN` حاضر نیست روی هیچ آدرس دیگری اجرا شود. بخش [پیکربندی ← HTTP transport](docs/fa/configuration.md#http-transport) را ببینید.

<a id="documentation"></a>

## مستندات

| فارسی | English |
|---|---|
| [شروع به کار](docs/fa/getting-started.md) | [Getting started](docs/en/getting-started.md) |
| [پیکربندی](docs/fa/configuration.md) | [Configuration](docs/en/configuration.md) |
| [مدل ایمنی](docs/fa/safety.md) | [Safety model](docs/en/safety.md) |
| [حالت‌های ابزار و ابزارهای سطح‌بالا](docs/fa/tool-modes.md) | [Tool modes and curated tools](docs/en/tool-modes.md) |
| [نمونه‌ها](docs/fa/examples.md) | [Examples](docs/en/examples.md) |
| [رفع اشکال](docs/fa/troubleshooting.md) | [Troubleshooting](docs/en/troubleshooting.md) |
| [پرسش‌های متداول](docs/fa/faq.md) | [FAQ](docs/en/faq.md) |
| محصولات: [سرور ابری](docs/fa/products/cloud-server.md)، [CDN](docs/fa/products/cdn.md)، [SSL](docs/fa/products/ssl.md)، [دامنه](docs/fa/products/domains.md)، [هاست](docs/fa/products/hosting.md)، [PaaS](docs/fa/products/paas.md) | Products: [Cloud Server](docs/en/products/cloud-server.md), [CDN](docs/en/products/cdn.md), [SSL](docs/en/products/ssl.md), [Domains](docs/en/products/domains.md), [Hosting](docs/en/products/hosting.md), [PaaS](docs/en/products/paas.md) |
| [مرجع ابزارها](docs/tools-reference.fa.md) | [Tools reference](docs/tools-reference.md) |

همچنین: [CHANGELOG](CHANGELOG.md) · [CONTRIBUTING](https://github.com/nazarisina/parspack-mcp/blob/main/CONTRIBUTING.md) · [SECURITY](https://github.com/nazarisina/parspack-mcp/blob/main/SECURITY.md) · کلاینت خط فرمان همراه: [parspack-cli](https://github.com/nazarisina/parspack-mcp/tree/main/packages/cli#readme)

<a id="development"></a>

## توسعه

مخزن یک monorepo با npm workspaces است. این بسته در `packages/mcp` قرار دارد؛ spec، تولیدکننده، کلاینت HTTP، لایه‌های ایمنی و منطق ابزارهای سطح‌بالا در بستهٔ خصوصی `packages/core` هستند و هنگام build داخل `dist/index.js` قرار می‌گیرند.

</div>

<div dir="ltr">

```bash
npm install                    # at the repository root
npm run build -w parspack-mcp  # spec -> operations.json, typecheck, bundle -> packages/mcp/dist/
npm test -w parspack-mcp       # unit, mocked-API, stdio and HTTP tests
npm run docs -w parspack-mcp   # regenerates docs/tools-reference.md and .fa.md
npm start -w parspack-mcp      # stdio server;  npm run start:http -w parspack-mcp for Streamable HTTP
```

</div>

<div dir="rtl">

| مسیر | محتوا |
|---|---|
| `packages/core/specs/all-api.openapi.yaml` | OpenAPI 3.0.3 spec ادغام‌شدهٔ پارس‌پک (منبع اصلی) |
| `packages/core/scripts/generate.ts` | تبدیل spec به `generated/operations.json` (نام‌ها، schemaها، توضیحات، دسته‌بندی) |
| `packages/core/src/classify.ts` | قواعد دسته‌بندی مخرب، هزینه‌دار و فقط‌خواندنی، همراه با فهرست‌های استثنای بازبینی‌شده |
| `packages/core/src/http.ts`، `gating.ts`، `curated.ts` | ساخت درخواست، احراز هویت، تلاش مجدد، dry-run؛ لایه‌های ایمنی و فهرست ممنوع؛ منطق مشترک با CLI |
| `packages/mcp/scripts/docs.ts` | تبدیل کاتالوگ به `docs/tools-reference*.md` |
| `packages/mcp/src/tools.ts`، `curated.ts` | مجموعه‌ابزارهای full / compact / auto و تعریف ابزارهای سطح‌بالا |
| `packages/mcp/src/resources.ts`، `prompts.ts` | resourceها و promptهای MCP |
| `packages/mcp/src/server.ts`، `http-server.ts`، `index.ts` | سرور MCP، ترنسپورت Streamable HTTP، نقطهٔ ورود |

برای به‌روزرسانی spec و تنظیم دسته‌بندی، [CONTRIBUTING.md](https://github.com/nazarisina/parspack-mcp/blob/main/CONTRIBUTING.md) را ببینید.

## مجوز

MIT؛ فایل [LICENSE](LICENSE) را ببینید. این پروژه غیررسمی است و هیچ وابستگی‌ای به پارس‌پک ندارد.

</div>
