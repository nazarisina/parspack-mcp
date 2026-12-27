<div dir="rtl">

# پیکربندی و پروفایل‌ها

[English](../en/configuration.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

## توکن از کجا خوانده می‌شود

برای هر فرمان، توکن از اولین مورد زیر برداشته می‌شود:

1. `--token <token>`: کار می‌کند اما هشدار می‌دهد، چون توکن در تاریخچهٔ شل و فهرست پردازش‌ها می‌ماند؛
2. متغیر محیطی `PARSPACK_API_TOKEN` (متغیرهای مخصوص یک محصول مثل `PARSPACK_CDN_TOKEN` همچنان برای همان محصول اولویت دارند)؛
3. پروفایل انتخاب‌شده در فایل پیکربندی.

پروفایل انتخاب‌شده: `--profile <name>`، وگرنه `PARSPACK_PROFILE`، وگرنه پروفایل فعال، وگرنه `default`.

## پروفایل‌ها

</div>

<div dir="ltr">

```bash
parspack login                      # saves into the active profile ("default" the first time)
parspack login --profile work       # a second account
parspack profiles list              # NAME, ACTIVE, masked TOKEN, PRODUCTS, SAVED
parspack profiles use work          # make it the active profile
parspack --profile default server vm list   # one command with another profile
parspack logout                     # remove the active profile's token
parspack profiles remove old
```

</div>

<div dir="rtl">

`login` توکن را با پرسش پنهان (یا با `--with-token` از stdin) می‌خواند، با یک فراخوانی فهرست فقط‌خواندنی برای هر محصول بررسی می‌کند و توکنی را که API رد کند ذخیره نمی‌کند. `--no-verify` بدون بررسی ذخیره می‌کند (برای حالت آفلاین). `login` پروفایل را فعال می‌کند.

`whoami` پروفایل، منبع توکن، توکن پوشیده و محصولاتی را که در دسترس‌اند نشان می‌دهد (`--offline` فراخوانی API را حذف می‌کند).

## فایل پیکربندی

| سیستم‌عامل | مسیر |
|---|---|
| لینوکس، macOS | `$XDG_CONFIG_HOME/parspack/config.json`، پیش‌فرض `~/.config/parspack/config.json` |
| ویندوز | `%APPDATA%\parspack\config.json` |
| همه (جایگزین) | `$PARSPACK_CONFIG_DIR/config.json` |

پوشه با مجوز `0700` ساخته می‌شود و فایل به‌صورت اتمیک با مجوز `0600` نوشته می‌شود (در ویندوز فایل در پروفایل کاربری شماست که به‌طور پیش‌فرض فقط خودتان می‌توانید بخوانید). مثل فایل اعتبارنامهٔ بیشتر CLIها، توکن در این فایل به‌صورت متن ساده است: آن را commit یا با کسی به اشتراک نگذارید.

</div>

<div dir="ltr">

```json
{
  "active": "work",
  "profiles": {
    "work": { "token": "…", "products": ["server", "cdn"], "saved_at": "2026-12-26T10:00:00.000Z" }
  }
}
```

</div>

<div dir="rtl">

## متغیرهای محیطی

CLI همان متغیرهای [parspack-mcp](https://github.com/nazarisina/parspack-mcp/blob/main/packages/mcp/docs/fa/configuration.md) را می‌خواند، به‌علاوهٔ چند متغیر مخصوص خودش.

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `PARSPACK_API_TOKEN` | ندارد | توکن همهٔ محصولات (بر پروفایل‌ها اولویت دارد). |
| `PARSPACK_<PRODUCT>_TOKEN` | ندارد | توکن یک محصول: `SERVER`، `CDN`، `SSL`، `DOMAIN`، `HOSTING`، `PAAS`. |
| `PARSPACK_PAAS_API_KEY` | ندارد | کلید API برای PaaS که در هدر `x-api-key` فرستاده می‌شود. |
| `PARSPACK_PROFILE` | پروفایل فعال | پروفایلی که وقتی `--profile` داده نشده استفاده می‌شود. |
| `PARSPACK_CONFIG_DIR` | بالا را ببینید | پوشهٔ `config.json`. |
| `PARSPACK_OUTPUT` | روی ترمینال `table`، وگرنه `json` | پیش‌فرض `-o`. |
| `PARSPACK_PRODUCTS` | همه | محصولاتی که CLI اجازهٔ فراخوانی‌شان را دارد (مثل `--products`). |
| `PARSPACK_READ_ONLY` | `false` | `true`: فقط عملیات GET بی‌اثر اجرا می‌شوند. |
| `PARSPACK_ALLOW_DESTRUCTIVE` | `false` | `true`: همراه با `--yes`، فرمان‌های مخرب بدون پرسش اجرا می‌شوند. |
| `PARSPACK_ALLOW_BILLING` | `false` | `true`: همراه با `--yes`، فرمان‌های هزینه‌دار بدون پرسش اجرا می‌شوند. |
| `PARSPACK_DENY_OPERATIONS` | خالی | نام یا الگوی عملیاتی که همیشه مسدودند ([ایمنی](safety.md)). |
| `PARSPACK_DRY_RUN` | `false` | `true`: برای همهٔ فرمان‌ها مثل `--dry-run`. |
| `PARSPACK_TIMEOUT_MS` | `30000` (`120000` برای `cdn_order` و `hosting_create_host_order`) | مهلت هر درخواست (`--timeout` ثانیه می‌گیرد). اگر تنظیم شود برای همهٔ عملیات، از جمله سفارش‌های کند، به کار می‌رود. |
| `PARSPACK_MAX_RETRIES` | `3` | تلاش مجدد روی 429/502/503/504 برای درخواست‌های idempotent، و روی خطاهای اتصال (نه timeout) برای خواندن‌های بی‌اثر. |
| `PARSPACK_MAX_RESPONSE_BYTES` | `16777216` | پاسخ‌های بزرگ‌تر از این (16 MiB) خوانده نمی‌شوند و فرمان با یک راهنما خطا می‌دهد. |
| `PARSPACK_BASE_URL_<PRODUCT>` | از spec | آدرس پایهٔ جایگزین، مثلاً یک پراکسی. |
| `PARSPACK_PAAS_NAMESPACE` | ندارد | مقدار پیش‌فرض هدر `namespace` برای فراخوانی‌های PaaS. |
| `PARSPACK_LANG` | `en` | `Accept-Language`؛ `fa` برای پیام‌های فارسی API. |
| `PARSPACK_DEBUG` | `false` | مثل `--debug`: درخواست‌ها را با توکن پنهان در stderr ثبت می‌کند. |
| `PARSPACK_SHOW_SECRETS` | `false` | مثل `--show-secrets`. به‌طور پیش‌فرض رازهای پاسخ‌های API (کلید خصوصی گواهی CDN، گذرواژهٔ هاست در `hosting show`، گذرواژه‌های CMS، هر کلید خصوصی PEM) در همهٔ قالب‌های خروجی `[REDACTED]` چاپ می‌شوند؛ `true` آن‌ها را با یک هشدار در stderr چاپ می‌کند. |
| `NO_COLOR` | تنظیم‌نشده | هر مقدار غیرخالی رنگ‌ها را خاموش می‌کند (مثل `--no-color`)؛ بر `FORCE_COLOR` مقدم است. |
| `FORCE_COLOR` | تنظیم‌نشده | رنگ حتی وقتی خروجی pipe شده است (`0` یا `false`: هرگز رنگ). `NO_COLOR` و `--no-color` مقدم‌اند. |
| `CI` | تنظیم‌نشده | `true` باعث می‌شود CLI حتی روی ترمینال هم غیرتعاملی باشد. |

## محصولات

`--products server,cdn` (یا `PARSPACK_PRODUCTS`) دامنهٔ فراخوانی‌های CLI را محدود می‌کند؛ فرمان‌های محصولات دیگر با کد خروج ۳ شکست می‌خورند. این راهی ساده است برای این‌که یک شل یا یک job در CI اصلاً نتواند مثلاً به دامنه‌های شما دست بزند.

</div>
