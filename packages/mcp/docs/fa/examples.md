<div dir="rtl">

# نمونه گفت‌وگوها

[English](../en/examples.md) · [صفحه اصلی مستندات](../../README.fa.md)

این‌ها پرامپت‌هایی هستند که بعد از وصل‌شدن `parspack-mcp` می‌توانید در دستیارتان وارد کنید. نام ابزارهای داخل پرانتز نشان می‌دهد دستیار معمولاً چه چیزی را صدا می‌زند؛ در حالت compact، ابزارهای تولیدشده از طریق `parspack_call_operation` اجرا می‌شوند.

## یک دید کلی بگیرید

- «یه خلاصه از حساب پارس‌پکم بهم بده.» (`parspack_account_overview`)
- «الان به کدوم محصولات و بخش‌های API پارس‌پک دسترسی داری؟» (`parspack_list_products_and_tags`)
- «کدوم دامنه‌هام تا 60 روز آینده منقضی می‌شن؟» (`parspack_account_overview`، `domain_list_domains`)

## سرور ابری

- «سروری که IPش 185.x.x.x هست رو پیدا کن و بگو اندازه و ریجنش چیه.» (`parspack_find_vm`)
- «همهٔ سرورهای مجازی رو، با همهٔ صفحه‌ها، همراه وضعیت و IP عمومی لیست کن.» (`parspack_list_all` + `server_list_all_vms`)
- «سرور `api-1` رو ریبوت کن و هر وقت بالا اومد خبرم کن.» (`parspack_find_vm`، `server_initiate_a_vm_action` با `type: "reboot"`، `parspack_wait_for_action`)
- «از `db-1` یه اسنپ‌شات به اسم `before-upgrade` بگیر و صبر کن تا تموم بشه.»
- «یه سرور کوچیک اوبونتو توی ارزون‌ترین ریجن بساز.» هزینه‌دار است: `PARSPACK_ALLOW_BILLING=true` لازم دارد. پرامپت `create_vm` را امتحان کنید.

## CDN و DNS

- «`app.example.com` رو با یه رکورد A و با پراکسی فعال به 203.0.113.10 وصل کن.» (`parspack_upsert_dns_record`)
- «این دو تا رکورد TXT رو به example.com اضافه کن، بدون این‌که به بقیه دست بزنی: …» (`parspack_upsert_dns_record` با `mode: "append"`)
- «همهٔ رکوردهای DNS دامنهٔ example.com رو به‌صورت جدول نشونم بده.» (`parspack_find_zone`، `cdn_index_dns_record`)
- «امنیت CDN دامنهٔ example.com رو بررسی کن.» (پرامپت `audit_cdn_security`؛ فقط‌خواندنی)
- «کش CDN دامنهٔ example.com رو پاک کن.» (`cdn_destroy_cache`؛ مخرب است و `PARSPACK_ALLOW_DESTRUCTIVE=true` لازم دارد)
- «چه rate limitها و قوانین فایروالی روی example.com تنظیم شده؟»

## SSL

- «سفارش‌های SSLم رو لیست کن و بگو کدوم گواهی‌ها به‌زودی منقضی می‌شن.»
- «چه محصولات SSLی دارید و قیمتشون چنده؟» (فقط‌خواندنی)

## دامنه‌ها

- «دامنهٔ `my-new-brand.ir` آزاده؟ قیمتش چنده؟»
- «نیم‌سرورهای example.com رو نشونم بده.»
- «example.com رو برای یک سال تمدید کن.» هزینه‌دار.

## هاست

- «بکاپ‌های همهٔ سرویس‌های هاستم رو چک کن.» (پرامپت `check_hosting_backups`)
- «دیتابیس‌های هاست example.com رو لیست کن.»
- «پلن هاستم چقدر از فضای دیسک رو مصرف کرده؟»

## PaaS

- «اپلیکیشن‌های PaaSم رو با وضعیتشون لیست کن.»
- «آخرین لاگ‌های دیپلوی اپ `shop` رو نشونم بده.»
- «اپ `shop` رو ری‌استارت کن.» (تأیید می‌گیرد؛ اثر جانبی دارد، اما مخرب نیست)

## بررسی امن

برای این‌که دقیقاً ببینید چه چیزی ارسال می‌شود، از dry run استفاده کنید:

</div>

<div dir="ltr">

```bash
PARSPACK_DRY_RUN=writes  # real reads, simulated writes
```

</div>

<div dir="rtl">

بعد مثلاً بپرسید: «روی `api-1` یه فایروال بساز که فقط پورت‌های 22 و 443 رو باز بذاره.» دستیار درخواستی را که می‌خواست بفرستد (متد، URL، بدنه) با توکن پنهان‌شده دریافت می‌کند و هیچ چیزی تغییر نمی‌کند.

</div>
