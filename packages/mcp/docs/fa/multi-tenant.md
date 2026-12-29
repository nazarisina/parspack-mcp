<div dir="rtl">

# حالت چندمستأجری (multi-tenant)

[English](../en/multi-tenant.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

از نسخهٔ 0.2.0. یک سرور HTTP به چند کاربر خدمت می‌دهد که هر کدام توکن‌های پارس‌پک خودشان را دارند. سرور **هیچ** توکن پارس‌پکی نگه نمی‌دارد: هر درخواست توکن‌های کاربرش را در هدرها می‌آورد و پیکربندی و نمونهٔ سرور MCP مخصوص خودش را می‌گیرد. هیچ چیزِ مربوط به مستأجر پس از درخواست باقی نمی‌ماند، جز [تأییدهای](confirmation.md) در انتظار که با اثرانگشت اطلاعات احراز هویت نگه داشته می‌شوند و هیچ توکنی در آن‌ها نیست.

از این حالت پشت یک رابط گفت‌وگو (مثلاً LibreChat با متغیرهای MCP مخصوص هر کاربر) یا به‌عنوان endpoint مشترک یک تیم استفاده کنید. برای یک نفر روی یک ماشین، حالت عادی stdio ساده‌تر است.

</div>

<div dir="ltr">

```bash
PARSPACK_HTTP_AUTH_TOKEN="$(openssl rand -hex 32)" \
  npx -y parspack-mcp --http --multi-tenant --host 0.0.0.0 --port 3000
```

</div>

<div dir="rtl">

## هدرها

| هدر | مقدار را می‌گذارد در | توضیح |
|---|---|---|
| `X-Parspack-Token` | `PARSPACK_API_TOKEN` | توکن عمومی |
| `X-Parspack-Token-Server` | `PARSPACK_SERVER_TOKEN` | توکن‌های هر محصول بر توکن عمومی اولویت دارند |
| `X-Parspack-Token-Cdn` | `PARSPACK_CDN_TOKEN` | |
| `X-Parspack-Token-Ssl` | `PARSPACK_SSL_TOKEN` | |
| `X-Parspack-Token-Domain` | `PARSPACK_DOMAIN_TOKEN` | |
| `X-Parspack-Token-Hosting` | `PARSPACK_HOSTING_TOKEN` | |
| `X-Parspack-Token-Paas` | `PARSPACK_PAAS_TOKEN` | |
| `X-Parspack-Read-Only` | فقط‌خواندنی برای این درخواست | فقط `true` حساب می‌شود و فقط محدود می‌کند؛ هدر هرگز دسترسی را بیشتر نمی‌کند |
| `X-Parspack-Lang` | `Accept-Language` | `fa` یا `en`، تا پیام‌های API به زبان کاربر برسند |
| `X-Parspack-User` | کلید محدودیت نرخ و لاگ | شناسه‌ای مبهم از رابط کاربری؛ هرگز برای مجوز استفاده نمی‌شود |
| `Authorization` | بسته به نوع استقرار | پایین‌تر را ببینید |

مقدار توکن‌ها trim می‌شود و پیشوند `Bearer ` حذف می‌شود. مقدار خالی، یا قالبی که جایگزین نشده مثل `{{PARSPACK_TOKEN}}`، `${PARSPACK_TOKEN}` یا `<token>`، نبودِ توکن حساب می‌شود؛ پس رابطی که برای فیلد خالی خودِ قالب را می‌فرستد بی‌خطر است. از نسخه 0.2.1 واژه‌های «بی‌توکن» `-`، `none`، `ندارم` و `نیست` (پس از trim و بدون حساسیت به حروف بزرگ و کوچک) هم نبودِ توکن حساب می‌شوند. مقدار بلندتر از ۴۰۹۶ کاراکتر یا دارای شکست خط با HTTP 400 رد می‌شود؛ پیام خطا نام هدر را می‌گوید، نه مقدارش را.

مستأجر هیچ چیز دیگری را نمی‌تواند تنظیم کند: آدرس‌های پایه، محدودیت‌ها، فهرست ممنوع و بقیهٔ گزینه‌ها از محیط سرور می‌آیند.

درخواست بدون هیچ توکنی معتبر است: `initialize`، `tools/list`، جست‌وجو، توضیح عملیات و منابع کار می‌کنند، پس کلاینت می‌تواند پیش از وارد کردن توکن وصل شود. فراخوانی ابزاری که توکن لازم دارد متن `PARSPACK_CREDENTIAL_HINT` را برمی‌گرداند و چیزی نمی‌فرستد.

## دو نوع استقرار

- **Gateway** (`PARSPACK_HTTP_AUTH_TOKEN` تنظیم شده): هر درخواست باید `Authorization: Bearer <PARSPACK_HTTP_AUTH_TOKEN>` بفرستد. این هدر همیشه راز gateway است و هرگز توکن پارس‌پک نیست. پشت رابطی که خودتان اجرا می‌کنید از این حالت استفاده کنید.
- **Open** (بدون راز gateway؛ روی آدرس غیر loopback فقط با `PARSPACK_HTTP_ALLOW_OPEN=true`): هر کسی که به پورت برسد می‌تواند وصل شود، و `Authorization: Bearer <token>` معادل `X-Parspack-Token` پذیرفته می‌شود؛ برای کلاینت‌هایی که هدر سفارشی نمی‌فرستند (کانکتورهای سفارشی claude.ai و Claude Desktop). اگر `X-Parspack-Token` صریحاً فرستاده شود، همان اولویت دارد.

نقش `Authorization` با پیکربندی سرور ثابت می‌شود و هرگز برای هر درخواست حدس زده نمی‌شود.

## امتناع از شروع

سرور در حالت چندمستأجری شروع نمی‌شود (کد خروج ۱) اگر:

- هر اطلاعات احراز هویت پارس‌پک در محیطش باشد (`PARSPACK_API_TOKEN`، `PARSPACK_<PRODUCT>_TOKEN`، `PARSPACK_PAAS_API_KEY`، …): توکن سمت سرور وجود ندارد. `PARSPACK_HTTP_AUTH_TOKEN` و `PARSPACK_CONFIRM_SECRET` مجازند؛
- `PARSPACK_SHOW_SECRETS=true` باشد: پنهان‌سازی رازها را نمی‌شود برای حساب دیگران خاموش کرد؛
- ترنسپورت stdio باشد (`--http` را اضافه کنید)؛
- `PARSPACK_CONFIRM_MODE=off` باشد؛
- آدرس گوش‌دادن loopback نباشد و نه `PARSPACK_HTTP_AUTH_TOKEN` تنظیم شده باشد و نه `PARSPACK_HTTP_ALLOW_OPEN=true`.

## شناسه، محدودیت نرخ و لاگ

اطلاعات احراز هویت هر درخواست به یک **کلید مستأجر** تبدیل می‌شود: HMAC-SHA256 توکن‌ها با یک راز مخصوص پردازه، ۱۶ کاراکتر hex اول. این کلید مستأجر را برای محدودیت نرخ، سقف هم‌زمانی، لاگ و مالکیت تأییدها مشخص می‌کند و چیزی دربارهٔ توکن‌ها لو نمی‌دهد. با `X-Parspack-User`، شناسهٔ کاربر به کلید محدودیت نرخ اضافه می‌شود تا دو کاربری که یک توکن مشترک دارند جای هم را تنگ نکنند.

| محدودیت | پیش‌فرض | در صورت عبور |
|---|---|---|
| `PARSPACK_RATE_CALLS_PER_MIN` | ۶۰ فراخوانی ابزار برای هر مستأجر در دقیقه | خطای ابزار `Rate limit: too many calls from this session; wait N s.` |
| `PARSPACK_RATE_WRITES_PER_MIN` | ۲۰ تغییرِ اجراشده برای هر مستأجر در دقیقه | خطای ابزار |
| `PARSPACK_RATE_ANON_PER_MIN` | ۳۰ درخواست بدون توکن برای هر IP در دقیقه | HTTP 429 با `Retry-After` |
| `PARSPACK_MAX_CONCURRENT` | ۶۴ درخواست هم‌زمان در کل پردازه | HTTP 503 با `Retry-After: 1` |
| `PARSPACK_MAX_CONCURRENT_PER_TENANT` | ۴ فراخوانی هم‌زمان برای هر مستأجر | خطای ابزار |
| `PARSPACK_MAX_WAIT_SECONDS` | ۱۲۰ ثانیه برای `parspack_wait_for_action` | انتظار کوتاه می‌شود و در نتیجه گفته می‌شود |

خطاهای محدودیت نرخ نتیجهٔ ابزارند (JSON-RPC 200)، پس کلاینت آن‌ها را به مدل نشان می‌دهد. پشت reverse proxyای که خودتان کنترل می‌کنید `PARSPACK_TRUST_PROXY=true` را بگذارید تا IP کلاینت از `X-Real-IP` یا آخرین گام `X-Forwarded-For` خوانده شود.

`PARSPACK_DEBUG=true` مجاز است: در حالت چندمستأجری هر خط لاگ فقط متد، مسیر، وضعیت، مدت زمان و کلید مستأجر را دارد. query string و body درخواست لاگ نمی‌شوند و توکن‌ها هرگز.

شمارنده‌ها و تأییدها در حافظه نگه داشته می‌شوند. یک پردازه برای یک نمونهٔ عمومی کافی است؛ چند نسخهٔ موازی به یک انبارهٔ مشترک نیاز دارند (هنوز پشتیبانی نمی‌شود). اگر با این حال چند نسخه اجرا می‌کنید، `PARSPACK_CONFIRM_SECRET` یکسانی روی همه بگذارید و درخواست‌های هر کاربر را به یک نسخه بفرستید.

## همهٔ پاسخ‌ها

روی هر پاسخ HTTP هدر `Cache-Control: no-store` گذاشته می‌شود تا هیچ پراکسی‌ای پاسخ یک مستأجر را برای دیگری cache نکند.

## نمونه: رابطی شبیه LibreChat

</div>

<div dir="ltr">

```yaml
mcpServers:
  parspack:
    type: streamable-http
    url: http://parspack-mcp:3000/mcp
    headers:
      Authorization: "Bearer ${PARSPACK_GATEWAY_TOKEN}"
      X-Parspack-Token: "{{PARSPACK_TOKEN}}"
      X-Parspack-Token-Cdn: "{{PARSPACK_CDN_TOKEN}}"
      X-Parspack-Lang: fa
      X-Parspack-User: "{{LIBRECHAT_USER_ID}}"
```

</div>

<div dir="rtl">

(نحوهٔ نوشتن متغیرها به رابط کاربری بستگی دارد؛ مستندات آن را ببینید.)

در LibreChat نسخه 0.8.9 فیلدهای `customUserVars` اختیاری نیستند: اگر هر فیلدی که تعریف شده خالی بماند (ذخیرهٔ `""` هم خالی حساب می‌شود)، سرور اصلاً راه‌اندازی نمی‌شود (`failureReason: missing_custom_user_vars`). از کاربران بخواهید در فیلدهایی که لازم ندارند `-` بنویسند؛ سرور آن را نبودِ توکن حساب می‌کند. `-` و `none` از هر رابطی به‌درستی می‌رسند؛ واژه‌های فارسی `ندارم` و `نیست` هم پذیرفته می‌شوند، اما برخی کلاینت‌های HTTP (از جمله fetch در Node) نویسهٔ غیرلاتین را در هدر نمی‌فرستند، پس `-` امن‌ترین انتخاب است.

## ایمیج کانتینر

از 0.2.0 ایمیج با نام `ghcr.io/nazarisina/parspack-mcp:<version>` (amd64 و arm64) منتشر می‌شود. health check: `GET /healthz`.

</div>

<div dir="ltr">

```bash
docker run --rm -p 127.0.0.1:3000:3000 \
  -e PARSPACK_TRANSPORT=http -e PARSPACK_HTTP_HOST=0.0.0.0 -e PARSPACK_MULTI_TENANT=true \
  -e PARSPACK_HTTP_AUTH_TOKEN="$(openssl rand -hex 32)" \
  ghcr.io/nazarisina/parspack-mcp:0.2.1
```

</div>

<div dir="rtl">

همچنین ببینید: [تأیید عملیات پرخطر](confirmation.md) · [پیکربندی](configuration.md) · [مدل ایمنی](safety.md)

</div>
