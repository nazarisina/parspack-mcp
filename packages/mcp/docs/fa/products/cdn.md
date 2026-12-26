<div dir="rtl">

# CDN (شبکه توزیع محتوا)

[English](../../en/products/cdn.md) · [صفحه اصلی مستندات](../../../README.fa.md) · [همهٔ ابزارهای CDN](../../tools-reference.fa.md#cdn-شبکه-توزیع-محتوا)

CDN پارس‌پک دامنهٔ شما را پشت شبکهٔ لبهٔ (edge) پارس‌پک قرار می‌دهد: DNS معتبر (authoritative)، کش، HTTPS، فایروال وب‌اپلیکیشن (WAF)، محدودیت نرخ درخواست، توزیع بار و گزارش ترافیک. parspack-mcp یک پروژهٔ غیررسمی است و API مربوط به CDN را به شکل ابزارهایی با پیشوند `cdn_` روی آدرس پایهٔ `https://my.parspack.com/cdnapi` در اختیار می‌گذارد.

در مجموع ۱۰۸ ابزار وجود دارد: ۴۹ فقط‌خواندنی، ۱۳ مخرب و ۱ هزینه‌دار. با تنظیمات پیش‌فرض ۹۴ ابزار فعال است (۱۰۸ منهای ۱۳ مخرب منهای ۱ هزینه‌دار). هر دامنه‌ای که اضافه می‌کنید یک «زون» است (API به آن «سرویس» هم می‌گوید) و تقریباً همهٔ ابزارها روی یک زون و از طریق `zone_uuid` آن کار می‌کنند.

## چه کارهایی می‌توانید انجام دهید

### سرویس (Service) – ۳ ابزار، و سفارش (Order) – ۳ ابزار

`cdn_get_service_list` زون‌های شما را با uuid، دامنه، وضعیت و پلن فهرست می‌کند و `cdn_get_service` یک زون را برمی‌گرداند. `cdn_destroy_service` (مخرب) یک زون را از CDN حذف می‌کند. برای اضافه کردن دامنهٔ جدید، `cdn_index_order_packages` پلن‌ها را فهرست می‌کند و `cdn_order` (هزینه‌دار) زون را با پلن، دورهٔ پرداخت و رکوردهای DNS اولیه می‌سازد. `cdn_get_ns_records` نیم‌سرورهای (name server) پارس‌پک را برمی‌گرداند تا در ثبت‌کنندهٔ دامنه‌تان تنظیم کنید.

### DNS – ۶ ابزار

`cdn_index_dns_record` رکوردهای زون را به تفکیک host و نوع فهرست می‌کند. `cdn_store_dns_record` یک رکورد اضافه می‌کند (اگر رکوردهایی با همان host و نوع وجود داشته باشد، به آن‌ها اضافه می‌شود). `cdn_update_dns_record` رکوردهای یک host + نوع را بازنویسی می‌کند (محتوا، TTL، حالت پروکسی)، ولی نمی‌تواند رکوردی اضافه یا حذف کند: تعداد رکوردها ثابت می‌ماند. `cdn_delete_dns_record` (مخرب) رکوردها را بر اساس host، نوع و محتوا حذف می‌کند. `cdn_index_dns_sec_status` و `cdn_update_dns_sec_status` وضعیت DNSSEC را می‌خوانند و روشن/خاموش می‌کنند؛ وقتی DNSSEC فعال باشد، رکورد DS هم برگردانده می‌شود.

### مدیریت کش (Cache Management) – ۷ ابزار

`cdn_index_cache_settings`، `cdn_index_cache` و `cdn_show_cache_management` پیکربندی کش را نشان می‌دهند. `cdn_update_cache_ttl`، `cdn_update_cache_rule` و `cdn_update_cache_per_user_agent` به‌ترتیب TTL لبه، قوانین کش و کش به تفکیک user agent را تغییر می‌دهند. `cdn_destroy_cache` کش را پاک (purge) می‌کند و مخرب دسته‌بندی شده است.

### تنظیمات سرویس (Service Settings) – ۴ ابزار

کلیدهای سطح زون: `cdn_update_developer_mode` (دور زدن کش در حین کار)، `cdn_update_maintenance_mode`، `cdn_update_query_string_status` (نادیده گرفتن query string در کلید کش) و `cdn_update_origin_offline` (نمایش محتوای کش‌شده وقتی سرور مبدأ از دسترس خارج است).

### فایروال (Firewall) – ۹ ابزار، کشورها (Country) – ۱ ابزار، و فهرست‌های گروهی (Bulklist) – ۵ ابزار

`cdn_index_firewall_rules` و `cdn_show_firewall_rule` قوانین دسترسی را فهرست می‌کنند؛ `cdn_store_firewall_rule` و `cdn_update_firewall_rule` آن‌ها را می‌سازند و تغییر می‌دهند؛ `cdn_destroy_firewall_rule` مخرب است. همین بخش اعتبار IP (`cdn_index_ip_reputation`، `cdn_update_ip_reputation`) و واکنش به DDoS (`cdn_index_ddos_action`، `cdn_update_ddos_action`) را هم پوشش می‌دهد. `cdn_index_countries` کدهای کشور را برای قوانین جغرافیایی فهرست می‌کند. فهرست‌های گروهی (bulklist) فهرست‌هایی قابل‌استفادهٔ مجدد در سطح حساب هستند، شامل IP/CIDR، user agent، کشور یا referrer، برای استفاده در قوانین: `cdn_get_all_bulklist`، `cdn_get_a_specific_bulklist`، `cdn_create_a_new_bulklist`، `cdn_update_a_bulklist` و `cdn_delete_a_bulklist` (مخرب).

### فایروال وب ModSecurity (ModSec) – ۱۲ ابزار

فایروال وب‌اپلیکیشن ModSecurity. `cdn_index_modsec_rules` و `cdn_set_zone_modsecrules` مجموعه‌قوانین زون را می‌خوانند و تنظیم می‌کنند. قوانین سفارشی: `cdn_index_modsec_custom_rule`، `cdn_show_modsec_custom_rule`، `cdn_store_modsec_custom_rule`، `cdn_update_modsec_custom_rule`، `cdn_delete_modsec_custom_rule` (مخرب). فایل‌های داده ModSec: `cdn_data_index`، `cdn_data_show`، `cdn_data_store`، `cdn_data_update`، `cdn_data_delete` (مخرب). مقدار قوانین و داده‌ها در پاسخ‌ها به‌صورت base64 کدگذاری شده‌اند.

### محدودیت نرخ درخواست (Rate Limit Rule) – ۶ ابزار

محدود کردن تعداد درخواست‌های هر کلاینت: `cdn_index_rate_limit_rule`، `cdn_show_rate_limit_rule`، `cdn_store_rate_limit_rule`، `cdn_update_rate_limit_rule`، `cdn_update_priority_rate_limit_rule` (ترتیب قوانین) و `cdn_delete_rate_limit_rule` (مخرب).

### آنتی‌ویروس (Antivirus) – ۲ ابزار

`cdn_get_antivirus_status` و `cdn_update_antivirus_status` وضعیت اسکن آنتی‌ویروس زون را می‌خوانند و روشن/خاموش می‌کنند.

### قوانین صفحه (Page Rules) – ۵ ابزار، قوانین مبدأ (Origin Rules) – ۶ ابزار، و قوانین تبدیل (Transform Rules) – ۶ ابزار

رفتار به تفکیک مسیر. قوانین صفحه (`cdn_index_page_rules`، `cdn_store_page_rule`، `cdn_update_page_rule`، `cdn_destroy_page_rule`) تنظیمات را برای URLهای منطبق تغییر می‌دهند. قوانین مبدأ (`cdn_index_origin_rules`، `cdn_store_origin_rule`، `cdn_update_origin_rule`، `cdn_update_origin_rule_status`، `cdn_delete_origin_rule`) درخواست‌ها را به یک مبدأ دیگر هدایت می‌کنند. قوانین تبدیل (`cdn_index_transform_rules`، `cdn_store_transform_rule`، `cdn_update_transform_rule`، `cdn_update_transform_rule_status`، `cdn_delete_transform_rule`) درخواست‌ها و هدرها را بازنویسی می‌کنند. هرکدام یک ابزار `show` هم دارند؛ ابزارهای delete/destroy مخرب‌اند و ابزارهای `_status` یک قانون را بدون حذف کردن فعال یا غیرفعال می‌کنند.

قوانین مبدأ و تبدیل درخواست‌ها را با `rule_items` تطبیق می‌دهند: آرایه‌ای از **گروه‌های OR** که هر کدام آرایه‌ای از **آیتم‌های AND** به شکل `{field, operation, value}` است. فیلدهایی که در نمونه‌های API آمده‌اند `full_url`، `country_code` (شناسهٔ عددی کشور) و `user_agent` هستند؛ عملگرها `equals`، `contains`، `list` (مقدار یک آرایه است) و `from_list` (مقدار شناسهٔ یک bulk list است). مثلاً «URL شامل `/api` باشد و بازدیدکننده در کشور ۱۰۵ باشد، یا user agent شامل `bot` باشد»:

<div dir="ltr">

```json
[
  [{ "field": "full_url", "operation": "contains", "value": "/api" }, { "field": "country_code", "operation": "equals", "value": 105 }],
  [{ "field": "user_agent", "operation": "contains", "value": "bot" }]
]
```

</div>

### توزیع بار (Load Balance) – ۱۰ ابزار

لود بالانسرها و سرورهایشان. `cdn_index_load_balance`، `cdn_show_load_balance`، `cdn_store_load_balance`، `cdn_update_load_balance` و `cdn_destroy_load_balance` استخرها (pool) را مدیریت می‌کنند؛ `cdn_index_load_balance_servers`، `cdn_show_load_balance_server`، `cdn_store_load_balance_server`، `cdn_update_load_balance_server` و `cdn_destroy_load_balance_server` سرورهای مبدأ داخل آن‌ها را. یک رکورد DNS می‌تواند از طریق `load_balance_id` به یک استخر اشاره کند. هر دو ابزار destroy مخرب‌اند.

### شبکه (Network) – ۸ ابزار

تنظیمات روشن/خاموش، هرکدام با یک ابزار `index` (خواندن) و یک ابزار `update`: تبدیل به HTTPS (`cdn_index_https_convertor`)، پروتکلی که لبه برای رسیدن به سرور مبدأ شما به کار می‌برد، یعنی `auto`، `http` یا `https` (`cdn_index_edge_to_upstream_connection`)، ریدایرکت WWW (`cdn_index_www_redirection`) و پشتیبانی از WebSocket (`cdn_index_websocket`).

### SSL – ۵ ابزار

TLS در لبه: `cdn_index_min_tls_version` / `cdn_update_min_tls_version`، `cdn_index_hsts` / `cdn_update_hsts`، و `cdn_index_ssl_certificate` که گواهی‌های زون را فهرست می‌کند. توجه کنید که پاسخ آن شامل گواهی، کلید خصوصی و CA bundle است. برای خرید گواهی، محصول [گواهی SSL](ssl.md) را ببینید.

### بهینه‌سازی (Optimization) – ۲ ابزار، و خطاهای سرور مبدأ (Upstream Errors) – ۲ ابزار

`cdn_get_optimization_status` / `cdn_update_optimization_status` بهینه‌سازی محتوا را روشن/خاموش می‌کنند. `cdn_index_upstream_errors` / `cdn_update_upstream_errors` تنظیم خطاهای upstream زون را می‌خوانند و روشن/خاموش می‌کنند.

### گزارش‌ها و آمار (Report) – ۶ ابزار

همه فقط‌خواندنی: `cdn_index_access_log`، `cdn_index_security_log`، `cdn_index_error_log`، `cdn_index_waf_log`، `cdn_get_top_visitors` و `cdn_get_monthly_traffic_usage`.

## ابزارهای سطح‌بالای کاربردی

- `parspack_find_zone`: یک دامنه، ساب‌دامین یا URL را به زون و `zone_uuid` آن تبدیل می‌کند (`https://www.example.com/shop` به `example.com` می‌رسد). هر وقت کاربر اسم یک سایت را آورد، اول از این ابزار استفاده کنید.
- `parspack_upsert_dns_record`: رکوردهای یک host + نوع را در یک فراخوانی تنظیم می‌کند. اول رکوردهای زون را فهرست می‌کند و بعد بسته به نیاز می‌سازد (`cdn_store_dns_record`) یا به‌روزرسانی می‌کند (`cdn_update_dns_record`). حالت `mode: replace` (پیش‌فرض) مجموعه را دقیقاً برابر چیزی می‌کند که می‌فرستید؛ `mode: append` فقط مقادیر جاافتاده را اضافه می‌کند. آرگومان `zone` اسم دامنه را هم می‌پذیرد، پس جست‌وجوی جداگانه لازم نیست.
- `parspack_list_all`: همهٔ صفحه‌های یک فهرست CDN مثل `cdn_index_firewall_rules` یا `cdn_index_access_log` را می‌گیرد.
- `parspack_account_overview`: زون‌های CDN شما را کنار بقیهٔ محصولات فهرست می‌کند.

## نکات ایمنی

- هر `DELETE` در API مربوط به CDN مخرب است و تا وقتی `PARSPACK_ALLOW_DESTRUCTIVE=true` نباشد پنهان می‌ماند: رکوردهای DNS، قوانین، لود بالانسرها، فهرست‌های گروهی، داده‌های ModSec و خودِ زون.
- `cdn_destroy_cache` (پاک کردن کش) هم یک `DELETE` است و بنابراین مخرب حساب می‌شود. داده‌ای از بین نمی‌برد، ولی پاک کردن کامل کش باعث می‌شود تا گرم شدن دوبارهٔ کش، همهٔ ترافیک مستقیم به سرور مبدأ شما برود.
- `cdn_order` تنها ابزار هزینه‌دار CDN است (حتی پلن `free` هم از همین مسیر می‌گذرد) و به `PARSPACK_ALLOW_BILLING=true` نیاز دارد.
- `parspack_upsert_dns_record` در حالت `replace` فقط وقتی رکوردهای اضافه را حذف می‌کند که عملیات مخرب مجاز باشد. در غیر این صورت به‌جای حذف، با یک توضیح متوقف می‌شود و می‌توانید از `mode: append` استفاده کنید یا به همان تعداد رکوردی که الان وجود دارد مقدار بفرستید.
- خیلی از به‌روزرسانی‌های معمولی به‌طور پیش‌فرض فعال‌اند و باز هم می‌توانند سایت را از دسترس خارج کنند: تغییر یک رکورد A، فعال کردن حالت تعمیر و نگهداری، قانون فایروالی که همه را مسدود کند، بالا بردن حداقل نسخهٔ TLS یا روشن کردن HSTS. پیش از تغییر، از دستیار بخواهید مقدار فعلی را نشانتان دهد.
- `cdn_index_ssl_certificate` کلیدهای خصوصی را برمی‌گرداند. این ابزار فقط‌خواندنی است، ولی خروجی‌اش را محرمانه در نظر بگیرید.

## نمونه درخواست‌ها

- «رکوردهای DNS دامنهٔ example.com رو نشونم بده.»
  ← از `parspack_find_zone` و `cdn_index_dns_record` استفاده می‌کند
- «staging.example.com رو با کش هوشمند CDN به 203.0.113.40 وصل کن.»
  ← از `parspack_upsert_dns_record` (`host: staging`، `type: A`، `proxy: cdn-smart-caching`) استفاده می‌کند
- «یه رکورد TXT با مقدار `v=spf1 include:_spf.example.net ~all` روی ریشهٔ example.com اضافه کن، بدون اینکه به رکوردهای TXT فعلی دست بزنی.»
  ← از `parspack_upsert_dns_record` (`host: @`، `mode: append`) استفاده می‌کند
- «همهٔ ترافیک 192.0.2.0/24 رو روی example.com ببند و لاگ امنیتی آخرین درخواست‌ها رو نشونم بده.»
  ← از `parspack_find_zone`، `cdn_store_firewall_rule` و `cdn_index_security_log` استفاده می‌کند
- «example.com این ماه چقدر ترافیک مصرف کرده و بیشترین بازدیدکننده‌ها کیا بودن؟»
  ← از `parspack_find_zone`، `cdn_get_monthly_traffic_usage` و `cdn_get_top_visitors` استفاده می‌کند

## نکته‌ها

- تقریباً همهٔ ابزارها به `zone_uuid` نیاز دارند. آن را با `parspack_find_zone` (که دامنه، ساب‌دامین یا URL می‌پذیرد) یا از `cdn_get_service_list` به دست بیاورید.
- hostهای DNS نسبت به زون نوشته می‌شوند: برای ریشهٔ دامنه از `@` و برای ساب‌دامین‌ها از `www`، `api` و مانند آن استفاده کنید.
- `cdn_store_dns_record` و `cdn_update_dns_record` به `ttl` (از یک فهرست ثابت مثل 300، 3600 و 86400) و یک حالت `proxy` نیاز دارند: `direct`، `cdn-no-caching`، `cdn-static-caching`، `cdn-smart-caching` یا `cdn-always-caching`.
- برای تغییر تعداد رکوردهای یک host + نوع، `cdn_update_dns_record` کافی نیست: با `cdn_store_dns_record` اضافه کنید یا با `cdn_delete_dns_record` حذف کنید. `parspack_upsert_dns_record` این کار را خودش برایتان انجام می‌دهد.
- بعد از `cdn_order`، نیم‌سرورهایی را که `cdn_get_ns_records` برمی‌گرداند در ثبت‌کنندهٔ دامنه تنظیم کنید (برای دامنه‌ای که در پارس‌پک ثبت شده، با `domain_update_name_servers`).
- لاگ‌ها ممکن است طولانی باشند. برای مثال `cdn_index_access_log` فیلترهایی مثل `from`، `to`، `status_code`، `uri` و `remote_ip` را می‌پذیرد؛ آن‌ها را با `parspack_list_all` و یک `max_pages` معقول ترکیب کنید.

</div>
