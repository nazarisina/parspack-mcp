# Rule reference

> Generated from the rule registry by `npm run docs -w parspack-auditor`; do not edit by hand.

parspack-auditor 0.1 has 36 rules. Each rule reads the inventory collected with GET requests only and never changes anything. Use `parspack-audit --explain <id>` for the same text in the terminal.

## Contents

- **Cloud Server**
  - [SRV-001](#srv-001-vm-with-a-public-ip-has-no-firewall-attached): VM with a public IP has no firewall attached (high)
  - [SRV-002](#srv-002-ssh-port-22-is-open-to-the-internet): SSH (port 22) is open to the internet (high)
  - [SRV-003](#srv-003-rdp-port-3389-is-open-to-the-internet): RDP (port 3389) is open to the internet (high)
  - [SRV-004](#srv-004-database-or-cache-port-open-to-the-internet): Database or cache port open to the internet (critical)
  - [SRV-005](#srv-005-firewall-allows-all-ports-from-the-internet): Firewall allows all ports from the internet (critical)
  - [SRV-006](#srv-006-automated-backups-are-disabled-on-a-running-vm): Automated backups are disabled on a running VM (medium)
  - [SRV-007](#srv-007-running-vm-has-no-backup-or-snapshot-at-all): Running VM has no backup or snapshot at all (high)
  - [SRV-008](#srv-008-powered-off-vm-is-still-billed): Powered-off VM is still billed (low)
  - [SRV-009](#srv-009-vm-runs-an-operating-system-past-end-of-life): VM runs an operating system past end of life (medium)
  - [SRV-012](#srv-012-reserved-ip-is-not-assigned-to-any-vm): Reserved IP is not assigned to any VM (low)
  - [SRV-013](#srv-013-ssh-key-uses-a-weak-algorithm-or-key-size): SSH key uses a weak algorithm or key size (medium)
  - [SRV-015](#srv-015-firewall-change-failed-or-is-still-pending): Firewall change failed or is still pending (medium)
- **CDN**
  - [CDN-001](#cdn-001-hsts-is-disabled): HSTS is disabled (medium)
  - [CDN-003](#cdn-003-minimum-tls-version-is-below-12): Minimum TLS version is below 1.2 (high)
  - [CDN-004](#cdn-004-http-is-not-redirected-to-https): HTTP is not redirected to HTTPS (medium)
  - [CDN-005](#cdn-005-ddos-protection-action-is-set-to-none): DDoS protection action is set to none (medium)
  - [CDN-006](#cdn-006-no-rate-limit-on-login-or-api-paths): No rate limit on login or API paths (medium)
  - [CDN-007](#cdn-007-web-application-firewall-is-not-available-on-this-plan): Web application firewall is not available on this plan (info)
  - [CDN-009](#cdn-009-unproxied-record-exposes-the-ip-of-a-proxied-origin): Unproxied record exposes the IP of a proxied origin (high)
  - [CDN-010](#cdn-010-mail-server-record-is-proxied-through-the-cdn): Mail server record is proxied through the CDN (high)
  - [CDN-011](#cdn-011-wildcard-record-is-proxied): Wildcard record is proxied (low)
  - [CDN-012](#cdn-012-stale-acme-validation-record): Stale ACME validation record (low)
  - [CDN-013](#cdn-013-dnssec-is-disabled): DNSSEC is disabled (low)
  - [CDN-014](#cdn-014-mail-domain-has-a-missing-or-weak-spf-record): Mail domain has a missing or weak SPF record (medium)
  - [CDN-015](#cdn-015-mail-domain-has-no-dmarc-policy-or-only-pnone): Mail domain has no DMARC policy or only p=none (medium)
  - [CDN-016](#cdn-016-mail-domain-has-no-dkim-record): Mail domain has no DKIM record (low)
  - [CDN-017](#cdn-017-cdn-connects-to-the-origin-over-plain-http): CDN connects to the origin over plain HTTP (medium)
  - [CDN-018](#cdn-018-domain-does-not-use-the-zones-assigned-nameservers): Domain does not use the zone's assigned nameservers (high)
  - [CDN-020](#cdn-020-edge-certificate-expires-soon-has-expired-or-is-in-error): Edge certificate expires soon, has expired, or is in error (high)
- **SSL**
  - [SSL-001](#ssl-001-certificate-order-is-stuck-in-a-pending-state): Certificate order is stuck in a pending state (medium)
  - [SSL-003](#ssl-003-certificate-expires-soon-or-has-expired): Certificate expires soon or has expired (high)
  - [SSL-004](#ssl-004-certificate-order-domain-looks-like-a-typo-of-a-domain-you-own): Certificate order domain looks like a typo of a domain you own (high)
- **Domains**
  - [DOM-001](#dom-001-domain-registration-expires-soon): Domain registration expires soon (high)
  - [DOM-002](#dom-002-registrar-lock-is-off): Registrar lock is off (medium)
  - [DOM-004](#dom-004-domain-does-not-use-the-nameservers-of-its-cdn-zone): Domain does not use the nameservers of its CDN zone (high)
  - [DOM-006](#dom-006-domain-has-fewer-than-two-nameservers): Domain has fewer than two nameservers (medium)

## Cloud Server

### SRV-001 VM with a public IP has no firewall attached

| | |
| --- | --- |
| Severity | high |
| Category | security |
| Resource | `server.vm` |
| Tags | `network` |
| Since | 0.1.0 |

**Why it matters**

A VM reachable on a public IP without a cloud firewall exposes every listening service to the internet. Host firewalls are often missing or disabled by images and scripts. A cloud firewall is a second, centrally visible layer.

**How to fix**

Attach a firewall that allows only the ports the VM serves (operation server_add_vms_to_a_firewall with firewall_id and vm_ids ["<id>"]).

**References**

- <https://www.cisa.gov/news-events/news/securing-network-infrastructure-devices>

### SRV-002 SSH (port 22) is open to the internet

| | |
| --- | --- |
| Severity | high |
| Category | security |
| Resource | `server.firewall` |
| Tags | `network` |
| Since | 0.1.0 |

**Why it matters**

SSH open to the whole internet receives constant password-guessing and exploit traffic. A leaked key or a weak password is then enough to take over the VM. Limiting the source addresses removes almost all of that exposure.

**How to fix**

Restrict SSH to office or VPN addresses, or reach the VM through a bastion.

**References**

- <https://www.cisa.gov/news-events/news/securing-network-infrastructure-devices>

### SRV-003 RDP (port 3389) is open to the internet

| | |
| --- | --- |
| Severity | high |
| Category | security |
| Resource | `server.firewall` |
| Tags | `network` |
| Since | 0.1.0 |

**Why it matters**

RDP exposed to the internet is one of the most common initial access paths for ransomware. It is scanned continuously and has a history of pre-authentication vulnerabilities.

**How to fix**

Restrict RDP to known addresses or put it behind a VPN.

**References**

- <https://www.cisa.gov/news-events/news/securing-network-infrastructure-devices>

### SRV-004 Database or cache port open to the internet

| | |
| --- | --- |
| Severity | critical |
| Category | security |
| Resource | `server.firewall` |
| Tags | `network` |
| Since | 0.1.0 |

**Why it matters**

Databases, caches and admin services such as MySQL, PostgreSQL, Redis, MongoDB, Elasticsearch, Docker and VNC are not meant to face the internet. Exposed instances are found by scanners within hours and are routinely wiped or ransomed.

**How to fix**

Remove the rule; reach databases over the VPC private network.

**References**

- <https://owasp.org/www-project-top-ten/>

### SRV-005 Firewall allows all ports from the internet

| | |
| --- | --- |
| Severity | critical |
| Category | security |
| Resource | `server.firewall` |
| Tags | `network` |
| Since | 0.1.0 |

**Why it matters**

An inbound rule that allows every port from anywhere makes the firewall a no-op for that protocol. Every service on the attached VMs, including ones started by accident, is reachable from the internet.

**How to fix**

Replace the rule with rules for the specific ports in use.

**References**

- <https://www.cisa.gov/news-events/news/securing-network-infrastructure-devices>

### SRV-006 Automated backups are disabled on a running VM

| | |
| --- | --- |
| Severity | medium |
| Category | reliability |
| Resource | `server.vm` |
| Tags | `backup` |
| Since | 0.1.0 |

**Why it matters**

Without automated backups a disk failure, a bad deployment or a compromise can lose all data on the VM. Backups taken by the platform are independent of the VM's own state and cost little compared to a rebuild.

**How to fix**

Enable automated backups (billable).

API operation: `server_initiate_a_vm_action`

### SRV-007 Running VM has no backup or snapshot at all

| | |
| --- | --- |
| Severity | high |
| Category | reliability |
| Resource | `server.vm` |
| Tags | `backup` |
| Since | 0.1.0 |

**Why it matters**

The VM has no automated backups, no stored backup and no snapshot, so there is no restore point of any kind. Any data loss on it is permanent.

**How to fix**

Take a snapshot now and enable backups.

### SRV-008 Powered-off VM is still billed

| | |
| --- | --- |
| Severity | low |
| Category | cost |
| Resource | `server.vm` |
| Since | 0.1.0 |

**Why it matters**

A stopped VM keeps its disk, IP and size reserved and is billed as if it were running. VMs left off for a long time are usually forgotten.

**How to fix**

A powered-off VM is still billed. Snapshot and delete it, or power it on.

### SRV-009 VM runs an operating system past end of life

| | |
| --- | --- |
| Severity | medium (set per finding (see the rationale)) |
| Category | security |
| Resource | `server.vm` |
| Tags | `expiry` |
| Since | 0.1.0 |

**Why it matters**

An operating system past its end of life gets no security updates, so every new vulnerability in its kernel and packages stays open. The longer it has been unsupported, the more public exploits apply to it.

**How to fix**

Rebuild the VM on a supported release or migrate the workload.

**References**

- <https://ubuntu.com/about/release-cycle>
- <https://wiki.debian.org/LTS>
- <https://www.centos.org/centos-linux-eol/>

### SRV-012 Reserved IP is not assigned to any VM

| | |
| --- | --- |
| Severity | low |
| Category | cost |
| Resource | `server.reserved_ip` |
| Since | 0.1.0 |

**Why it matters**

A reserved IP that is not attached to a VM is billed without serving anything. It is often left behind after a VM was deleted.

**How to fix**

Assign it to a VM or release it; unassigned reserved IPs are billed.

### SRV-013 SSH key uses a weak algorithm or key size

| | |
| --- | --- |
| Severity | medium |
| Category | security |
| Resource | `server.ssh_key` |
| Since | 0.1.0 |

**Why it matters**

DSA keys are disabled by default in current OpenSSH and RSA keys under 2048 bits are below current recommendations. A weak key can be factored or brute-forced, giving access to every VM it is installed on.

**How to fix**

Replace it with an ed25519 key and remove the weak one.

**References**

- <https://csrc.nist.gov/pubs/sp/800/57/pt1/r5/final>

### SRV-015 Firewall change failed or is still pending

| | |
| --- | --- |
| Severity | medium |
| Category | reliability |
| Resource | `server.firewall` |
| Tags | `network` |
| Since | 0.1.0 |

**Why it matters**

A firewall whose last change failed or is still pending does not enforce the rules shown in the panel. Traffic may be allowed that the rules deny, or blocked that they allow.

**How to fix**

The last change was not applied; re-apply the rules and check the firewall.

## CDN

### CDN-001 HSTS is disabled

| | |
| --- | --- |
| Severity | medium |
| Category | security |
| Resource | `cdn.zone` |
| Tags | `tls` |
| Facts read | `hsts` |
| Since | 0.1.0 |

**Why it matters**

Without HSTS a browser's first request to the site can go over plain HTTP, where an attacker on the network can downgrade or intercept it. HSTS tells browsers to use HTTPS only, for the max-age period.

**How to fix**

Enable HSTS once every subdomain serves HTTPS.

API operation: `cdn_update_hsts`

**References**

- <https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Strict-Transport-Security>

### CDN-003 Minimum TLS version is below 1.2

| | |
| --- | --- |
| Severity | high |
| Category | security |
| Resource | `cdn.zone` |
| Tags | `tls` |
| Facts read | `minTls` |
| Since | 0.1.0 |

**Why it matters**

TLS 1.0 and 1.1 are deprecated (RFC 8996) and lack modern cipher suites. Allowing them lets a client or attacker negotiate a weak connection, and fails PCI DSS and most security baselines.

**How to fix**

Set the minimum TLS version to 1.2.

API operation: `cdn_update_min_tls_version`

**References**

- <https://www.rfc-editor.org/rfc/rfc8996>
- <https://csrc.nist.gov/pubs/sp/800/52/r2/final>

### CDN-004 HTTP is not redirected to HTTPS

| | |
| --- | --- |
| Severity | medium |
| Category | security |
| Resource | `cdn.zone` |
| Tags | `tls` |
| Facts read | `httpsRedirect` |
| Since | 0.1.0 |

**Why it matters**

When plain HTTP is served instead of redirected, visitors who type the bare domain or follow an old link use an unencrypted connection. Cookies and form data can then be read or changed in transit.

**How to fix**

Turn on the HTTPS redirect.

API operation: `cdn_update_https_convertor`

**References**

- <https://developer.mozilla.org/en-US/docs/Web/Security/Practical_implementation_guides/TLS>

### CDN-005 DDoS protection action is set to none

| | |
| --- | --- |
| Severity | medium |
| Category | security |
| Resource | `cdn.zone` |
| Facts read | `ddos` |
| Since | 0.1.0 |

**Why it matters**

With the DDoS action set to none, the CDN passes attack traffic to the origin without a challenge. A JavaScript challenge stops most automated floods without affecting real visitors.

**How to fix**

Set the DDoS action to a JavaScript challenge (js).

API operation: `cdn_update_ddos_action`

**References**

- <https://www.cisa.gov/news-events/news/understanding-denial-service-attacks>

### CDN-006 No rate limit on login or API paths

| | |
| --- | --- |
| Severity | medium |
| Category | security |
| Resource | `cdn.zone` |
| Facts read | `rateLimits`, `dns` |
| Since | 0.1.0 |

**Why it matters**

Login, registration and API endpoints are the targets of credential stuffing and brute-force attacks. A rate-limit rule at the edge slows these attacks down before they reach the application.

**How to fix**

Add a rate-limit rule for the login and API paths (operation cdn_store_rate_limit_rule).

**References**

- <https://owasp.org/www-community/controls/Blocking_Brute_Force_Attacks>

### CDN-007 Web application firewall is not available on this plan

| | |
| --- | --- |
| Severity | info |
| Category | security |
| Resource | `cdn.zone` |
| Tags | `plan` |
| Since | 0.1.0 |

**Why it matters**

The zone's plan does not include the ModSecurity web application firewall, so injection and other application-layer attacks reach the origin unfiltered. This is informational: it depends on the plan, not on a setting.

**How to fix**

The WAF is not part of this plan. Upgrade the plan if the site needs one.

**References**

- <https://owasp.org/www-project-modsecurity-core-rule-set/>

### CDN-009 Unproxied record exposes the IP of a proxied origin

| | |
| --- | --- |
| Severity | high |
| Category | security |
| Resource | `cdn.dns_record` |
| Tags | `dns`, `network` |
| Since | 0.1.0 |

**Why it matters**

A direct (unproxied) A or AAAA record that points at the same IP as a proxied record publishes the origin's address. Attackers then bypass the CDN, and with it the WAF, DDoS protection and rate limits, by connecting to the IP directly. Mail and FTP hosts are the usual cause.

**How to fix**

The origin behind the CDN can be found through this record. Proxy it, or move the service (mail, FTP, panel) to a different IP than the web origin.

**References**

- <https://developer.mozilla.org/en-US/docs/Glossary/CDN>

### CDN-010 Mail server record is proxied through the CDN

| | |
| --- | --- |
| Severity | high |
| Category | reliability |
| Resource | `cdn.dns_record` |
| Tags | `email`, `dns` |
| Since | 0.1.0 |

**Why it matters**

The CDN proxies only HTTP and HTTPS. When the host an MX record points to is proxied, its name resolves to CDN edge addresses that do not accept SMTP, so incoming mail is delayed or bounced.

**How to fix**

Mail cannot pass through an HTTP proxy. Set the mail host's record to direct.

**References**

- <https://www.rfc-editor.org/rfc/rfc5321>

### CDN-011 Wildcard record is proxied

| | |
| --- | --- |
| Severity | low |
| Category | security |
| Resource | `cdn.dns_record` |
| Tags | `dns` |
| Since | 0.1.0 |

**Why it matters**

A proxied wildcard sends every subdomain, including ones nobody configured, through the CDN to the origin. This widens the attack surface and hides typos and stale names.

**How to fix**

Every unknown subdomain is routed to the origin. Replace the wildcard with explicit records, or make it direct.

### CDN-012 Stale ACME validation record

| | |
| --- | --- |
| Severity | low |
| Category | hygiene |
| Resource | `cdn.dns_record` |
| Tags | `dns`, `cross-product` |
| Since | 0.1.0 |

**Why it matters**

An _acme-challenge TXT record is only needed while a certificate order is being validated. Left behind it clutters the zone and documents past validations; no pending SSL order in this account needs it.

**How to fix**

The validation it served is finished. Delete it (operation cdn_delete_dns_record, destructive).

**References**

- <https://www.rfc-editor.org/rfc/rfc8555#section-8.4>

### CDN-013 DNSSEC is disabled

| | |
| --- | --- |
| Severity | low |
| Category | security |
| Resource | `cdn.zone` |
| Tags | `dns` |
| Facts read | `dnssec` |
| Since | 0.1.0 |

**Why it matters**

Without DNSSEC, resolvers cannot verify that answers for the zone are authentic, so a cache-poisoning attack can redirect visitors or mail. Enabling it signs the zone; the DS record at the registrar completes the chain.

**How to fix**

Enable DNSSEC and add the DS record at the registrar.

API operation: `cdn_update_dns_sec_status`

**References**

- <https://www.icann.org/resources/pages/dnssec-what-is-it-why-important-2019-03-05-en>

### CDN-014 Mail domain has a missing or weak SPF record

| | |
| --- | --- |
| Severity | medium (set per finding (see the rationale)) |
| Category | security |
| Resource | `cdn.zone` |
| Tags | `email`, `dns` |
| Facts read | `dns` |
| Since | 0.1.0 |

**Why it matters**

SPF lists the servers allowed to send mail for the domain. Without exactly one valid SPF record, receivers cannot reject forged mail, so the domain is easy to spoof for phishing, and legitimate mail is more likely to land in spam.

**How to fix**

Publish exactly one SPF record ending in -all or ~all.

**References**

- <https://www.rfc-editor.org/rfc/rfc7208>

### CDN-015 Mail domain has no DMARC policy or only p=none

| | |
| --- | --- |
| Severity | medium (set per finding (see the rationale)) |
| Category | security |
| Resource | `cdn.zone` |
| Tags | `email`, `dns` |
| Facts read | `dns` |
| Since | 0.1.0 |

**Why it matters**

DMARC tells receivers what to do with mail that fails SPF and DKIM and where to send reports. Without it, or with p=none, spoofed mail using the domain is still delivered.

**How to fix**

Publish DMARC: start with p=none and reports, then move to quarantine.

**References**

- <https://www.rfc-editor.org/rfc/rfc7489>

### CDN-016 Mail domain has no DKIM record

| | |
| --- | --- |
| Severity | low |
| Category | security |
| Resource | `cdn.zone` |
| Tags | `email`, `dns` |
| Facts read | `dns` |
| Since | 0.1.0 |

**Why it matters**

DKIM signs outgoing mail so receivers can verify it was not forged or altered. Without a DKIM key in DNS, DMARC can only rely on SPF, which breaks on forwarding.

**How to fix**

Publish the DKIM key your mail provider gives you.

**References**

- <https://www.rfc-editor.org/rfc/rfc6376>

### CDN-017 CDN connects to the origin over plain HTTP

| | |
| --- | --- |
| Severity | medium |
| Category | security |
| Resource | `cdn.zone` |
| Tags | `tls` |
| Facts read | `upstream` |
| Since | 0.1.0 |

**Why it matters**

With the edge-to-origin connection set to HTTP, traffic between the CDN and the server is unencrypted even when visitors see HTTPS. Anyone on that path can read or change it.

**How to fix**

Serve HTTPS on the origin and set the connection to https.

API operation: `cdn_update_edge_to_upstream_connection`

**References**

- <https://csrc.nist.gov/pubs/sp/800/52/r2/final>

### CDN-018 Domain does not use the zone's assigned nameservers

| | |
| --- | --- |
| Severity | high |
| Category | reliability |
| Resource | `cdn.zone` |
| Tags | `dns` |
| Since | 0.1.0 |

**Why it matters**

The zone only takes effect when the domain's nameservers point at the ones Parspack assigned. Until then DNS records, proxying and every security setting of the zone have no effect.

**How to fix**

Point the domain's nameservers at the assigned ones; until then no CDN setting has any effect.

### CDN-020 Edge certificate expires soon, has expired, or is in error

| | |
| --- | --- |
| Severity | high (set per finding (see the rationale)) |
| Category | reliability |
| Resource | `cdn.zone` |
| Tags | `tls`, `expiry` |
| Facts read | `certificates` |
| Since | 0.1.0 |

**Why it matters**

When the edge certificate expires or fails, browsers show a full-page warning and most visitors and API clients stop. Automatic renewal can fail silently, for example after a DNS change.

**How to fix**

Renew or reissue the certificate.

## SSL

### SSL-001 Certificate order is stuck in a pending state

| | |
| --- | --- |
| Severity | medium (set per finding (see the rationale)) |
| Category | reliability |
| Resource | `ssl.order` |
| Since | 0.1.0 |

**Why it matters**

An order that stays pending never produces a certificate: the CSR was not submitted or domain validation did not complete. A paid order stuck this way is money spent on a certificate that is not protecting anything.

**How to fix**

Finish the order: submit the CSR, complete the validation challenge, verify (operations ssl_process_ssl_order_complete_workflow and ssl_verify_domain_ownership_challenge).

### SSL-003 Certificate expires soon or has expired

| | |
| --- | --- |
| Severity | high (set per finding (see the rationale)) |
| Category | reliability |
| Resource | `ssl.order` |
| Tags | `tls`, `expiry` |
| Since | 0.1.0 |

**Why it matters**

An expired certificate makes browsers and API clients refuse the connection. Purchased certificates are not renewed automatically: a new order must be issued and installed before the date.

**How to fix**

Renew: create a new order and install the new certificate before the date.

### SSL-004 Certificate order domain looks like a typo of a domain you own

| | |
| --- | --- |
| Severity | high |
| Category | reliability |
| Resource | `ssl.order` |
| Tags | `cross-product` |
| Since | 0.1.0 |

**Why it matters**

The order's domain is one or two characters away from a domain this account owns, and matches none of them. A certificate for a misspelled name does not cover the real site, so the site stays unprotected while the order looks complete.

**How to fix**

The order's domain looks like a typo of a domain you own. A certificate for the wrong name is useless; cancel and reorder with the right name.

## Domains

### DOM-001 Domain registration expires soon

| | |
| --- | --- |
| Severity | high (set per finding (see the rationale)) |
| Category | reliability |
| Resource | `domain.domain` |
| Tags | `expiry` |
| Since | 0.1.0 |

**Why it matters**

When a domain registration lapses, the website, mail and every service using the name stop working, and after the grace period someone else can register it. Renewal needs a paid invoice, so it should start well before the date.

**How to fix**

Renew the domain (operation domain_renew_domain with domain "<name>" and reg_period; billable).

**References**

- <https://www.icann.org/resources/pages/registrant-rights-2013-04-03-en>

### DOM-002 Registrar lock is off

| | |
| --- | --- |
| Severity | medium |
| Category | security |
| Resource | `domain.domain` |
| Facts read | `details` |
| Since | 0.1.0 |

**Why it matters**

The registrar (transfer) lock prevents the domain from being transferred away without first unlocking it. With it off, a compromised account or a social-engineering request can move the domain to another registrar.

**How to fix**

Turn the registrar lock on.

API operation: `domain_update_domain_lock`

**References**

- <https://www.icann.org/resources/pages/locked-2013-05-03-en>

### DOM-004 Domain does not use the nameservers of its CDN zone

| | |
| --- | --- |
| Severity | high (set per finding (see the rationale)) |
| Category | reliability |
| Resource | `domain.domain` |
| Tags | `cross-product`, `dns` |
| Facts read | `nameservers` |
| Since | 0.1.0 |

**Why it matters**

The domain has a CDN zone in this account, but its nameservers at the registrar point elsewhere. The zone's records and protections are then not used, or used only by some resolvers when the set is mixed.

**How to fix**

Set the domain's nameservers to the ones assigned to its CDN zone.

### DOM-006 Domain has fewer than two nameservers

| | |
| --- | --- |
| Severity | medium |
| Category | reliability |
| Resource | `domain.domain` |
| Tags | `dns` |
| Facts read | `nameservers` |
| Since | 0.1.0 |

**Why it matters**

DNS relies on at least two nameservers so that the domain still resolves when one is down or unreachable. With a single nameserver, any outage of it takes the website and mail offline.

**How to fix**

Configure at least two nameservers.

**References**

- <https://www.rfc-editor.org/rfc/rfc1034>
