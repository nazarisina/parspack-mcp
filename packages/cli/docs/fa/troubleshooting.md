<div dir="rtl">

# رفع اشکال

[English](../en/troubleshooting.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

فرمانی را که شکست خورده دوباره با `--debug` اجرا کنید تا همهٔ درخواست‌ها (متد، URL، وضعیت، مدت، تلاش‌های مجدد) در stderr نمایش داده شوند. توکن‌ها پنهان می‌شوند، پس به اشتراک گذاشتن لاگ امن است.

| نشانه | علت و راه‌حل |
|---|---|
| `error: No credentials …` (کد ۴) | توکنی نیست. `parspack login` را اجرا کنید، `PARSPACK_API_TOKEN` را تنظیم کنید یا با `--profile` پروفایل انتخاب کنید. `parspack whoami --offline` نشان می‌دهد CLI کجا را نگاه می‌کند. |
| `401` / `Unauthenticated` (کد ۴) | توکن اشتباه، منقضی یا باطل شده است. توکن جدید بسازید و دوباره `parspack login` بزنید. |
| `403` روی یک محصول (کد ۴) | توکن به آن محصول دسترسی ندارد. `parspack whoami` محصولات در دسترس را نشان می‌دهد؛ دسترسی توکن را در پنل اصلاح کنید. |
| `403 … Not available on this zone's CDN plan` (کد ۱) | این قابلیت جزو پلن CDN زون نیست؛ پلن را ارتقا دهید یا از آن قابلیت صرف‌نظر کنید. |
| `… is destructive; refusing to run without confirmation in non-interactive mode` (کد ۳) | ترمینالی برای پرسیدن نیست. اگر واقعاً منظورتان همین است، `--yes --allow-destructive` (یا برای فرمان‌های هزینه‌دار `--allow-billing`) اضافه کنید. |
| `… is blocked: denied by PARSPACK_DENY_OPERATIONS` (کد ۳) | فهرست ممنوع شما با این عملیات جور می‌شود. `echo $PARSPACK_DENY_OPERATIONS` را بررسی کنید. |
| `… is blocked: product "x" is not enabled` (کد ۳) | `--products` یا `PARSPACK_PRODUCTS` آن محصول را کنار گذاشته است. |
| `"web" matches 2 VMs` / `Did you mean …` (کد ۲) | نام مبهم است یا فقط بخشی از آن جور می‌شود. نام دقیق یا شناسه‌ای را که در فهرست گزینه‌ها آمده بدهید. |
| `No VM found for "x"` (کد ۱) | VMای با این نام، شناسه یا IP نیست. با `parspack server vm list --all` بررسی کنید. |
| `Dry run: could not resolve "web-1" …` | dry run جست‌وجوی فقط‌خواندنی نام را واقعاً می‌فرستد و همان جست‌وجو شکست خورده است. ادامهٔ پیام علت را می‌گوید (نام ناشناخته، نبود توکن، خطای API). آن را رفع کنید، یا برای پیش‌نمایش بدون جست‌وجو شناسه بدهید. |
| `429 Too Many Requests` | CLI با فاصلهٔ فزاینده دوباره تلاش می‌کند (و `Retry-After` را رعایت می‌کند). در حلقه‌های بزرگ آهسته‌تر بروید یا `PARSPACK_RETRY_MAX_DELAY_MS` را بالا ببرید. |
| timeout | `--timeout 60` (ثانیه) یا `PARSPACK_TIMEOUT_MS` را بالا ببرید. |
| `Cannot read …/config.json` (کد ۲) | فایل پیکربندی JSON معتبر نیست. اصلاحش کنید یا پاکش کنید و دوباره `parspack login` بزنید. |
| ستون‌های جدول با `…` بریده می‌شوند | جدول‌ها اندازهٔ ترمینال را رعایت می‌کنند. برای مقدار کامل `-o json` یا `-o yaml` بگیرید. |
| رنگ یا نویسه‌های عجیب در لاگ‌ها | `--no-color` یا `NO_COLOR=1`؛ وقتی خروجی ترمینال نیست رنگ‌ها خودکار خاموش‌اند. |
| بعد از `npm i -g` پیام `parspack: command not found` | پوشهٔ bin سراسری npm در `PATH` نیست. `npm prefix -g` آن را نشان می‌دهد؛ `bin` آن (لینوکس/macOS) یا خود پوشه (ویندوز) را به `PATH` اضافه کنید. |
| macOS اجرای فایل دانلودشده را مسدود می‌کند | بعد از بررسی `SHA256SUMS`: `xattr -d com.apple.quarantine ./parspack-darwin-arm64` |
| SmartScreen ویندوز دربارهٔ `parspack.exe` هشدار می‌دهد | فایل امضای کد ندارد. آن را با `SHA256SUMS` بررسی کنید یا با npm نصب کنید. |

## هنوز مشکل دارید؟

یک issue باز کنید و فرمان، کد خروج، سیستم‌عامل، روش نصب و خروجی `--debug` را بنویسید (هرگز توکنتان را نگذارید): <https://github.com/nazarisina/parspack-mcp/issues>. برای مشکلات امنیتی [SECURITY.md](https://github.com/nazarisina/parspack-mcp/blob/main/SECURITY.md) را ببینید.

</div>
