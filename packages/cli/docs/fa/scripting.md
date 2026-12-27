<div dir="rtl">

# اسکریپت‌نویسی و CI

[English](../en/scripting.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

## خروجی برای اسکریپت‌ها

- وقتی stdout ترمینال نباشد، خروجی پیش‌فرض **JSON** است؛ با این حال `-o json` را صریح بنویسید تا اسکریپت وقتی دستی اجرایش می‌کنید هم همان رفتار را داشته باشد.
- داده به **stdout** می‌رود؛ پرسش‌ها، پیشرفت، راهنمایی‌ها و هشدارها به **stderr**. پس `parspack … -o json > file.json` فقط داده را ذخیره می‌کند.
- `-o yaml` برای خواندن انسان، `-o raw` برای رشته‌های ساده (فهرست رشته‌ها هر کدام در یک خط؛ فهرست شیءها هر شیء یک خط JSON، یعنی NDJSON).
- `--query` نتیجه را پیش از چاپ با نحوی شبیه JMESPath فیلتر می‌کند: `a.b`، `[0]`، `[-1]`، `[*]`، `[]` (تخت‌کردن)، `[?status=='active']`، `` [?vcpus>=`2`] ``، `{name: name, ip: ip}`، pipe با `|` و توابع `length`، `keys`، `values`، `sort`، `join`، `first`، `last`، `to_string`.
- فرمان‌های فهرست یک آرایه چاپ می‌کنند، پس query می‌تواند با projection شروع شود: `[*].name` یا `[].name`. اگر query با نام یک فیلد یا `{…}` شروع شود، روی تک‌تک آیتم‌ها اعمال می‌شود؛ پس `--query name` همان `[*].name` است و `--query '{name: name, status: status}'` برای هر آیتم یک شیء می‌سازد. اندیس، فیلتر و تابع روی خود آرایه اعمال می‌شوند: `[0].name`، `[?status=='off'].name`، `length(@)`.
- `-o yaml` رشته‌هایی را که parserهای YAML 1.1 (PyYAML، `yaml.v2` در Go، Ansible) ممکن است بولی، null یا عدد بخوانند، مثل `"off"`، `"yes"`، `"n"`، `"~"` و `"123"`، داخل گیومه می‌گذارد.
- `--all` در فرمان‌های فهرست و در `call` برای GETهای صفحه‌بندی‌شده همهٔ صفحه‌ها را می‌گیرد (تا `--max-pages`، پیش‌فرض ۱۰۰).
- `--no-color` یا `NO_COLOR=1` رنگ‌ها را خاموش می‌کند (وقتی خروجی ترمینال نیست خودشان خاموش‌اند). `FORCE_COLOR=1` رنگ‌ها را در pipe هم روشن نگه می‌دارد (مثلاً برای `less -R`)؛ `NO_COLOR` و `--no-color` همچنان مقدم‌اند. stdout و stderr جداگانه تصمیم می‌گیرند.

</div>

<div dir="ltr">

```bash
# Names of running VMs
parspack server vm list --all -o json --query "[?status=='active'].name" | jq -r '.[]'

# Every VM name, one per line
parspack server vm list --all -o raw --query name

# IP of one VM
ip=$(parspack server vm show web-1 -o raw --query 'networks.v4[0].ip_address')

# Every A record value of a zone
parspack cdn dns list example.com -o json --query "[?type=='A'].records[].content"
```

</div>

<div dir="rtl">

## کدهای خروج

| کد | معنی | واکنش معمول |
|---|---|---|
| 0 | موفق | |
| 1 | خطای API یا شبکه | بعداً دوباره تلاش کنید، stderr را بخوانید |
| 2 | خطای استفاده (گزینهٔ نادرست، نام ناشناخته یا مبهم) | اسکریپت را اصلاح کنید |
| 3 | مسدود به‌دلیل قاعدهٔ ایمنی یا نبود تأیید | آگاهانه `--yes --allow-…` اضافه کنید، یا مورد فهرست ممنوع را بردارید |
| 4 | احراز هویت (بدون توکن، 401، 403) | توکن و دسترسی‌هایش را بررسی کنید |

## حالت غیرتعاملی

وقتی stdin ترمینال نباشد یا `CI=true` باشد، CLI هیچ‌وقت منتظر ورودی نمی‌ماند: فرمانی که باید سؤال بپرسد، به‌جای آن با کد ۳ شکست می‌خورد. برای اجرای فرمان‌های مخرب یا هزینه‌دار در خودکارسازی، برای هر نوع جداگانه اجازه بدهید:

</div>

<div dir="ltr">

```bash
parspack server vm delete old-runner --yes --allow-destructive
parspack server vm create runner-7 --region tehran11 --size s-2vcpu-4gb --image ubuntu24-cloudinit-qcow2 --yes --allow-billing --wait
```

</div>

<div dir="rtl">

با `PARSPACK_DENY_OPERATIONS` ترکیبش کنید تا مطمئن شوید یک job هر گزینه‌ای هم که بدهد، نمی‌تواند کاری را که برایش نیست انجام دهد.

## رازها

توکن را در مخزن رازهای CI بگذارید و به‌صورت `PARSPACK_API_TOKEN` در اختیار job قرار دهید. در لاگ‌های CI از `--token` استفاده نکنید و روی runnerهای اشتراکی `parspack login` اجرا نکنید.

</div>

<div dir="ltr">

```bash
# Saving a token from a secret without a prompt (for a long-lived machine)
printf '%s' "$PARSPACK_TOKEN" | parspack login --with-token --profile ci
```

</div>

<div dir="rtl">

رمز صندوق‌های ایمیل و کاربران پایگاه داده با `--password-stdin` (یا پرسش پنهان) از stdin خوانده می‌شوند، هرگز از آرگومان‌ها.

## GitHub Actions

</div>

<div dir="ltr">

```yaml
jobs:
  dns:
    runs-on: ubuntu-latest
    env:
      PARSPACK_API_TOKEN: ${{ secrets.PARSPACK_API_TOKEN }}
      PARSPACK_DENY_OPERATIONS: "*_destroy_*,*_delete_*,cdn_order,domain_*"
      PARSPACK_PRODUCTS: cdn
    steps:
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm install -g parspack-cli
      - run: parspack cdn dns upsert example.com www A 203.0.113.10 --dry-run
      - run: parspack cdn dns upsert example.com www A 203.0.113.10 -o json
```

</div>

<div dir="rtl">

## GitLab CI با فایل اجرایی

</div>

<div dir="ltr">

```yaml
deploy-dns:
  image: debian:stable-slim
  variables:
    PARSPACK_PRODUCTS: cdn
  script:
    - apt-get update && apt-get install -y curl ca-certificates
    - curl -fsSLo /usr/local/bin/parspack https://github.com/nazarisina/parspack-mcp/releases/download/cli-v0.1.1/parspack-linux-x64
    - chmod +x /usr/local/bin/parspack
    - parspack cdn dns upsert example.com www A 203.0.113.10 -o json
```

</div>

<div dir="rtl">

## منتظر ماندن

`--wait` باعث می‌شود فرمان‌های اکشن (`server vm reboot|power-on|power-off|rebuild|resize|snapshot`، `server vm create`، `call server_initiate_a_vm_action`) تا تمام‌شدن یا شکست اکشن صبر کنند (`--wait-timeout`، پیش‌فرض ۶۰۰ ثانیه). اکشنی که شکست بخورد یا مهلتش تمام شود با کد ۱ خارج می‌شود. `parspack server action wait <id> --vm <vm>` برای اکشنی که جای دیگری شروع شده صبر می‌کند.

## Idempotency

`cdn dns upsert` فقط چیزی را که فرق دارد تغییر می‌دهد و نتیجه را با `created`، `replaced`، `appended`، `updated` یا `unchanged` گزارش می‌کند؛ پس اجرای آن در هر deploy امن است. بیشتر فرمان‌های ساخت دیگر idempotent نیستند؛ اول با یک فرمان فهرست و `--query` بررسی کنید.

</div>
