<div dir="rtl">

# دامنه

[English](../../en/products/domains.md) · [صفحه اصلی مستندات](../../../README.fa.md) · [همهٔ ابزارهای دامنه](../../tools-reference.fa.md#دامنه)

پارس‌پک ثبت‌کنندهٔ دامنه برای پسوندهای بین‌المللی و دامنه‌های `.ir` است. API دامنه بررسی آزاد بودن، قیمت‌ها، ثبت، تمدید و انتقال را پوشش می‌دهد، به‌علاوهٔ تنظیمات دامنه‌هایی که از قبل دارید: نیم‌سرورها، قفل، WHOIS و مخاطبین. parspack-mcp یک پروژهٔ غیررسمی است و این API را به شکل ابزارهایی با پیشوند `domain_` روی آدرس پایهٔ `https://my.parspack.com` در اختیار می‌گذارد.

در مجموع ۳۴ ابزار وجود دارد: ۱۴ فقط‌خواندنی، ۲ مخرب و ۸ هزینه‌دار. با تنظیمات پیش‌فرض ۲۴ ابزار فعال است (۳۴ منهای ۲ مخرب منهای ۸ هزینه‌دار).

## چه کارهایی می‌توانید انجام دهید

### دامنه (Domain) – ۲۱ ابزار

هر کاری که با دامنه‌ای در حساب‌تان دارید. بیشتر ابزارها `domainId` می‌گیرند.

- **فهرست و جزئیات:** `domain_list_domains` (صفحه‌بندی‌شده) هر دامنه را با شناسهٔ hash، وضعیت و تاریخ انقضا برمی‌گرداند؛ `domain_get_domain_details_by_hash` یک دامنه را برمی‌گرداند؛ `domain_get_domain_features` ویژگی‌های پسوند و رجیستری را نشان می‌دهد، از جمله قیمت تمدید و بازخرید (redemption) در صورت وجود.
- **نیم‌سرورها:** `domain_get_name_servers` و `domain_update_name_servers` (`ns1` و `ns2` الزامی‌اند، تا `ns4`).
- **نیم‌سرورهای خصوصی (child)** مثل `ns1.example.com`: `domain_list_private_name_servers`، `domain_add_private_name_server`، `domain_update_private_name_server` و `domain_delete_private_name_server` (مخرب).
- **قفل:** `domain_update_domain_lock` قفل انتقال دامنه را روشن یا خاموش می‌کند.
- **WHOIS:** `domain_get_whois_protection` / `domain_update_whois_protection` (حریم خصوصی)، و `domain_get_domain_whois_information` / `domain_update_whois_information` (اطلاعات صاحب دامنه).
- **انتقال به بیرون:** `domain_send_domain_epp_code` کد EPP (کد انتقال) را برمی‌گرداند تا به ثبت‌کنندهٔ جدید بدهید.
- **تمدید:** `domain_get_domain_renew_periods` و `domain_get_ir_domain_renew_periods` دوره‌ها و قیمت‌ها را نشان می‌دهند (رایگان). `domain_renew_domain_invoice` (هزینه‌دار) صورت‌حساب تمدید می‌سازد و `domain_get_domain_invoice` صورت‌حساب یک دامنه را نشان می‌دهد.
- **تلاش دوباره:** `domain_retry_register_domain` و `domain_retry_transfer_domain` (هر دو هزینه‌دار) ثبت یا انتقالِ ناموفق را دوباره اجرا می‌کنند.

### بررسی آزاد بودن (Availability) – ۳ ابزار

همه رایگان. `domain_domain_availability_check` می‌گوید یک دامنه قابل ثبت است یا نه، همراه با قیمت و پیشنهاد. `domain_domain_availability_bulk_check` فهرستی از نام‌ها را با یک پسوند مشخص بررسی می‌کند. `domain_domain_transfer_availability_check` می‌گوید یک دامنه را می‌شود به پارس‌پک منتقل کرد یا نه، همراه با قیمت انتقال.

### قیمت‌ها (Pricing) – ۱ ابزار

`domain_show_tld_pricing` قیمت پسوندها را همراه با تخفیف‌ها، پشتیبانی از EPP و قوانین برمی‌گرداند. فراخوانی‌اش رایگان است.

### سفارش‌ها (Orders) – ۵ ابزار

همه هزینه‌دار: `domain_register_domain`، `domain_bulk_register_domain`، `domain_renew_domain`، `domain_transfer_domain` و `domain_ir_transfer_domain` (انتقال دامنهٔ `.ir`).

### مخاطبین (Contacts) – ۴ ابزار

مخاطبین صاحب دامنه برای دامنه‌های غیر `.ir`: `domain_get_contacts`، `domain_create_contact`، `domain_update_contact` و `domain_delete_contact` (مخرب).

## ابزارهای سطح‌بالای کاربردی

- `parspack_list_all`: وقتی دامنه‌های زیادی دارید، همهٔ صفحه‌های `domain_list_domains` را می‌گیرد.
- `parspack_account_overview`: دامنه‌های شما را با تاریخ انقضا کنار بقیهٔ محصولات فهرست می‌کند؛ راهی سریع برای دیدن اینکه چه چیزی به‌زودی منقضی می‌شود.
- `parspack_find_zone`: بعد از اینکه دامنه را به CDN پارس‌پک وصل کردید، وجود زون را تأیید می‌کند و `zone_uuid` آن را برمی‌گرداند.

## نکات ایمنی

- هشت ابزار هزینه دارند و به `PARSPACK_ALLOW_BILLING=true` نیاز دارند: ثبت، ثبت گروهی، تمدید، انتقال، انتقال `.ir`، صورت‌حساب تمدید و دو ابزار تلاش دوباره. بررسی آزاد بودن، قیمت پسوندها و دوره‌های تمدید رایگان و فعال می‌مانند.
- فقط دو ابزار مخرب‌اند: حذف نیم‌سرور خصوصی و حذف مخاطب.
- `domain_send_domain_epp_code` فقط‌خواندنی است، ولی هر کس کد EPP را داشته باشد می‌تواند دامنه را منتقل کند. خروجی‌اش را محرمانه نگه دارید و در جاهای عمومی و مشترک وارد نکنید. این ابزار یک آرگومان اختیاری `otp` هم می‌پذیرد.
- چند تغییر به‌طور پیش‌فرض فعال‌اند و می‌توانند اثر بزرگی داشته باشند: `domain_update_name_servers` کل DNS دامنه را جابه‌جا می‌کند (مقدار اشتباه وب‌سایت و ایمیل را از کار می‌اندازد) و `domain_update_domain_lock` با خاموش کردن قفل، انتقال دامنه را ممکن می‌کند.
- توکن‌های دامنه و هاست برای هر مسیر (route) مجوز جداگانه و یک فهرست مجاز IP اختیاری دارند. ابزاری که مجوز لازم را نداشته باشد با خطای HTTP 403 شکست می‌خورد؛ مجوز را در پنل پارس‌پک به توکن اضافه کنید. فقط همان چیزی را که لازم دارید بدهید؛ مثلاً برای گزارش‌گیری فقط مسیرهای خواندنی.

## نمونه درخواست‌ها

- «کدوم دامنه‌هام تا ۶۰ روز آینده منقضی می‌شن؟»
  ← از `domain_list_domains` (یا `parspack_account_overview`) استفاده می‌کند
- «example-shop.com آزاده؟ قیمتش چنده؟ ‎.net و ‎.ir رو هم چک کن.»
  ← از `domain_domain_availability_check` و `domain_show_tld_pricing` استفاده می‌کند
- «نیم‌سرورهای example.com رو روی CDN پارس‌پک تنظیم کن.»
  ← از `parspack_find_zone`، `cdn_get_ns_records`، `domain_list_domains` و `domain_update_name_servers` استفاده می‌کند
- «حریم خصوصی WHOIS و قفل انتقال رو برای example.com روشن کن.»
  ← از `domain_list_domains`، `domain_update_whois_protection` و `domain_update_domain_lock` استفاده می‌کند
- «example.org رو دو سال تمدید کن.»
  ← از `domain_get_domain_renew_periods` و `domain_renew_domain` (هزینه‌دار) استفاده می‌کند

## نکته‌ها

- `domainId` یک شناسهٔ hash مثل `SJHGT334hb432` است که از `domain_list_domains` می‌آید، نه اسم دامنه. استثنا `domain_renew_domain` است: اسم دامنه را در آرگومان `domain` به‌همراه `reg_period` می‌گیرد.
- `domain_list_domains` با `page` و `perpage` (یک کلمه) صفحه‌بندی می‌شود.
- ابزارهای سفارش یک شیء `data` می‌گیرند؛ از دستیار بخواهید اول آزاد بودن و قیمت را بررسی کند تا درخواست با پسوندها و دوره‌های معتبر ارسال شود.
- دامنه‌های `.ir` از قوانین ایرنیک (IRNIC) پیروی می‌کنند: دوره‌های تمدید از `domain_get_ir_domain_renew_periods` می‌آید (با اسم دامنه و در صورت تمایل شناسهٔ ایرنیک شما) و انتقال با `domain_ir_transfer_domain` انجام می‌شود.
- اگر همهٔ فراخوانی‌های دامنه خطای 401 یا 403 برمی‌گردانند، قبل از مجوزها، فهرست مجاز IP توکن را بررسی کنید. دیده شده که توکنی با IPهای مجاز، از IPی بیرون از فهرست خطای **401** (نه 403) برمی‌گرداند: اگر برای توکن IP مجاز تعیین کرده‌اید، IPی را که این سرور از آن درخواست می‌فرستد اضافه کنید.

</div>
