<div dir="rtl">

# گزارش ممیزی پارس‌پک: `demo-agency`

> غیررسمی: این ابزار وابسته به پارس‌پک نیست و مورد تأیید آن نیست. فقط‌خواندنی: این گزارش بدون هیچ تغییری در حساب تهیه شده است.

**رتبه: D** · امتیاز: 66/100 · تاریخ تهیه: `2026-12-26T10:00:00Z` · منبع داده: فهرست ذخیره‌شده

## امتیازها

| محصول | امتیاز | رتبه |
| --- | ---: | --- |
| سرور ابری | 72 | D |
| CDN | 58 | D |
| SSL | 59 | D |
| دامنه‌ها | 77 | C |

| دسته | امتیاز | رتبه |
| --- | ---: | --- |
| امنیت | 61 | D |
| پایداری | 76 | C |
| هزینه | 12 | F |
| نظم | 0 | F |

## یافته‌های باز

| بحرانی | بالا | متوسط | پایین | اطلاعاتی |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 7 | 6 | 7 | 1 |

## یافته‌ها

### بحرانی (1)

| قاعده | منبع | یافته | راه‌حل |
| --- | --- | --- | --- |
| `SRV-004` پورت پایگاه داده یا کش روی اینترنت باز است | `fw-default` | tcp 3306, 6379 from 0.0.0.0/0; attached to web-1, db-1 | این قاعده را حذف کنید و از طریق شبکهٔ خصوصی VPC به پایگاه داده دسترسی داشته باشید. |

### بالا (7)

| قاعده | منبع | یافته | راه‌حل |
| --- | --- | --- | --- |
| `SRV-002` پورت SSH (۲۲) روی اینترنت باز است | `fw-default` | tcp 22 from 0.0.0.0/0; attached to web-1, db-1 | SSH را به نشانی‌های دفتر یا VPN محدود کنید یا از طریق bastion به ماشین برسید. |
| `CDN-003` حداقل نسخهٔ TLS کمتر از ۱.۲ است | `mahshid-gallery.ir` | Minimum TLS version is 1.0 | `parspack cdn ssl set-min-tls mahshid-gallery.ir 1.2` |
| `CDN-009` رکورد بدون پروکسی IP سرور اصلیِ پروکسی‌شده را فاش می‌کند | `mail.mahshid-gallery.ir A` | mail.mahshid-gallery.ir (direct) resolves to 203.0.113.10, the IP of proxied mahshid-gallery.ir | از طریق این رکورد می‌توان سرور اصلی پشت CDN را پیدا کرد. آن را پروکسی کنید یا سرویس (ایمیل، FTP، پنل) را به IP دیگری منتقل کنید. |
| `CDN-010` رکورد سرور ایمیل از طریق CDN پروکسی شده است | `example-shop.com MX` | MX target mx.example-shop.com is proxied (cdn-no-caching) | `parspack cdn dns upsert example-shop.com mx A 203.0.113.50 --ttl 3600 --proxy direct` |
| `SSL-001` سفارش گواهی در وضعیت در انتظار مانده است | `mahashid-gallery.ir` | Order has been in status "first" for 12 days (paid) | سفارش را کامل کنید: CSR را ارسال کنید، چالش اعتبارسنجی را انجام دهید و تأیید کنید. |
| `SSL-004` دامنهٔ سفارش گواهی شبیه غلط تایپی دامنهٔ شماست | `mahashid-gallery.ir` | Order domain mahashid-gallery.ir looks like mahshid-gallery.ir (distance 1), found in CDN, Domains | دامنهٔ سفارش شبیه غلط تایپی دامنهٔ شماست. گواهی برای نام اشتباه بی‌فایده است؛ سفارش را لغو کنید و با نام درست دوباره سفارش دهید. |
| `DOM-001` ثبت دامنه به‌زودی منقضی می‌شود | `example-shop.com` | Domain expires in 20 days (2027-01-15) | دامنه را تمدید کنید (عملیات domain_renew_domain؛ هزینه‌بر). |

### متوسط (6)

