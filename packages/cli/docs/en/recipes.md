# Recipes

[فارسی](../fa/recipes.md) · [Docs home](../../README.md)

Examples use placeholder names (`web-1`, `example.com`) and documentation IP ranges. Add `--dry-run` to any command to see the requests first.

## Cloud Server

**Create a VM with your SSH key and wait until it is up**

```bash
parspack server region list
parspack server size list
parspack server image list --type distribution
parspack server ssh-key add laptop --public-key @~/.ssh/id_ed25519.pub
parspack server vm create web-1 --region tehran11 --size s-1vcpu-1gb --image ubuntu24-cloudinit-qcow2 --ssh-key laptop --wait
```

**Resize with the price shown first**

```bash
parspack server vm resize web-1 --size s-2vcpu-4gb --wait
```

**Snapshot before an upgrade**

```bash
parspack server vm snapshot web-1 --name before-upgrade-$(date +%F) --wait
```

**Firewall that allows SSH from the office and web from everywhere**

```bash
parspack server firewall create web --allow tcp:22:203.0.113.0/24 --allow tcp:80 --allow tcp:443 --allow icmp --vm web-1
parspack server firewall add-vm web web-2
```

## CDN

**Point a domain at a VM**

```bash
ip=$(parspack server vm show web-1 -o raw --query 'networks.v4[0].ip_address')
parspack cdn dns upsert example.com @ A "$ip" --proxy cdn-smart-caching
parspack cdn dns upsert example.com www CNAME example.com
```

**Mail records**

```bash
parspack cdn dns upsert example.com @ MX mail.example.com --priority 10
parspack cdn dns upsert example.com @ TXT "v=spf1 mx ~all" --append
```

**Harden TLS**

```bash
parspack cdn ssl set-min-tls example.com 1.2
parspack cdn ssl hsts example.com on --max-age 31536000
parspack cdn ssl show example.com
```

**Under attack**

```bash
parspack cdn ddos set example.com recaptcha
parspack cdn rule rate-limit add example.com --name login --match 'example.com/login' --limit 20/1m --burst 100/10m --challenge captcha
```

**Send API traffic to another origin**

`--when` takes `"<field> <operation> <value>"`, joined with `and` inside a group; several `--when` are ORed. Fields: `full_url`, `country_code` (a numeric country id), `user_agent`; operations: `equals`, `contains`, `list` (comma-separated values), `from_list` (a bulk list id).

```bash
parspack cdn rule origin add example.com --name api --upstream-ip 203.0.113.20 --when 'full_url contains example.com/api'
parspack cdn rule transform add example.com --name no-cookies-for-bots --when 'user_agent contains bot' --remove-request-header Cookie
```

Need a field the flags do not cover? Pass the JSON body with `--data` (explicit flags win):

```bash
parspack cdn rule origin add example.com --name eu --data '{"type":"port","port":8080,"rule_items":[[{"field":"country_code","operation":"list","value":[105,77]}]]}'
```

**Load balancer with a backup server**

```bash
parspack cdn lb add example.com --name web --server 203.0.113.10 --server 203.0.113.11 --backup-server 198.51.100.5
```

**Purge the cache after a deploy (scripted)**

```bash
parspack cdn cache purge example.com --yes --allow-destructive
```

## Domains and SSL

```bash
parspack domain check myshop.ir myshop.com
parspack domain pricing --tld ir --tld com
parspack ssl products
parspack ssl order list --active
```

Registering or renewing goes through `call` (billable, with a price quote):

```bash
parspack search domain register
parspack call domain_register_domain --data @register.json --dry-run
```

## Hosting

```bash
parspack hosting list
parspack hosting email create example.com info              # password prompt (hidden)
parspack hosting db create example.com shop --user shop --password-stdin < db-password.txt
parspack hosting cron add example.com '*/15 * * * *' /home/user/public_html/cron.php
parspack hosting ssl install-free example.com --subdomain www
parspack hosting backup create example.com --type Full
parspack hosting backup list example.com
```

## PaaS

```bash
parspack paas app list
parspack paas env get my-n8n
parspack paas env set my-n8n LOG_LEVEL=debug TZ=Asia/Tehran
parspack paas domain add my-n8n n8n.example.com --service my-n8n --port 5678
parspack paas backup create my-n8n
parspack paas app restart my-n8n
```

## Reports

```bash
# Everything on the account, as YAML
parspack overview -o yaml

# VMs per region
parspack server vm list --all -o json | jq 'group_by(.region.slug) | map({region: .[0].region.slug, count: length})'

# Zones and their plans
parspack cdn zone list -o json --query '[*].{domain: target_domain, plan: plan, status: status}'
```
