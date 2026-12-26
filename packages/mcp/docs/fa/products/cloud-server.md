<div dir="rtl">

# سرور ابری

[English](../../en/products/cloud-server.md) · [صفحه اصلی مستندات](../../../README.fa.md) · [همهٔ ابزارهای سرور ابری](../../tools-reference.fa.md#سرور-ابری)

سرور ابری پارس‌پک ماشین مجازی (VM) در اختیارتان می‌گذارد، همراه با IP رزروشده، فایروال، شبکهٔ خصوصی (VPC)، اسنپ‌شات و بکاپ. parspack-mcp یک پروژهٔ غیررسمی است و این API را به شکل ابزارهایی با پیشوند `server_` روی آدرس پایهٔ `https://my.parspack.com/cserver` در اختیار می‌گذارد.

در مجموع ۴۴ ابزار وجود دارد: ۲۴ فقط‌خواندنی، ۹ مخرب و ۲ هزینه‌دار. با تنظیمات پیش‌فرض ۳۳ ابزار فعال است (۴۴ منهای ۹ مخرب منهای ۲ هزینه‌دار). دو ابزار عملیاتی فعال می‌مانند، ولی بعضی از مقادیر آرگومان‌هایشان محدود شده است (بخش [نکات ایمنی](#نکات-ایمنی) را ببینید).

## چه کارهایی می‌توانید انجام دهید

### ماشین‌های مجازی (VMs) – ۷ ابزار

فهرست گرفتن، مشاهدهٔ جزئیات، ساختن و حذف ماشین‌های مجازی. `server_list_all_vms` ماشین‌ها را فهرست می‌کند (صفحه‌بندی‌شده و با فیلتر نام دقیق) و `server_retrieve_an_existing_vm` یک ماشین را همراه با اندازه، منطقه، ایمیج و شبکه‌هایش برمی‌گرداند. `server_create_a_new_vm` (هزینه‌دار) به `region`، `size` و `image` نیاز دارد و می‌تواند کلیدهای SSH، VPC، IPv6 و `user_data` مربوط به cloud-init را هم بگیرد. `server_destroy_an_existing_vm` (مخرب) یک ماشین را حذف می‌کند. نماهای فقط‌خواندنی مخصوص هر ماشین: `server_list_backups_for_a_vm`، `server_list_snapshots_for_a_vm` و `server_retrieve_daily_traffic_usage_for_a_vm`.

### عملیات ماشین مجازی (VM Actions) – ۴ ابزار

`server_initiate_a_vm_action` تنها راه انجام عملیات روشن/خاموش و نگهداری است: ری‌بوت، روشن و خاموش کردن، تغییر نام، تغییر اندازه، اسنپ‌شات، نصب مجدد (rebuild)، بازگردانی، بازنشانی رمز عبور، IPv6 و تنظیمات بکاپ. اینکه کدام مقادیر `type` را می‌توانید بفرستید به فلگ‌های ایمنی بستگی دارد (پایین‌تر را ببینید). `server_list_vm_actions` و `server_retrieve_a_vm_action` عملیات یک ماشین را نشان می‌دهند. `server_reset_vm_password_using_otp` (مخرب) رمز root را با یک کد OTP بازنشانی می‌کند.

### اکشن‌ها (Actions) – ۲ ابزار

`server_list_actions` همهٔ اکشن‌های حساب را فهرست می‌کند و `server_retrieve_an_action` یک اکشن را با شناسه‌اش برمی‌گرداند. از این دو برای دیدن اتفاقات اخیر استفاده کنید، یا برای پیگیری اکشنی که نمی‌دانید مربوط به کدام ماشین است.

### ایمیج‌ها (Images)، اندازه‌ها (Sizes) و مناطق (Regions) – هرکدام ۱ ابزار

کاتالوگی که پیش از ساختن یا تغییر اندازهٔ ماشین لازم دارید: `server_list_all_images` (ایمیج‌های سیستم‌عامل و ایمیج‌های خصوصی)، `server_list_all_vm_sizes` (اندازه‌های موجود ماشین) و `server_list_all_data_center_regions`.

### اسنپ‌شات‌ها (Snapshots) – ۳ ابزار

`server_list_all_snapshots` و `server_get_snapshot` اسنپ‌شات‌های حساب را نشان می‌دهند. `server_delete_snapshot` (مخرب) یک اسنپ‌شات را حذف می‌کند. اسنپ‌شات با `server_initiate_a_vm_action` و `type: snapshot` ساخته می‌شود (هزینه‌دار).

### IPهای رزروشده (Reserved IPs) – ۴ ابزار، و عملیات IP رزروشده (Reserved IP Actions) – ۲ ابزار

IPهای رزروشده آدرس‌های عمومی ثابتی هستند که می‌توانید بین ماشین‌ها جابه‌جایشان کنید. `server_list_reserved_ips` و `server_retrieve_reserved_ip` فقط‌خواندنی‌اند. `server_create_new_reserved_ip` (هزینه‌دار) یک IP می‌سازد که یا به یک ماشین اختصاص داده می‌شود یا در یک منطقه رزرو می‌ماند، و `server_delete_reserved_ip` (مخرب) آن را آزاد می‌کند. `server_initiate_a_reserved_ip_action` یک IP را به ماشین وصل یا از آن جدا می‌کند و `server_retrieve_a_reserved_ip_action` نتیجه را پیگیری می‌کند.

### فایروال‌ها (Firewalls) – ۹ ابزار

فایروال‌های ابری قوانین ورودی و خروجی را گروه‌بندی می‌کنند و روی ماشین‌ها اعمال می‌کنند. `server_list_of_all_firewalls_for_a_user` و `server_retrieve_an_existing_firewall` فقط‌خواندنی‌اند. `server_create_a_new_firewall`، `server_update_a_firewall`، `server_add_vms_to_a_firewall` و `server_add_rules_to_firewall` به‌طور پیش‌فرض فعال‌اند. حذف کردن هر چیزی مخرب حساب می‌شود: `server_delete_a_firewall`، `server_remove_vms_from_a_firewall` و `server_remove_rules_from_firewall`.

### کلیدهای SSH (SSH Keys) – ۵ ابزار

مدیریت کلیدهای عمومی‌ای که می‌توان در ماشین‌های جدید قرار داد: `server_list_all_ssh_keys`، `server_retrieve_ssh_key`، `server_create_ssh_key` و `server_update_ssh_key` (کلیدها با شناسه یا fingerprint مشخص می‌شوند). `server_delete_ssh_key` مخرب است.

### شبکه‌های خصوصی (VPCs) – ۵ ابزار

شبکه‌های خصوصی برای ماشین‌هایتان. `server_list_all_vpcs`، `server_retrieve_an_existing_vpc` و `server_list_the_member_resources_of_a_vpc` فقط‌خواندنی‌اند، `server_create_a_new_vpc` به‌طور پیش‌فرض فعال است و `server_delete_a_vpc` مخرب است.

## ابزارهای سطح‌بالای کاربردی

- `parspack_find_vm`: پیدا کردن ماشین مجازی با نام (دقیق یا بخشی از آن، بدون حساسیت به حروف کوچک و بزرگ)، شناسه یا آدرس IP، از جمله IP رزروشده‌ای که به آن وصل است. هر وقت کاربر به‌جای شناسه، اسم ماشین را گفت از این ابزار استفاده کنید.
- `parspack_wait_for_action`: وضعیت یک اکشن را آن‌قدر بررسی می‌کند تا تمام شود، خطا بدهد یا مهلتش سر برسد. برای عملیات ماشین `vm_id`، برای عملیات IP رزروشده `reserved_ip` و برای endpoint اکشن‌های کل حساب هیچ‌کدام را نفرستید.
- `parspack_list_all`: همهٔ صفحه‌های یک فهرست را می‌گیرد (مثلاً `server_list_all_vms` یا `server_list_reserved_ips`) و آیتم‌ها را یکجا برمی‌گرداند.
- `parspack_account_overview`: خلاصه‌ای در یک فراخوانی که تعداد ماشین‌ها، وضعیت و IPهایشان را کنار بقیهٔ محصولات نشان می‌دهد.

## نکات ایمنی

دسترسی به `server_initiate_a_vm_action` بر اساس مقدار `type` محدود می‌شود (🎚️):

| `type` | پیش‌نیاز |
|---|---|
| `reboot`, `power_on`, `rename`, `enable_ipv6` | هیچ؛ همیشه مجاز است |
| `power_off`, `restore`, `rebuild`, `password_reset`, `disable_backups` | `PARSPACK_ALLOW_DESTRUCTIVE=true` |
| `enable_backups`, `resize`, `snapshot`, `change_backup_policy` | `PARSPACK_ALLOW_BILLING=true` |

مقادیر محدودشده از enum اعلام‌شده حذف می‌شوند؛ یعنی تا وقتی فلگ مربوط روشن نباشد، دستیار اصلاً آن‌ها را نمی‌بیند و اگر هم فرستاده شوند، هنگام فراخوانی رد می‌شوند.

`server_initiate_a_reserved_ip_action` هم به همین شکل محدود شده است: `assign` همیشه مجاز است، ولی `unassign` به `PARSPACK_ALLOW_DESTRUCTIVE=true` نیاز دارد، چون IP عمومی را از ماشینی که با آن سرویس می‌دهد می‌گیرد.

نکات دیگر:

- ساختن ماشین مجازی (`server_create_a_new_vm`) و ساختن IP رزروشده (`server_create_new_reserved_ip`) هزینه‌دارند.
- هر `DELETE` مخرب است، از جمله حذف قانون یا ماشین از فایروال. ویرایش‌هایی که حذف نیستند (`server_update_a_firewall` و `server_add_rules_to_firewall`) به‌طور پیش‌فرض فعال‌اند و باز هم ممکن است دسترسی شما را به ماشین قطع کنند؛ پیش از تأیید، آن‌ها را بازبینی کنید.
- برای گشت‌وگذار و بررسی، `PARSPACK_READ_ONLY=true` فقط همان ۲۴ ابزار فقط‌خواندنی را باقی می‌گذارد. اگر می‌خواهید روشن و خاموش کردن را مدیریت کنید ولی هزینه‌ای نشود، `PARSPACK_ALLOW_DESTRUCTIVE=true` را تنظیم کنید و `PARSPACK_ALLOW_BILLING` را خاموش بگذارید.

## نمونه درخواست‌ها

- «کدوم از ماشین‌هام خاموشن و IP عمومی‌شون چیه؟»
  ← از `server_list_all_vms` (یا `parspack_account_overview`) استفاده می‌کند
- «ماشین web-01 رو ری‌بوت کن و هر وقت بالا اومد خبرم کن.»
  ← از `parspack_find_vm`، `server_initiate_a_vm_action` (`type: reboot`) و `parspack_wait_for_action` استفاده می‌کند
- «IP 203.0.113.25 مال کدوم سروره؟»
  ← از `parspack_find_vm` استفاده می‌کند
- «یه ماشین به اسم staging-api با کوچک‌ترین اندازه و اوبونتو بساز و کلید SSH من به اسم laptop-key رو روش بذار.»
  ← از `server_list_all_vm_sizes`، `server_list_all_images`، `server_list_all_data_center_regions`، `server_list_all_ssh_keys`، `server_create_a_new_vm` (هزینه‌دار) و `parspack_wait_for_action` استفاده می‌کند
- «IP رزروشدهٔ 192.0.2.10 رو ببر روی ماشین db-02.»
  ← از `parspack_find_vm`، `server_initiate_a_reserved_ip_action` (`type: assign`، `vm_id`) و `parspack_wait_for_action` استفاده می‌کند

## نکته‌ها

- بیشتر ابزارها `id` ماشین را می‌گیرند. آن را از `server_list_all_vms` یا `parspack_find_vm` به دست بیاورید؛ کاربر معمولاً فقط اسم یا IP ماشین را می‌داند.
- عملیات و ساخت ماشین ناهمگام (asynchronous) هستند: پاسخ شامل شناسهٔ اکشن است (یا ماشینی که هنوز در حال ساخت است). پاسخ 202 فقط یعنی درخواست پذیرفته شده است. نتیجه را با `parspack_wait_for_action` پیگیری کنید.
- فهرست‌ها با `page` و `per_page` صفحه‌بندی می‌شوند (پیش‌فرض ۲۰). برای گرفتن همه‌چیز از `parspack_list_all` استفاده کنید.
- `resize` به `size` (و `disk`)، `rebuild` به `image` و `rename` و `snapshot` به `name` نیاز دارند. اول اندازه‌ها و ایمیج‌های معتبر را پیدا کنید.
- ابزارهای IP رزروشده خودِ آدرس IP را به‌عنوان `reservedIp` می‌گیرند؛ برای وصل کردن، `vm_id` ماشین مقصد هم لازم است.

</div>
