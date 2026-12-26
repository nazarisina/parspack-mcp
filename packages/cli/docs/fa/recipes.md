<div dir="rtl">

# دستورالعمل‌ها

[English](../en/recipes.md) · [صفحهٔ اصلی مستندات](../../README.fa.md)

نمونه‌ها از نام‌های فرضی (`web-1`، `example.com`) و بازه‌های IP مخصوص مستندات استفاده می‌کنند. به هر فرمانی `--dry-run` اضافه کنید تا اول درخواست‌ها را ببینید.

## سرور ابری

**ساخت VM با کلید SSH و صبر تا بالا آمدن آن**

</div>

<div dir="ltr">

```bash
parspack server region list
parspack server size list
parspack server image list --type distribution
parspack server ssh-key add laptop --public-key @~/.ssh/id_ed25519.pub
parspack server vm create web-1 --region tehran11 --size s-1vcpu-1gb --image ubuntu24-cloudinit-qcow2 --ssh-key laptop --wait
```

</div>

<div dir="rtl">

**تغییر اندازه با نمایش قیمت پیش از اجرا**

</div>

<div dir="ltr">

```bash
parspack server vm resize web-1 --size s-2vcpu-4gb --wait
```

</div>

<div dir="rtl">

**snapshot پیش از به‌روزرسانی**

</div>

<div dir="ltr">

```bash
parspack server vm snapshot web-1 --name before-upgrade-$(date +%F) --wait
```

</div>

<div dir="rtl">

**فایروالی که SSH را از دفتر و وب را از همه‌جا اجازه می‌دهد**

</div>

<div dir="ltr">

```bash
parspack server firewall create web --allow tcp:22:203.0.113.0/24 --allow tcp:80 --allow tcp:443 --allow icmp --vm web-1
parspack server firewall add-vm web web-2
```

</div>

<div dir="rtl">

## CDN

**اتصال دامنه به یک VM**

</div>

<div dir="ltr">

```bash
ip=$(parspack server vm show web-1 -o raw --query 'networks.v4[0].ip_address')
parspack cdn dns upsert example.com @ A "$ip" --proxy cdn-smart-caching
parspack cdn dns upsert example.com www CNAME example.com
```

</div>

<div dir="rtl">

**رکوردهای ایمیل**

</div>

<div dir="ltr">

```bash
parspack cdn dns upsert example.com @ MX mail.example.com --priority 10
parspack cdn dns upsert example.com @ TXT "v=spf1 mx ~all" --append
```

</div>

<div dir="rtl">

**سخت‌گیرانه‌تر کردن TLS**

</div>

<div dir="ltr">

```bash
parspack cdn ssl set-min-tls example.com 1.2
parspack cdn ssl hsts example.com on --max-age 31536000
parspack cdn ssl show example.com
```

</div>

<div dir="rtl">

**هنگام حمله**

</div>

<div dir="ltr">

```bash
parspack cdn ddos set example.com recaptcha
parspack cdn rule rate-limit add example.com --name login --match 'example.com/login' --limit 20/1m --burst 100/10m --challenge captcha
```

</div>

<div dir="rtl">

**فرستادن ترافیک API به origin دیگر**

`--when` شرطی به شکل `"<field> <operation> <value>"` می‌گیرد که درون یک گروه با `and` به هم وصل می‌شوند؛ چند `--when` با هم OR می‌شوند. فیلدها: `full_url`، `country_code` (شناسهٔ عددی کشور)، `user_agent`؛ عملگرها: `equals`، `contains`، `list` (مقدارهای جداشده با کاما)، `from_list` (شناسهٔ یک bulk list).

</div>

<div dir="ltr">

```bash
parspack cdn rule origin add example.com --name api --upstream-ip 203.0.113.20 --when 'full_url contains example.com/api'
parspack cdn rule transform add example.com --name no-cookies-for-bots --when 'user_agent contains bot' --remove-request-header Cookie
```

</div>

<div dir="rtl">

اگر فیلدی لازم دارید که گزینه‌ها پوشش نمی‌دهند، body را به‌صورت JSON با `--data` بدهید (گزینه‌های صریح اولویت دارند):

</div>

<div dir="ltr">

```bash
parspack cdn rule origin add example.com --name eu --data '{"type":"port","port":8080,"rule_items":[[{"field":"country_code","operation":"list","value":[105,77]}]]}'
```

</div>

<div dir="rtl">

**load balancer با یک سرور پشتیبان**

</div>

<div dir="ltr">

```bash
parspack cdn lb add example.com --name web --server 203.0.113.10 --server 203.0.113.11 --backup-server 198.51.100.5
```

</div>

<div dir="rtl">

**پاک‌کردن cache بعد از deploy (در اسکریپت)**

</div>

<div dir="ltr">

```bash
parspack cdn cache purge example.com --yes --allow-destructive
```

</div>

<div dir="rtl">

## دامنه و SSL

</div>

<div dir="ltr">

```bash
parspack domain check myshop.ir myshop.com
parspack domain pricing --tld ir --tld com
parspack ssl products
parspack ssl order list --active
```

</div>

<div dir="rtl">

ثبت یا تمدید دامنه از طریق `call` انجام می‌شود (هزینه‌دار، با نمایش قیمت):

</div>

<div dir="ltr">

```bash
parspack search domain register
parspack call domain_register_domain --data @register.json --dry-run
```

</div>

<div dir="rtl">

## هاست

</div>

<div dir="ltr">

```bash
parspack hosting list
parspack hosting email create example.com info              # password prompt (hidden)
parspack hosting db create example.com shop --user shop --password-stdin < db-password.txt
parspack hosting cron add example.com '*/15 * * * *' /home/user/public_html/cron.php
parspack hosting ssl install-free example.com --subdomain www
parspack hosting backup create example.com --type Full
parspack hosting backup list example.com
```

</div>

<div dir="rtl">

## PaaS

</div>

<div dir="ltr">

```bash
parspack paas app list
parspack paas env get my-n8n
parspack paas env set my-n8n LOG_LEVEL=debug TZ=Asia/Tehran
parspack paas domain add my-n8n n8n.example.com --service my-n8n --port 5678
parspack paas backup create my-n8n
parspack paas app restart my-n8n
```

</div>

<div dir="rtl">

## گزارش‌ها

</div>

<div dir="ltr">

```bash
# Everything on the account, as YAML
parspack overview -o yaml

# VMs per region
parspack server vm list --all -o json | jq 'group_by(.region.slug) | map({region: .[0].region.slug, count: length})'

# Zones and their plans
parspack cdn zone list -o json --query '[*].{domain: target_domain, plan: plan, status: status}'
```

</div>
