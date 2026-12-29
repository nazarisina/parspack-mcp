<div dir="rtl">

# مدل ایمنی

[English](../en/safety.md) · [صفحه اصلی مستندات](../../README.fa.md)

دستیار هوش مصنوعی‌ای که توکن پارس‌پک شما را دارد، هر کاری که توکن اجازه بدهد را می‌تواند انجام دهد. `parspack-mcp` چند لایهٔ محافظ اضافه می‌کند تا کارهای خطرناک به تصمیم صریح خود شما نیاز داشته باشند، نه فقط به اعتمادبه‌نفس مدل.

## تنظیمات اصلی

| تنظیم | پیش‌فرض | چه چیزی را کنترل می‌کند |
|---|---|---|
| `PARSPACK_READ_ONLY=true` | خاموش | فقط عملیات GET بدون اثر جانبی در دسترس است (229 از 490). بر دو تنظیم دیگر اولویت دارد. |
| `PARSPACK_ALLOW_DESTRUCTIVE=true` | خاموش | **71 عملیات مخرب** را فعال می‌کند. |
| `PARSPACK_ALLOW_BILLING=true` | خاموش | **31 عملیات هزینه‌دار** را فعال می‌کند. |
| `PARSPACK_DRY_RUN=true` / `writes` | خاموش | به‌جای ارسال درخواست‌ها، آن‌ها را نمایش می‌دهد (همهٔ درخواست‌ها، یا فقط آن‌هایی که فقط‌خواندنی نیستند). |
| `PARSPACK_PRODUCTS` | همه | محصولاتی که در فهرست نیاورید اصلاً بارگذاری نمی‌شوند. |
| `PARSPACK_DENY_OPERATIONS` | خالی | فهرست نام عملیات یا الگو (`*` و `?`) که با کاما جدا شده‌اند و **همیشه** مسدودند، هر چیز دیگری هم که مجاز باشد. عملیات فقط‌خواندنی را هم می‌شود مسدود کرد. |
| `PARSPACK_CONFIRM_MODE` | `risky` | یک فراخوانی پرخطرِ **مجاز** (هزینه‌دار، مخرب، یا یکی از به‌روزرسانی‌های مختل‌کننده) به‌جای اجرا یک پیش‌نمایش و توکن برمی‌گرداند؛ فقط `parspack_confirm` آن را اجرا می‌کند. `writes` پیش از هر تغییری می‌پرسد و `off` رفتار 0.1.x را برمی‌گرداند. [تأیید عملیات پرخطر](confirmation.md) را ببینید. |

تنظیمات بالا تعیین می‌کنند چه چیزی اصلاً اجرا شود؛ تأیید برای همان‌ها یک قدم دوم اضافه می‌کند و هرگز چیزی را فعال نمی‌کند. با تنظیمات پیش‌فرض، 388 عملیات از 490 عملیات در دسترس است. همه‌چیز به‌جز عملیات مخرب و هزینه‌دار کار می‌کند، از جمله تغییرات معمولی مثل ساختن رکورد DNS، ویرایش قوانین فایروال، ری‌استارت کردن اپلیکیشن‌ها یا نصب افزونه‌های وردپرس.

### محدودسازی چطور کار می‌کند

- در **حالت full** عملیاتی که محدود شده باشد **اصلاً ثبت نمی‌شود** و مدل هرگز آن را نمی‌بیند. اگر مدل باز هم آن نام را صدا بزند، فراخوانی رد می‌شود و تنظیمی که برای فعال‌کردنش لازم است اعلام می‌شود.
- در **حالت compact** عملیات محدودشده در نتایج جست‌وجو نمایش داده نمی‌شوند (مگر با `include_disabled: true`) و `parspack_call_operation` هم آن‌ها را با همان پیام رد می‌کند.
- **ابزارهای سطح‌بالا** همین بررسی‌ها را روی تک‌تک عملیاتی که صدا می‌زنند اعمال می‌کنند. ابزار سطح‌بالا‌ای که به یک عملیات غیرفعال نیاز داشته باشد ثبت نمی‌شود؛ مثلاً `parspack_upsert_dns_record` در حالت فقط‌خواندنی حذف می‌شود.
- ابزارها annotationهای MCP (`readOnlyHint`، `destructiveHint`) دارند، بنابراین کلاینت‌هایی که برای ابزارهای پرخطر تأیید می‌گیرند، می‌توانند این کار را انجام دهند. وقتی تأیید روشن است، `parspack_confirm` تنها ابزاری است که فراخوانی‌های پرخطر را اجرا می‌کند و تنها ابزار با `destructiveHint: true` است؛ در کلاینتتان برای آن تأیید انسانی بخواهید.
- **dry-run هیچ‌وقت محدودیت‌ها را دور نمی‌زند.** عملیاتی که مسدود است، در حالت dry-run هم مسدود می‌ماند.

