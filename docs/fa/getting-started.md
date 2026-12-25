<div dir="rtl">

# شروع به کار

[English](../en/getting-started.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

این راهنما شما را از صفر تا اولین فراخوانی موفق همراهی می‌کند: یک توکن API در پارس‌پک می‌سازید، `parspack-mcp` را به دستیار هوش مصنوعی‌تان اضافه می‌کنید و اولین سؤال را می‌پرسید.

> `parspack-mcp` یک پروژهٔ اجتماعی و غیررسمی است و هیچ وابستگی‌ای به پارس‌پک ندارد.

## ۱. پیش‌نیازها

- **Node.js نسخهٔ ۱۸ یا بالاتر** (`node --version`). کلاینت، سرور را با `npx` اجرا می‌کند که همراه Node.js نصب می‌شود.
- **یک حساب پارس‌پک** با دست‌کم یک محصول (سرور ابری، CDN، SSL، دامنه، هاست یا PaaS).
- **یک کلاینت MCP**: Claude Desktop، Claude Code، Cursor، VS Code (حالت agent در Copilot)، Windsurf یا هر کلاینت دیگری که از MCP پشتیبانی کند.

به‌جای Node.js می‌توانید از Docker هم استفاده کنید؛ بخش [پیکربندی ← Docker](configuration.md#docker) را ببینید.

## ۲. ساخت توکن API

1. وارد پنل پارس‌پک به آدرس <https://my.parspack.com> شوید.
2. داشبورد را باز کنید و روی **Generate API token** بزنید. مستندات API هم همین مسیر را توضیح می‌دهد («visit your dashboard and click Generate API token»).
3. دسترسی‌های لازم را به توکن بدهید. توکن‌های دامنه و هاست **دسترسی‌های جداگانه برای هر route** و یک **فهرست IPهای مجاز** (اختیاری) دارند. اگر دسترسی‌ای کم باشد، بعداً خطای HTTP 403 می‌گیرید و سرور همراه با یک راهنمایی این را به شما می‌گوید.
4. توکن را کپی کنید و جای امنی نگه دارید. آن را در `PARSPACK_API_TOKEN` قرار خواهید داد.

نکته‌ها:

- **کمترین دسترسی لازم.** برای آشنایی و کاوش، امن‌ترین حالت توکنی با دسترسی خواندن به‌همراه `PARSPACK_READ_ONLY=true` است.
- **یک توکن برای همه یا یک توکن برای هر محصول.** `PARSPACK_API_TOKEN` برای همهٔ محصولات استفاده می‌شود. `PARSPACK_CDN_TOKEN`، `PARSPACK_SERVER_TOKEN` و مانند آن‌ها، برای یک محصول خاص جای آن را می‌گیرند.
- **کلیدهای API در PaaS.** PaaS کلید API بخش *Developer settings* پنل را هم قبول می‌کند که در هدر `x-api-key` فرستاده می‌شود. آن را در `PARSPACK_PAAS_API_KEY` تنظیم کنید.
- توکن **هنگام فراخوانی ابزار** خوانده می‌شود، نه هنگام راه‌اندازی؛ بنابراین سرور حتی بدون توکن هم بالا می‌آید و ابزارهایش را فهرست می‌کند.

## ۳. اضافه‌کردن سرور به کلاینت

دستور اجرا همیشه یکی است:

</div>

<div dir="ltr">

```bash
npx -y https://github.com/nazarisina/parspack-mcp/releases/latest/download/parspack-mcp.tgz
```

</div>

<div dir="rtl">

این پکیج هنوز روی npm منتشر نشده، به همین دلیل `npx` نسخهٔ از قبل build‌شده را از آخرین release در GitHub نصب می‌کند. به git، کلید SSH یا build نیازی نیست. بعد از انتشار پکیج، `npx -y parspack-mcp` هم کار خواهد کرد.

**Claude Code** (با یک دستور):

</div>

<div dir="ltr">

```bash
claude mcp add parspack -e PARSPACK_API_TOKEN=your-token -e PARSPACK_READ_ONLY=true -- npx -y https://github.com/nazarisina/parspack-mcp/releases/latest/download/parspack-mcp.tgz
```

</div>

<div dir="rtl">

**Claude Desktop، Cursor، Windsurf** (تنظیمات JSON):

</div>

<div dir="ltr">

```json
{
  "mcpServers": {
    "parspack": {
      "command": "npx",
      "args": ["-y", "https://github.com/nazarisina/parspack-mcp/releases/latest/download/parspack-mcp.tgz"],
      "env": {
        "PARSPACK_API_TOKEN": "your-token",
        "PARSPACK_READ_ONLY": "true"
      }
    }
  }
}
```

</div>

<div dir="rtl">

محل فایل‌های تنظیمات، قالب VS Code و نسخهٔ `cmd /c` مخصوص ویندوز در [README](../../README.fa.md#client-setup) آمده است. بعد از ویرایش تنظیمات، کلاینت را دوباره اجرا کنید.

## ۴. بررسی درست کار کردن

در پنل MCP / ابزارهای کلاینت باید سرور `parspack` را ببینید. وقتی هر شش محصول فعال باشند، سرور در **حالت compact** اجرا می‌شود و حدود ۱۰ ابزار نشان می‌دهد: `parspack_search_operations`، `parspack_describe_operation`، `parspack_call_operation`، `parspack_list_products_and_tags` و ابزارهای سطح‌بالای `parspack_*`. با محصولات کمتر (مثلاً `PARSPACK_PRODUCTS=server`) برای هر عملیات یک ابزار نمایش داده می‌شود. دلیلش در [حالت‌های ابزار](tool-modes.md) توضیح داده شده است.

## ۵. اولین فراخوانی‌ها

این promptها را امتحان کنید:

- *«یک نمای کلی از حساب پارس‌پک من بده.»* دستیار `parspack_account_overview` را صدا می‌زند و ماشین‌های مجازی، zoneهای CDN، سفارش‌های SSL، دامنه‌ها، سرویس‌های هاست و اپ‌های PaaS شما را یکجا می‌گیرد. اگر یک محصول خطا بدهد (مثلاً توکن دسترسی هاست نداشته باشد)، بقیه را همچنان می‌گیرید، به‌علاوهٔ یک راهنمایی برای خطا.
- *«کدام دامنه‌هایم در ۶۰ روز آینده منقضی می‌شوند؟»* از `domain_list_domains` استفاده می‌کند، یا اگر چند صفحه باشد از `parspack_list_all`.
- *«ماشین مجازی با IP `192.0.2.10` را پیدا کن و اندازه و منطقه‌اش را نشان بده.»* از `parspack_find_vm` استفاده می‌کند.
- *«حداقل نسخهٔ TLS در zone مربوط به example.com در CDN چیست؟»* اول `parspack_find_zone` و بعد `cdn_index_min_tls_version` را صدا می‌زند.

پشت صحنه، در حالت compact، دستیار اول جست‌وجو می‌کند (`parspack_search_operations {"query": "list domains"}`)، بعد جزئیات را بررسی می‌کند (`parspack_describe_operation`) و در آخر فراخوانی را انجام می‌دهد (`parspack_call_operation {"operation": "domain_list_domains", "arguments": {"perpage": 50}}`).

## ۶. فعال‌کردن تغییرات

وقتی با ابزار راحت شدید، `PARSPACK_READ_ONLY` را بردارید تا تغییرات معمولی مثل ساخت رکورد DNS، به‌روزرسانی قوانین فایروال یا ری‌استارت اپ‌ها مجاز شوند. دو کلید دیگر هم بخش‌های پرخطر را باز می‌کنند:

- `PARSPACK_ALLOW_DESTRUCTIVE=true`: حذف، خاموش‌کردن، rebuild، بازگردانی، ریست رمز عبور.
- `PARSPACK_ALLOW_BILLING=true`: سفارش، ثبت دامنه، تمدید، ساخت ماشین مجازی جدید، تغییر مقیاس.

می‌خواهید قبل از اعمال، ببینید یک تغییر دقیقاً چه می‌کند؟ `PARSPACK_DRY_RUN=true` را تنظیم کنید: ابزارها به‌جای ارسال درخواست، خود درخواست HTTP را (با توکن پنهان‌شده) برمی‌گردانند. پیش از فعال‌کردن هر چیز پرخطری، [مدل ایمنی](safety.md) را بخوانید.

## قدم‌های بعدی

- [پیکربندی](configuration.md): همهٔ متغیرهای محیطی و پرچم‌های CLI
- [مدل ایمنی](safety.md): چه چیزهایی محدود شده‌اند و تنظیمات پیشنهادی
- [نمونه‌ها](examples.md): سناریوهای کامل از ابتدا تا انتها
- راهنمای محصولات: [سرور ابری](products/cloud-server.md) · [CDN](products/cdn.md) · [SSL](products/ssl.md) · [دامنه](products/domains.md) · [هاست](products/hosting.md) · [PaaS](products/paas.md)
- [مرجع ابزارها](../tools-reference.fa.md): فهرست همهٔ ابزارها
- اگر چیزی کار نکرد: [رفع اشکال](troubleshooting.md)

</div>
