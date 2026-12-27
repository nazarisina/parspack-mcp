<div dir="rtl">

# پیکربندی، گزینه‌ها و متغیرهای محیطی

[English](../en/configuration.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

تنظیمات از چهار جا می‌آیند و اولین جایی که مقداری را تعیین کند برنده است:

1. گزینه‌های خط فرمان؛
2. متغیرهای محیطی؛
3. فایل پیکربندی `.parspack-audit.yml`؛
4. مقدارهای پیش‌فرض.

دو استثنا: `--exclude-rules` به `rules.exclude` فایل اضافه می‌شود و جایگزینش نمی‌کند، و `--strict` فقط می‌تواند حالت سخت‌گیرانه را روشن کند.

## فایل پیکربندی

ممیز در پوشهٔ جاری اول دنبال `./.parspack-audit.yml` و بعد `./.parspack-audit.yaml` می‌گردد. با `-c <path>` (یا `PARSPACK_AUDIT_CONFIG`) فایل دیگری را معرفی می‌کنید و با `--no-config` فایل نادیده گرفته می‌شود. فایل اعتبارسنجی می‌شود: کلید ناشناخته، نوع نادرست یا مقدار نامعتبر خطای پیکربندی است (کد ۲) و پیام، مسیر کلید را می‌گوید؛ مثلاً `Config error at thresholds.certExpiryDays.high: must be a non-negative integer`.

</div>

<div dir="ltr">

```yaml
version: 1                        # required, must be 1

label: acme-production            # name shown in reports
products: [server, cdn, ssl, domain]      # default: every product this version supports

rules:
  include: ["*"]                  # selectors, see below; default: all rules
  exclude: ["tag:email", "CDN-016"]
  severity:                       # per-rule override; also disables that rule's tiers
    CDN-013: info

thresholds:                       # any subset, see the table below
  certExpiryDays: { critical: 7, high: 21 }
  stoppedVmDays: 14

failOn: high                      # critical | high | medium | low | info | none
minScore: 70                      # 0..100
strict: false

ignore: []                        # see suppressions.md
waivers: []
allowLongWaivers: false

limits:
  concurrency: 4                  # 1..16
  rps: 5                          # 1..50
  maxRequests: 5000               # 1..1000000
  timeoutSeconds: 30              # 1..600
  deadlineSeconds: 900            # 1..86400
```

</div>

<div dir="rtl">

| کلید | نوع | پیش‌فرض | توضیح |
|---|---|---|---|
| `version` | `1` | (الزامی) | |
| `label` | متن | نام پروفایل، وگرنه هیچ | `--label` بر آن مقدم است |
| `products` | فهرست | `[server, cdn, ssl, domain]` | `hosting` و `paas` در نسخهٔ ۰٫۱ خطا هستند (برای ۰٫۲ برنامه‌ریزی شده‌اند) |
| `rules.include` | فهرست انتخابگرها | همهٔ قاعده‌ها | `--rules` جایگزینش می‌شود |
| `rules.exclude` | فهرست انتخابگرها | هیچ | `--exclude-rules` به آن اضافه می‌شود |
| `rules.severity` | نگاشت شناسهٔ قاعده به شدت | هیچ | وزن قاعده و شدت همهٔ یافته‌هایش را عوض می‌کند |
| `thresholds` | نگاشت | جدول پایین | `--threshold` تک‌مقدارها را تغییر می‌دهد |
| `failOn` | شدت یا `none` | `none` | دروازهٔ کد خروج ۱۰ |
| `minScore` | عدد صحیح ۰ تا ۱۰۰ | هیچ | دروازهٔ کد خروج ۱۱ |
| `strict` | بولی | `false` | دروازهٔ کد خروج ۱۲ |
| `ignore`، `waivers` | فهرست | خالی | [نادیده‌گیری و استثنا](suppressions.md) |
| `allowLongWaivers` | بولی | `false` | تاریخ انقضای بیش از ۳۶۶ روز بعد را مجاز می‌کند |
| `limits.*` | عدد صحیح | مثل نمونهٔ بالا | گزینه‌های `--concurrency`، `--rps`، `--max-requests`، `--timeout` و `--deadline` بر آن‌ها مقدم‌اند |

### انتخابگرهای قاعده

در `rules.include`، `rules.exclude`، `--rules` و `--exclude-rules` به کار می‌روند (با کاما جدا یا تکرارشده):

| انتخابگر | چه چیزی را انتخاب می‌کند |
|---|---|
| `CDN-003` | یک قاعده |
| `SRV-*`، `CDN-01?` | الگوی glob روی شناسهٔ قاعده‌ها |
| `tag:email` | قاعده‌های دارای آن برچسب |
| `category:security` | `security`، `reliability`، `cost` یا `hygiene` |
| `product:cdn` | `server`، `cdn`، `ssl` یا `domain` |
| `severity:high` | قاعده‌هایی با آن شدت پیش‌فرض |
| `severity>=medium` | قاعده‌هایی با آن شدت یا بالاتر |

قاعده‌های انتخاب‌شده = include (پیش‌فرض: همه) منهای exclude، محدود به محصولات انتخاب‌شده. انتخابگری که با هیچ قاعده‌ای جور نشود خطاست (کد ۲). `parspack-audit --list-rules` شناسه، شدت و دستهٔ قاعده‌ها را نشان می‌دهد.

## آستانه‌ها

| کلید | پیش‌فرض | قاعده‌های مرتبط |
|---|---|---|
| `certExpiryDays` | `{ critical: 7, high: 30 }` | CDN-020، SSL-003 |
| `domainExpiryDays` | `{ critical: 7, high: 30, medium: 60 }` | DOM-001 |
| `sslPendingDays` | `3` | SSL-001 |
| `stoppedVmDays` | `7` | SRV-008 |
| `sshRsaMinBits` | `2048` | SRV-013 |
| `sensitivePorts` | `[3306, 5432, 1433, 1521, 27017, 6379, 11211, 9200, 5984, 2375, 5900]` | SRV-004 |
| `loginPathPattern` | `"(login\|signin\|sign-in\|wp-login\|wp-admin\|admin\|auth\|oauth\|otp\|register\|xmlrpc\|/api/)"` (عبارت باقاعده، بدون حساسیت به بزرگی و کوچکی حروف) | CDN-006 |
| `fuzzyMaxDistance` | `2` | SSL-004 |
| `lockExemptTlds` | `["ir"]` | DOM-002 |
| `sslIssuedStatuses` | `["active", "final_verify", "final_certificate", "issued", "completed"]` | وضعیت سفارش SSL، هنگام جمع‌آوری خوانده می‌شود |
| `sslInactiveStatuses` | `["suspended", "cancelled", "canceled", "revoked", "refunded", "terminated"]` | وضعیت سفارش SSL، هنگام جمع‌آوری خوانده می‌شود |

این کلیدها پذیرفته و اعتبارسنجی می‌شوند ولی فقط قاعده‌های نسخه‌های بعدی از آن‌ها استفاده می‌کنند: `zoneExpiryDays` (14)، `unpaidOrderDays` (14)، `snapshotMaxAgeDays` (180)، `hstsMinMaxAge` (15552000)، `trafficUsagePercent` (80)، `whoisExemptTlds` (`["ir"]`)، `backupMaxAgeDays` (7)، `hostUsagePercent` (90)، `hostDueDays` (14)، `maxExtraFtpAccounts` (3)، `podRestartMax` (5)، `paasCreditRunwayDays` (7)، `idleTrafficBytesPerDay` (10485760).

قواعد اعتبارسنجی: عددها صحیح و نامنفی‌اند؛ پله‌ها باید صعودی باشند (`critical <= high <= medium`)؛ پورت‌ها بین ۰ و ۶۵۵۳۵ هستند؛ `loginPathPattern` باید عبارت باقاعدهٔ معتبر باشد. وضعیت سفارش SSL که در هیچ‌کدام از دو فهرست (و در وضعیت‌های شناخته‌شدهٔ در انتظار) نباشد، «در انتظار» حساب می‌شود و اعلان `unknown_status` اضافه می‌کند.

در خط فرمان، `--threshold key=value` یک مقدار را تعیین می‌کند (قابل تکرار). پله‌ها با نقطه و فهرست‌ها با کاما نوشته می‌شوند:

</div>

<div dir="ltr">

```bash
parspack-audit --threshold certExpiryDays.high=21 --threshold stoppedVmDays=14 --threshold lockExemptTlds=ir,de
```

</div>

<div dir="rtl">

## گزینه‌ها

| گزینه | آرگومان | پیش‌فرض | توضیح |
|---|---|---|---|
| **محدوده** | | | |
| `--products` | `<list>` | همهٔ محصولات پشتیبانی‌شده | با کاما: `server,cdn,ssl,domain` |
| `--rules` | `<selectors>` | همه | فقط این قاعده‌ها (قابل تکرار) |
| `--exclude-rules` | `<selectors>` | هیچ | کنار گذاشتن این قاعده‌ها (قابل تکرار) |
| **حساب** | | | |
| `--profile` | `<name>` | پایین را ببینید | پروفایل ذخیره‌شدهٔ parspack-cli |
| `--label` | `<text>` | نام پروفایل | نامی که در گزارش‌ها نشان داده می‌شود (هرگز توکن نیست) |
| **پیکربندی** | | | |
| `-c`، `--config` | `<path>` | `./.parspack-audit.yml` | فایل پیکربندی |
| `--no-config` | | | نادیده گرفتن فایل پیکربندی |
| `--threshold` | `<key=value>` | | تغییر یک آستانه (قابل تکرار) |
| `--no-suppressions` | | | نادیده گرفتن فهرست‌های `ignore` و `waivers` در نمایش، امتیاز و دروازه‌ها |
| **خروجی** | | | |
| `-f`، `--format` | `<format>` | روی ترمینال `terminal`، در pipe `json` | `terminal`، `json`، `markdown`، `html`، `sarif`، `junit` |
| `-o`، `--output` | `<path>` | stdout | نوشتن گزارش در فایل |
| `--report` | `<format=path>` | | نوشتن یک گزارش دیگر (قابل تکرار) |
| `--lang` | `en` \| `fa` | `en` | زبان HTML و Markdown (و `--list-rules -f markdown`) |
| `--min-severity` | `<level>` | `info` | فقط یافته‌های هم‌سطح یا بالاتر را نشان بده (فقط نمایش؛ امتیاز و دروازه‌ها تغییر نمی‌کنند) |
| `--max-findings` | `<n>` | `20` | ترمینال و Markdown: تعداد یافته برای هر شدت؛ `0` یعنی همه |
| `--include-inventory` | | | JSON: منابع نرمال‌شده هم در گزارش بیایند |
| `--sarif-anchor` | `<path>` | مسیر فایل پیکربندی، وگرنه `.parspack-audit.yml` | SARIF: فایلی که نتایج به آن پیوست می‌شوند |
| `--quiet` | | | ترمینال: فقط نمره، شمارش‌ها و دلیل خروج |
| `--verbose` | | | ترمینال و Markdown: دلیل اهمیت و شاهد کامل |
| `--no-color` | | | بدون رنگ ANSI (همچنین با `NO_COLOR`، `TERM=dumb` یا وقتی stdout ترمینال نیست، مگر با `FORCE_COLOR`) |
| **دروازه‌ها** | | | |
| `--fail-on` | `<level>` | `none` | کد خروج ۱۰ وقتی یافتهٔ بازی هم‌سطح یا بالاتر از این باشد |
| `--min-score` | `<0-100>` | هیچ | کد خروج ۱۱ وقتی امتیاز کلی کمتر (یا null) باشد |
| `--strict` | | | کد خروج ۱۲ وقتی یکی از محصولات انتخاب‌شده کامل بررسی نشده باشد |
| **اجرا** | | | |
| `--concurrency` | `<n>` | `4` | درخواست‌های هم‌زمان، ۱ تا ۱۶ |
| `--rps` | `<n>` | `5` | درخواست در ثانیه، ۱ تا ۵۰ |
| `--max-requests` | `<n>` | `5000` | توقف جمع‌آوری پس از این تعداد درخواست |
| `--timeout` | `<seconds>` | `30` | برای هر درخواست |
| `--deadline` | `<seconds>` | `900` | برای کل مرحلهٔ جمع‌آوری |
| `--inventory-out` | `<path>` | | ذخیرهٔ موجودی جمع‌آوری‌شده (بدون راز) برای اجراهای بعدی |
| `--inventory-in` | `<path>` | | ارزیابی یک موجودی ذخیره‌شده؛ بدون فراخوانی API و بدون توکن |
| `--demo` | | | ارزیابی حساب نمونهٔ داخلی؛ بدون توکن و بدون فراخوانی API |
| `--plan` | | | چاپ عملیاتی که ممکن است صدا زده شوند و خروج؛ بدون شبکه و بدون توکن |
| **اطلاعات** | | | |
| `--list-rules` | | | چاپ فهرست قاعده‌ها (با `--format json\|markdown` و `--lang`) |
| `--explain` | `<RULE-ID>` | | چاپ یک قاعده: دلیل اهمیت، داده‌هایی که می‌خواند، راه اصلاح، منابع |
| `--debug` | | | ثبت همهٔ درخواست‌ها در stderr (عملیات، متد، URL، وضعیت، زمان؛ توکن پنهان) |
| `-V`، `--version` | | | چاپ نسخه |
| `-h`، `--help` | | | چاپ راهنما |

`--demo` و `--inventory-in` را نمی‌شود با هم به کار برد. قواعد خروجی: با `-o`، یا وقتی فقط `--report` داده شده، stdout خلاصهٔ کوتاه ترمینال (مثل `--quiet`) را می‌گیرد. فایل‌ها به‌صورت اتمی نوشته می‌شوند (اول فایل موقت، بعد تغییر نام) و پوشه‌های والد ساخته می‌شوند. گزینهٔ ناشناخته خطای استفاده است (کد ۲) و نزدیک‌ترین گزینه را پیشنهاد می‌دهد. `--deep`، `--baseline` و `--new-only` شناخته می‌شوند ولی با پیام «برای v0.3 / v0.2 برنامه‌ریزی شده» و کد ۲ تمام می‌شوند.

## متغیرهای محیطی

| متغیر | معادل | توضیح |
|---|---|---|
| `PARSPACK_AUDIT_CONFIG` | `--config` | |
| `PARSPACK_AUDIT_FORMAT` | `--format` | |
| `PARSPACK_AUDIT_LANG` | `--lang` | |
| `PARSPACK_AUDIT_FAIL_ON` | `--fail-on` | |
| `PARSPACK_AUDIT_MIN_SCORE` | `--min-score` | |
| `PARSPACK_API_TOKEN` | | توکن همهٔ محصولات |
| `PARSPACK_<PRODUCT>_TOKEN` | | توکن یک محصول که پیش از `PARSPACK_API_TOKEN` استفاده می‌شود: `PARSPACK_SERVER_TOKEN`، `PARSPACK_CDN_TOKEN`، `PARSPACK_SSL_TOKEN`، `PARSPACK_DOMAIN_TOKEN` |
| `PARSPACK_PROFILE` | `--profile` | |
| `PARSPACK_CONFIG_DIR` | | محل پروفایل‌های parspack-cli (پیش‌فرض در ویندوز `%APPDATA%\parspack` و در بقیه `$XDG_CONFIG_HOME/parspack` یا `~/.config/parspack`) |
| `PARSPACK_PRODUCTS` | `--products` | محصولاتی که این نسخه بررسی نمی‌کند این‌جا نادیده گرفته می‌شوند |
| `PARSPACK_DENY_OPERATIONS` | | عملیات بیشتری برای مسدود کردن (با کاما، الگوی glob مجاز)؛ داده‌های مسدودشده به‌صورت کمبود `denied` گزارش می‌شوند. به فهرست داخلی `NEVER_CALL` اضافه می‌شود و هرگز جایگزینش نمی‌شود |
| `PARSPACK_TIMEOUT_MS` | `--timeout` | مهلت هر درخواست به میلی‌ثانیه؛ وقتی به کار می‌رود که نه `--timeout` داده شده باشد و نه `limits.timeoutSeconds` (حداکثر 600000) |
| `PARSPACK_MAX_RETRIES` | | تعداد تلاش دوباره برای 429، 502، 503 و 504 (پیش‌فرض ۳) |
| `PARSPACK_DEBUG` | `--debug` | |
| `PARSPACK_BASE_URL_<PRODUCT>` | | تغییر نشانی پایهٔ یک API، مثلاً `PARSPACK_BASE_URL_CDN` (برای آزمون با سرور ساختگی). فقط نشانی `http(s)`؛ نگهبان ایمنی درخواست‌ها را به همین نشانی‌ها محدود می‌کند |
| `NO_COLOR` | `--no-color` | هر مقداری رنگ را خاموش می‌کند و بر `FORCE_COLOR` مقدم است |
| `FORCE_COLOR` | | رنگ را حتی وقتی stdout ترمینال نیست روشن می‌کند (مثلاً `FORCE_COLOR=1` در لاگ‌های CI)؛ `0` یا `false` آن را خاموش می‌کند. همان قواعد parspack-cli |

`PARSPACK_SHOW_SECRETS` نادیده گرفته می‌شود: رازهای پاسخ‌های API (کلید خصوصی، گذرواژه) همیشه پیش از رسیدن به موجودی یا گزارش پنهان می‌شوند.

ترتیب توکن: `PARSPACK_<PRODUCT>_TOKEN`، بعد `PARSPACK_API_TOKEN`، بعد پروفایلی که با `--profile`، `PARSPACK_PROFILE`، پروفایل فعال یا `default` انتخاب شده و از `config.json` در پوشهٔ پیکربندی parspack-cli خوانده می‌شود. گزینهٔ `--token` عمداً وجود ندارد.

</div>