### فهرست ممنوع (deny list)

`PARSPACK_DENY_OPERATIONS` عملیات مشخصی را قطعاً مسدود می‌کند. این بررسی پیش از همهٔ تنظیمات دیگر انجام می‌شود؛ پس عملیات ممنوع حتی با `PARSPACK_ALLOW_DESTRUCTIVE=true` و `PARSPACK_ALLOW_BILLING=true`، در حالت dry-run و درون ابزارهای سطح‌بالا هم مسدود می‌ماند (مثلاً اگر `cdn_store_dns_record` ممنوع باشد، `parspack_upsert_dns_record` رکورد جدید نمی‌سازد). الگوها به بزرگی و کوچکی حروف حساس نیستند و با کل نام عملیات مقایسه می‌شوند؛ `*` یعنی هر تعداد نویسه و `?` یعنی یک نویسه.

<div dir="ltr">

```bash
# عملیات مخرب به‌طور کلی مجاز، اما حذف VM، زون و هاست و سفارش CDN هرگز
PARSPACK_ALLOW_DESTRUCTIVE=true
PARSPACK_DENY_OPERATIONS="server_destroy_*,cdn_destroy_service,hosting_delete_host,cdn_order"
```

</div>

سرور هنگام شروع، برای الگوهایی که با هیچ عملیاتی جور نمی‌شوند (معمولاً غلط تایپی) در stderr هشدار می‌دهد. نویسه‌های نامعتبر (هر چیزی جز حرف، رقم، `_`، `*` و `?`) با خطای پیکربندی جلوی شروع سرور را می‌گیرند. `parspack-cli` هم از همین متغیر پیروی می‌کند.

## چه چیزی مخرب حساب می‌شود (71)

عملیاتی مخرب است که چیزی را حذف یا بازنویسی کند که به‌سادگی قابل ساخت دوباره نیست، یا سرویسی را از دسترس خارج کند:

- **همهٔ درخواست‌های `DELETE`** (سرورهای مجازی، اسنپ‌شات‌ها، رکوردهای DNS، قوانین فایروال، دیتابیس‌ها، حساب‌های ایمیل، اپلیکیشن‌های PaaS، …)؛
- عملیاتی که نامشان شامل **delete، destroy، remove، uninstall، terminate، purge، restore، rollback، reset، rebuild، power off، shutdown، revoke، disconnect، wipe** است، مثل `server_destroy_an_existing_vm`، `cdn_destroy_cache`، `hosting_reset_host`، `paas_power_off_an_application`، `paas_restore_a_backup`، `paas_roll_back_an_application_image`؛
- موارد اضافه‌شده پس از بررسی دستی:
  - `hosting_restore_backup`، `hosting_terminate_retailer_hosts`، `hosting_suspend_retailer_hosts`: endpointهای GET که یک هاست را بازنویسی یا از دسترس خارج می‌کنند؛
  - `hosting_change_host_password`، `hosting_change_email_account_password` (و عملیات `reset_*_password`): هر کسی که با رمز فعلی کار می‌کند را بیرون می‌گذارند؛
  - `ssl_reissue_certificate_with_new_csr`: گواهی صادرشده را جایگزین می‌کند؛
  - `paas_sync_persistent_volumes`: «persistent volume claimها را می‌سازد، تغییر اندازه می‌دهد یا حذف می‌کند»؛
  - `paas_set_the_backup_schedule_count`، `paas_set_image_retention_limit`: کم‌کردن سقف نگه‌داری باعث حذف بکاپ‌های قدیمی یا imageهایی می‌شود که برای rollback لازم‌اند.

## چه چیزی هزینه‌دار حساب می‌شود (31)

عملیاتی هزینه‌دار است که سفارشی ثبت کند، فاکتوری بسازد یا منبع پولی اضافه کند:

- عملیات غیر GET زیر تگ‌های order / invoice / billing یا مسیرهای `/orders/`: ثبت، تمدید و انتقال دامنه، سفارش هاست و SSL، سفارش پلن CDN، صدور فاکتور، شارژ کیف پول؛
- موارد اضافه‌شده پس از بررسی دستی: `server_create_a_new_vm`، `server_create_new_reserved_ip`، `domain_renew_domain_invoice`، `domain_retry_register_domain`، `domain_retry_transfer_domain`، `hosting_add_addon_domain`، `hosting_start_new_file_scan`، `paas_create_an_application`، `paas_change_resources_v2_supports_disks`، `paas_change_replica_count`.

