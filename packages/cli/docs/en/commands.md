# Command reference

> Generated from the CLI itself by `npm run docs -w parspack-cli`; do not edit by hand.

## Global options

These options work with every command, before or after the command name.

<div dir="ltr">

| Option | Description |
| --- | --- |
| `-V, --version` | print the version |
| `-o, --output <format>` | output format (default: table on a terminal, json when piped) (one of: `table`, `json`, `yaml`, `raw`) |
| `-q, --query <expr>` | JMESPath-style filter applied to the result, e.g. 'name' (on a list: each item's name), '[0].name' |
| `--all` | fetch every page of list results |
| `--wait` | wait for actions to finish |
| `--dry-run` | print the requests instead of sending them |
| `-y, --yes` | skip confirmations (needs --allow-destructive / --allow-billing for risky calls) |
| `--allow-destructive` | allow destructive calls without a prompt (with --yes) |
| `--allow-billing` | allow calls that spend money without a prompt (with --yes) |
| `--profile <name>` | use this saved profile |
| `--products <list>` | comma-separated products to enable (default: all) |
| `--timeout <seconds>` | HTTP timeout per request |
| `--token <token>` | API token (visible in shell history; prefer `parspack login`) |
| `--debug` | log requests to stderr (tokens redacted) |
| `--show-secrets` | print secrets from API responses (private keys, passwords) instead of [REDACTED] |
| `--no-color` | disable colors |

</div>

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | success |
| 1 | API or network error |
| 2 | usage error (bad arguments, unknown or ambiguous name) |
| 3 | blocked by a safety rule (deny list, read-only, missing confirmation) |
| 4 | authentication (no token, 401, 403) |

## Commands

- [`parspack login`](#parspack-login): Save an API token in a profile (hidden prompt), after checking it with a cheap read-only call
- [`parspack logout`](#parspack-logout): Remove the saved token of a profile (default: the active profile)
- `parspack profiles`: Manage saved profiles (one token each)
  - [`parspack profiles list`](#parspack-profiles-list)
  - [`parspack profiles use`](#parspack-profiles-use)
  - [`parspack profiles remove`](#parspack-profiles-remove)
- [`parspack whoami`](#parspack-whoami): Show the profile and token in use (masked) and which products the token can reach
- [`parspack overview`](#parspack-overview): Summary of the whole account: VMs, CDN zones, SSL orders, domains, hosting services and PaaS apps
- [`parspack search`](#parspack-search): Ranked search over all 490 API operations (names, summaries, tags, paths, parameters)
- [`parspack describe`](#parspack-describe): Show one operation: method, path, parameters, safety flags and an example `call`
- [`parspack call`](#parspack-call): Call any of the 490 operations by id (see `parspack search`); the same safety rules apply
- `parspack server`: Cloud Server: VMs, images, sizes, regions, firewalls, SSH keys, actions
  - [`parspack server vm list`](#parspack-server-vm-list)
  - [`parspack server vm show`](#parspack-server-vm-show)
  - [`parspack server vm create`](#parspack-server-vm-create)
  - [`parspack server vm delete`](#parspack-server-vm-delete)
  - [`parspack server vm power-on`](#parspack-server-vm-power-on)
  - [`parspack server vm power-off`](#parspack-server-vm-power-off)
  - [`parspack server vm reboot`](#parspack-server-vm-reboot)
  - [`parspack server vm rebuild`](#parspack-server-vm-rebuild)
  - [`parspack server vm resize`](#parspack-server-vm-resize)
  - [`parspack server vm snapshot`](#parspack-server-vm-snapshot)
  - [`parspack server image list`](#parspack-server-image-list)
  - [`parspack server size list`](#parspack-server-size-list)
  - [`parspack server region list`](#parspack-server-region-list)
  - [`parspack server firewall list`](#parspack-server-firewall-list)
  - [`parspack server firewall show`](#parspack-server-firewall-show)
  - [`parspack server firewall create`](#parspack-server-firewall-create)
  - [`parspack server firewall delete`](#parspack-server-firewall-delete)
  - [`parspack server firewall add-vm`](#parspack-server-firewall-add-vm)
  - [`parspack server firewall remove-vm`](#parspack-server-firewall-remove-vm)
  - [`parspack server ssh-key list`](#parspack-server-ssh-key-list)
  - [`parspack server ssh-key add`](#parspack-server-ssh-key-add)
  - [`parspack server ssh-key remove`](#parspack-server-ssh-key-remove)
  - [`parspack server action wait`](#parspack-server-action-wait)
- `parspack cdn`: CDN: zones, DNS, DDoS, SSL/TLS, cache, rules, load balancers (zones by domain or uuid)
  - [`parspack cdn zone list`](#parspack-cdn-zone-list)
  - [`parspack cdn zone show`](#parspack-cdn-zone-show)
  - [`parspack cdn zone create`](#parspack-cdn-zone-create)
  - [`parspack cdn zone delete`](#parspack-cdn-zone-delete)
  - [`parspack cdn dns list`](#parspack-cdn-dns-list)
  - [`parspack cdn dns add`](#parspack-cdn-dns-add)
  - [`parspack cdn dns upsert`](#parspack-cdn-dns-upsert)
  - [`parspack cdn dns delete`](#parspack-cdn-dns-delete)
  - [`parspack cdn ddos show`](#parspack-cdn-ddos-show)
  - [`parspack cdn ddos set`](#parspack-cdn-ddos-set)
  - [`parspack cdn ssl show`](#parspack-cdn-ssl-show)
  - [`parspack cdn ssl set-min-tls`](#parspack-cdn-ssl-set-min-tls)
  - [`parspack cdn ssl hsts`](#parspack-cdn-ssl-hsts)
  - [`parspack cdn cache settings`](#parspack-cdn-cache-settings)
  - [`parspack cdn cache purge`](#parspack-cdn-cache-purge)
  - [`parspack cdn cache set-rule`](#parspack-cdn-cache-set-rule)
  - [`parspack cdn cache set-ttl`](#parspack-cdn-cache-set-ttl)
  - [`parspack cdn rule origin list`](#parspack-cdn-rule-origin-list)
  - [`parspack cdn rule origin delete`](#parspack-cdn-rule-origin-delete)
  - [`parspack cdn rule origin add`](#parspack-cdn-rule-origin-add)
  - [`parspack cdn rule page list`](#parspack-cdn-rule-page-list)
  - [`parspack cdn rule page delete`](#parspack-cdn-rule-page-delete)
  - [`parspack cdn rule page add`](#parspack-cdn-rule-page-add)
  - [`parspack cdn rule transform list`](#parspack-cdn-rule-transform-list)
  - [`parspack cdn rule transform delete`](#parspack-cdn-rule-transform-delete)
  - [`parspack cdn rule transform add`](#parspack-cdn-rule-transform-add)
  - [`parspack cdn rule rate-limit list`](#parspack-cdn-rule-rate-limit-list)
  - [`parspack cdn rule rate-limit delete`](#parspack-cdn-rule-rate-limit-delete)
  - [`parspack cdn rule rate-limit add`](#parspack-cdn-rule-rate-limit-add)
  - [`parspack cdn lb list`](#parspack-cdn-lb-list)
  - [`parspack cdn lb add`](#parspack-cdn-lb-add)
- `parspack ssl`: SSL certificates sold by Parspack (orders and products)
  - [`parspack ssl products`](#parspack-ssl-products)
  - [`parspack ssl order list`](#parspack-ssl-order-list)
  - [`parspack ssl order show`](#parspack-ssl-order-show)
- `parspack domain`: Domain registration: your domains, availability and prices
  - [`parspack domain list`](#parspack-domain-list)
  - [`parspack domain check`](#parspack-domain-check)
  - [`parspack domain pricing`](#parspack-domain-pricing)
- `parspack hosting`: Shared hosting: hosts, email, databases, cron, SSL, backups (hosts by domain or id)
  - [`parspack hosting list`](#parspack-hosting-list)
  - [`parspack hosting show`](#parspack-hosting-show)
  - [`parspack hosting email list`](#parspack-hosting-email-list)
  - [`parspack hosting email create`](#parspack-hosting-email-create)
  - [`parspack hosting email delete`](#parspack-hosting-email-delete)
  - [`parspack hosting db list`](#parspack-hosting-db-list)
  - [`parspack hosting db create`](#parspack-hosting-db-create)
  - [`parspack hosting db delete`](#parspack-hosting-db-delete)
  - [`parspack hosting cron list`](#parspack-hosting-cron-list)
  - [`parspack hosting cron add`](#parspack-hosting-cron-add)
  - [`parspack hosting cron delete`](#parspack-hosting-cron-delete)
  - [`parspack hosting ssl status`](#parspack-hosting-ssl-status)
  - [`parspack hosting ssl install-free`](#parspack-hosting-ssl-install-free)
  - [`parspack hosting backup list`](#parspack-hosting-backup-list)
  - [`parspack hosting backup create`](#parspack-hosting-backup-create)
  - [`parspack hosting backup restore`](#parspack-hosting-backup-restore)
- `parspack paas`: PaaS: applications, environment, domains, backups (apps by name)
  - [`parspack paas app list`](#parspack-paas-app-list)
  - [`parspack paas app show`](#parspack-paas-app-show)
  - [`parspack paas app restart`](#parspack-paas-app-restart)
  - [`parspack paas app power-on`](#parspack-paas-app-power-on)
  - [`parspack paas app power-off`](#parspack-paas-app-power-off)
  - [`parspack paas env get`](#parspack-paas-env-get)
  - [`parspack paas env set`](#parspack-paas-env-set)
  - [`parspack paas env unset`](#parspack-paas-env-unset)
  - [`parspack paas domain add`](#parspack-paas-domain-add)
  - [`parspack paas backup list`](#parspack-paas-backup-list)
  - [`parspack paas backup create`](#parspack-paas-backup-create)
- [`parspack completion`](#parspack-completion): Print a shell completion script (bash, zsh, fish, powershell)

### parspack login

Save an API token in a profile (hidden prompt), after checking it with a cheap read-only call

```text
parspack login [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--with-token` | read the token from stdin instead of prompting |
| `--no-verify` | save without checking the token against the API |

**Examples**

```sh
parspack login
parspack login --profile work
echo "$PARSPACK_TOKEN" | parspack login --with-token --profile ci
```

### parspack logout

Remove the saved token of a profile (default: the active profile)

```text
parspack logout
```

**Examples**

```sh
parspack logout
parspack logout --profile work
```

### parspack profiles list

List saved profiles

```text
parspack profiles list
```

**Examples**

```sh
parspack profiles list
```

### parspack profiles use

Make a profile the active one

```text
parspack profiles use <name>
```

**Examples**

```sh
parspack profiles use work
```

### parspack profiles remove

Delete a saved profile

```text
parspack profiles remove <name>
```

**Examples**

```sh
parspack profiles remove old
```

### parspack whoami

Show the profile and token in use (masked) and which products the token can reach

```text
parspack whoami [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--offline` | do not call the API; only show where the token comes from |

**Examples**

```sh
parspack whoami
parspack whoami --offline
parspack whoami -o json
```

### parspack overview

Summary of the whole account: VMs, CDN zones, SSL orders, domains, hosting services and PaaS apps

```text
parspack overview [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--max-items <n>` | items listed per product (0 = counts only) (default: `20`) |

**Examples**

```sh
parspack overview
parspack overview --products server,cdn
parspack overview -o json --query 'products.server.items[*].name'
```

### parspack search

Ranked search over all 490 API operations (names, summaries, tags, paths, parameters)

```text
parspack search <keywords...> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--product <product>` | limit to one product (server, cdn, ssl, domain, hosting, paas) |
| `--method <method>` | limit to one HTTP method |
| `--tag <tag>` | limit to one tag (API section) |
| `--limit <n>` | max results (default: `20`) |

**Examples**

```sh
parspack search dns record
parspack search snapshot --product server
parspack search backup --method GET --limit 5
```

### parspack describe

Show one operation: method, path, parameters, safety flags and an example `call`

```text
parspack describe <operation>
```

**Examples**

```sh
parspack describe cdn_store_dns_record
parspack describe server_initiate_a_vm_action -o json
```

### parspack call

Call any of the 490 operations by id (see `parspack search`); the same safety rules apply

```text
parspack call <operation> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `-p, --param <key=value>` | argument (repeatable); dotted keys nest, values are parsed as JSON when possible, key:=value keeps a string |
| `-d, --data <json\|@file\|->` | arguments as a JSON object (inline, @file.json, or - for stdin); --param values override it |
| `--max-pages <n>` | with --all: stop after this many pages (default: `100`) |

**Examples**

```sh
parspack call server_list_all_vms --all
parspack call cdn_index_dns_record --param zone_uuid=123e4567-e89b-12d3-a456-426614174000
parspack call cdn_store_dns_record --data @record.json --dry-run
cat body.json | parspack call hosting_create_cron_job --param host_id=abc123 --data -
```

### parspack server vm list

List VMs

```text
parspack server vm list [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--name <text>` | only VMs whose name contains this text |
| `--status <status>` | only VMs with this status (active, off, …) |

**Examples**

```sh
parspack server vm list
parspack server vm list --all -o json --query '[*].{name: name, ip: networks.v4[0].ip_address}'
```

### parspack server vm show

Show one VM (by name, id or IP)

```text
parspack server vm show <vm>
```

**Examples**

```sh
parspack server vm show web-1
parspack server vm show 192.0.2.10 -o yaml
```

### parspack server vm create

Create a VM (billable: shows the size price and asks first)

```text
parspack server vm create <name> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--region <slug>` | region slug (see `parspack server region list`) (required) |
| `--size <slug>` | size slug (see `parspack server size list`) (required) |
| `--image <id\|slug>` | image id or slug (see `parspack server image list`) (required) |
| `--ssh-key <key>` | SSH key name, id or fingerprint (repeatable) |
| `--backups` | enable automated backups (billable) |
| `--ipv6` | enable IPv6 |
| `--vpc <uuid>` | VPC uuid |
| `--user-data <text\|@file>` | cloud-init user data |
| `--wait-timeout <seconds>` | with --wait: give up after this long (default: `600`) |

**Examples**

```sh
parspack server vm create web-1 --region tehran11 --size s-1vcpu-1gb --image ubuntu24-cloudinit-qcow2 --ssh-key laptop --wait
parspack server vm create web-2 --region tehran11 --size s-1vcpu-1gb --image ubuntu24-cloudinit-qcow2 --dry-run
```

### parspack server vm delete

Delete a VM (destructive: type the VM name to confirm)

```text
parspack server vm delete <vm>
```

**Examples**

```sh
parspack server vm delete web-1
parspack server vm delete 63e1-971a-654f-6bac --yes --allow-destructive
```

### parspack server vm power-on

Power a VM on

```text
parspack server vm power-on <vm> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--wait-timeout <seconds>` | with --wait: give up after this long (default: `600`) |

**Examples**

```sh
parspack server vm power-on web-1 --wait
```

### parspack server vm power-off

Power a VM off (destructive: hard power-off)

```text
parspack server vm power-off <vm> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--wait-timeout <seconds>` | with --wait: give up after this long (default: `600`) |

**Examples**

```sh
parspack server vm power-off web-1 --wait
parspack server vm power-off web-1 --yes --allow-destructive
```

### parspack server vm reboot

Reboot a VM

```text
parspack server vm reboot <vm> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--wait-timeout <seconds>` | with --wait: give up after this long (default: `600`) |

**Examples**

```sh
parspack server vm reboot web-1 --wait
```

### parspack server vm rebuild

Rebuild a VM from an image (destructive: wipes the disk)

```text
parspack server vm rebuild <vm> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--image <id\|slug>` | image to rebuild from (required) |
| `--wait-timeout <seconds>` | with --wait: give up after this long (default: `600`) |

**Examples**

```sh
parspack server vm rebuild web-1 --image ubuntu24-cloudinit-qcow2 --wait
```

### parspack server vm resize

Resize a VM to another size (billable: shows the new size price)

```text
parspack server vm resize <vm> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--size <slug>` | new size slug (required) |
| `--disk` | also grow the disk (cannot be undone) |
| `--wait-timeout <seconds>` | with --wait: give up after this long (default: `600`) |

**Examples**

```sh
parspack server vm resize web-1 --size s-2vcpu-4gb --disk --wait
```

### parspack server vm snapshot

Take a snapshot of a VM (billable: snapshots are stored for a fee)

```text
parspack server vm snapshot <vm> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--name <name>` | snapshot name (required) |
| `--wait-timeout <seconds>` | with --wait: give up after this long (default: `600`) |

**Examples**

```sh
parspack server vm snapshot web-1 --name before-upgrade --wait
```

### parspack server image list

List images

```text
parspack server image list [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--type <type>` | only this image type (one of: `distribution`, `application`) |

**Examples**

```sh
parspack server image list --type distribution
```

### parspack server size list

List VM sizes and prices

```text
parspack server size list
```

**Examples**

```sh
parspack server size list
parspack server size list -o json --query '[?vcpus>=`2`].slug'
```

### parspack server region list

List regions

```text
parspack server region list
```

**Examples**

```sh
parspack server region list
```

### parspack server firewall list

List firewalls

```text
parspack server firewall list
```

**Examples**

```sh
parspack server firewall list
```

### parspack server firewall show

Show a firewall with its rules

```text
parspack server firewall show <firewall>
```

**Examples**

```sh
parspack server firewall show web
```

### parspack server firewall create

Create a firewall: --allow for inbound rules, --allow-out for outbound (proto:port[:cidr,cidr])

```text
parspack server firewall create <name> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--allow <rule>` | inbound rule proto:port[:sources] (repeatable); sources default to everywhere |
| `--allow-out <rule>` | outbound rule proto:port[:destinations] (repeatable) |
| `--vm <vm>` | attach this VM (name, id or IP; repeatable) |

**Examples**

```sh
parspack server firewall create web --allow tcp:22:203.0.113.0/24 --allow tcp:80 --allow tcp:443 --vm web-1
parspack server firewall create ping-only --allow icmp
```

### parspack server firewall delete

Delete a firewall (destructive)

```text
parspack server firewall delete <firewall>
```

**Examples**

```sh
parspack server firewall delete web
```

### parspack server firewall add-vm

Attach VMs to a firewall

```text
parspack server firewall add-vm <firewall> <vms...>
```

**Examples**

```sh
parspack server firewall add-vm web web-1 web-2
```

### parspack server firewall remove-vm

Detach VMs from a firewall (destructive: opens their traffic)

```text
parspack server firewall remove-vm <firewall> <vms...>
```

**Examples**

```sh
parspack server firewall remove-vm web web-1 web-2
```

### parspack server ssh-key list

List SSH keys

```text
parspack server ssh-key list
```

**Examples**

```sh
parspack server ssh-key list
```

### parspack server ssh-key add

Upload a public key

```text
parspack server ssh-key add <name> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--public-key <key\|@file>` | the public key, or @path to read it from a file (required) |

**Examples**

```sh
parspack server ssh-key add laptop --public-key @~/.ssh/id_ed25519.pub
parspack server ssh-key add ci --public-key "ssh-ed25519 AAAA… ci"
```

### parspack server ssh-key remove

Delete an SSH key (by name, id or fingerprint; destructive)

```text
parspack server ssh-key remove <key>
```

**Examples**

```sh
parspack server ssh-key remove old-laptop
```

### parspack server action wait

Wait until an action completes or fails

```text
parspack server action wait <action-id> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--vm <vm>` | the VM the action belongs to (name, id or IP) |
| `--reserved-ip <ip>` | the reserved IP the action belongs to |
| `--wait-timeout <seconds>` | give up after this long (default: `600`) |
| `--interval <seconds>` | seconds between polls (default: `5`) |

**Examples**

```sh
parspack server action wait 1009851 --vm web-1
parspack server action wait 1009851 --wait-timeout 1200
```

### parspack cdn zone list

List CDN zones

```text
parspack cdn zone list
```

**Examples**

```sh
parspack cdn zone list
parspack cdn zone list -o json --query '[*].domain'
```

### parspack cdn zone show

Show a zone and its name servers

```text
parspack cdn zone show <zone>
```

**Examples**

```sh
parspack cdn zone show example.com
```

### parspack cdn zone create

Order a CDN zone (billable unless --plan free)

```text
parspack cdn zone create <domain> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--plan <plan>` | CDN plan (one of: `free`, `standard`, `premium`, `professional`; required) |
| `--billing-cycle <cycle>` | billing cycle (free for the free plan) (one of: `free`, `monthly`, `quarterly`, `semiannually`, `annually`) |
| `--record <'TYPE HOST VALUE'>` | initial DNS record (repeatable) |
| `--promotion-code <code>` | promotion code |

**Examples**

```sh
parspack cdn zone create example.com --plan free
parspack cdn zone create example.com --plan standard --billing-cycle monthly --record 'A @ 203.0.113.10' --record 'CNAME www example.com'
```

### parspack cdn zone delete

Delete a CDN zone (destructive: type the domain to confirm)

```text
parspack cdn zone delete <zone>
```

**Examples**

```sh
parspack cdn zone delete example.com
```

### parspack cdn dns list

List DNS records (one row per value)

```text
parspack cdn dns list <zone> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--type <type>` | only this record type |
| `--host <host>` | only this host (@ for the apex) |

**Examples**

```sh
parspack cdn dns list example.com
parspack cdn dns list example.com --type A -o json
```

### parspack cdn dns add

Add a DNS record (an existing host+type gets the value added)

```text
parspack cdn dns add <zone> <host> <type> <value> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--ttl <seconds>` | record TTL (one of: `1`, `2`, `5`, `10`, `30`, `60`, `120`, `180`, `300`, `600`, `900`, `1800`, `2700`, `3600`, `7200`, `10800`, `18000`, `36000`, `43200`, `86400`, `259200`, `604800`, `864000`, `1296000`, `2592000`) |
| `--proxy <mode>` | direct or a CDN caching mode (one of: `direct`, `cdn-no-caching`, `cdn-static-caching`, `cdn-smart-caching`, `cdn-always-caching`) |
| `--priority <n>` | priority (MX, SRV) |
| `--port <n>` | port (SRV) |
| `--weight <n>` | weight (SRV) |
| `--tag <tag>` | tag (CAA) (one of: `issue`, `issuewild`, `iodef`) |

**Examples**

```sh
parspack cdn dns add example.com www A 203.0.113.10 --proxy cdn-smart-caching
parspack cdn dns add example.com @ MX mail.example.com --priority 10
```

### parspack cdn dns upsert

Create or replace the values of host+type (idempotent; --append keeps existing values)

```text
parspack cdn dns upsert <zone> <host> <type> <values...> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--ttl <seconds>` | record TTL (one of: `1`, `2`, `5`, `10`, `30`, `60`, `120`, `180`, `300`, `600`, `900`, `1800`, `2700`, `3600`, `7200`, `10800`, `18000`, `36000`, `43200`, `86400`, `259200`, `604800`, `864000`, `1296000`, `2592000`) |
| `--proxy <mode>` | direct or a CDN caching mode (one of: `direct`, `cdn-no-caching`, `cdn-static-caching`, `cdn-smart-caching`, `cdn-always-caching`) |
| `--priority <n>` | priority (MX, SRV) |
| `--port <n>` | port (SRV) |
| `--weight <n>` | weight (SRV) |
| `--tag <tag>` | tag (CAA) (one of: `issue`, `issuewild`, `iodef`) |
| `--append` | add the values to the existing ones instead of replacing them |

**Examples**

```sh
parspack cdn dns upsert example.com www A 203.0.113.10 203.0.113.11
parspack cdn dns upsert example.com @ TXT 'v=spf1 include:_spf.example.net ~all' --append
parspack cdn dns upsert example.com api CNAME lb.example.net --dry-run
```

### parspack cdn dns delete

Delete DNS records of host+type (all values, or one with --value; destructive)

```text
parspack cdn dns delete <zone> <host> <type> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--value <content>` | delete only the record with this value |

**Examples**

```sh
parspack cdn dns delete example.com old A
parspack cdn dns delete example.com www A --value 203.0.113.11
```

### parspack cdn ddos show

Show the DDoS action

```text
parspack cdn ddos show <zone>
```

**Examples**

```sh
parspack cdn ddos show example.com
```

### parspack cdn ddos set

Set the DDoS action: none, js, recaptcha or block

```text
parspack cdn ddos set <zone> <action> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--trust-time <seconds>` | how long a passed client is trusted (default: `3600`) |
| `--ban-time <seconds>` | how long a failed client is banned (default: `900`) |

**Examples**

```sh
parspack cdn ddos set example.com js
parspack cdn ddos set example.com recaptcha --trust-time 7200 --ban-time 900
```

### parspack cdn ssl show

Show certificates (type, status, expiry, active, domains), minimum TLS version and HSTS

```text
parspack cdn ssl show <zone>
```

**Examples**

```sh
parspack cdn ssl show example.com
parspack cdn ssl show example.com -o json
```

### parspack cdn ssl set-min-tls

Set the minimum TLS version (1.0, 1.1, 1.2 or 1.3)

```text
parspack cdn ssl set-min-tls <zone> <version>
```

**Examples**

```sh
parspack cdn ssl set-min-tls example.com 1.2
```

### parspack cdn ssl hsts

Turn HSTS on or off

```text
parspack cdn ssl hsts <zone> <on|off> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--max-age <seconds>` | HSTS max-age (default: `31536000`) |

**Examples**

```sh
parspack cdn ssl hsts example.com on --max-age 31536000
parspack cdn ssl hsts example.com off
```

### parspack cdn cache settings

Show cache settings

```text
parspack cdn cache settings <zone>
```

**Examples**

```sh
parspack cdn cache settings example.com
```

### parspack cdn cache purge

Purge the whole edge cache of a zone (destructive: type the domain)

```text
parspack cdn cache purge <zone>
```

**Examples**

```sh
parspack cdn cache purge example.com
parspack cdn cache purge example.com --yes --allow-destructive
```

### parspack cdn cache set-rule

Set the cache rule: cdn-no-caching, cdn-static-caching, cdn-smart-caching or cdn-always-caching

```text
parspack cdn cache set-rule <zone> <rule>
```

**Examples**

```sh
parspack cdn cache set-rule example.com cdn-smart-caching
```

### parspack cdn cache set-ttl

Set the edge cache TTL

```text
parspack cdn cache set-ttl <zone> <seconds>
```

**Examples**

```sh
parspack cdn cache set-ttl example.com 3600
```

### parspack cdn rule origin list

List origin rules

```text
parspack cdn rule origin list <zone>
```

**Examples**

```sh
parspack cdn rule origin list example.com
```

### parspack cdn rule origin delete

Delete a origin rule (destructive)

```text
parspack cdn rule origin delete <zone> <rule-id>
```

**Examples**

```sh
parspack cdn rule origin delete example.com 12
```

### parspack cdn rule origin add

Add an origin rule

```text
parspack cdn rule origin add <zone> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--name <name>` | rule name (required) |
| `--upstream-ip <ip>` | send matching requests to this upstream |
| `--port <port>` | send matching requests to this origin port |
| `--load-balance <id>` | send matching requests to this load balancer |
| `--when <condition>` | condition group "<field> <operation> <value> [and …]" (repeatable; groups are ORed). Fields: full_url, country_code, user_agent; operations: equals, contains, list, from_list |
| `-d, --data <json>` | extra JSON fields (inline, @file or -); explicit options win |

**Examples**

```sh
parspack cdn rule origin add example.com --name api --upstream-ip 203.0.113.20 --when 'full_url contains /api'
parspack cdn rule origin add example.com --name iran --port 8080 --when 'country_code equals 105'
```

### parspack cdn rule page list

List page rules

```text
parspack cdn rule page list <zone>
```

**Examples**

```sh
parspack cdn rule page list example.com
```

### parspack cdn rule page delete

Delete a page rule (destructive)

```text
parspack cdn rule page delete <zone> <rule-id>
```

**Examples**

```sh
parspack cdn rule page delete example.com 12
```

### parspack cdn rule page add

Add a page rule for a URL pattern

```text
parspack cdn rule page add <zone> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--name <name>` | rule name (required) |
| `--match <pattern>` | URL pattern (or user agent with --type user_agent) (required) |
| `--type <type>` | what --match is compared with (one of: `url`, `user_agent`) |
| `--operator <op>` | how --match is compared (one of: `pattern`, `equals`, `not_equals`, `contains`, `not_contains`) |
| `--cache-policy <policy>` | cache policy for matching requests (one of: `direct`, `cdn-no-caching`, `cdn-static-caching`, `cdn-smart-caching`, `cdn-always-caching`) |
| `--cache-ttl <seconds>` | cache TTL for matching requests |
| `--no-firewall` | turn the firewall off for matching requests |
| `--redirect <code:url>` | redirect, e.g. 301:https://example.com/new |
| `-d, --data <json>` | extra JSON fields (inline, @file or -); explicit options win |

**Examples**

```sh
parspack cdn rule page add example.com --name assets --match 'example.com/assets/*' --cache-policy cdn-always-caching --cache-ttl 86400
parspack cdn rule page add example.com --name old --match 'example.com/old/*' --redirect 301:https://example.com/new
```

### parspack cdn rule transform list

List transform rules

```text
parspack cdn rule transform list <zone>
```

**Examples**

```sh
parspack cdn rule transform list example.com
```

### parspack cdn rule transform delete

Delete a transform rule (destructive)

```text
parspack cdn rule transform delete <zone> <rule-id>
```

**Examples**

```sh
parspack cdn rule transform delete example.com 12
```

### parspack cdn rule transform add

Add a transform rule that changes headers

```text
parspack cdn rule transform add <zone> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--name <name>` | rule name (required) |
| `--when <condition>` | condition group "<field> <operation> <value> [and …]" (repeatable; groups are ORed). Fields: full_url, country_code, user_agent; operations: equals, contains, list, from_list |
| `--set-request-header <name=value>` | set a request header (repeatable) |
| `--remove-request-header <name>` | remove a request header (repeatable) |
| `--set-response-header <name=value>` | set a response header (repeatable) |
| `--remove-response-header <name>` | remove a response header (repeatable) |
| `-d, --data <json>` | extra JSON fields (inline, @file or -); explicit options win |

**Examples**

```sh
parspack cdn rule transform add example.com --name hsts --when 'full_url contains example.com' --set-response-header 'Strict-Transport-Security=max-age=31536000'
parspack cdn rule transform add example.com --name strip --when 'user_agent contains bot' --remove-request-header Cookie
```

### parspack cdn rule rate-limit list

List rate-limit rules

```text
parspack cdn rule rate-limit list <zone>
```

**Examples**

```sh
parspack cdn rule rate-limit list example.com
```

### parspack cdn rule rate-limit delete

Delete a rate-limit rule (destructive)

```text
parspack cdn rule rate-limit delete <zone> <rule-id>
```

**Examples**

```sh
parspack cdn rule rate-limit delete example.com 12
```

### parspack cdn rule rate-limit add

Add a rate-limit rule

```text
parspack cdn rule rate-limit add <zone> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--name <name>` | rule name (required) |
| `--match <pattern>` | URL pattern without scheme, starting with the zone domain (required) |
| `--limit <n/interval>` | static limit, e.g. 100/10s, 600/1m (required) |
| `--burst <n/interval>` | dynamic limit (defaults to --limit) |
| `--challenge <mode>` | what to do over the limit (one of: `js`, `block`, `captcha`, `allow`, `bypass`; default: `block`) |
| `--trust-time <n>` | trust time (default: `1`) |
| `--ban-time <n>` | attack ban time (default: `1`) |
| `--allow-ip <ip>` | never limit this IP (repeatable) |
| `-d, --data <json>` | extra JSON fields (inline, @file or -); explicit options win |

**Examples**

```sh
parspack cdn rule rate-limit add example.com --name login --match 'example.com/login' --limit 20/1m --burst 100/10m --challenge captcha
```

### parspack cdn lb list

List load balancers

```text
parspack cdn lb list <zone>
```

**Examples**

```sh
parspack cdn lb list example.com
```

### parspack cdn lb add

Create a load balancer (servers: [name=]ip[:http[:https]][,weight])

```text
parspack cdn lb add <zone> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--name <name>` | load balancer name (required) |
| `--server <spec>` | primary server (repeatable) |
| `--backup-server <spec>` | backup server (repeatable) |
| `--method <method>` | balancing method (one of: `round_robin`, `c-hash`; default: `round_robin`) |
| `--retry-count <n>` | retries of a failed request (default: `3`) |
| `--fail-count <n>` | failures before a server is marked down (default: `3`) |
| `--recovery-time <seconds>` | time before a down server is retried (default: `60`) |
| `--cookie-persist <seconds>` | enable cookie persistence with this lifetime |
| `--disabled` | create it disabled |
| `-d, --data <json>` | extra JSON fields (inline, @file or -); explicit options win |

**Examples**

```sh
parspack cdn lb add example.com --name web --server 203.0.113.10 --server 203.0.113.11 --backup-server 198.51.100.5
parspack cdn lb add example.com --name api --method c-hash --server api1=203.0.113.20:8080:8443,20
```

### parspack ssl products

List SSL certificate products and prices

```text
parspack ssl products
```

**Examples**

```sh
parspack ssl products
parspack ssl products -o json
```

### parspack ssl order list

List SSL orders

```text
parspack ssl order list [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--domain <text>` | only orders whose domain contains this text |
| `--active` | only active certificates |
| `--expired` | only expired certificates |

**Examples**

```sh
parspack ssl order list
parspack ssl order list --domain example.com --active
```

### parspack ssl order show

Show an SSL order (by id or domain) with its certificate

```text
parspack ssl order show <order>
```

**Examples**

```sh
parspack ssl order show 4821
parspack ssl order show example.com
```

### parspack domain list

List your registered domains

```text
parspack domain list
```

**Examples**

```sh
parspack domain list
parspack domain list --all -o json
```

### parspack domain check

Check whether domains can be registered (and their price)

```text
parspack domain check <domains...>
```

**Examples**

```sh
parspack domain check example.ir
parspack domain check example.com example.net -o json
```

### parspack domain pricing

Show TLD prices (register, renew, transfer)

```text
parspack domain pricing [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--tld <tld>` | only this TLD (repeatable) |

**Examples**

```sh
parspack domain pricing
parspack domain pricing --tld ir --tld com
```

### parspack hosting list

List hosting services

```text
parspack hosting list
```

**Examples**

```sh
parspack hosting list
```

### parspack hosting show

Show a hosting service

```text
parspack hosting show <host>
```

**Examples**

```sh
parspack hosting show example.com
```

### parspack hosting email list

List email accounts of the host's domain

```text
parspack hosting email list <host> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--domain <domain>` | addon domain to list (default: the main domain) |

**Examples**

```sh
parspack hosting email list example.com
```

### parspack hosting email create

Create an email account (password from --password-stdin or prompt)

```text
parspack hosting email create <host> <user> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--domain <domain>` | addon domain (default: the main domain) |
| `--password-stdin` | read the password from stdin |
| `--quota <mb>` | mailbox quota in MB |

**Examples**

```sh
parspack hosting email create example.com info
printf '%s' "$MAIL_PASSWORD" | parspack hosting email create example.com info --password-stdin --quota 500
```

### parspack hosting email delete

Delete an email account and its mail (destructive)

```text
parspack hosting email delete <host> <user> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--domain <domain>` | addon domain (default: the main domain) |

**Examples**

```sh
parspack hosting email delete example.com old
```

### parspack hosting db list

List databases

```text
parspack hosting db list <host>
```

**Examples**

```sh
parspack hosting db list example.com
```

### parspack hosting db create

Create a database (optionally with a user)

```text
parspack hosting db create <host> <name> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--user <name>` | also create this database user |
| `--password-stdin` | read the user's password from stdin |

**Examples**

```sh
parspack hosting db create example.com shop
parspack hosting db create example.com shop --user shop --password-stdin < pw.txt
```

### parspack hosting db delete

Delete a database (destructive: type its name)

```text
parspack hosting db delete <host> <name>
```

**Examples**

```sh
parspack hosting db delete example.com host_shop
```

### parspack hosting cron list

List cron jobs

```text
parspack hosting cron list <host>
```

**Examples**

```sh
parspack hosting cron list example.com
```

### parspack hosting cron add

Add a cron job; schedule is five fields, e.g. "*/5 * * * *"

```text
parspack hosting cron add <host> <schedule> <command>
```

**Examples**

```sh
parspack hosting cron add example.com '*/15 * * * *' /home/user/public_html/cron.php
```

### parspack hosting cron delete

Delete a cron job (destructive)

```text
parspack hosting cron delete <host> <cron-id>
```

**Examples**

```sh
parspack hosting cron delete example.com 3
```

### parspack hosting ssl status

Show the SSL status of every domain on the host

```text
parspack hosting ssl status <host>
```

**Examples**

```sh
parspack hosting ssl status example.com
```

### parspack hosting ssl install-free

Install a free (Let's Encrypt) certificate

```text
parspack hosting ssl install-free <host> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--domain <domain>` | domain to cover (default: the main domain) |
| `--subdomain <name>` | also cover this subdomain (repeatable) |

**Examples**

```sh
parspack hosting ssl install-free example.com --subdomain www --subdomain mail
```

### parspack hosting backup list

List backups

```text
parspack hosting backup list <host>
```

**Examples**

```sh
parspack hosting backup list example.com
```

### parspack hosting backup create

Start a backup

```text
parspack hosting backup create <host> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--type <type>` | Full (files and databases), local_full (files) or database (one of: `Full`, `local_full`, `database`; default: `Full`) |
| `--name <label>` | backup label |

**Examples**

```sh
parspack hosting backup create example.com
parspack hosting backup create example.com --type database --name before-upgrade
```

### parspack hosting backup restore

Restore a backup over the current files (destructive: type the host domain)

```text
parspack hosting backup restore <host> <backup-id>
```

**Examples**

```sh
parspack hosting backup restore example.com 345
```

### parspack paas app list

List applications

```text
parspack paas app list
```

**Examples**

```sh
parspack paas app list
```

### parspack paas app show

Show an application

```text
parspack paas app show <app>
```

**Examples**

```sh
parspack paas app show my-n8n
```

### parspack paas app restart

Restart an application

```text
parspack paas app restart <app>
```

**Examples**

```sh
parspack paas app restart my-n8n
```

### parspack paas app power-on

Power on an application

```text
parspack paas app power-on <app>
```

**Examples**

```sh
parspack paas app power-on my-n8n
```

### parspack paas app power-off

Power off an application (destructive: the app goes offline)

```text
parspack paas app power-off <app>
```

**Examples**

```sh
parspack paas app power-off my-n8n
```

### parspack paas env get

Show environment variables (or one value)

```text
parspack paas env get <app> [name]
```

**Examples**

```sh
parspack paas env get my-n8n
parspack paas env get my-n8n LOG_LEVEL -o raw
```

### parspack paas env set

Set variables (NAME=value …); the app restarts

```text
parspack paas env set <app> <pairs...> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--container <name>` | container to change (default: the first) |

**Examples**

```sh
parspack paas env set my-n8n LOG_LEVEL=debug TZ=Asia/Tehran
```

### parspack paas env unset

Remove variables; the app restarts

```text
parspack paas env unset <app> <names...> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--container <name>` | container to change (default: the first) |

**Examples**

```sh
parspack paas env unset my-n8n DEBUG
```

### parspack paas domain add

Route a domain to the application (HTTPS by default)

```text
parspack paas domain add <app> <domain> [options]
```

**Options**

| Option | Description |
| --- | --- |
| `--service <name>` | service to route to (see `parspack call paas_list_services`) (required) |
| `--port <port>` | service port |
| `--no-ssl` | plain HTTP only |

**Examples**

```sh
parspack paas domain add my-n8n n8n.example.com --service my-n8n --port 5678
```

### parspack paas backup list

List backups

```text
parspack paas backup list <app>
```

**Examples**

```sh
parspack paas backup list my-n8n
```

### parspack paas backup create

Take a backup now

```text
parspack paas backup create <app>
```

**Examples**

```sh
parspack paas backup create my-n8n
```

### parspack completion

Print a shell completion script (bash, zsh, fish, powershell)

```text
parspack completion <shell>
```

**Examples**

```sh
source <(parspack completion bash)
parspack completion zsh > "${fpath[1]}/_parspack"
parspack completion fish > ~/.config/fish/completions/parspack.fish
parspack completion powershell | Out-String | Invoke-Expression
```
