<div dir="rtl">

# PaaS (پلتفرم ابری)

[English](../../en/products/paas.md) · [صفحه اصلی مستندات](../../../README.fa.md) · [همهٔ ابزارهای PaaS](../../tools-reference.fa.md#paas-پلتفرم-ابری)

PaaS پارس‌پک اپلیکیشن‌ها را روی کلاسترهای مدیریت‌شدهٔ Kubernetes اجرا می‌کند: قالب‌های آماده (پایگاه‌های داده، پلتفرم‌هایی مثل n8n، محیط‌های اجرای زبان‌های برنامه‌نویسی) و کد خودتان از Git یا یک فایل فشردهٔ آپلودشده، همراه با دامنه، بکاپ، متغیرهای محیطی و متریک‌ها. parspack-mcp یک پروژهٔ غیررسمی است و API مربوط به PaaS را به شکل ابزارهایی با پیشوند `paas_` روی آدرس پایهٔ `https://my.parspack.com/api/paas` در اختیار می‌گذارد.

در مجموع ۱۳۱ ابزار وجود دارد: ۶۳ فقط‌خواندنی، ۲۱ مخرب و ۴ هزینه‌دار. با تنظیمات پیش‌فرض ۱۰۶ ابزار فعال است (۱۳۱ منهای ۲۱ مخرب منهای ۴ هزینه‌دار).

## چه کارهایی می‌توانید انجام دهید

### اپلیکیشن‌ها (Applications) – ۵۵ ابزار

هستهٔ اصلی API.

- **پیدا کردن اپلیکیشن‌ها:** `paas_list_applications` همهٔ سرویس‌های اپلیکیشن را در همهٔ namespaceها و کلاسترها فهرست می‌کند (یک ردیف برای هر deployment؛ ردیف اصلی همانی است که `metadata.name` آن با `metadata.applicationName` برابر است). `paas_list_deployments_in_the_namespace` و `paas_list_deployment_names_for_an_application` دامنهٔ جست‌وجو را محدودتر می‌کنند. `paas_get_application_service_details` مرجع اصلی وضعیت است (`status.phase`، `status.ready`).
- **ساختن:** `paas_validate_an_application_source` یک مخزن Git یا فایل فشرده را بررسی می‌کند، `paas_check_application_name_availability` آزاد بودن نام را بررسی می‌کند، `paas_generate_a_signed_upload_url` یک URL آپلود برای فایل‌های فشرده و فایل‌ها می‌دهد و `paas_create_an_application` (هزینه‌دار) اپلیکیشن را از روی یک قالب می‌سازد.
- **روشن/خاموش و چرخهٔ عمر:** `paas_restart_an_application` و `paas_power_on_an_application` به‌طور پیش‌فرض فعال‌اند؛ `paas_power_off_an_application` مخرب است. حذف هم مخرب است: `paas_delete_an_application` (یا نسخهٔ PUT آن یعنی `paas_put_delete_an_application`؛ `paas_list_delete_reasons` را ببینید) و `paas_delete_an_application_service` برای یک deployment.
- **مقیاس‌دهی و منابع:** `paas_change_replica_count` و `paas_change_resources_v2_supports_disks` (CPU، RAM و دیسک‌های پایدار) هزینه‌دارند. `paas_sync_persistent_volumes` مخرب است، چون می‌تواند volume claimها را حذف کند.
- **سورس، بیلدها و ایمیج‌ها:** `paas_get_source_code_info`، `paas_update_application_source`، `paas_switch_the_source_to_git`، `paas_switch_the_source_to_a_binary_file`، `paas_deploy_an_uploaded_file`، `paas_deploy_from_a_file_path`، `paas_validate_a_file_path`، `paas_list_builds`، `paas_redeploy_a_build`، `paas_update_the_build_history_limit`، `paas_list_application_images`، `paas_change_the_image_tag`. مخرب: `paas_roll_back_an_application_image`، `paas_delete_an_application_image` و `paas_set_image_retention_limit`.
- **وب‌هوک CI/CD:** `paas_get_the_ci_cd_webhook`، `paas_generate_the_ci_cd_webhook`، `paas_remove_the_ci_cd_webhook` (مخرب).
- **قالب و پارامترها:** `paas_get_application_parameters`، `paas_update_application_parameters` (ممکن است بیلد دوباره راه بیندازد)، `paas_get_template_config_details`، `paas_get_the_upgrade_template`، `paas_upgrade_the_application_template`، `paas_list_application_services_for_a_template_upgrade`.
- **پادها و مانیتورینگ (فقط‌خواندنی):** `paas_list_pods`، `paas_get_a_pod`، `paas_get_pod_logs`، `paas_pod_metrics`، `paas_pod_metric_series` (CPU، حافظه، دیسک، پهنای باند)، `paas_list_events`، `paas_check_readiness`. `paas_restart_a_pod` یک پاد را از نو می‌سازد.
- **قابلیت‌ها:** `paas_list_application_features` و `paas_run_a_feature_action` پنل‌هایی مثل فایل‌منیجر یا phpMyAdmin را فعال یا غیرفعال می‌کنند.
- **دستیار هوش مصنوعی:** `paas_get_the_ai_response`، `paas_generate_an_ai_response` و `paas_rate_an_ai_response` با توضیح هوش مصنوعی پارس‌پک دربارهٔ بیلدها و جاب‌های ناموفق کار می‌کنند.

### جاب‌ها (Jobs) – ۳ ابزار

کارهای طولانی (ساخت، روشن/خاموش کردن، بکاپ، به‌روزرسانی) به شکل جاب پیگیری می‌شوند: `paas_list_jobs`، `paas_get_a_job` (پیشرفت و جاب‌های فرزند) و `paas_get_job_logs` (لاگ بیلد یا پاد، به‌علاوهٔ پاسخ هوش مصنوعی برای جاب ناموفق). همه فقط‌خواندنی‌اند.

### متغیرهای محیطی (Environment) – ۱۰ ابزار

`paas_get_environment_variables` متغیرهای هر کانتینر را نشان می‌دهد، از جمله آن‌هایی که از secretها و config mapها می‌آیند. `paas_update_environment_variables` آن‌ها را جایگزین می‌کند (و config mapها و secretها را وصل یا جدا می‌کند) و بعد اپلیکیشن را دوباره rollout می‌کند. config mapها و secretها: `paas_list_config_maps`، `paas_list_secrets` (مقادیر برگردانده نمی‌شوند)، `paas_list_configs_and_secrets`، `paas_create_or_update_a_config_map`، `paas_create_or_update_a_secret`، `paas_parse_an_env_file` و ابزارهای مخرب `paas_delete_a_config_map` و `paas_delete_a_secret`.

### شبکه و دامنه (Networking) – ۱۰ ابزار

سرویس‌ها: `paas_list_services`، `paas_create_a_service`، `paas_add_or_change_service_ports` (فهرست کامل پورت‌ها را بفرستید)، `paas_add_a_load_balancer_service`، `paas_delete_a_service` (مخرب). دامنه‌ها (routeها): `paas_check_whether_a_domain_exists`، `paas_list_domains_of_a_service`، `paas_add_a_domain_route`، `paas_update_a_domain_route` (سرویس مقصد، پورت، گواهی) و `paas_delete_a_domain` (مخرب).

### بکاپ‌ها (Backups) – ۱۱ ابزار

`paas_list_backups`، `paas_create_a_backup`، `paas_pause_or_resume_the_backup_schedule`، `paas_prepare_a_backup_download` / `paas_download_a_backup`، و `paas_list_buckets_available_for_a_backup` / `paas_upload_a_backup_to_cloud_storage`. پیش از بازگردانی، `paas_preview_a_restore` نشان می‌دهد کدام volumeها جایگزین خواهند شد. مخرب: `paas_restore_a_backup`، `paas_delete_a_backup` و `paas_set_the_backup_schedule_count`.

### کاتالوگ (قالب‌ها و پلن‌ها) (Catalog) – ۱۱ ابزار

هر چیزی که پیش از ساختن اپلیکیشن لازم دارید، همه فقط‌خواندنی: `paas_list_active_templates`، `paas_list_template_categories`، `paas_get_a_template` (پارامترهای الزامی و حداقل منابع)، `paas_list_zones_data_centers` (دیتاسنترها و `cluster_id`هایشان)، `paas_list_active_clusters`، `paas_list_allowed_resource_values` (مقادیر معتبر CPU، RAM و فضای ذخیره‌سازی)، `paas_list_plans`، `paas_list_plans_for_a_template`، `paas_list_cost_plans_for_the_default_cluster`، `paas_list_cost_plans_for_a_cluster` و `paas_get_template_total_cost`.

### صورت‌حساب و اعتبار (Billing) – ۶ ابزار

`paas_show_credit` (اعتبار و هزینهٔ روزانه، در صورت تمایل به تفکیک اپلیکیشن)، `paas_show_the_credit_chart`، `paas_list_usage_by_namespace` و `paas_list_usage_by_deployment` فقط‌خواندنی‌اند. `paas_claim_a_gift` یک کد هدیه را اعمال می‌کند و هزینه‌دار نیست. `paas_charge_the_wallet` هزینه‌دار و منسوخ (deprecated) است.

### حساب کاربری (Account) – ۸ ابزار

namespaceها (پروژه‌ها): `paas_list_my_namespaces`، `paas_create_a_namespace`، `paas_delete_a_namespace` (مخرب؛ آن را از همهٔ کلاسترها حذف می‌کند). کلیدهای API: `paas_list_api_keys`، `paas_create_an_api_key`، `paas_update_an_api_key`، `paas_delete_an_api_key` (مخرب). `paas_get_user_settings` دسترسی به منوها و قابلیت‌های پلتفرم را برمی‌گرداند.

### رجیستری‌ها (Registries) – ۴ ابزار

اطلاعات ورود به رجیستری‌های خصوصی کانتینر: `paas_list_registries`، `paas_get_a_registry`، `paas_create_a_registry` و `paas_delete_a_registry` (مخرب).

### کنترل نسخه (Git) (Source control) – ۱۲ ابزار

GitHub: `paas_start_the_github_redirect`، `paas_complete_the_github_callback`، `paas_list_github_repositories`، `paas_list_github_branches`، `paas_disconnect_github` (مخرب). سرورهای Git خصوصی: `paas_list_private_git_accounts`، `paas_get_a_private_git_account`، `paas_create_a_private_git_account`، `paas_update_a_private_git_account`، `paas_list_private_git_repositories`، `paas_list_private_git_branches`، `paas_delete_a_private_git_account` (مخرب).

### سیستم (System) – ۱ ابزار

`paas_show_healthcheck` پیام‌های تعمیر و نگهداری و پیام‌های عمومی پلتفرم را برمی‌گرداند. وقتی همه‌چیز با هم خطا می‌دهد به کار می‌آید.

## ابزارهای سطح‌بالای کاربردی

- `parspack_account_overview`: اپلیکیشن‌های PaaS شما را با phase، آمادگی، تعداد replica و دامنه‌ها کنار بقیهٔ محصولات فهرست می‌کند. این ابزار اپلیکیشن‌ها را می‌شمارد، نه deploymentها را.
- `parspack_list_all`: همهٔ صفحه‌های یک فهرست مثل `paas_list_jobs` را می‌گیرد.
- `parspack_find_zone` و `parspack_upsert_dns_record`: وقتی دامنهٔ سفارشی اپلیکیشن روی CDN پارس‌پک است، رکورد DNSای را که به اپلیکیشن اشاره می‌کند اضافه می‌کنند.

`parspack_wait_for_action` فقط مخصوص سرور ابری است؛ برای PaaS با `paas_list_jobs` / `paas_get_a_job` پیگیری کنید یا وضعیت را با `paas_get_application_service_details` به‌طور مکرر بررسی کنید.

## نکات ایمنی

- **هزینه‌دار (۴):** `paas_create_an_application`، `paas_change_resources_v2_supports_disks`، `paas_change_replica_count` و `paas_charge_the_wallet`. این‌ها به `PARSPACK_ALLOW_BILLING=true` نیاز دارند. `paas_claim_a_gift` اعتبار اضافه می‌کند و همیشه در دسترس است.
- **مخرب (۲۱):** خاموش کردن، هر نوع حذف (اپلیکیشن، سرویس اپلیکیشن، ایمیج، بکاپ، config map، secret، سرویس، دامنه، رجیستری، namespace، کلید API، حساب Git خصوصی، وب‌هوک CI/CD)، برگرداندن ایمیج (roll back)، بازگردانی بکاپ، قطع اتصال GitHub، `paas_sync_persistent_volumes` و دو تنظیم نگهداری `paas_set_the_backup_schedule_count` و `paas_set_image_retention_limit` (کم کردن این مقادیر، بکاپ‌های قدیمی یا ایمیج‌هایی را که برای rollback لازم‌اند حذف می‌کند).
- **مجاز به‌طور پیش‌فرض:** ری‌استارت، روشن کردن، دیپلوی دوبارهٔ یک بیلد، تغییر تگ ایمیج و ری‌استارت پادها. این‌ها ممکن است قطعی کوتاهی ایجاد کنند، ولی داده‌ای حذف نمی‌کنند.
- `paas_update_environment_variables` کل مجموعه را جایگزین می‌کند. فهرست کامل متغیرها را بفرستید، نه فقط همانی که تغییر می‌دهید؛ وگرنه بقیه حذف می‌شوند. اول آن‌ها را با `paas_get_environment_variables` بخوانید.
- تغییر سورس و پارامترها (`paas_update_application_source`، `paas_update_application_parameters`، `paas_upgrade_the_application_template`) به‌طور پیش‌فرض فعال است و اپلیکیشن را دوباره دیپلوی می‌کند.
- `paas_get_a_private_git_account`، `paas_get_the_ci_cd_webhook` و `paas_prepare_a_backup_download` فقط‌خواندنی‌اند، ولی ممکن است اطلاعات محرمانه برگردانند (اطلاعات ورود Git، secret وب‌هوک، رمز فایل فشرده).

## نمونه درخواست‌ها

- «کدوم اپ‌های PaaSم آماده نیستن و چرا؟»
  ← از `paas_list_applications`، `paas_list_events` و `paas_get_pod_logs` استفاده می‌کند
- «مصرف CPU و رم اپ n8n من رو توی یک ساعت گذشته نشونم بده.»
  ← از `paas_list_applications`، `paas_list_pods` و `paas_pod_metrics` استفاده می‌کند
- «اپ my-api رو ری‌استارت کن و هر وقت دوباره آماده شد خبرم کن.»
  ← از `paas_restart_an_application` و `paas_get_application_service_details` استفاده می‌کند
- «`LOG_LEVEL=debug` رو به my-api اضافه کن، بدون اینکه بقیهٔ متغیرها تغییر کنن.»
  ← از `paas_get_environment_variables` و `paas_update_environment_variables` استفاده می‌کند
- «api.example.com رو به my-api وصل کن و DNSش رو روی CDN به سمتش بفرست.»
  ← از `paas_list_services`، `paas_add_a_domain_route` و `parspack_upsert_dns_record` استفاده می‌کند

## نکته‌ها

- هر سرویس اپلیکیشن با `applicationServiceKind` (معمولاً `deployment`) و `deploymentConfig` مشخص می‌شود که همان نام deployment است (`metadata.name` در `paas_list_applications`، مثلاً `bdd-n8n-1a2b`).
- خیلی از فراخوانی‌ها `cluster_id` (از `paas_list_zones_data_centers`، `activeClusters[].id`) و هدر `namespace` را می‌گیرند. `PARSPACK_PAAS_NAMESPACE` را تنظیم کنید تا وقتی فراخوانی‌ای namespace نفرستاد، یک مقدار پیش‌فرض داشته باشد.
- احراز هویت: یک توکن bearer (`PARSPACK_API_TOKEN` یا `PARSPACK_PAAS_TOKEN`) یا یک کلید API مربوط به PaaS از بخش *Developer settings* در `PARSPACK_PAAS_API_KEY` که به‌صورت `x-api-key` فرستاده می‌شود.
- ساختن اپلیکیشن سریع پاسخ می‌دهد، ولی اپلیکیشن چند دقیقه بعد آماده می‌شود. آن را با `paas_list_jobs` یا `paas_get_application_service_details` پیگیری کنید و وقتی جابی شکست خورد از `paas_get_job_logs` استفاده کنید.
- پیش از `paas_create_an_application`، پارامترهای الزامی (`parameters`) را از `paas_get_a_template` و مقادیر معتبر CPU و RAM را از `paas_list_allowed_resource_values` بخوانید؛ `paas_get_template_total_cost` قیمت را نشان می‌دهد.
- `paas_change_replica_count` برای اپلیکیشن‌های غیرقابل مقیاس‌دهی یا اپلیکیشن‌هایی که volume پایدار دارند در دسترس نیست.

</div>
