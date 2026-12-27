<div dir="rtl">

# قالب‌های خروجی

[English](../en/outputs.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

شش قالب داریم که همه از یک شیء گزارش ساخته می‌شوند، پس هیچ‌وقت با هم تناقض ندارند:

| قالب | برای | زبان |
|---|---|---|
| `terminal` | خواندن در ترمینال (پیش‌فرض روی TTY) | انگلیسی |
| `json` | اسکریپت‌ها و ابزارهای دیگر (پیش‌فرض در pipe) | انگلیسی (بومی‌سازی با `ruleId`) |
| `markdown` | `$GITHUB_STEP_SUMMARY`، کامنت pull request و issue، ویکی | `--lang en` یا `fa` |
| `html` | گزارشی برای فرستادن یا بایگانی | هر دو، با دکمهٔ تغییر زبان؛ `--lang` زبان اولیه را تعیین می‌کند |
| `sarif` | GitHub code scanning و نمایشگرهای دیگر SARIF | انگلیسی |
| `junit` | نمای گزارش آزمون در CI (GitLab، Jenkins، Azure DevOps) | انگلیسی |

</div>

<div dir="ltr">

```bash
parspack-audit -f html -o audit.html --lang fa              # one report to a file
parspack-audit --report json=audit.json --report sarif=audit.sarif --report junit=audit.xml
parspack-audit -f json | jq '.summary'                      # stdout
```

</div>

<div dir="rtl">

`-f` و `-o` گزارش اصلی را تعیین می‌کنند و `--report format=path` گزارش‌های بیشتری می‌نویسد (قابل تکرار). با `-o` یا وقتی فقط `--report` داده شده، stdout خلاصهٔ کوتاه ترمینال را نشان می‌دهد. ترتیب در همه‌جا: شدت (اول بحرانی)، بعد محصول، شناسهٔ قاعده و منبع. `--min-severity` و `--max-findings` فقط چیزی را که نمایش داده می‌شود تغییر می‌دهند، نه امتیاز یا دروازه‌ها را.

## ترمینال

سرآیند، خط نمره، جدول امتیاز محصولات و دسته‌ها، شمارش بر اساس شدت، یافته‌ها به تفکیک شدت (شناسهٔ قاعده، منبع، عنوان، خط شاهد، خط `fix:`) و پانویسی با پوشش، نادیده‌گیری‌ها، اعلان‌ها و دلیل خروج. `--verbose` دلیل اهمیت و شاهد کامل را اضافه می‌کند و `--quiet` فقط نمره، شمارش‌ها و خط خروج را نگه می‌دارد. رنگ‌ها با `--no-color`، `NO_COLOR`، `TERM=dumb` یا وقتی stdout ترمینال نیست خاموش می‌شوند. پیام‌های پیشرفت به stderr می‌روند، آن هم فقط وقتی stderr ترمینال باشد. [شروع به کار](getting-started.md) را ببینید.

## JSON

گزارش کامل، با تورفتگی دو فاصله، خط خالی در انتها و بدون کد رنگ. کلیدهای سطح بالا:

| کلید | محتوا |
|---|---|
| `$schema`، `schemaVersion` | نشانی شِما و نسخهٔ آن (`"1.0"`) |
| `tool` | نام، نسخه، تعداد قاعده‌ها و عملیات کاتالوگ |
| `run` | شناسه، زمان شروع و پایان (UTC)، مدت، برچسب، منبع (`api`، `inventory` یا `demo`)، محصولات، `complete`، شمار درخواست‌ها، گزینه‌ها و آستانه‌های مؤثر |
| `summary` | نمره، امتیاز، امتیاز بدون نادیده‌گیری، `partial`، یافته‌های باز به تفکیک شدت، تعداد نادیده‌گرفته‌ها، منابع، شمار بررسی‌ها |
| `scores` | `overall`، `byCategory`، `byProduct` |
| `coverage` | برای هر محصول: وضعیت (`audited`، `partial`، `no_access`، `auth_failed`، `skipped`، `error`)، منابع و کمبودها |
| `inventory` | شمار منابع به تفکیک نوع؛ خود منابع فقط با `--include-inventory` |
| `rules` | همهٔ قاعده‌های انتخاب‌شده با شمار بررسی‌ها |
| `findings` | یافته‌های باز |
| `suppressed` | یافته‌های نادیده‌گرفته‌شده همراه با نادیده‌گیری‌شان |
| `notEvaluated` | بررسی‌هایی که اجرا نشدند، با دلیل: دلیلی مانند `forbidden` یا `server_error`، `product_unavailable`، `rule_error`، یا `insufficient_data` (API پاسخ داد ولی داده برای تصمیم کافی نبود؛ `detail` توضیح می‌دهد؛ هرگز یافته نیست) |
| `notices` | `expired_suppression`، `unused_suppression`، `unknown_status`، `rule_error`، `rate_limited`، `budget_reached`، `plan_limited` |

هر یافته یک `fingerprint` (اثر انگشت ۲۰ نویسه‌ای hex) دارد که برای یک قاعده و یک منبع در اجراهای مختلف ثابت می‌ماند و به زبان یا تغییر شدت بستگی ندارد. فیلدهای دیگر: `ruleId`، `severity`، `category`، `product`، `title`، `message`، `resource`، `evidence`، `remediation` (متن و، وقتی یک عملیات API مشکل را حل کند، نام عملیات، آرگومان‌ها، مخرب یا هزینه‌دار بودن و فرمان اجرا: فرمان آمادهٔ `parspack-cli` که ناحیه را با نام دامنه مشخص می‌کند، اگر وجود داشته باشد، وگرنه `parspack call`) و `references`.

### شِما و نسخه‌بندی

JSON Schema (draft 2020-12) همراه بسته در [`schema/report-v1.schema.json`](../../schema/report-v1.schema.json) منتشر می‌شود و هر گزارش در `$schema` به آن اشاره می‌کند. نسخه‌بندی:

- اضافه شدن فیلد اختیاری نسخهٔ فرعی را بالا می‌برد (`1.1`)؛ خواننده‌های `1.0` همچنان کار می‌کنند.
- هر تغییر دیگری نسخهٔ اصلی و نام فایل شِما را عوض می‌کند (`report-v2.schema.json`) و در changelog زیر «Changed» می‌آید.

پیش از خواندن گزارشی که خودتان نساخته‌اید `schemaVersion` را بررسی کنید:

</div>

<div dir="ltr">

```bash
jq -e '.schemaVersion | startswith("1.")' audit.json
```

</div>

<div dir="rtl">

## Markdown

به سبک GitHub: عنوان و نمره، جدول‌های امتیاز، شمارش‌ها، یک جدول برای هر شدت (`Rule | Resource | Finding | Fix`)، پوشش، نادیده‌گیری‌ها و پانویسی با نسخه و سلب مسئولیت. `--verbose` برای هر یافته یک بلوک تاشوی `<details>` با دلیل اهمیت، شاهد و اثر انگشت اضافه می‌کند. با `--lang fa` کل سند در `<div dir="rtl">` قرار می‌گیرد، متن‌ها و عنوان قاعده‌ها فارسی‌اند و دامنه‌ها، شناسه‌ها و فرمان‌ها داخل code span می‌مانند.

</div>

<div dir="ltr">

```bash
parspack-audit -f markdown --lang fa -o audit.fa.md
```

</div>

<div dir="rtl">

## HTML

یک فایل مستقل: CSS و یک اسکریپت کوچک درون خود فایل، بدون فونت، CDN یا هیچ درخواست بیرونی (یک تگ Content-Security-Policy این را تضمین می‌کند)؛ پس می‌شود آن را با خیال راحت ایمیل یا بایگانی کرد. متن فارسی و انگلیسی کنار هم در فایل هستند و با یک دکمه عوض می‌شوند (انتخاب در مرورگر به خاطر سپرده می‌شود)؛ `--lang` زبان اولیه را تعیین می‌کند و فایل بدون JavaScript هم درست خوانده می‌شود. نسخهٔ فارسی راست‌به‌چپ است و تاریخ‌ها شمسی‌اند؛ دامنه‌ها، IPها و فرمان‌ها چپ‌به‌راست می‌مانند. کارت‌های امتیاز، فیلتر بر اساس شدت و محصول، کارت هر یافته با شاهد و فرمان اصلاحِ قابل کپی، پوشش، یافته‌های نادیده‌گرفته‌شده (بسته) و حالت مخصوص چاپ. همهٔ مقدارهایی که از API می‌آیند escape می‌شوند.

## SARIF

SARIF 2.1.0 برای GitHub code scanning (`github/codeql-action/upload-sarif`) و نمایشگرهای دیگر.

- هر قاعدهٔ انتخاب‌شده یک قاعدهٔ SARIF است با عنوان، دلیل اهمیت، راه اصلاح، پیوند به [مرجع قاعده‌ها](../en/rules.md) و `security-severity` (critical 9.5، high 8.0، medium 5.5، low 3.0، info 0.0). سطح‌ها: critical و high `error`، medium `warning`، low و info `note`.
- هر یافته یک result است و اثر انگشتش در `partialFingerprints` می‌آید، پس GitHub همان هشدار را در اجراهای مختلف دنبال می‌کند.
- GitHub فقط نتایجی را نشان می‌دهد که به یک فایل اشاره کنند، ولی یافته‌ها دربارهٔ منابع ابری‌اند. برای همین هر result به خط ۱ یک *فایل لنگر* وصل می‌شود: فایل پیکربندی اگر بارگذاری شده باشد، وگرنه `.parspack-audit.yml`، یا مسیری که با `--sarif-anchor` داده‌اید. **این فایل را در مخزن commit کنید** (یک فایل پیکربندی فقط با `version: 1` کافی است). منبع ابری در `logicalLocations` و در متن پیام آمده است.
- یافته‌های نادیده‌گرفته‌شده به‌صورت بسته‌شده (dismissed) می‌آیند (`suppressions` با دلیل شما به‌عنوان توجیه).

</div>

<div dir="ltr">

```yaml
- uses: github/codeql-action/upload-sarif@v3
  with:
    sarif_file: audit.sarif
    category: parspack-audit
```

</div>

<div dir="rtl">

job به `permissions: security-events: write` نیاز دارد. یک workflow کامل در [CI](ci.md) آمده است.

## JUnit XML

`<testsuites name="parspack-audit">` با یک `<testsuite>` برای هر محصول انتخاب‌شده و یک `<testcase>` برای هر قاعدهٔ انتخاب‌شده، با نامی مثل `CDN-003 Minimum TLS version is below 1.2` و `classname` به شکل `parspack.<product>.<category>`.

- قاعده‌ای که یافتهٔ باز هم‌سطح یا بالاتر از آستانه دارد یک `<failure>` می‌گیرد که هر منبع، پیام و راه اصلاح را فهرست می‌کند. آستانه `--fail-on` است اگر تعیین شده باشد، وگرنه `low`.
- یافته‌های باز پایین‌تر از آستانه قبول‌اند و در `<system-out>` فهرست می‌شوند.
- قاعده‌ای که چیزی برای گزارش ندارد چون همهٔ ردهایش نادیده گرفته شده‌اند، یا چون هیچ بررسی‌ای ارزیابی نشده، `<skipped>` با دلیل است.
- `errors` همیشه ۰ است: کمبود داده از API فقط با `--strict` و کد خروج ۱۲ build را رد می‌کند.

</div>
