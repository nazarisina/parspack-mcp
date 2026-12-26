<div dir="rtl">

# ایمنی

[English](../en/safety.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

`parspack-audit` فقط می‌خواند و هیچ چیزی را تغییر نمی‌دهد. حالت «اصلاح» یا «اعمال» وجود ندارد. وقتی یک عملیات API مشکلی را حل کند، گزارش آن را به‌صورت فرمان `parspack call …` نشان می‌دهد تا خودتان بررسی و اجرا کنید.

## پنج لایه

هر لایه مستقل کار می‌کند و هر درخواست باید از همهٔ آن‌ها بگذرد.

1. **فهرست مجاز (allowlist).** ممیز فقط می‌تواند ۲۸ عملیات را نام ببرد که همه `GET` هستند (فهرست پایین). برای ممیز چیز دیگری وجود ندارد.
2. **بررسی کاتالوگ.** پیش از اولین درخواست، هر عملیات فهرست مجاز با کاتالوگ API مقایسه می‌شود: وجود دارد، متدش `GET` است، فقط‌خواندنی طبقه‌بندی شده، مخرب و هزینه‌دار نیست، دروازهٔ آرگومان ندارد و در `NEVER_CALL` نیست. هر شکستی اجرا را با کد ۳ متوقف می‌کند.
3. **`NEVER_CALL`.** بعضی نقطه‌ها `GET` هستند ولی برای ممیز امن نیستند: اثر جانبی دارند، راز برمی‌گردانند یا دادهٔ شخصی می‌دهند. این‌ها با نام فهرست شده‌اند و به فهرست ممنوعِ کلاینت API اضافه می‌شوند، پس حتی اگر چیزی آن‌ها را بخواهد رد می‌شوند.
4. **دروازهٔ هسته.** کلاینت مشترک API در حالت فقط‌خواندنی اجرا می‌شود (`PARSPACK_READ_ONLY=true`، کارهای مخرب و هزینه‌دار خاموش، dry run خاموش) و هر عملیاتی را که فقط‌خواندنی طبقه‌بندی نشده رد می‌کند، فارغ از این‌که ممیز چه بخواهد. `PARSPACK_DENY_OPERATIONS` خود شما هم اعمال می‌شود.
5. **نگهبان fetch.** آخرین خط دفاع و مستقل از کاتالوگ: هر درخواست از نگهبانی می‌گذرد که هر چیزی جز `GET`، هر درخواست دارای body و هر نشانی خارج از نشانی‌های پایهٔ شناخته‌شدهٔ پارس‌پک را رد می‌کند. هر رد شدنی اجرا را با کد ۳ متوقف می‌کند. تغییر مسیرها (redirect) هرگز دنبال نمی‌شوند، پس توکن به میزبان دیگری نمی‌رود. نگهبان محدودیت نرخ، سقف درخواست‌ها و مهلت را هم اعمال می‌کند.

هر لایه آزمون خودش را دارد؛ از جمله پویش ایستای کد (هیچ نام عملیاتی بیرون از فهرست مجاز و هیچ فراخوانی شبکه‌ای بیرون از کلاینت نیست)، یک ممیزی کامل روی حساب ساختگی که همهٔ درخواست‌های ثبت‌شده را بررسی می‌کند، و آزمون‌هایی که `POST`، body یا میزبان دیگری به نگهبان می‌فرستند و کد ۳ را انتظار دارند.

## فهرست مجاز (نسخهٔ ۰٫۱)

</div>

<div dir="ltr">

| Product | Operations | Calls |
|---|---|---|
| Cloud Server | `server_list_all_vms`, `server_list_of_all_firewalls_for_a_user`, `server_list_all_ssh_keys`, `server_list_all_snapshots`, `server_list_reserved_ips` | once per account (paged) |
| | `server_list_vm_actions` | once per stopped VM |
| CDN | `cdn_get_service_list` | once per account |
| | `cdn_get_service`, `cdn_index_dns_record`, `cdn_index_dns_sec_status`, `cdn_index_ddos_action`, `cdn_index_hsts`, `cdn_index_min_tls_version`, `cdn_index_https_convertor`, `cdn_index_edge_to_upstream_connection`, `cdn_index_rate_limit_rule`, `cdn_index_firewall_rules`, `cdn_index_ip_reputation`, `cdn_index_modsec_rules`, `cdn_get_ns_records`, `cdn_index_ssl_certificate`, `cdn_index_cache_settings`, `cdn_get_monthly_traffic_usage` | once per zone |
| SSL | `ssl_list_all_ssl_orders` | once per account (paged) |
| Domains | `domain_list_domains` | once per account (paged) |
| | `domain_get_domain_details_by_hash`, `domain_get_name_servers`, `domain_get_whois_protection` | once per domain |

</div>

<div dir="rtl">

## `NEVER_CALL`

| عملیات | دلیل |
|---|---|
| `domain_send_domain_epp_code` | کد مجوز انتقال را برمی‌گرداند (و ممکن است بفرستد) |
| `domain_get_domain_whois_information` | دادهٔ شخصی، و لازم هم نیست |
| `ssl_get_ssl_certificate` | از ارائه‌دهندهٔ SSL می‌خواهد گواهی را بگیرد: اثر جانبی |
| `hosting_generate_backup_download_link`، `hosting_generate_daily_backup_download_link_for_suspended_host`، `hosting_download_database` | لینک دانلود می‌سازند |
| `hosting_get_word_press_admin_url` | لینک ورود برمی‌گرداند |
| `hosting_email_account_messages_list` | لاگ ایمیل |
| `hosting_check_delete_cms` | بخشی از فرایند حذف |
| `paas_prepare_a_backup_download` | لینک و رمز عبور برمی‌گرداند |
| `paas_preview_a_restore`، `paas_start_the_github_redirect`، `paas_get_the_ai_response`، `paas_get_source_code_info` | اثر جانبی دارند یا خارج از محدوده‌اند |
| `paas_get_the_ci_cd_webhook` | راز webhook را برمی‌گرداند |
| `paas_get_pod_logs`، `paas_list_api_keys`، `paas_get_environment_variables` | لاگ، کلید و مقدار رازها |
| `cdn_index_access_log`، `cdn_index_security_log`، `cdn_index_error_log`، `cdn_index_waf_log` | لاگ‌هایی با دادهٔ بازدیدکنندگان |

یک آزمون تضمین می‌کند که فهرست مجاز و `NEVER_CALL` هیچ اشتراکی نداشته باشند.

## چه چیزی خوانده می‌شود و چه چیزی هرگز ذخیره نمی‌شود

ممیز پیکربندی و فراداده را می‌خواند: نام و شناسهٔ منابع، IPها، قاعده‌های فایروال، رکوردهای DNS، تنظیمات زون، تاریخ و وضعیت گواهی‌ها و دامنه‌ها، نام پلن‌ها. لاگ، صندوق ایمیل، اطلاعات تماس WHOIS، dump پایگاه داده، پشتیبان یا محتوای فایل‌ها را نمی‌خواند. از بیرون هم چیزی را بررسی نمی‌کند: نه پویش پورت، نه دست‌دهی TLS و نه پرس‌وجوی DNS؛ هر یافته از پاسخ API می‌آید.

بعضی پاسخ‌های فقط‌خواندنی راز دارند (نقطهٔ گواهی CDN کلید خصوصی را برمی‌گرداند). درون کلاینت API و پیش از آن‌که بقیهٔ کد پاسخی را ببیند، یک پاک‌ساز هر ویژگی با نام `private_key`، `credentials`، `certificate`، `ca_bundle`، `cab`، `password`، `admin_password`، `db_password`، `epp_code`، `secret` یا `token` را در هر عمقی **حذف** می‌کند. پاسخ‌های خام پس از نرمال‌سازی دور ریخته می‌شوند. پس رازها هرگز به قاعده‌ها، گزارش‌ها، فایل `--inventory-out` یا لاگ `--debug` نمی‌رسند.

توکن از هر چیزی که در stdout، stderr و فایل‌ها نوشته می‌شود پاک می‌شود. گزینهٔ `--token` وجود ندارد، پس توکن هرگز در تاریخچهٔ شل یا فهرست پردازه‌ها نمی‌ماند. برچسب گزارش از `--label`، فایل پیکربندی یا نام پروفایل می‌آید، نه از توکن.

## خودتان بررسی کنید

</div>

<div dir="ltr">

```bash
parspack-audit --plan                  # every operation, method, path and how often; no network, no token
parspack-audit --plan -f json
parspack-audit --products cdn --debug  # every request on stderr: operation, method, URL, status, time
```

</div>

<div dir="rtl">

خروجی `--plan` با `Read-only plan: these GET operations are the only ones parspack-audit can call.` شروع می‌شود و برای هر محصول متد، نام عملیات، تعداد تکرار (`account (paged)`، `1 per zone`، `1 per domain`، `1 per stopped VM`) و مسیر را فهرست می‌کند. `--debug` هر درخواست را هنگام ارسال (`→ <operation> GET <url>`) و هر پاسخ را (`← <operation> HTTP 200 in … ms (… bytes)`) نشان می‌دهد؛ بدنهٔ پاسخ هرگز چاپ نمی‌شود و توکن پنهان است، پس می‌توانید لاگ را با دیگران به اشتراک بگذارید. همهٔ خط‌ها باید `GET` به یکی از میزبان‌های API پارس‌پک باشند.

برای مسدود کردن عملیات بیشتر، علاوه بر فهرست‌های داخلی، `PARSPACK_DENY_OPERATIONS` را تنظیم کنید (با کاما، الگوی glob مجاز). داده‌های مسدودشده در گزارش به‌صورت کمبود `denied` دیده می‌شوند و هیچ درخواستی برایشان فرستاده نمی‌شود.

راهی برای دور زدن هر کدام از این‌ها پیدا کرده‌اید؟ لطفاً خصوصی گزارش کنید: [SECURITY.md](https://github.com/nazarisina/parspack-mcp/blob/main/SECURITY.md).

</div>
