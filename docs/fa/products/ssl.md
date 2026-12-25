<div dir="rtl">

# گواهی SSL

[English](../../en/products/ssl.md) · [صفحه اصلی مستندات](../../../README.fa.md) · [همهٔ ابزارهای گواهی SSL](../../tools-reference.fa.md#گواهی-ssl)

سرویس SSL پارس‌پک گواهی‌های TLS تجاری می‌فروشد (بسته به محصول: اعتبارسنجی دامنه (DV)، چنددامنه‌ای، وایلدکارت و OV/EV) و سفارش، اعتبارسنجی دامنه و صدور گواهی را انجام می‌دهد. parspack-mcp یک پروژهٔ غیررسمی است و API مربوط به SSL را به شکل ابزارهایی با پیشوند `ssl_` روی آدرس پایهٔ `https://my.parspack.com/sslv2` در اختیار می‌گذارد.

در مجموع ۱۱ ابزار وجود دارد: ۶ فقط‌خواندنی، ۱ مخرب و ۱ هزینه‌دار. با تنظیمات پیش‌فرض ۹ ابزار فعال است (۱۱ منهای ۱ مخرب منهای ۱ هزینه‌دار).

## چه کارهایی می‌توانید انجام دهید

### اطلاعات عمومی (General Information) – ۳ ابزار

`ssl_get_available_ssl_products` محصولات گواهی قابل سفارش را همراه با `product_slug` که برای سفارش لازم است فهرست می‌کند. `ssl_get_countries_list` و `ssl_get_states_provinces_list` کدهای معتبر کشور و استان‌ها را برای اطلاعات تماس برمی‌گردانند.

### سفارش‌های SSL (SSL Orders) – ۲ ابزار

`ssl_list_all_ssl_orders` سفارش‌های گواهی شما را با دامنه، وضعیت و وضعیت پرداخت فهرست می‌کند (صفحه‌بندی‌شده). `ssl_create_a_new_ssl_order` (هزینه‌دار) برای یک محصول، دامنه و دورهٔ پرداخت (`annually`، `biennially` یا `triennially`) سفارش می‌سازد و `order_id` و یک صورت‌حساب برمی‌گرداند.

### پردازش سفارش SSL (SSL Order Processing) – ۴ ابزار

بعد از پرداخت صورت‌حساب، `ssl_process_ssl_order_complete_workflow` در یک فراخوانی CSR و اطلاعات تماس را ثبت می‌کند و چالش‌های اعتبارسنجی دامنه را برمی‌گرداند. `ssl_show_challenge_verification_methods` چالش‌ها را دوباره نشان می‌دهد، `ssl_reload_challenge_verification_method` روش اعتبارسنجی را عوض می‌کند (رکورد DNS از نوع TXT، رکورد CNAME، آپلود فایل یا ایمیل به یک آدرس مدیریتی) و `ssl_verify_domain_ownership_challenge` از CA می‌خواهد چالشی را که انجام داده‌اید بررسی کند.

### مدیریت گواهی SSL (SSL Certificate Management) – ۲ ابزار

`ssl_get_ssl_certificate` گواهی صادرشده (PEM) را همراه با CA bundle دانلود می‌کند. `ssl_reissue_certificate_with_new_csr` (مخرب) گواهی صادرشده را با یک CSR جدید دوباره صادر می‌کند؛ مثلاً وقتی کلید خصوصی گم شده یا لو رفته است.

## روند سفارش

1. `ssl_get_available_ssl_products`: یک محصول انتخاب کنید و `product_slug` آن را یادداشت کنید.
2. `ssl_create_a_new_ssl_order` (هزینه‌دار): `order_id` و یک صورت‌حساب برمی‌گرداند.
3. صورت‌حساب را در پنل پارس‌پک پرداخت کنید.
4. `ssl_process_ssl_order_complete_workflow`: CSR و اطلاعات تماس را بفرستید. پاسخ شامل چالش‌های اعتبارسنجی است.
5. یکی از چالش‌ها را انجام دهید: رکورد DNS از نوع TXT یا CNAME را اضافه کنید، فایل را روی وب‌سرور آپلود کنید یا به ایمیل پاسخ دهید. برای تغییر روش از `ssl_reload_challenge_verification_method` استفاده کنید.
6. `ssl_verify_domain_ownership_challenge` را با همان روشی که به کار بردید فراخوانی کنید.
7. `ssl_get_ssl_certificate`: بعد از صدور، گواهی و CA bundle را دانلود کنید.

اگر دامنه روی CDN پارس‌پک باشد، مرحلهٔ ۵ را می‌توان با `parspack_upsert_dns_record` انجام داد.

## ابزارهای سطح‌بالای کاربردی

- `parspack_upsert_dns_record`: رکورد اعتبارسنجی DNS از نوع TXT یا CNAME را در یک فراخوانی در زون CDN پارس‌پک قرار می‌دهد (برای TXT از `mode: append` استفاده کنید تا رکوردهای فعلی باقی بمانند).
- `parspack_find_zone`: تأیید می‌کند که دامنه روی CDN پارس‌پک است و زون آن را برمی‌گرداند.
- `parspack_list_all`: همهٔ صفحه‌های `ssl_list_all_ssl_orders` را می‌گیرد.
- `parspack_account_overview`: سفارش‌های SSL شما را کنار بقیهٔ محصولات نشان می‌دهد.

## نکات ایمنی

- `ssl_create_a_new_ssl_order` تنها ابزار هزینه‌دار است و به `PARSPACK_ALLOW_BILLING=true` نیاز دارد. این ابزار یک صورت‌حساب می‌سازد و تا صورت‌حساب پرداخت نشود، گواهی‌ای صادر نمی‌شود.
- `ssl_reissue_certificate_with_new_csr` مخرب است (به `PARSPACK_ALLOW_DESTRUCTIVE=true` نیاز دارد)، چون گواهی فعلیِ صادرشده را جایگزین می‌کند؛ سرورهایی که هنوز از گواهی و کلید قبلی استفاده می‌کنند باید به‌روز شوند.
- `ssl_process_ssl_order_complete_workflow` و `ssl_reload_challenge_verification_method` به‌طور پیش‌فرض فعال‌اند. این دو سفارش را تغییر می‌دهند، نه یک گواهی فعال را.
- CSR فقط شامل کلید عمومی است. کلید خصوصی را روی سیستم خودتان بسازید و هیچ‌وقت آن را در چت وارد نکنید.

## نمونه درخواست‌ها

- «چه گواهی‌های SSLای دارم و کدوم‌ها هنوز منتظر اعتبارسنجی‌ان؟»
  ← از `ssl_list_all_ssl_orders` استفاده می‌کند
- «برای وایلدکارت example.com چه محصولات SSLای می‌تونم بخرم؟»
  ← از `ssl_get_available_ssl_products` استفاده می‌کند
- «یه گواهی DV یک‌ساله برای example.com سفارش بده.»
  ← از `ssl_get_available_ssl_products` و `ssl_create_a_new_ssl_order` (هزینه‌دار) استفاده می‌کند
- «این CSR سفارش 07e0-32ff-f210-b126 هست. با اطلاعات تماس من پردازشش کن و بعد رکورد اعتبارسنجی DNS رو روی example.com توی CDN اضافه کن.»
  ← از `ssl_get_countries_list`، `ssl_process_ssl_order_complete_workflow` و `parspack_upsert_dns_record` استفاده می‌کند
- «رکورد TXT رو گذاشتم. سفارش رو وریفای کن و گواهی و CA bundle رو بهم بده.»
  ← از `ssl_verify_domain_ownership_challenge` و `ssl_get_ssl_certificate` استفاده می‌کند

## نکته‌ها

- `order_id` یک شناسهٔ رمزنگاری‌شده مثل `07e0-32ff-f210-b126` است که `ssl_create_a_new_ssl_order` برمی‌گرداند و در `ssl_list_all_ssl_orders` هم فهرست می‌شود.
- `country` یک کد ISO 3166-1 alpha-2 است (`US`، `IR`)؛ آن را با `ssl_get_countries_list` بررسی کنید. شمارهٔ تلفن فقط از رقم تشکیل می‌شود و کد کشور را هم شامل می‌شود.
- انتشار رکورد DNS ممکن است کمی طول بکشد. اگر اعتبارسنجی ناموفق بود، صبر کنید و دوباره امتحان کنید، یا رکورد را با `cdn_index_dns_record` بررسی کنید.
- محصولات OV/EV در مرحلهٔ پردازش به فیلدهای اضافی مربوط به سازمان نیاز دارند (`business_category`، `registration_number`، `joisocn`).

</div>
