<div dir="rtl">

# پیکربندی

[English](../en/configuration.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

`parspack-mcp` با متغیرهای محیطی پیکربندی می‌شود که در بلوک `env` کلاینت MCP تنظیم می‌کنید، به‌علاوهٔ چند پرچم CLI برای انتخاب ترنسپورت. اگر مقداری نامعتبر باشد، سرور همان هنگام راه‌اندازی متوقف می‌شود و پیام روشنی در stderr چاپ می‌کند.

متغیرهای بولی مقادیر `true/false`، `1/0`، `yes/no` و `on/off` را می‌پذیرند (بدون حساسیت به حروف بزرگ و کوچک). متغیری که تنظیم نشده یا خالی باشد یعنی مقدار پیش‌فرض.

<a id="credentials"></a>

## اطلاعات احراز هویت

`<PRODUCT>` یکی از این مقادیر است: `SERVER`، `CDN`، `SSL`، `DOMAIN`، `HOSTING`، `PAAS`.

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `PARSPACK_API_TOKEN` | ندارد | Bearer token که برای همهٔ محصولات استفاده می‌شود. هنگام فراخوانی ابزار لازم است، نه هنگام راه‌اندازی. اگر پیشوند `Bearer ` را هم همراهش paste کرده باشید نادیده گرفته می‌شود. |
| `PARSPACK_<PRODUCT>_TOKEN` | ندارد | Bearer token برای یک محصول. برای آن محصول جای `PARSPACK_API_TOKEN` را می‌گیرد، مثلاً `PARSPACK_CDN_TOKEN`. |
| `PARSPACK_PAAS_API_KEY` | ندارد | کلید API بخش *Developer settings* برای PaaS که در هدر `x-api-key` فرستاده می‌شود. وقتی `PARSPACK_PAAS_TOKEN` تنظیم نشده باشد استفاده می‌شود و برای PaaS بر `PARSPACK_API_TOKEN` مشترک اولویت دارد. |

ترتیب انتخاب برای هر فراخوانی: توکن محصول ← کلید API محصول (فقط PaaS) ← توکن مشترک. اگر هیچ‌کدام تنظیم نشده باشد، ابزار خطایی برمی‌گرداند که نام متغیرهای لازم را می‌گوید.

سرور هیچ‌وقت توکن را در خروجی ابزارها قرار نمی‌دهد. همهٔ توکن‌های پیکربندی‌شده را از پاسخ‌های API، پیام‌های خطا، خروجی dry-run و لاگ‌های debug پاک می‌کند.

<a id="products-and-endpoints"></a>

## محصولات و endpointها

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `PARSPACK_PRODUCTS` | هر شش محصول | فهرست محصولاتی که بارگذاری می‌شوند، جداشده با ویرگول: `server,cdn,ssl,domain,hosting,paas`. نام ناشناخته خطا محسوب می‌شود. |
| `PARSPACK_BASE_URL_<PRODUCT>` | از spec | آدرس پایهٔ (base URL) یک محصول را عوض می‌کند، مثلاً `PARSPACK_BASE_URL_CDN=https://my.parspack.com/cdnapi`. باید با `http(s)://` شروع شود. برای محیط staging یا پراکسی کاربرد دارد. |
| `PARSPACK_PAAS_NAMESPACE` | ندارد | مقدار پیش‌فرض هدر `namespace` که بیشتر عملیات PaaS می‌پذیرند؛ وقتی در فراخوانی مقداری داده نشود استفاده می‌شود. (به‌طور کلی، `PARSPACK_<PRODUCT>_<HEADER>` برای هر پارامتر هدر یک مقدار پیش‌فرض تعیین می‌کند.) |
| `PARSPACK_LANG` | `en` | در هدر `Accept-Language` فرستاده می‌شود. برای گرفتن پیام‌های فارسی از API مقدار `fa` را بگذارید. |

آدرس‌های پایهٔ پیش‌فرض: سرور ابری `https://my.parspack.com/cserver`، CDN `https://my.parspack.com/cdnapi`، SSL `https://my.parspack.com/sslv2`، دامنه و هاست `https://my.parspack.com`، PaaS `https://my.parspack.com/api/paas`.

<a id="safety"></a>

## ایمنی

مدل کامل در [مدل ایمنی](safety.md) توضیح داده شده است.

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `PARSPACK_READ_ONLY` | `false` | `true`: فقط عملیات GET بی‌اثر در دسترس‌اند. بر هر دو پرچم `ALLOW` اولویت دارد. |
| `PARSPACK_ALLOW_DESTRUCTIVE` | `false` | `true`: عملیات مخرب را فعال می‌کند (حذف، خاموش‌کردن، rebuild، بازگردانی، ریست، تغییر رمز عبور و …). |
| `PARSPACK_ALLOW_BILLING` | `false` | `true`: عملیاتی را که هزینه دارند فعال می‌کند (سفارش، ثبت دامنه، تمدید، ساخت ماشین مجازی جدید، تغییر مقیاس و …). |
| `PARSPACK_DRY_RUN` | `false` | `true` (یا `all`): هیچ چیزی ارسال نمی‌شود؛ هر فراخوانی درخواستی را که قرار بود بفرستد برمی‌گرداند (متد، URL، هدرها با اطلاعات احراز هویت پنهان‌شده، body از نوع JSON). `writes`: درخواست‌های GET بی‌اثر واقعاً ارسال می‌شوند و بقیه شبیه‌سازی می‌شوند؛ این حالت به ابزارهای سطح‌بالایی مثل `parspack_upsert_dns_record` اجازه می‌دهد تغییر را بر اساس داده‌های واقعی برنامه‌ریزی کنند. محدودیت‌های ایمنی در حالت dry-run هم اعمال می‌شوند. |
| `PARSPACK_DENY_OPERATIONS` | خالی | نام عملیات یا الگو (`*` و `?`) جداشده با کاما، مثلاً `server_destroy_*,cdn_order`. عملیات منطبق همیشه و پیش از همهٔ تنظیمات دیگر مسدود می‌شوند (حتی عملیات فقط‌خواندنی و حتی درون ابزارهای سطح‌بالا). الگوهایی که با هیچ عملیاتی جور نشوند هنگام شروع در stderr گزارش می‌شوند. [فهرست ممنوع](safety.md#فهرست-ممنوع-deny-list) را ببینید. |

<a id="confirmation"></a>

## تأیید (آماده‌سازی ← تأیید)

از نسخهٔ 0.2.0. روند کامل در [تأیید عملیات پرخطر](confirmation.md) آمده است.

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `PARSPACK_CONFIRM_MODE` | `risky` | `risky`: فراخوانی‌های هزینه‌دار، مخرب و چند فراخوانی مختل‌کننده (`domain_update_name_servers`، `paas_update_environment_variables`) اجرا نمی‌شوند؛ یک پیش‌نمایش و یک `confirmation_token` برمی‌گردانند و چیزی ارسال نمی‌کنند. فقط `parspack_confirm` آن‌ها را اجرا می‌کند. `writes`: هر فراخوانی غیر فقط‌خواندنی همین‌طور است. `off`: رفتار نسخهٔ 0.1.x (اجرای مستقیم). حالت چندمستأجری `off` را نمی‌پذیرد. |
| `PARSPACK_CONFIRM_TTL_SECONDS` | `300` | عمر توکن تأیید، ۳۰ تا ۹۰۰ ثانیه. |
| `PARSPACK_CONFIRM_MIN_AGE_MS` | `3000` | زودترین زمان تأیید پس از پیش‌نمایش، ۰ تا ۳۰۰۰۰ میلی‌ثانیه (`0` غیرفعال می‌کند). جلوی این را می‌گیرد که مدل پیش‌نمایش و تأیید را در یک نفس انجام دهد. |
| `PARSPACK_CONFIRM_MAX_PENDING` | `20` | تعداد توکن‌های زندهٔ هر مستأجر؛ بیشتر از این، قدیمی‌ترین حذف می‌شود. |
| `PARSPACK_CONFIRM_SECRET` | تصادفی برای هر پردازه | کلید ساخت شناسهٔ مستأجر و اثرانگشت اطلاعات احراز هویت، دست‌کم ۳۲ بایت به‌صورت hex (`openssl rand -hex 32`). فقط وقتی لازم است که چند نسخهٔ سرور باید با هم هماهنگ باشند. |

**تغییر پیش‌فرض در 0.2.0:** `PARSPACK_CONFIRM_MODE=risky` در همهٔ ترنسپورت‌ها اعمال می‌شود. اگر با `PARSPACK_ALLOW_BILLING=true` یا `PARSPACK_ALLOW_DESTRUCTIVE=true` کار می‌کنید، این فراخوانی‌ها حالا اول یک پیش‌نمایش برمی‌گردانند. برای رفتار 0.1.x مقدار `PARSPACK_CONFIRM_MODE=off` را بگذارید (در حالت چندمستأجری مجاز نیست).

<a id="tool-mode"></a>

## حالت ابزار

[حالت‌های ابزار](tool-modes.md) را ببینید.

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `PARSPACK_TOOL_MODE` | `auto` | `full`: یک ابزار برای هر عملیات به‌علاوهٔ ابزارهای سطح‌بالا. `compact`: متا-ابزارهای search / describe / call / list-products به‌علاوهٔ ابزارهای سطح‌بالا. `auto`: اگر تعداد ابزارهای تولیدشده‌ای که فعال می‌شوند حداکثر `PARSPACK_AUTO_MAX_TOOLS` باشد `full`، در غیر این صورت `compact`. |
| `PARSPACK_AUTO_MAX_TOOLS` | `100` | آستانهٔ حالت `auto`. با `0` همیشه compact انتخاب می‌شود و با یک عدد بزرگ همیشه full. |

<a id="requests"></a>

## درخواست‌ها

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `PARSPACK_TIMEOUT_MS` | `30000` | مهلت زمانی هر تلاش HTTP، به میلی‌ثانیه. |
| `PARSPACK_MAX_RETRIES` | `3` | تعداد تلاش مجدد در صورت 429/502/503/504 برای درخواست‌های idempotent (۰ تا ۱۰). بخش [تلاش مجدد](#retries) را ببینید. |
| `PARSPACK_RETRY_BASE_MS` | `500` | تأخیر پایهٔ backoff نمایی، به میلی‌ثانیه. |
| `PARSPACK_RETRY_MAX_DELAY_MS` | `30000` | بیشترین زمان انتظار بین دو تلاش. اگر `Retry-After` از این مقدار بیشتر باشد، صبر نمی‌شود و خطا همراه با راهنمایی برگردانده می‌شود. |
| `PARSPACK_MAX_RESPONSE_CHARS` | `200000` | پاسخ‌های طولانی‌تر پیش از رسیدن به مدل کوتاه می‌شوند (همراه با یک یادداشت). ابزارهای فهرست‌گیری سطح‌بالا به‌جای نصفه بریدن JSON، تعدادی از آیتم‌ها را کنار می‌گذارند. |
| `PARSPACK_MAX_RESPONSE_BYTES` | `16777216` | بزرگ‌ترین بدنهٔ پاسخ API که خوانده می‌شود (۱۶ مگابایت). بدنهٔ بزرگ‌تر با یک خطا و راهنمایی رها می‌شود تا یک پاسخ بی‌انتها حافظه را پر نکند. |
| `PARSPACK_DEBUG` | `false` | `true`: هر درخواست، وضعیت پاسخ، مدت زمان، تلاش مجدد و فراخوانی ابزار را با توکن‌های پنهان‌شده در **stderr** لاگ می‌کند. از stdout هرگز استفاده نمی‌شود، چون در حالت stdio پروتکل MCP از آن عبور می‌کند. |
| `PARSPACK_SHOW_SECRETS` | `false` | رازهای پاسخ‌های API پیش از رسیدن نتیجهٔ ابزار به مدل با `"[REDACTED]"` جایگزین می‌شوند: مقدار فیلدهایی که نامشان شبیه کلید خصوصی، گذرواژه، secret، توکن، کلید API یا credential است، و هر کلید خصوصی PEM (حتی base64 شده) در هر رشته. مثال: کلید خصوصی گواهی لبهٔ CDN، گذرواژهٔ حساب هاست در `hosting_host_detail`، گذرواژهٔ پایگاه دادهٔ CMS. گواهی‌های عمومی دیده می‌شوند. `true` آن‌ها را بی‌پرده برمی‌گرداند و هنگام شروع یک هشدار در stderr می‌نویسد؛ فقط وقتی به کار ببرید که مدل واقعاً به راز نیاز دارد. |

<a id="retries"></a>

### تلاش مجدد

فقط درخواست‌هایی که تکرارشان بی‌خطر است دوباره ارسال می‌شوند؛ با backoff نمایی و jitter (یک تأخیر تصادفی بین d/2 و d که در آن d = base × 2^attempt و سقف دارد)، یا دقیقاً به اندازهٔ `Retry-After` که API می‌فرستد:

- درخواست‌های GET بی‌اثر: در 429، 502، 503، 504؛
- PUT و DELETE: فقط در 429 و 503، که سرور اعلام می‌کند درخواست را پردازش نکرده است (ممکن است پشت یک 502/504 از gateway درخواستی باشد که اعمال شده، و چند endpoint از نوع PUT در واقع اکشن‌اند، مثل ری‌استارت)؛
- POST، درخواست‌های GET دارای اثر جانبی و عملیات هزینه‌دار: هرگز.

یک GET بی‌اثر که اتصالش پیش از دریافت هر پاسخی قطع شود (ECONNRESET، ECONNREFUSED، EPIPE، ETIMEDOUT، EAI_AGAIN) هم به همین شکل دوباره امتحان می‌شود. timeout دوباره امتحان نمی‌شود، چون ممکن است سرور هنوز در حال پردازش درخواست باشد. redirectها هرگز دنبال نمی‌شوند تا توکن به نشانی دیگری فرستاده نشود.

<a id="transport"></a>

## ترنسپورت

| متغیر | پرچم | پیش‌فرض | توضیح |
|---|---|---|---|
| `PARSPACK_TRANSPORT` | `--stdio` / `--http` | `stdio` | `stdio` برای کلاینت‌هایی که خودشان سرور را اجرا می‌کنند؛ `http` برای Streamable HTTP. |
| `PARSPACK_HTTP_HOST` | `--host H` | `127.0.0.1` | آدرسی که در حالت HTTP روی آن گوش داده می‌شود. |
| `PARSPACK_HTTP_PORT` | `--port N` | `3000` | پورت در حالت HTTP. با `0` یک پورت آزاد انتخاب می‌شود (و در stderr چاپ می‌شود). |
| `PARSPACK_HTTP_AUTH_TOKEN` | ندارد | ندارد | اگر تنظیم شود (۱۶ کاراکتر یا بیشتر)، هر درخواست HTTP باید هدر `Authorization: Bearer <value>` را بفرستد. برای هر هاستی غیر از loopback اجباری است (در حالت چندمستأجری، مگر با `PARSPACK_HTTP_ALLOW_OPEN=true`). |
| `PARSPACK_MULTI_TENANT` | `--multi-tenant` | `false` | توکن‌ها فقط از هدرهای درخواست می‌آیند، هر درخواست یک مستأجر. فقط HTTP. [حالت چندمستأجری](multi-tenant.md) را ببینید. |

پرچم‌های دیگر: `--help` / `-h` راهنمای استفاده و `--version` / `-v` نسخه را چاپ می‌کند، و `--catalog` کاتالوگ عملیات را به‌صورت JSON (`name`، `product`، `method`، `path`، `server`، `readOnly`، `destructive`، `billable`) چاپ می‌کند و خارج می‌شود. پرچم‌های CLI بر متغیرهای محیطی اولویت دارند.

<a id="multi-tenant-and-rate-limits"></a>

### حالت چندمستأجری و محدودیت نرخ

این متغیرها برای ترنسپورت HTTP هستند. محدودیت‌های نرخ در حالت تک‌مستأجری به‌طور پیش‌فرض خاموش و در حالت چندمستأجری روشن‌اند؛ [حالت چندمستأجری](multi-tenant.md) را ببینید.

| متغیر | پیش‌فرض (تک / چندمستأجری) | توضیح |
|---|---|---|
| `PARSPACK_HTTP_ALLOW_OPEN` | `false` | فقط چندمستأجری: اجازهٔ گوش‌دادن روی آدرس غیر loopback بدون `PARSPACK_HTTP_AUTH_TOKEN`. در این حالت `Authorization: Bearer <token>` به‌عنوان توکن پارس‌پک مستأجر پذیرفته می‌شود. |
| `PARSPACK_CREDENTIAL_HINT` | ندارد / یک متن پیش‌فرض | متن خطایی که وقتی درخواست توکن لازم را نفرستاده نشان داده می‌شود. `<product>` با نام محصول جایگزین می‌شود. |
| `PARSPACK_MAX_WAIT_SECONDS` | `3600` / `120` | سقف `timeout_seconds` در `parspack_wait_for_action`؛ مقدار بیشتر پایین آورده می‌شود و در نتیجه گفته می‌شود. |
| `PARSPACK_RATE_CALLS_PER_MIN` | `0` / `60` | تعداد فراخوانی ابزار برای هر مستأجر در دقیقه (`0` = خاموش). |
| `PARSPACK_RATE_WRITES_PER_MIN` | `0` / `20` | تعداد فراخوانی‌های غیر فقط‌خواندنیِ اجراشده برای هر مستأجر در دقیقه. |
| `PARSPACK_RATE_ANON_PER_MIN` | `0` / `30` | تعداد درخواست هر IP در دقیقه وقتی توکنی فرستاده نشده (بیشتر از آن HTTP 429). |
| `PARSPACK_MAX_CONCURRENT` | `0` / `64` | تعداد درخواست‌های HTTP هم‌زمان در کل پردازه (بیشتر از آن HTTP 503 با `Retry-After: 1`). |
| `PARSPACK_MAX_CONCURRENT_PER_TENANT` | `0` / `4` | تعداد فراخوانی‌های ابزار هم‌زمان برای هر مستأجر. |
| `PARSPACK_TRUST_PROXY` | `false` | IP کلاینت از `X-Real-IP` یا آخرین گام `X-Forwarded-For` خوانده شود. فقط پشت پراکسی‌ای که خودتان کنترل می‌کنید. |

<a id="http-transport"></a>

### ترنسپورت HTTP

</div>

<div dir="ltr">

```bash
npx -y parspack-mcp --http --port 3000
# MCP endpoint: http://127.0.0.1:3000/mcp   health check: GET /healthz
```

</div>

<div dir="rtl">

endpoint اصلی MCP آدرس `http://127.0.0.1:3000/mcp` است و برای health check می‌توانید `GET /healthz` را صدا بزنید.

سرور HTTP بدون حالت (stateless) است: هر POST به `/mcp` با یک نمونهٔ تازه از سرور MCP پاسخ داده می‌شود و پاسخ به‌صورت JSON برمی‌گردد. نه session وجود دارد، نه stream از سمت سرور، و GET/DELETE روی `/mcp` خطای 405 برمی‌گرداند.

**ملاحظات امنیتی.** روی HTTP، سرور برای هر کسی که به پورت دسترسی داشته باشد با توکن پارس‌پک *شما* کار می‌کند.

- **پیش‌فرض روی loopback.** سرور روی `127.0.0.1` گوش می‌دهد، پس فقط پردازه‌های همان ماشین می‌توانند وصل شوند.
- **گوش‌دادن روی آدرس‌های دیگر به توکن نیاز دارد.** سرور روی هیچ آدرس دیگری (مثلاً `0.0.0.0`) اجرا نمی‌شود، مگر این‌که `PARSPACK_HTTP_AUTH_TOKEN` تنظیم شده باشد. از یک مقدار تصادفی و طولانی استفاده کنید، مثلاً `openssl rand -hex 32`. مقایسهٔ توکن در زمان ثابت (constant-time) انجام می‌شود.
- **محافظت در برابر DNS rebinding.** روی آدرس loopback، درخواست‌هایی که هدر `Host` آن‌ها نام loopback نیست یا از یک `Origin` مرورگر غیر loopback می‌آیند، با 403 رد می‌شوند. بنابراین یک صفحهٔ وب مخرب نمی‌تواند از طریق مرورگر شما سرور را کنترل کند.
- **بدون TLS.** سرور فقط HTTP ساده صحبت می‌کند. برای در دسترس گذاشتن آن بیرون از localhost، پشت یک reverse proxy که TLS را terminate می‌کند قرارش دهید، `PARSPACK_HTTP_AUTH_TOKEN` را تنظیم‌شده نگه دارید و هر جا ممکن است آن را با `PARSPACK_READ_ONLY=true` یا یک توکن پارس‌پک با کمترین دسترسی لازم ترکیب کنید.
- محدودیت‌های ایمنی روی HTTP دقیقاً مثل stdio کار می‌کنند.

<a id="docker"></a>

## Docker

</div>

<div dir="ltr">

```bash
docker build -t parspack-mcp .

# stdio: the client launches the container
docker run -i --rm -e PARSPACK_API_TOKEN=your-token parspack-mcp

# HTTP: publish on localhost only; inside the container bind 0.0.0.0 (an auth token is then required)
docker run --rm -p 127.0.0.1:3000:3000 \
  -e PARSPACK_API_TOKEN=your-token \
  -e PARSPACK_TRANSPORT=http -e PARSPACK_HTTP_HOST=0.0.0.0 \
  -e PARSPACK_HTTP_AUTH_TOKEN="$(openssl rand -hex 32)" \
  parspack-mcp
```

</div>

<div dir="rtl">

در حالت stdio خود کلاینت کانتینر را اجرا می‌کند. در حالت HTTP پورت فقط روی localhost منتشر می‌شود و داخل کانتینر روی `0.0.0.0` گوش داده می‌شود (که در این صورت توکن احراز هویت اجباری است).

تنظیمات کلاینت برای کانتینر stdio:

</div>

<div dir="ltr">

```json
{
  "mcpServers": {
    "parspack": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "-e", "PARSPACK_API_TOKEN", "-e", "PARSPACK_READ_ONLY", "parspack-mcp"],
      "env": { "PARSPACK_API_TOKEN": "your-token", "PARSPACK_READ_ONLY": "true" }
    }
  }
}
```

</div>

<div dir="rtl">

(`-e NAME` بدون مقدار، متغیر را از `env` کلاینت به کانتینر منتقل می‌کند؛ به این ترتیب توکن در فهرست آرگومان‌ها دیده نمی‌شود.)

ایمیج به‌صورت multi-stage ساخته می‌شود (build روی `node:22-slim` و اجرا روی `node:22-alpine`)، فقط وابستگی‌های production و خروجی کامپایل‌شده را دارد و با کاربر کم‌دسترسی `node` اجرا می‌شود.

<a id="examples"></a>

## نمونه‌ها

کاوش فقط‌خواندنی در همهٔ محصولات:

</div>

<div dir="ltr">

```bash
PARSPACK_API_TOKEN=… PARSPACK_READ_ONLY=true
```

</div>

<div dir="rtl">

کارهای روزمرهٔ CDN و DNS، بدون حذف و بدون هزینه:

</div>

<div dir="ltr">

```bash
PARSPACK_API_TOKEN=… PARSPACK_PRODUCTS=cdn,domain
```

</div>

<div dir="rtl">

عملیات سرور ابری، از جمله خاموش‌کردن و rebuild، همراه با لاگ درخواست‌ها:

</div>

<div dir="ltr">

```bash
PARSPACK_API_TOKEN=… PARSPACK_PRODUCTS=server PARSPACK_ALLOW_DESTRUCTIVE=true PARSPACK_DEBUG=true
```

</div>

<div dir="rtl">

برنامه‌ریزی تغییرات بر اساس داده‌های واقعی، بدون اعمال آن‌ها:

</div>

<div dir="ltr">

```bash
PARSPACK_API_TOKEN=… PARSPACK_DRY_RUN=writes PARSPACK_ALLOW_DESTRUCTIVE=true
```

</div>

<div dir="rtl">

توکن جداگانه برای هر محصول، و PaaS با کلید API و یک namespace پیش‌فرض:

</div>

<div dir="ltr">

```bash
PARSPACK_CDN_TOKEN=… PARSPACK_HOSTING_TOKEN=… PARSPACK_PAAS_API_KEY=… PARSPACK_PAAS_NAMESPACE=my-project
```

</div>

<div dir="rtl">

همچنین ببینید: [شروع به کار](getting-started.md) · [مدل ایمنی](safety.md) · [مرجع ابزارها](../tools-reference.fa.md)

</div>
