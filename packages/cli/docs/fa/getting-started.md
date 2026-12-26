<div dir="rtl">

# شروع به کار

[English](../en/getting-started.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

> این پروژه غیررسمی است و هیچ وابستگی‌ای به پارس‌پک ندارد و از طرف پارس‌پک تأیید نشده است.

## ۱. نصب

با Node.js نسخهٔ ۱۸ یا جدیدتر:

</div>

<div dir="ltr">

```bash
npm install -g parspack-cli
parspack --version
```

</div>

<div dir="rtl">

بدون Node.js، فایل اجرایی سیستم‌عامل خود را از صفحهٔ [releases](https://github.com/nazarisina/parspack-mcp/releases) (تگ‌های `cli-v*`) دانلود کنید، آن را با `SHA256SUMS` بررسی کنید، اجازهٔ اجرا بدهید و در `PATH` قرار دهید:

</div>

<div dir="ltr">

```bash
sha256sum -c SHA256SUMS --ignore-missing
chmod +x parspack-linux-x64 && sudo mv parspack-linux-x64 /usr/local/bin/parspack
```

</div>

<div dir="rtl">

در ویندوز، نام `parspack-windows-x64.exe` را به `parspack.exe` تغییر دهید و در پوشه‌ای که در `PATH` است بگذارید.

## ۲. ساخت توکن API

در پنل پارس‌پک، به پروفایل خود بروید، یک توکن API بسازید و به محصولاتی که می‌خواهید مدیریت کنید دسترسی بدهید. یک توکن می‌تواند چند محصول را پوشش دهد. برای PaaS می‌توانید از کلید API بخش *Developer settings* هم استفاده کنید ([پیکربندی](configuration.md)).

## ۳. ورود

</div>

<div dir="ltr">

```bash
parspack login
```

</div>

<div dir="rtl">

توکن با یک پرسش پنهان خوانده می‌شود، با یک فراخوانی فقط‌خواندنی کم‌هزینه برای هر محصول بررسی می‌شود و با دسترسی فقط-برای-مالک در فایل پیکربندی ذخیره می‌شود. خروجی می‌گوید توکن به کدام محصولات دسترسی دارد. با `--profile work` می‌توانید چند حساب را کنار هم نگه دارید ([پروفایل‌ها](configuration.md)).

در CI به‌جای فایل پیکربندی، `PARSPACK_API_TOKEN` را تنظیم کنید ([اسکریپت‌نویسی و CI](scripting.md)).

## ۴. نگاهی به حساب

</div>

<div dir="ltr">

```bash
parspack whoami         # profile, masked token, reachable products
parspack overview       # VMs, CDN zones, SSL orders, domains, hosting services, PaaS apps
parspack server vm list
parspack cdn zone list
```

</div>

<div dir="rtl">

خروجی روی ترمینال جدول است و وقتی به برنامهٔ دیگری pipe شود JSON. قالب را با `-o table|json|yaml|raw` انتخاب کنید و با `--query` فیلتر کنید:

</div>

<div dir="ltr">

```bash
parspack server vm list -o json --query '[*].{name: name, ip: networks.v4[0].ip_address}'
```

</div>

<div dir="rtl">

## ۵. تغییر امن

اول پیش‌نمایش، بعد اجرا:

</div>

<div dir="ltr">

```bash
parspack cdn dns upsert example.com www A 203.0.113.10 --dry-run
parspack cdn dns upsert example.com www A 203.0.113.10
```

</div>

<div dir="rtl">

فرمان‌های مخرب از شما می‌خواهند نام منبع را تایپ کنید؛ فرمان‌های هزینه‌دار قیمت را نشان می‌دهند و تأیید می‌گیرند. [ایمنی](safety.md) را ببینید.

## ۶. دسترسی به هر عملیاتی

فرمان‌های آماده کارهای رایج را پوشش می‌دهند. برای بقیه:

</div>

<div dir="ltr">

```bash
parspack search php version                    # find the operation id
parspack describe hosting_set_php_version      # its parameters and an example
parspack call hosting_set_php_version -p host_id=abc1234567 -p version=8.3 --dry-run
```

</div>

<div dir="rtl">

## ۷. تکمیل خودکار در شل

</div>

<div dir="ltr">

```bash
source <(parspack completion bash)                                # bash (add to ~/.bashrc)
source <(parspack completion zsh)                                 # zsh (add to ~/.zshrc)
parspack completion fish > ~/.config/fish/completions/parspack.fish
parspack completion powershell | Out-String | Invoke-Expression   # PowerShell (add to $PROFILE)
```

</div>

<div dir="rtl">

قدم بعدی: [مرجع فرمان‌ها](commands.md) و [دستورالعمل‌ها](recipes.md).

</div>