**هزینه‌دار نیستند:** استعلام قیمت و بررسی‌ها، مثل `hosting_modify_host_cost`، `hosting_daily_backup_order_cost`، `hosting_get_host_order_price`، `domain_show_tld_pricing`، `domain_get_ir_domain_renew_periods` (یک POST که فقط قیمت برمی‌گرداند) و `hosting_check_bulk_promotion_code`. `paas_claim_a_gift` هم اعتبار اضافه می‌کند و چیزی خرج نمی‌کند.

## عملیاتی که بر اساس آرگومان محدود می‌شوند

دو endpoint چندمنظوره ثبت‌شده باقی می‌مانند، اما بعضی از مقادیر آرگومان‌هایشان محدود است. مقادیر مسدود از enum اعلام‌شده حذف می‌شوند و هنگام فراخوانی هم رد می‌شوند:

| ابزار | همیشه مجاز | نیازمند `ALLOW_DESTRUCTIVE` | نیازمند `ALLOW_BILLING` |
|---|---|---|---|
| `server_initiate_a_vm_action` (`type`) | `reboot`، `power_on`، `rename`، `enable_ipv6` | `power_off`، `restore`، `rebuild`، `password_reset`، `disable_backups` | `enable_backups`، `resize`، `snapshot`، `change_backup_policy` |
| `server_initiate_a_reserved_ip_action` (`type`) | `assign` | `unassign` (IP عمومی را از سرور مجازی می‌گیرد) | هیچ‌کدام |

## endpointهای GET که وضعیت را تغییر می‌دهند

شش endpoint از نوع GET اثر جانبی دارند، به همین دلیل `readOnlyHint` نمی‌گیرند و در حالت فقط‌خواندنی پنهان می‌شوند. برای همین حالت فقط‌خواندنی 229 ابزار نشان می‌دهد، در حالی که spec شامل 235 عملیات GET است:

| عملیات | اثر |
|---|---|
| `hosting_restore_backup` | یک بکاپ را روی هاست در حال کار بازگردانی می‌کند (مخرب هم هست) |
| `hosting_terminate_retailer_hosts` | یک هاست نمایندگی را خاتمه می‌دهد (مخرب هم هست) |
| `hosting_suspend_retailer_hosts` | یک هاست نمایندگی را معلق می‌کند (مخرب هم هست) |
| `hosting_activate_retailer_hosts` | یک هاست نمایندگی را دوباره فعال می‌کند |
| `hosting_active_memcached_extension` | Memcached را روی هاست فعال می‌کند |
| `hosting_find_user_cms` | هاست را اسکن می‌کند و سایت‌های وردپرسی پیداشده را ثبت می‌کند |

این عملیات هیچ‌وقت به‌طور خودکار تکرار (retry) نمی‌شوند و `parspack_list_all` هم از اجرای آن‌ها خودداری می‌کند.

## رازها در پاسخ‌ها

بعضی پاسخ‌ها راز دارند: کلید خصوصی گواهی لبهٔ CDN (`cdn_index_ssl_certificate`، PEM با base64)، گذرواژهٔ حساب هاست (`hosting_host_detail`)، گذرواژه‌های مدیر و پایگاه دادهٔ CMS (`hosting_list_cms`، `hosting_get_cms_detail`)، گذرواژهٔ root یک VM (`server_reset_vm_password_using_otp`)، گذرواژهٔ آرشیو پشتیبان PaaS و secret وب‌هوک CI. پیش از رسیدن نتیجهٔ ابزار به مدل، مقدار هر فیلدی که نامش شبیه کلید خصوصی، گذرواژه، secret، توکن، کلید API یا credential باشد در هر عمقی با `"[REDACTED]"` جایگزین می‌شود (کلید می‌ماند)، و هر رشته‌ای که کلید خصوصی PEM داشته باشد، حتی base64 شده، هم همین‌طور. گواهی‌های عمومی (`BEGIN CERTIFICATE`) دیده می‌شوند. پیام‌های خطا هم به همین شکل پاک‌سازی می‌شوند.

`PARSPACK_SHOW_SECRETS=true` این کار را خاموش می‌کند (با یک هشدار در stderr هنگام شروع). فقط برای نشستی به کار ببرید که مدل باید رازی را به شما بدهد.

## حساس، اما محدودنشده

