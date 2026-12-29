<div dir="rtl">

# تأیید عملیات پرخطر (آماده‌سازی ← تأیید)

[English](../en/confirmation.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

از نسخهٔ 0.2.0، و **به‌طور پیش‌فرض روشن**. یک فراخوانی پرخطر در بار اول اجرا نمی‌شود: یک پیش‌نمایش و یک `confirmation_token` یک‌بارمصرف برمی‌گرداند و هیچ چیزی به پارس‌پک نمی‌فرستد. فقط ابزار `parspack_confirm` آن را اجرا می‌کند، آن هم پس از این‌که کاربر تأیید کرده باشد.

این روند هیچ چیزی را فعال نمی‌کند: [محدودیت‌های ایمنی](safety.md) (`PARSPACK_READ_ONLY`، `PARSPACK_ALLOW_BILLING`، `PARSPACK_ALLOW_DESTRUCTIVE`، `PARSPACK_DENY_OPERATIONS`، `PARSPACK_PRODUCTS`) پیش از صدور پیش‌نمایش و دوباره هنگام تأیید بررسی می‌شوند. فراخوانی مسدود رد می‌شود و هرگز پیش‌نمایش نمی‌گیرد.

## کدام فراخوانی‌ها تأیید لازم دارند

`PARSPACK_CONFIRM_MODE` تعیین می‌کند:

| حالت | نیازمند تأیید |
|---|---|
| `risky` (پیش‌فرض) | فراخوانی‌های هزینه‌دار، فراخوانی‌های مخرب، و دو به‌روزرسانی معمولی که می‌توانند سایت را از کار بیندازند: `domain_update_name_servers` و `paas_update_environment_variables` (کل مجموعه را جایگزین می‌کند). در endpointهای چندمنظوره مقدار آرگومان مهم است: `server_initiate_a_vm_action` با `type=reboot` مستقیم اجرا می‌شود و با `type=power_off` پیش‌نمایش می‌گیرد. |
| `writes` | هر فراخوانی که GET بی‌اثر نیست. |
| `off` | هیچ‌کدام: رفتار نسخهٔ 0.1.x. در [حالت چندمستأجری](multi-tenant.md) مجاز نیست. |

فراخوانی‌ای که `PARSPACK_DRY_RUN` آن را شبیه‌سازی می‌کند پیش‌نمایش تأیید نمی‌گیرد: خروجی dry-run خودش پیش‌نمایش است و چیزی ارسال نمی‌شود.

`parspack_upsert_dns_record` وقتی برنامه‌اش رکوردی را حذف کند (حالت `replace` با رکوردهای کمتر از موجود)، و در حالت `writes` هر وقت چیزی بنویسد، از همین روند عبور می‌کند.

## پیش‌نمایش

</div>

<div dir="ltr">

```json
{
  "confirmation_required": true,
  "confirmation_token": "cfm_7K2M9Q4T8W1X5ZB3D6HN",
  "expires_in_seconds": 300,
  "valid_after_seconds": 3,
  "operation": "server_create_a_new_vm",
  "risk": ["billable"],
  "request": { "method": "POST", "url": "https://my.parspack.com/cserver/api/public/v1/vms", "headers": { "Authorization": "Bearer [REDACTED]" }, "body": { "name": "web-1", "size": "LinuxVPS2" } },
  "quote": { "status": "ok", "currency": "T", "lines": [{ "label": "VM size LinuxVPS2", "amount": 110000, "period": "month" }], "total": 110000, "source_operation": "server_list_all_vm_sizes" },
  "impact": { "summary": "Create a New VM. Spends money: billing starts or an invoice is issued.", "target": null, "notes": ["The VM reboots once 2 to 3 minutes after creation and joins its VPC only then."] },
  "next_step": "STOP. Do not call parspack_confirm yet. …"
}
```

</div>

<div dir="rtl">

- `request`: دقیقاً همان چیزی که ارسال خواهد شد؛ اطلاعات احراز هویت و فیلدهای رازگونهٔ body (گذرواژه، کلید) `[REDACTED]` هستند.
- `quote` (فراخوانی‌های هزینه‌دار): قیمت، از یک عملیات قیمت‌گذاری بی‌اثر. `status` یکی از `ok`، `unavailable` (قیمت خودکار ندارد؛ `suggested_operations` عملیات خواندنی‌ای را که قیمت را نشان می‌دهند فهرست می‌کند) یا `error` (گرفتن قیمت شکست خورد؛ پیام آن آمده) است. قیمت خودکار برای ماشین مجازی جدید و تغییر اندازه، سفارش هاست، اسکن فایل، بکاپ روزانه، تغییر هاست، و ثبت، تمدید و انتقال دامنه وجود دارد.
- `impact.target`: برای فراخوانی‌های PUT، PATCH و DELETE روی منبعی که یک GET با همان مسیر دارد (`DELETE /vms/{id}` ← `GET /vms/{id}`)، خلاصه‌ای کوتاه از چیزی که قرار است تغییر کند: نام، وضعیت، IPها، دامنه.
- `impact.notes`: نکته‌های API زنده که در همان لحظه مهم‌اند (مثلاً این‌که ماشین مجازی تازه یک بار ری‌استارت می‌شود، یا این‌که `paas_update_environment_variables` کل مجموعه را جایگزین می‌کند).

تنها درخواست‌هایی که هنگام آماده‌سازی ارسال می‌شوند همین خواندن‌های بی‌اثر (قیمت و وضعیت فعلی) هستند.

## تأیید و لغو

</div>

<div dir="ltr">

```
parspack_confirm { confirmation_token, user_approval_quote }
parspack_cancel  { confirmation_token }
```

</div>

<div dir="rtl">

`parspack_confirm` به این ترتیب بررسی می‌کند:

1. توکن وجود دارد، منقضی نشده، و متعلق به **همان اطلاعات احراز هویت پارس‌پک** این فراخوانی است. در غیر این صورت: `Unknown or expired confirmation token. Prepare the action again.` (یک پاسخ برای هر سه حالت؛ تلاش با اطلاعات احراز هویت دیگر توکن را مصرف نمی‌کند). بیش از ۵ توکن ناشناخته در دقیقه از یک نشست رد می‌شود.
2. حداقل سن توکن (`PARSPACK_CONFIRM_MIN_AGE_MS`، پیش‌فرض ۳ ثانیه) گذشته است. وگرنه `Too early: …` و توکن معتبر می‌ماند.
3. محدودیت‌های ایمنی هنوز اجازهٔ فراخوانی را می‌دهند (ممکن است نشست فقط‌خواندنی شده باشد یا فهرست ممنوع تغییر کرده باشد).
4. آرگومان‌های ذخیره‌شده هنوز دقیقاً همان درخواستِ پیش‌نمایش‌شده را می‌سازند.
5. توکن حذف می‌شود و **بعد** درخواست ارسال می‌شود: هر توکن فقط یک بار کار می‌کند، حتی اگر درخواست timeout شود. timeout در فراخوانی هزینه‌دار می‌گوید که شاید درخواست اعمال شده باشد؛ پیش از آماده‌سازی دوباره، وضعیت را بخوانید.

`user_approval_quote` باید عین کلمات تأیید کاربر را داشته باشد (۱ تا ۵۰۰ کاراکتر). سرور نمی‌تواند آن را بسنجد و فقط طولش را لاگ می‌کند. هدفش این است که مدلی که از کاربر نپرسیده چیزی برای نوشتن در آن نداشته باشد.

`parspack_cancel` توکن را دور می‌اندازد و همیشه `{"cancelled": true}` برمی‌گرداند.

نشست‌های فقط‌خواندنی (`PARSPACK_READ_ONLY=true`، یا `X-Parspack-Read-Only: true` در حالت چندمستأجری) هرگز چیزی آماده نمی‌کنند؛ بنابراین این دو ابزار را فهرست نمی‌کنند و فراخوانی آن‌ها رد می‌شود.

برای `parspack_upsert_dns_record`، تأیید دوباره رکوردهای زون را می‌خواند و برنامه را فقط وقتی اجرا می‌کند که تغییری نکرده باشد؛ وگرنه `The zone's records changed since the preview. Prepare again.`

## چه چیزی تضمین می‌شود و چه چیزی نه

سرور تضمین می‌کند که هیچ کار پرخطری در فراخوانی اول اجرا نشود، آنچه اجرا می‌شود دقیقاً همان پیش‌نمایش باشد، توکن به اطلاعات احراز هویت گره خورده باشد، منقضی شود و فقط یک بار کار کند، و `parspack_confirm` تنها ابزاری باشد که کارهای پرخطر را اجرا می‌کند.

سرور کاربر را نمی‌بیند، پس نمی‌تواند ثابت کند که مدل از کاربر پرسیده است. دو قابلیت کلاینت این شکاف را می‌بندند:

- **تأیید جداگانه برای هر ابزار.** `parspack_confirm` دارای `destructiveHint: true` و `_meta: {"anthropic/requiresUserInteraction": true}` است؛ Claude Code پیش از اجرای آن از انسان می‌پرسد. در کلاینت‌های دیگر، بقیهٔ ابزارهای پارس‌پک را خودکار مجاز کنید و برای `parspack_confirm` تأیید بخواهید.
- حداقل سن توکن و `user_approval_quote` برای کلاینت‌های بدون تأیید، سرعت‌گیر هستند.

## پیکربندی

| متغیر | پیش‌فرض | |
|---|---|---|
| `PARSPACK_CONFIRM_MODE` | `risky` | `risky`، `writes` یا `off` |
| `PARSPACK_CONFIRM_TTL_SECONDS` | `300` | عمر توکن، ۳۰ تا ۹۰۰ |
| `PARSPACK_CONFIRM_MIN_AGE_MS` | `3000` | زودترین زمان تأیید، ۰ تا ۳۰۰۰۰ |
| `PARSPACK_CONFIRM_MAX_PENDING` | `20` | توکن‌های زندهٔ هر مستأجر |
| `PARSPACK_CONFIRM_SECRET` | تصادفی | کلید اثرانگشت (hex، دست‌کم ۳۲ بایت)، فقط برای چند نسخهٔ سرور |

آماده‌سازی دوبارهٔ همان درخواست، توکن قبلی را جایگزین می‌کند تا توکن کهنه قابل اجرا نماند.

## مهاجرت از 0.1.x

نسخهٔ 0.2.0 یک پیش‌فرض را تغییر می‌دهد. با `PARSPACK_ALLOW_BILLING=true` یا `PARSPACK_ALLOW_DESTRUCTIVE=true`، فراخوانی‌های پرخطری که 0.1.x مستقیم اجرا می‌کرد حالا اول پیش‌نمایش برمی‌گردانند و مدل باید `parspack_confirm` را صدا بزند. برای فراخوانی‌های فقط‌خواندنی و تغییرات معمولی هیچ چیز عوض نمی‌شود.

برای حفظ رفتار قبلی:

</div>

<div dir="ltr">

```bash
PARSPACK_CONFIRM_MODE=off
```

</div>

<div dir="rtl">

اسکریپت‌ها یا agentهایی که ابزارهای پرخطر را در یک قدم صدا می‌زدند یا این متغیر را تنظیم کنند یا قدم دوم را یاد بگیرند: `confirmation_token` را از نتیجه بخوانند، از کاربر بپرسند و بعد `parspack_confirm` را صدا بزنند.

همچنین ببینید: [مدل ایمنی](safety.md) · [حالت چندمستأجری](multi-tenant.md) · [پیکربندی](configuration.md)

</div>
