<div dir="rtl">

# رفع اشکال

[English](../en/troubleshooting.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

دوباره با `--debug` اجرا کنید تا هر درخواست (عملیات، متد، URL، وضعیت، زمان) را در stderr ببینید. توکن پنهان است و بدنهٔ پاسخ‌ها چاپ نمی‌شود، پس می‌توانید لاگ را به اشتراک بگذارید. با `--products <one>` مشکل را به یک محصول محدود کنید.

| نشانه | علت و راه‌حل |
|---|---|
| `No credentials for any selected product. Run parspack login or set PARSPACK_API_TOKEN.` (کد ۴) | توکنی پیدا نشد. `PARSPACK_API_TOKEN` یا یک `PARSPACK_<PRODUCT>_TOKEN` را تنظیم کنید، یا با parspack-cli وارد شوید و پروفایل را با `--profile` انتخاب کنید. |
| `Every selected product answered 401` (کد ۴) | توکن اشتباه، منقضی یا باطل شده است. در پنل توکن تازه بسازید. |
| یک محصول `authentication failed` نشان می‌دهد و بقیه درست کار می‌کنند | توکن آن محصول (`PARSPACK_<PRODUCT>_TOKEN`) اشتباه است، یا توکن مشترک برای آن محصول معتبر نیست. |
| یک محصول `no access (403)` نشان می‌دهد | توکن مجوز خواندن آن محصول را ندارد، یا (در دامنه‌ها) درخواست از نشانی‌ای بیرون از **فهرست IP مجاز** توکن آمده است. مجوزهای خواندن یا IP دستگاه اجراکننده را در پنل اضافه کنید. با `--products` آن محصول را کنار بگذارید، یا با `--strict` اجرا را در این حالت رد کنید. |
| `N checks not available on the current plan` | قابلیت‌هایی از CDN که در پلن زون نیستند (مثلاً WAF در پلن رایگان). خطا نیست و در امتیاز حساب نمی‌شود. |
| `[partial]` بعد از امتیاز | بخشی از داده خوانده نشد: محصول بدون دسترسی، خطای API، سقف درخواست‌ها یا مهلت. بخش پوشش و `notEvaluated` در گزارش JSON می‌گویند چه چیزی و چرا. |
| `Collection stopped at the request budget or deadline` | حساب بزرگ است. `--max-requests` یا `--deadline` را بالا ببرید، یا محصولات را جدا جدا بررسی کنید. |
| `The API answered 429 (rate limited)` | API خواسته آهسته‌تر برویم؛ ممیز نرخ را نصف کرد و دوباره تلاش کرد. دفعهٔ بعد `--rps` یا `--concurrency` را کم کنید. |
| تمام شدن مهلت درخواست‌ها | `--timeout 60` (ثانیه برای هر درخواست) را بالا ببرید، یا `PARSPACK_TIMEOUT_MS=60000` را تنظیم کنید. |
| `No selected product could be audited` (کد ۱) | همهٔ محصولات به دلیلی غیر از 401 شکست خوردند. پیام وضعیت هر محصول را می‌گوید. مسیر شبکه تا API و خروجی `--debug` را بررسی کنید. |
| `Unknown option --foo` (کد ۲) | غلط تایپی؛ پیام نزدیک‌ترین گزینه را پیشنهاد می‌دهد. `parspack-audit --help` همه را فهرست می‌کند. |
| `--deep is not available in this version` (کد ۲) | برای نسخه‌های بعدی برنامه‌ریزی شده است ([محدودیت‌ها](limitations.md)). |
| `Config error at …` (کد ۲) | فایل پیکربندی در آن مسیر کلید ناشناخته، نوع نادرست یا مقدار نامعتبر دارد. [پیکربندی](configuration.md) را ببینید. |
| `… is more than 366 days away; set allowLongWaivers: true to allow it` | استثناها باید دست‌کم سالی یک بار بازبینی شوند. تاریخ نزدیک‌تری بگذارید یا `allowLongWaivers: true` را تنظیم کنید. |
| `Rule selector "x" matches no rule` (کد ۲) | شناسه‌ها و برچسب‌ها را با `parspack-audit --list-rules` بررسی کنید. |
| `"hosting" is not audited by this version` (کد ۲) | هاست و PaaS در نسخهٔ ۰٫۲ می‌آیند. |
| `Profile "x" not found` (کد ۲) | چنین پروفایلی در parspack-cli نیست. `parspack profiles list` آن‌ها را نشان می‌دهد و `PARSPACK_CONFIG_DIR` محل خواندنشان را عوض می‌کند. |
| `Unknown SSL order status "x" was treated as pending` | API وضعیتی برگردانده که ممیز نمی‌شناسد. اگر به معنی صادرشده یا غیرفعال است، آن را به `sslIssuedStatuses` یا `sslInactiveStatuses` اضافه کنید و لطفاً یک issue باز کنید. |
| اعلان‌های `expired_suppression` و `unused_suppression` | استثنایی منقضی شده (و یافته دوباره باز است) یا با هیچ چیزی جور نمی‌شود. آن را به‌روز یا حذف کنید ([نادیده‌گیری و استثنا](suppressions.md)). |
| کد خروج ۳ | نگهبان ایمنی درخواستی را رد کرده است. این نباید هرگز رخ دهد؛ لطفاً با خروجی `--debug` یک issue باز کنید. |
| GitHub code scanning هیچ هشداری نشان نمی‌دهد | فایل لنگر SARIF در مخزن نیست. `.parspack-audit.yml` را commit کنید یا با `--sarif-anchor` فایلی را بدهید که در مخزن هست ([قالب‌های خروجی](outputs.md)). |
| کدهای رنگ در لاگ | از `--no-color` یا `NO_COLOR=1` استفاده کنید؛ وقتی stdout ترمینال نیست رنگ خودبه‌خود خاموش است. |
| خروجی به‌جای گزارش ترمینال JSON است | stdout به pipe رفته، پس پیش‌فرض `json` است. `-f terminal` را بدهید. |
| `parspack-audit: command not found` پس از `npm i -g` | پوشهٔ bin سراسری npm در `PATH` نیست؛ `npm prefix -g` آن را نشان می‌دهد. یا از `npx parspack-auditor` استفاده کنید. |

## هنوز مشکل دارید؟

یک issue باز کنید و فرمان، کد خروج، سیستم‌عامل، نسخهٔ Node.js و خروجی `--debug` (هرگز توکن‌تان را) بگذارید: <https://github.com/nazarisina/parspack-mcp/issues>. برای مشکلات امنیتی [SECURITY.md](https://github.com/nazarisina/parspack-mcp/blob/main/SECURITY.md) را ببینید.

</div>