پنهان‌سازی رازها را فقط از روی نام فیلد و محتوای PEM تشخیص می‌دهد. بعضی از عملیات خواندنی اطلاعات محرمانه را با نام‌های معمولی برمی‌گردانند که دیده می‌شوند: `domain_send_domain_epp_code` (کد انتقال دامنه)، `hosting_generate_backup_download_link`، `paas_prepare_a_backup_download` (لینک دانلود و رمز آرشیو)، `hosting_get_word_press_admin_url`، `paas_get_environment_variables` و `paas_list_secrets`. این‌ها در حالت فقط‌خواندنی در دسترس‌اند، چون چیزی را تغییر نمی‌دهند. هر چیزی که مدل بخواند وارد گفت‌وگو می‌شود؛ پس وقتی متن گفت‌وگوها را با دیگران به اشتراک می‌گذارید، این را در نظر داشته باشید.

## محدودیت‌های دسته‌بندی

دسته‌بندی ترکیبی از قواعد heuristic و فهرست‌هایی است که دستی بررسی شده‌اند و در [`packages/core/src/classify.ts`](https://github.com/nazarisina/parspack-mcp/blob/main/packages/core/src/classify.ts) قرار دارند. این یک لایهٔ محافظ است، نه تضمین:

- **به‌روزرسانی‌های معمولی هم می‌توانند چیزی را خراب کنند.** تغییر رکوردهای DNS، قوانین فایروال، نیم‌سرورها، متغیرهای محیطی (`paas_update_environment_variables` کل مجموعه را جایگزین می‌کند) یا نسخهٔ PHP در این مدل «مخرب» حساب نمی‌شود، اما می‌تواند یک سایت را از دسترس خارج کند. از 0.2.0، `domain_update_name_servers` و `paas_update_environment_variables` به هر حال از [تأیید](confirmation.md) عبور می‌کنند و `PARSPACK_CONFIRM_MODE=writes` این را به همهٔ تغییرات گسترش می‌دهد.
- **ممکن است پارس‌پک برای کارهایی هزینه بگیرد که این پروژه آن‌ها را علامت‌گذاری نکرده**، و قیمت‌ها هم ممکن است تغییر کنند.
- spec ممکن است تغییر کند. اگر یک override به عملیاتی اشاره کند که دیگر وجود ندارد، generator خطا می‌دهد؛ اما endpointهای جدید تا وقتی کسی بررسی‌شان نکند، فقط با قواعد heuristic دسته‌بندی می‌شوند.

قوی‌ترین محافظت در سمت پارس‌پک است: **به توکن فقط دسترسی‌هایی را بدهید که واقعاً لازم دارد**، و اگر پنل امکان محدودسازی IP (allowlist) را می‌دهد، از آن استفاده کنید.

## پیکربندی‌های پیشنهادی

| موقعیت | تنظیمات |
|---|---|
| قدم‌های اول، بازبینی (audit)، گزارش‌گیری | `PARSPACK_READ_ONLY=true` |
| کارهای روزمره بدون خطر از دست رفتن داده یا خرج کردن | پیش‌فرض‌ها (بدون فلگ اضافه) |
| برنامه‌ریزی یک تغییر پرخطر | `PARSPACK_DRY_RUN=writes` به‌علاوهٔ فلگی که آن تغییر لازم دارد: درخواست دقیق را ببینید، بعد dry-run را خاموش کنید |
| پاک‌سازی منابع | `PARSPACK_ALLOW_DESTRUCTIVE=true`، ترجیحاً همراه با `PARSPACK_PRODUCTS` محدود به همان محصول، و فقط برای همان نشست |
| سفارش سرویس | `PARSPACK_ALLOW_BILLING=true` فقط برای همان نشست |
| استقرار اشتراکی یا راه‌دور با HTTP | `PARSPACK_READ_ONLY=true`، `PARSPACK_HTTP_AUTH_TOKEN`، پراکسی TLS، توکن با حداقل دسترسی |
| چند کاربر، هر کدام با توکن خودش | [حالت چندمستأجری](multi-tenant.md): `--http --multi-tenant`، راز gateway، بدون توکن سمت سرور |

عادت‌های خوب:

- برای کلاینت چند ورودی جدا تعریف کنید، مثلاً `parspack` (فقط‌خواندنی) و `parspack-admin` (با اجازهٔ عملیات مخرب)، و ورودی admin را فقط وقتی لازم است فعال کنید.
- از دستیار بخواهید **قبل از هر کاری برنامه‌اش را نشان دهد**. پرامپت‌های داخلی (به [حالت‌های ابزار](tool-modes.md#prompts) نگاه کنید) به‌طور پیش‌فرض همین کار را می‌کنند.
- با `PARSPACK_DEBUG=true` یک سابقهٔ کامل (audit trail) از همهٔ درخواست‌ها روی stderr داشته باشید (توکن‌ها پنهان می‌شوند).

</div>
