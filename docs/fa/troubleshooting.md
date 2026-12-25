<div dir="rtl">

# عیب‌یابی

[English](../en/troubleshooting.md) · [صفحه اصلی مستندات](../../README.fa.md)

اول لاگ دیباگ را روشن کنید: `PARSPACK_DEBUG=true` را تنظیم کنید و لاگ MCP کلاینتتان را ببینید (Claude Desktop: *Settings → Developer → Open logs*؛ Claude Code: `claude --debug` یا `/mcp`). لاگ‌ها فقط به stderr می‌روند، هیچ‌وقت وارد جریان پروتکل MCP نمی‌شوند و توکن شما در آن‌ها پنهان می‌شود.

## سرور اجرا نمی‌شود یا هیچ ابزاری نشان نمی‌دهد

| نشانه | علت و راه‌حل |
|---|---|
| `spawn npx ENOENT` | Node.js در PATH‌ای که کلاینت می‌بیند نیست. Node.js نسخهٔ 18 به بالا (ترجیحاً 20 یا جدیدتر) را نصب و کلاینت را دوباره اجرا کنید. در اپ‌های گرافیکی macOS از مسیر کامل `npx` استفاده کنید (`which npx`). |
| ویندوز: سرور هیچ‌وقت وصل نمی‌شود | بعضی کلاینت‌ها در ویندوز نمی‌توانند `npx` را مستقیم اجرا کنند. از `"command": "cmd", "args": ["/c", "npx", "-y", "https://github.com/nazarisina/parspack-mcp/releases/latest/download/parspack-mcp.tgz"]` استفاده کنید. |
| اجرای اول یک دقیقه طول می‌کشد یا timeout می‌شود | npx در اولین اجرا پکیج را دانلود می‌کند. صبر کنید و دوباره امتحان کنید، یا یک بار به‌صورت سراسری نصبش کنید: `npm install -g https://github.com/nazarisina/parspack-mcp/releases/latest/download/parspack-mcp.tgz` و بعد از `"command": "parspack-mcp"` استفاده کنید. |
| اجرای `npx github:nazarisina/parspack-mcp` با خطای `Permission denied (publickey)` شکست می‌خورد | npm برای آدرس‌های کوتاه `github:` از SSH استفاده می‌کند. به‌جای آن از آدرس release بالا استفاده کنید که به git یا SSH نیازی ندارد. برای build از سورس، مخزن را clone کنید و `npm install && npm run build` را اجرا کنید، بعد کلاینت را به `node /path/to/parspack-mcp/dist/index.js` وصل کنید. |
| `Configuration error: …` روی stderr | یکی از متغیرهای محیطی مقدار نامعتبر دارد (مثلاً `PARSPACK_PRODUCTS=vps`، `PARSPACK_TOOL_MODE=small`، `PARSPACK_HTTP_PORT=abc`). پیام، نام متغیر و مقادیر مجاز را می‌گوید؛ [پیکربندی](configuration.md) را ببینید. |
| فقط حدود 10 ابزار نمایش داده می‌شود | این حالت compact است که وقتی تعداد زیادی عملیات فعال باشد خودکار انتخاب می‌شود. رفتار عادی است؛ [حالت‌های ابزار](tool-modes.md) را ببینید. اگر برای هر عملیات یک ابزار می‌خواهید، `PARSPACK_TOOL_MODE=full` را تنظیم کنید یا `PARSPACK_PRODUCTS` را محدود کنید. |
| یک عملیات وجود ندارد | محدود شده است. عملیات مخرب `PARSPACK_ALLOW_DESTRUCTIVE=true` و عملیات هزینه‌دار `PARSPACK_ALLOW_BILLING=true` لازم دارند، و `PARSPACK_READ_ONLY=true` همهٔ عملیات نوشتنی را پنهان می‌کند. در حالت compact با `include_disabled: true` جست‌وجو کنید تا دلیلش را ببینید. |

## خطاهای API

هر خطایی که دستیار می‌بیند شامل عملیات، کد وضعیت HTTP، متد و URL، یک راهنمایی و پیام خود API است.

