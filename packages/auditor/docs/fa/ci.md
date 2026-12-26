<div dir="rtl">

# CI و بررسی زمان‌بندی‌شده

[English](../en/ci.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

`parspack-audit` برای اجرای بدون نظارت ساخته شده است: خروجی قطعی (deterministic) است، گزارش‌ها پیش از پایان پردازه نوشته می‌شوند، پیام پیشرفت فقط روی ترمینال و در stderr می‌آید و کد خروج به pipeline می‌گوید چه اتفاقی افتاده است.

## کدهای خروج

به همین ترتیب بررسی می‌شوند و اولین موردی که صدق کند برنده است.

| کد | معنی |
|---|---|
| `2` | خطای استفاده یا پیکربندی: گزینه یا مقدار نادرست، فایل پیکربندی نامعتبر، انتخابگر قاعدهٔ ناشناخته، `--inventory-in` خواندنی نیست |
| `3` | مسدود به‌دلیل قاعدهٔ ایمنی: بررسی فهرست مجاز شکست خورده یا نگهبان fetch درخواستی را رد کرده است. نباید هرگز رخ دهد و نشانهٔ باگ یا build دست‌کاری‌شده است؛ لطفاً گزارشش کنید |
| `4` | احراز هویت: هیچ‌کدام از محصولات انتخاب‌شده اعتبارنامه ندارند، یا همه با 401 جواب داده‌اند |
| `1` | خطای اجرا: هیچ محصولی به دلیل دیگری بررسی نشد، فایل گزارش نوشته نشد، یا خطای پیش‌بینی‌نشده |
| `10` | یافتهٔ بازی هم‌سطح یا بالاتر از `--fail-on` هست |
| `11` | امتیاز کلی کمتر از `--min-score` (یا null) است |
| `12` | `--strict` تنظیم شده و دست‌کم یکی از محصولات انتخاب‌شده کامل بررسی نشده است |
| `0` | در غیر این صورت |

گزارش‌هایی که با `-o` و `--report` خواسته‌اید همیشه پیش از خروج با ۱۰، ۱۱ یا ۱۲ نوشته می‌شوند، پس مرحله‌های بعدی می‌توانند آن‌ها را بارگذاری کنند. محصولی که با 403 جواب بدهد (`no access`) به‌تنهایی اجرا را رد نمی‌کند؛ اگر می‌خواهید رد کند، `--strict` را اضافه کنید.

دروازه‌ها را می‌توانید در فایل پیکربندی (`failOn`، `minScore`، `strict`) یا در محیط (`PARSPACK_AUDIT_FAIL_ON`، `PARSPACK_AUDIT_MIN_SCORE`) هم تعیین کنید. [پیکربندی](configuration.md) را ببینید.

## رازها

توکن را به‌صورت secret در CI نگه دارید و به شکل `PARSPACK_API_TOKEN` بدهید. هرگز آن را در خط فرمان (گزینهٔ `--token` وجود ندارد) یا در فایل پیکربندی نگذارید. از توکن فقط‌خواندنی استفاده کنید؛ اگر فهرست IP مجاز دارد، نشانی runner باید در آن باشد ([شروع به کار](getting-started.md)).

## GitHub Actions

ممیزی هفتگی که با یافتهٔ high رد می‌شود، SARIF را به code scanning می‌فرستد، گزارش Markdown را در خلاصهٔ job می‌نویسد و گزارش HTML را به‌صورت artifact نگه می‌دارد:

</div>

<div dir="ltr">

```yaml
name: parspack-audit
on:
  schedule:
    - cron: "0 5 * * 1"         # Mondays 05:00 UTC
  workflow_dispatch:

permissions:
  contents: read
  security-events: write        # for upload-sarif

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4                # brings .parspack-audit.yml (config and SARIF anchor)
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Audit
        env:
          PARSPACK_API_TOKEN: ${{ secrets.PARSPACK_API_TOKEN }}
        run: >
          npx --yes parspack-auditor
          --report sarif=audit.sarif
          --report markdown=audit.md
          --report html=audit.html
          --report json=audit.json
          --fail-on high
      - name: Job summary
        if: always()
        run: cat audit.md >> "$GITHUB_STEP_SUMMARY"
      - uses: github/codeql-action/upload-sarif@v3
        if: always()
        with:
          sarif_file: audit.sarif
          category: parspack-audit
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: parspack-audit
          path: |
            audit.html
            audit.json
```

</div>

<div dir="rtl">

`if: always()` باعث می‌شود مرحله‌های بارگذاری حتی وقتی مرحلهٔ ممیزی با کد ۱۰ شکست می‌خورد اجرا شوند. برای خلاصهٔ فارسی، `--report markdown=audit.md` را با `--lang fa` اجرا کنید. فایل `.parspack-audit.yml` (دست‌کم با `version: 1`) را commit کنید، چون نتایج SARIF به آن وصل می‌شوند؛ [قالب‌های خروجی](outputs.md) را ببینید. برای اجرای تکرارپذیر نسخه را ثابت کنید (`npx --yes parspack-auditor@0.1.0`).

## GitLab CI

</div>

<div dir="ltr">

```yaml
parspack-audit:
  image: node:22-alpine
  rules:
    - if: $CI_PIPELINE_SOURCE == "schedule"
    - if: $CI_PIPELINE_SOURCE == "web"
  script:
    - npx --yes parspack-auditor --report junit=audit.xml --report html=audit.html --report json=audit.json --fail-on high
  artifacts:
    when: always
    paths:
      - audit.html
      - audit.json
    reports:
      junit: audit.xml
```

</div>

<div dir="rtl">

`PARSPACK_API_TOKEN` را به‌صورت متغیر CI/CD از نوع masked و protected تعریف کنید و یک pipeline schedule بسازید. گزارش JUnit برای هر قاعده یک آزمون نشان می‌دهد و قاعده‌های ردشده منابع درگیر را فهرست می‌کنند.

## cron روی سرور

</div>

<div dir="ltr">

```sh
#!/bin/sh
# /opt/parspack-audit/run.sh
set -eu
cd /opt/parspack-audit
. ./token.env                  # contains: export PARSPACK_API_TOKEN=<your-token>   (chmod 600)
day=$(date -u +%F)
parspack-audit --quiet --min-score 70 \
  --report html=reports/audit-$day.html \
  --report json=reports/audit-$day.json
```

```cron
# crontab -e: every Monday at 06:00
0 6 * * 1  /opt/parspack-audit/run.sh >> /opt/parspack-audit/audit.log 2>&1
```

</div>

<div dir="rtl">

به این ترتیب فایل لاگ خط نمره، شمارش‌ها و دلیل خروج هر اجرا را نگه می‌دارد. برای دنبال کردن روند، `summary.score` را در فایل‌های JSON مقایسه کنید.

## Docker

هنوز ایمیج Docker نداریم؛ برای نسخهٔ ۰٫۲ برنامه‌ریزی شده است. تا آن موقع، مثل نمونهٔ GitLab، روی هر ایمیجی که Node.js 18.3 یا جدیدتر دارد از `npx` استفاده کنید.

## نکته‌ها

- حساب‌های بزرگ: پیش‌فرض ۵ درخواست در ثانیه و حداکثر ۵۰۰۰ درخواست است. `--rps` را فقط پس از یک اجرای کوچک که نشان دهد API آن را می‌پذیرد بالا ببرید؛ با دریافت 429، ممیز نرخ را تا پایان اجرا نصف می‌کند.
- `--strict` هر کمبود پوشش (بدون دسترسی، محصول خطادار، رسیدن به سقف درخواست‌ها) را به کد خروج ۱۲ تبدیل می‌کند. بدون آن، این موارد در گزارش به‌صورت `partial` دیده می‌شوند.
- یک بار جمع‌آوری، چند بار ارزیابی: `--inventory-out inv.json` موجودیِ پاک‌سازی‌شده را ذخیره می‌کند و `--inventory-in inv.json` آن را بدون فراخوانی API با قاعده‌ها یا آستانه‌های دیگر دوباره ارزیابی می‌کند.

</div>
