<div dir="rtl">

# هاست

[English](../../en/products/hosting.md) · [صفحه اصلی مستندات](../../../README.fa.md) · [همهٔ ابزارهای هاست](../../tools-reference.fa.md#هاست)

هاست پارس‌پک هاستینگ اشتراکی وب است (مبتنی بر کنترل‌پنل، مثل DirectAdmin) همراه با ایمیل، پایگاه داده، FTP، بکاپ، SSL و مدیریت وردپرس، به‌علاوهٔ سرویس‌های نمایندگی (reseller که در API به آن «retailer» گفته می‌شود). parspack-mcp یک پروژهٔ غیررسمی است و API هاست را به شکل ابزارهایی با پیشوند `hosting_` روی آدرس پایهٔ `https://my.parspack.com` در اختیار می‌گذارد.

در مجموع ۱۶۲ ابزار وجود دارد: ۷۳ فقط‌خواندنی، ۲۵ مخرب و ۱۵ هزینه‌دار. با تنظیمات پیش‌فرض ۱۲۲ ابزار فعال است (۱۶۲ منهای ۲۵ مخرب منهای ۱۵ هزینه‌دار). هاست بزرگ‌ترین محصول است؛ اگر کلاینت شما تعداد ابزارها را محدود می‌کند، استفاده از `PARSPACK_PRODUCTS` یا `PARSPACK_TOOL_MODE=compact` را در نظر بگیرید.

## چه کارهایی می‌توانید انجام دهید

### مدیریت هاست (Host Management) – ۱۴ ابزار

نقطهٔ شروع. `hosting_retrieve_client_hosts` هاست‌های شما را با `host_id` فهرست می‌کند که تقریباً همهٔ ابزارهای دیگر به آن نیاز دارند؛ `hosting_retrieve_client_multiple_hosts_in_a_group` هاست‌های یک گروه چندهاستی را فهرست می‌کند. برای هر هاست: `hosting_host_detail`، `hosting_get_usages`، `hosting_host_info_usage_metrics`، `hosting_list_host_all_domains`، `hosting_check_email_dns_record` و پوشهٔ ریشهٔ سایت (`hosting_get_docroot`، `hosting_update_docroot`). تغییرات: `hosting_change_host_domain` و `hosting_set_host_permissions` (اعمال یا تازه‌سازی مجوزهای هاست روی سرور). مخرب: `hosting_change_host_password` (رمز کنترل‌پنل)، `hosting_reset_host` (هاست را در یک کار پس‌زمینه ریست می‌کند) و `hosting_delete_host` (حذف ناهمگام).

### دامنه‌های افزوده (Addon Domains) – ۵ ابزار، ساب‌دامین‌ها (Subdomains) – ۴ ابزار، دامنه‌های پارک‌شده (Domain Pointers) – ۳ ابزار، و بررسی آزاد بودن (Availability) – ۲ ابزار

دامنه‌های اضافه روی یک هاست. دامنه‌های افزوده: `hosting_list_addon_domains`، `hosting_get_host_addon_domain`، `hosting_update_host_addon_domain`، `hosting_add_addon_domain` (هزینه‌دار، چون ممکن است صورت‌حساب بسازد) و `hosting_remove_host_addon_domain` (مخرب). ساب‌دامین‌ها: `hosting_list_subdomains`، `hosting_get_host_subdomain`، `hosting_add_host_subdomain`، `hosting_remove_host_subdomain` (مخرب). دامنه‌های پارک‌شده (alias): `hosting_list_domain_pointer`، `hosting_add_domain_pointer`، `hosting_remove_domain_pointer` (مخرب). پیش از اضافه کردن یا تغییر دامنه، `hosting_additional_host_domain_availability_check` و `hosting_multiple_host_new_domain_availability_check` بررسی می‌کنند که دامنه قابل استفاده باشد.

### مدیریت رکوردهای DNS (DNS Records Management) – ۳ ابزار

رکوردهای DNS یک دامنه روی کنترل‌پنل هاست (دامنه را به‌عنوان `zone` بفرستید): `hosting_list_dns_records`، `hosting_create_dns_records` و `hosting_delete_dns_records` (مخرب). دامنه‌هایی که از CDN پارس‌پک استفاده می‌کنند، به‌جای این‌ها با ابزارهای [CDN](cdn.md) مدیریت می‌شوند.

### ایمیل (Email) – ۶ ابزار

`hosting_list_email_accounts`، `hosting_create_email_account`، `hosting_update_email_account` (سهمیه و محدودیت ارسال) و `hosting_email_account_messages_list` (لاگ ایمیل). `hosting_change_email_account_password` و `hosting_delete_email_account` مخرب‌اند.

### حساب‌های FTP (FTP Accounts) – ۳ ابزار

`hosting_list_ftp_accounts`، `hosting_create_ftp_account` و `hosting_delete_ftp_account` (مخرب).

### مدیریت پایگاه داده (Database Management) – ۱۳ ابزار

فقط‌خواندنی: `hosting_host_info_databases` (تعداد و فضای مصرفی)، `hosting_get_databases`، `hosting_get_databases_users`، `hosting_get_database_users`، `hosting_get_database_user_privileges_list` و `hosting_download_database`. تغییرات: `hosting_create_database`، `hosting_create_database_user`، `hosting_add_user_to_database` و `hosting_change_database_user_privileges`. مخرب: `hosting_delete_database`، `hosting_delete_database_user` و `hosting_reset_database_user_password`.

### مدیریت بکاپ (Backup Management) – ۹ ابزار

`hosting_list_backups`، `hosting_create_backup`، `hosting_generate_backup_download_link` و `hosting_transfer_backup_to_storage` (کپی در فضای ذخیره‌سازی ابری). بکاپ‌های روزانه: `hosting_get_host_daily_backup`، `hosting_list_daily_backup` و برای هاست‌های معلق‌شده `hosting_list_daily_backup_for_suspended_host` و `hosting_generate_daily_backup_download_link_for_suspended_host`. `hosting_restore_backup` بکاپ را روی هاست بازنویسی می‌کند؛ این ابزار یک درخواست GET است ولی مخرب حساب می‌شود (بخش [نکات ایمنی](#نکات-ایمنی) را ببینید).

### مدیریت CMS (وردپرس) (CMS Manager) – ۲۵ ابزار

مدیریت وردپرس. نصب‌ها: `hosting_install_cms`، `hosting_list_cms`، `hosting_get_cms_detail`، `hosting_available_cms_versions`، `hosting_find_user_cms` (هاست را اسکن می‌کند و سایت‌های وردپرسی پیداشده را ثبت می‌کند) و `hosting_get_word_press_admin_url`. به‌روزرسانی هسته: `hosting_check_cms_upgrade`، `hosting_upgrade_cms`. افزونه‌ها: `hosting_plugin_versions`، `hosting_install_plugin`، `hosting_activate_plugin`، `hosting_deactivate_plugin`، `hosting_upgrade_plugin`، `hosting_uninstall_plugin` (مخرب). قالب‌ها: `hosting_get_theme_installed_list`، `hosting_activate_theme`، `hosting_upgrade_theme`، `hosting_delete_theme` (مخرب). حالت تعمیر و نگهداری: `hosting_activate_maintenance_mode`، `hosting_deactivate_maintenance_mode`، `hosting_get_maintenance_mode_status`، `hosting_check_if_maintenance_mode_is_active`. مخرب: `hosting_reset_cms_admin_password` و `hosting_delete_cms` (اول با `hosting_check_delete_cms` بررسی کنید). هر نصب با `cmsInstallation_uuid` از `hosting_list_cms` مشخص می‌شود.

### اسکریپت‌ها (نصب خودکار) (Scripts) – ۱ ابزار

`hosting_install_script` نصب یک‌کلیکی وردپرس، جوملا، دروپال یا PrestaShop را شروع می‌کند. این ابزار یک کار را در صف قرار می‌دهد؛ بعداً نتیجه را بررسی کنید.

### تنظیمات PHP (PHP Setting) – ۱۲ ابزار

نسخه‌ها: `hosting_get_php_versions`، `hosting_set_php_version`. فایل `php.ini`: `hosting_get_php_ini_settings`، `hosting_change_php_ini_settings`، `hosting_reset_php_ini_settings` (مخرب). اکستنشن‌ها: `hosting_list_php_extensions`، `hosting_add_php_extension`، `hosting_remove_php_extension` (مخرب). Memcached: `hosting_active_memcached_extension_information`، `hosting_active_memcached_extension` (یک GET که آن را روشن می‌کند)، `hosting_update_memcached_ram`، `hosting_deactivate_memcached_extension` (مخرب).

### کران‌جاب‌ها (Cron Jobs) – ۶ ابزار

`hosting_list_cron_jobs`، `hosting_create_cron_job`، `hosting_update_cron_job_email` (آدرسی که خروجی به آن ایمیل می‌شود)، `hosting_get_cron_job_status` / `hosting_update_cron_job_status` و `hosting_delete_cron_job` (مخرب).

### SSL – ۷ ابزار

`hosting_get_ssl_status`، `hosting_change_ssl_status` و `hosting_list_of_domains_ssl_status` وضعیت SSL را به تفکیک هاست و دامنه نشان می‌دهند و تغییر می‌دهند. `hosting_install_ssl_free_certificate` یک گواهی رایگان نصب می‌کند، `hosting_install_ssl_certificate` گواهی خودتان را نصب می‌کند و `hosting_toggle_ssl_force` ریدایرکت HTTP به HTTPS را روشن یا خاموش می‌کند. `hosting_uninstall_ssl_certificate` مخرب است.

### اسکن امنیتی (Scan) – ۷ ابزار

اسکن امنیتی فایل‌ها و وردپرس. `hosting_wordpress_scan` اسکن وردپرس را شروع می‌کند (رایگان)؛ نتایج از `hosting_get_wordpress_scan_result` و `hosting_get_wordpress_scan_report` به دست می‌آید. `hosting_start_new_file_scan` (هزینه‌دار) اسکن فایل‌ها را شروع می‌کند؛ اول قیمتش را با `hosting_get_file_scan_price` ببینید و نتایج را با `hosting_get_file_scan_results` بخوانید. `hosting_get_current_scan_status` پیشرفت اسکن را نشان می‌دهد.

### لاگ‌ها (Logs) – ۱ ابزار، و IP اختصاصی SMTP (SMTPIP) – ۱ ابزار

`hosting_list_logs` لاگ‌های Apache یک هاست را برمی‌گرداند. `hosting_host_domains_smtpip` دامنه‌های هاست را همراه با IPهای اختصاصی SMTP آن‌ها فهرست می‌کند.

### صورت‌حساب‌ها (Invoices) – ۲ ابزار

`hosting_host_invoices` صورت‌حساب‌های یک هاست را فهرست می‌کند. `hosting_generate_host_invoices` (هزینه‌دار) یک صورت‌حساب می‌سازد.

### سفارش‌ها (Orders) – ۱۶ ابزار

سرویس‌های جدید و تغییر پکیج. هزینه‌دار: `hosting_create_host_order`، `hosting_modify_host`، `hosting_daily_backup_order`، `hosting_wordpress_support_order`، `hosting_create_smtp_ip_order` و سفارش‌های نمایندگی (`hosting_create_retailer_order`، `hosting_modify_retailer`، `hosting_create_retailer_host_order`، `hosting_modify_retailer_host`، `hosting_convert_to_retailer_host_order`، `hosting_convert_retailer_host_to_host`، `hosting_transfer_host_between_retailers`). استعلام‌های قیمت رایگان در همین بخش: `hosting_modify_host_cost`، `hosting_daily_backup_order_cost`، `hosting_modify_retailer_cost` و `hosting_check_bulk_promotion_code` برای اعتبارسنجی کدهای تخفیف.

### قیمت‌ها (Pricing) – ۱۱ ابزار، و تنظیمات (Settings) – ۱ ابزار

همه رایگان. کاتالوگ و قیمت‌ها: `hosting_show_all_services_pricing`، `hosting_show_host_pricing` (شناسهٔ محصولات، دوره‌های پرداخت و `config_options` برای سفارش)، `hosting_show_host_plan`، `hosting_show_addon_domain_pricing`، `hosting_show_smtp_ip_pricing`، `hosting_show_wordpress_support_pricing`، `hosting_show_free_host`، `hosting_show_retailer_pricing` و `hosting_show_retailer_plan`. استعلام قیمت برای بدنهٔ کامل سفارش: `hosting_get_host_order_price` و `hosting_get_convert_retailer_host_to_host_order_price`. `hosting_show_all_reseller_settings` قوانین سفارش‌گذاری (نه قیمت‌ها) را برمی‌گرداند تا در کنار ابزارهای قیمت استفاده شود.

### نمایندگی (Retailers) – ۹ ابزار

مدیریت نمایندگی. فقط‌خواندنی: `hosting_list_retailers`، `hosting_retailer_resource_details`، `hosting_retailer_resource_details_by_service_id`، `hosting_list_retailer_hosts` و `hosting_get_retailers_dns`. `hosting_create_or_update_retailers_dns` DNS نمایندگی را تنظیم می‌کند. تغییر وضعیت هاست‌ها با درخواست‌های GET انجام می‌شود که اثر جانبی دارند: `hosting_activate_retailer_hosts`، `hosting_suspend_retailer_hosts` (مخرب) و `hosting_terminate_retailer_hosts` (مخرب).

### ترجمه‌ها (Translations) – ۱ ابزار

`hosting_get_all` متن‌های ترجمهٔ پنل نمایندگی شما را برمی‌گرداند. به‌ندرت لازم می‌شود.

## ابزارهای سطح‌بالای کاربردی

- `parspack_account_overview`: سرویس‌های هاست شما (دامنه، وضعیت، پلن، سررسید بعدی) را کنار بقیهٔ محصولات فهرست می‌کند. راهی سریع برای پیدا کردن `host_id`.
- `parspack_list_all`: همهٔ صفحه‌های یک فهرست صفحه‌بندی‌شده مثل `hosting_list_subdomains` یا `hosting_list_addon_domains` را می‌گیرد. ابزارهای GETای را که اثر جانبی دارند، مثل `hosting_restore_backup`، اجرا نمی‌کند.
- `parspack_find_zone` و `parspack_upsert_dns_record`: وقتی دامنهٔ سایت روی CDN پارس‌پک است، DNS آن را آنجا مدیریت کنید، نه با `hosting_*_dns_records`.

## نکات ایمنی

**شش ابزار GET وضعیت را تغییر می‌دهند.** این ابزارها فقط‌خواندنی علامت نخورده‌اند و وقتی `PARSPACK_READ_ONLY=true` باشد پنهان می‌شوند:

| ابزار | اثر | مخرب |
|---|---|---|
| `hosting_restore_backup` | بکاپ را روی هاست بازنویسی می‌کند | بله |
| `hosting_terminate_retailer_hosts` | هاست نمایندگی را به‌طور کامل خاتمه می‌دهد | بله |
| `hosting_suspend_retailer_hosts` | هاست نمایندگی را از دسترس خارج می‌کند | بله |
| `hosting_activate_retailer_hosts` | هاست نمایندگی را دوباره فعال می‌کند | خیر |
| `hosting_active_memcached_extension` | Memcached را روشن می‌کند | خیر |
| `hosting_find_user_cms` | سایت‌های وردپرسی پیداشده را در مدیریت CMS ثبت می‌کند | خیر |

نکات دیگر:

- **تغییر رمز عبور مخرب است**، چون هر کسی را که از رمز فعلی استفاده می‌کند بیرون می‌گذارد: `hosting_change_host_password`، `hosting_change_email_account_password`، `hosting_reset_database_user_password` و `hosting_reset_cms_admin_password`. بازنشانی رمز پایگاه داده تا وقتی فایل پیکربندی سایت به‌روز نشود، سایت را هم از کار می‌اندازد.
- **سفارش‌ها هزینه‌دارند، استعلام قیمت رایگان است.** `hosting_modify_host_cost`، `hosting_daily_backup_order_cost`، `hosting_modify_retailer_cost`، `hosting_get_host_order_price`، `hosting_get_convert_retailer_host_to_host_order_price` و درخواست‌های GET مربوط به قیمت هرگز هزینه‌ای ایجاد نمی‌کنند، پس دستیار می‌تواند پیش از اینکه فلگ هزینه را روشن کنید قیمت را نشانتان دهد.
- `hosting_add_addon_domain` و `hosting_start_new_file_scan` با اینکه در بخش سفارش‌ها نیستند، هزینه‌دارند.
- به‌طور پیش‌فرض فعال ولی همچنان پرخطر: `hosting_change_host_domain`، `hosting_update_docroot`، `hosting_set_php_version`، `hosting_change_php_ini_settings`، حالت تعمیر و نگهداری و تغییرات افزونه/قالب می‌توانند یک سایت فعال را خراب کنند. اول با `hosting_create_backup` بکاپ بگیرید.
- توکن‌های هاست برای هر مسیر مجوز جداگانه و یک فهرست مجاز IP اختیاری دارند. نبودن مجوز، خطای HTTP 403 برمی‌گرداند.
- پیشنهاد برای کارهای پشتیبانی روزمره: فلگ‌های پیش‌فرض (بدون عملیات مخرب و بدون هزینه). `PARSPACK_ALLOW_DESTRUCTIVE=true` را فقط برای جلسه‌ای روشن کنید که واقعاً قصد بازگردانی، حذف یا ریست چیزی را دارید.

## نمونه درخواست‌ها

- «example.com روی هاستش چقدر فضا و پهنای باند مصرف کرده؟»
  ← از `hosting_retrieve_client_hosts` و `hosting_get_usages` استفاده می‌کند
- «یه صندوق ایمیل info@example.com با سهمیهٔ ۲۰۴۸ مگابایت بساز.»
  ← از `hosting_retrieve_client_hosts` و `hosting_create_email_account` استفاده می‌کند
- «همهٔ افزونه‌های سایت وردپرسی example.com رو آپدیت کن و بگو هسته هم نیاز به ارتقا داره یا نه.»
  ← از `hosting_list_cms`، `hosting_plugin_versions`، `hosting_upgrade_plugin` و `hosting_check_cms_upgrade` استفاده می‌کند
- «PHP دامنهٔ example.com رو ببر روی 8.2 و memory_limit رو بکن 256M.»
  ← از `hosting_get_php_versions`، `hosting_set_php_version` و `hosting_change_php_ini_settings` استفاده می‌کند
- «اضافه کردن بکاپ روزانه به هاستم چقدر هزینه داره؟ ارتقا به پلن بعدی چطور؟»
  ← از `hosting_daily_backup_order_cost`، `hosting_show_host_pricing` و `hosting_modify_host_cost` استفاده می‌کند

## نکته‌ها

- تقریباً همهٔ ابزارها به `host_id` (مثلاً `abc1234567`) از `hosting_retrieve_client_hosts` نیاز دارند.
- `hosting_modify_host` و `hosting_modify_host_cost` مقدار `serviceId` را می‌گیرند، یعنی شناسهٔ سرویس صورت‌حساب هاست، که با `host_id` مورد استفاده در مدیریت هاست فرق دارد.
- ابزارهای مدیریت CMS به `cmsInstallation_uuid` از `hosting_list_cms` نیاز دارند. اگر سایتی آنجا نیست، `hosting_find_user_cms` نصب‌های موجود را ثبت می‌کند.
- چند عملیات به‌صورت کار پس‌زمینه اجرا می‌شوند (نصب و حذف CMS، نصب افزونه، نصب اسکریپت، ریست و حذف هاست). پاسخ موفق یعنی کار در صف قرار گرفته است؛ بعداً نتیجه را با ابزار فهرست یا وضعیت مربوط بررسی کنید.
- ابزارهای ایمیل یک `domain` می‌گیرند (دامنهٔ اصلی هاست یا یک دامنهٔ افزوده؛ `hosting_list_email_accounts` حتماً به آن نیاز دارد) و ابزارهای DNS علاوه بر `host_id`، `zone` (همان دامنه) را هم می‌گیرند. ساختن حساب ایمیل به `username` و `password` هم نیاز دارد؛ `quota` بر حسب مگابایت است.
- برای سفارش، مقادیر معتبر `product_id`، `billing_cycle`، `plan_id` و `config_options` را از `hosting_show_host_pricing` / `hosting_show_host_plan` بخوانید و پیش از ثبت سفارش، با `hosting_get_host_order_price` قیمت را استعلام کنید.

</div>