| وضعیت | معنی و راه‌حل |
|---|---|
| `Missing PARSPACK_API_TOKEN` | هیچ توکنی تنظیم نشده. در پنل پارس‌پک (*Profile → API*) یک توکن بسازید و `PARSPACK_API_TOKEN` را در بلوک `env` کلاینت تنظیم کنید. |
| 401 Unauthorized | توکن اشتباه، منقضی یا باطل شده است. فاصله یا کوتیشن اضافه را بررسی کنید؛ یک توکن جدید بسازید. |
| 403 Forbidden | توکن معتبر است اما اجازه ندارد: محصول روی حساب شما فعال نیست، توکن دسترسی لازم را ندارد یا IP شما مجاز نیست. `parspack_account_overview` نشان می‌دهد کدام محصولات پاسخ می‌دهند. |
| 404 Not Found | آن id، uuid یا دامنه وجود ندارد (یا مال محصول دیگری است). اول با یک عملیات فهرستی یا `parspack_find_vm` / `parspack_find_zone` پیدایش کنید. |
| 422 Unprocessable | اعتبارسنجی ناموفق بود. خطا فیلدها و پیام‌ها را فهرست می‌کند؛ آرگومان‌ها را اصلاح کنید. `parspack_describe_operation` schema را نشان می‌دهد. |
| 429 Too Many Requests | به محدودیت نرخ درخواست خورده‌اید. خواندن‌های امن به‌طور خودکار دوباره امتحان می‌شوند (با رعایت `Retry-After`)؛ اگر ادامه داشت، سرعت را کم کنید یا `PARSPACK_RETRY_MAX_DELAY_MS` را بالا ببرید. |
| 5xx / timeout | مشکل از سمت پارس‌پک یا شبکه است. خواندن‌ها با backoff دوباره امتحان می‌شوند؛ نوشتن‌ها نه (تا دو بار انجام نشوند)، پس قبل از تکرار یک عملیات نوشتنی، وضعیت منبع را بررسی کنید. برای عملیات کند، `PARSPACK_TIMEOUT_MS` را بالا ببرید. |

## پاسخ‌ها ناقص می‌شوند

پاسخ‌های بزرگ در `PARSPACK_MAX_RESPONSE_CHARS` (پیش‌فرض 50,000) با یک یادداشت کوتاه می‌شوند. از فیلترها یا `per_page` استفاده کنید، هر بار یک صفحه بخواهید یا سقف را بالا ببرید. `parspack_list_all` آیتم‌های یکی‌شده را برمی‌گرداند و اگر در `max_pages` متوقف شود، می‌گوید چطور ادامه دهید.

## پیام‌های فارسی یا انگلیسی

بعضی APIها پیام‌ها را به فارسی برمی‌گردانند. با `PARSPACK_LANG=en` (پیش‌فرض) یا `fa` هدر `Accept-Language` را انتخاب کنید.

## انتقال HTTP

| نشانه | راه‌حل |
|---|---|
| `EADDRINUSE` | پورت اشغال است. از `--port 3001` یا `PARSPACK_HTTP_PORT` استفاده کنید. |
| 401 | `PARSPACK_HTTP_AUTH_TOKEN` تنظیم شده؛ هدر `Authorization: Bearer <token>` را بفرستید. |
| 403 | سرور روی loopback گوش می‌دهد اما هدر `Host` یا `Origin` آدرس loopback نیست (محافظت در برابر DNS rebinding). از طریق `127.0.0.1` / `localhost` وصل شوید. |
| روی `0.0.0.0` اجرا نمی‌شود | گوش‌دادن روی آدرسی غیر از loopback نیازمند `PARSPACK_HTTP_AUTH_TOKEN` (حداقل 16 کاراکتر) است. |
| 405 روی GET `/mcp` | سرور stateless است و روی `/mcp` فقط POST می‌پذیرد. از یک کلاینت Streamable HTTP استفاده کنید. `/healthz` به GET پاسخ می‌دهد. |

## هنوز مشکل دارید؟

یک issue باز کنید و کلاینت، سیستم‌عامل، نسخهٔ Node، تنظیماتی که استفاده می‌کنید (هرگز توکنتان را نگذارید) و لاگ دیباگ را بنویسید: <https://github.com/nazarisina/parspack-mcp/issues>. برای مشکلات امنیتی [SECURITY.md](../../SECURITY.md) را ببینید.

</div>