| قاعده | منبع | یافته | راه‌حل |
| --- | --- | --- | --- |
| `SRV-013` کلید SSH از الگوریتم یا طول کلید ضعیف استفاده می‌کند | `old-laptop` | RSA key has 1024 bits (minimum 2048) | آن را با یک کلید ed25519 جایگزین و کلید ضعیف را حذف کنید. |
| `CDN-005` اقدام حفاظت DDoS روی none تنظیم شده است | `mahshid-gallery.ir` | DDoS action is none | `parspack cdn ddos set mahshid-gallery.ir js` |
| `CDN-014` دامنهٔ ایمیل رکورد SPF ندارد یا رکوردش ضعیف است | `mahshid-gallery.ir` | No SPF record | دقیقاً یک رکورد SPF منتشر کنید که به -all یا ~all ختم شود. |
| `CDN-015` دامنهٔ ایمیل سیاست DMARC ندارد یا فقط p=none دارد | `mahshid-gallery.ir` | No DMARC record | DMARC را منتشر کنید: با p=none و گزارش‌گیری شروع کنید و سپس به quarantine بروید. |
| `SSL-001` سفارش گواهی در وضعیت در انتظار مانده است | `old-client.com` | Order has been in status "on_hold" for 30 days | سفارش را کامل کنید: CSR را ارسال کنید، چالش اعتبارسنجی را انجام دهید و تأیید کنید. |
| `DOM-001` ثبت دامنه به‌زودی منقضی می‌شود | `old-client.com` | Domain expires in 45 days (2027-02-09) | دامنه را تمدید کنید (عملیات domain_renew_domain؛ هزینه‌بر). |

### پایین (7)

| قاعده | منبع | یافته | راه‌حل |
| --- | --- | --- | --- |
| `SRV-008` ماشین خاموش همچنان هزینه دارد | `legacy-app` | VM has been powered off for 41 days | ماشین خاموش همچنان هزینه دارد. از آن اسنپ‌شات بگیرید و حذفش کنید، یا روشنش کنید. |
| `SRV-012` IP رزروشده به هیچ ماشینی متصل نیست | `203.0.113.40` | Reserved IP 203.0.113.40 is not assigned | آن را به ماشینی متصل یا آزاد کنید؛ IPهای رزروشدهٔ بدون اتصال هزینه دارند. |
| `CDN-012` رکورد اعتبارسنجی ACME قدیمی | `_acme-challenge.example-shop.com TXT` | _acme-challenge.example-shop.com TXT is not needed by any pending SSL order | اعتبارسنجی‌ای که این رکورد برایش بود تمام شده است. آن را حذف کنید (عملیات cdn_delete_dns_record، مخرب). |
| `CDN-013` DNSSEC غیرفعال است | `client-portal.ir` | DNSSEC is disabled | `parspack call cdn_update_dns_sec_status --param zone_uuid=123e4567-e89b-12d3-a456-426614174003 --param enabled=true` |
| `CDN-013` DNSSEC غیرفعال است | `mahshid-gallery.ir` | DNSSEC is disabled | `parspack call cdn_update_dns_sec_status --param zone_uuid=123e4567-e89b-12d3-a456-426614174000 --param enabled=true` |
| `CDN-015` دامنهٔ ایمیل سیاست DMARC ندارد یا فقط p=none دارد | `example-shop.com` | DMARC policy is p=none | DMARC را منتشر کنید: با p=none و گزارش‌گیری شروع کنید و سپس به quarantine بروید. |
| `CDN-016` دامنهٔ ایمیل رکورد DKIM ندارد | `mahshid-gallery.ir` | No DKIM record (no *._domainkey TXT or CNAME) | کلید DKIM را که سرویس ایمیل‌تان می‌دهد منتشر کنید. |

### اطلاعاتی (1)

| قاعده | منبع | یافته | راه‌حل |
| --- | --- | --- | --- |
| `CDN-007` فایروال برنامهٔ وب در این پلن در دسترس نیست | `mahshid-gallery.ir` | The free plan has no WAF | WAF بخشی از این پلن نیست. اگر سایت به آن نیاز دارد پلن را ارتقا دهید. |

## پوشش

| محصول | وضعیت | منابع | کمبودها |
| --- | --- | ---: | ---: |
| سرور ابری | بررسی‌شده | 10 | 0 |
| CDN | بررسی‌شده | 24 | 1 |
| SSL | بررسی‌شده | 5 | 0 |
| دامنه‌ها | بررسی‌شده | 6 | 0 |

## اعلان‌ها

- `plan_limited` CDN: 1 check(s) not available on the current plan
- `unknown_status` Unknown SSL order status "on_hold" was treated as pending

---

<sub>parspack-auditor 0.1.0 · 36 rules · غیررسمی: این ابزار وابسته به پارس‌پک نیست و مورد تأیید آن نیست. فقط‌خواندنی: این گزارش بدون هیچ تغییری در حساب تهیه شده است.</sub>

</div>
