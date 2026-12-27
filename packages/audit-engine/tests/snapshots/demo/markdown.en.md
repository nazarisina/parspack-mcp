# Parspack audit report: `demo-agency`

> Unofficial: not affiliated with or endorsed by Parspack. Read-only: this report was produced without changing anything in the account.

**Grade: D** · Score: 66/100 · Generated: `2026-12-26T10:00:00Z` · Source: saved inventory

## Scores

| Product | Score | Grade |
| --- | ---: | --- |
| Cloud Server | 72 | D |
| CDN | 58 | D |
| SSL | 59 | D |
| Domains | 77 | C |

| Category | Score | Grade |
| --- | ---: | --- |
| Security | 61 | D |
| Reliability | 76 | C |
| Cost | 12 | F |
| Hygiene | 0 | F |

## Open findings

| Critical | High | Medium | Low | Info |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 7 | 6 | 7 | 1 |

## Findings

### Critical (1)

| Rule | Resource | Finding | Fix |
| --- | --- | --- | --- |
| `SRV-004` Database or cache port open to the internet | `fw-default` | tcp 3306, 6379 from 0.0.0.0/0; attached to web-1, db-1 | Remove the rule; reach databases over the VPC private network. |

### High (7)

| Rule | Resource | Finding | Fix |
| --- | --- | --- | --- |
| `SRV-002` SSH (port 22) is open to the internet | `fw-default` | tcp 22 from 0.0.0.0/0; attached to web-1, db-1 | Restrict SSH to office or VPN addresses, or reach the VM through a bastion. |
| `CDN-003` Minimum TLS version is below 1.2 | `mahshid-gallery.ir` | Minimum TLS version is 1.0 | `parspack cdn ssl set-min-tls mahshid-gallery.ir 1.2` |
| `CDN-009` Unproxied record exposes the IP of a proxied origin | `mail.mahshid-gallery.ir A` | mail.mahshid-gallery.ir (direct) resolves to 203.0.113.10, the IP of proxied mahshid-gallery.ir | The origin behind the CDN can be found through this record. Proxy it, or move the service (mail, FTP, panel) to a different IP than the web origin. |
| `CDN-010` Mail server record is proxied through the CDN | `example-shop.com MX` | MX target mx.example-shop.com is proxied (cdn-no-caching) | `parspack cdn dns upsert example-shop.com mx A 203.0.113.50 --ttl 3600 --proxy direct` |
| `SSL-001` Certificate order is stuck in a pending state | `mahashid-gallery.ir` | Order has been in status "first" for 12 days (paid) | Finish the order: submit the CSR, complete the validation challenge, verify (operations ssl_process_ssl_order_complete_workflow and ssl_verify_domain_ownership_challenge). |
| `SSL-004` Certificate order domain looks like a typo of a domain you own | `mahashid-gallery.ir` | Order domain mahashid-gallery.ir looks like mahshid-gallery.ir (distance 1), found in CDN, Domains | The order's domain looks like a typo of a domain you own. A certificate for the wrong name is useless; cancel and reorder with the right name. |
| `DOM-001` Domain registration expires soon | `example-shop.com` | Domain expires in 20 days (2027-01-15) | Renew the domain (operation domain_renew_domain with domain "example-shop.com" and reg_period; billable). |

### Medium (6)

| Rule | Resource | Finding | Fix |
| --- | --- | --- | --- |
| `SRV-013` SSH key uses a weak algorithm or key size | `old-laptop` | RSA key has 1024 bits (minimum 2048) | Replace it with an ed25519 key and remove the weak one. |
| `CDN-005` DDoS protection action is set to none | `mahshid-gallery.ir` | DDoS action is none | `parspack cdn ddos set mahshid-gallery.ir js` |
| `CDN-014` Mail domain has a missing or weak SPF record | `mahshid-gallery.ir` | No SPF record | Publish exactly one SPF record ending in -all or ~all. |
| `CDN-015` Mail domain has no DMARC policy or only p=none | `mahshid-gallery.ir` | No DMARC record | Publish DMARC: start with p=none and reports, then move to quarantine. |
| `SSL-001` Certificate order is stuck in a pending state | `old-client.com` | Order has been in status "on_hold" for 30 days | Finish the order: submit the CSR, complete the validation challenge, verify (operations ssl_process_ssl_order_complete_workflow and ssl_verify_domain_ownership_challenge). |
| `DOM-001` Domain registration expires soon | `old-client.com` | Domain expires in 45 days (2027-02-09) | Renew the domain (operation domain_renew_domain with domain "old-client.com" and reg_period; billable). |

### Low (7)

| Rule | Resource | Finding | Fix |
| --- | --- | --- | --- |
| `SRV-008` Powered-off VM is still billed | `legacy-app` | VM has been powered off for 41 days | A powered-off VM is still billed. Snapshot and delete it, or power it on. |
| `SRV-012` Reserved IP is not assigned to any VM | `203.0.113.40` | Reserved IP 203.0.113.40 is not assigned | Assign it to a VM or release it; unassigned reserved IPs are billed. |
| `CDN-012` Stale ACME validation record | `_acme-challenge.example-shop.com TXT` | _acme-challenge.example-shop.com TXT is not needed by any pending SSL order | The validation it served is finished. Delete it (operation cdn_delete_dns_record, destructive). |
| `CDN-013` DNSSEC is disabled | `client-portal.ir` | DNSSEC is disabled | `parspack call cdn_update_dns_sec_status --param zone_uuid=123e4567-e89b-12d3-a456-426614174003 --param enabled=true` |
| `CDN-013` DNSSEC is disabled | `mahshid-gallery.ir` | DNSSEC is disabled | `parspack call cdn_update_dns_sec_status --param zone_uuid=123e4567-e89b-12d3-a456-426614174000 --param enabled=true` |
| `CDN-015` Mail domain has no DMARC policy or only p=none | `example-shop.com` | DMARC policy is p=none | Publish DMARC: start with p=none and reports, then move to quarantine. |
| `CDN-016` Mail domain has no DKIM record | `mahshid-gallery.ir` | No DKIM record (no *._domainkey TXT or CNAME) | Publish the DKIM key your mail provider gives you. |

### Info (1)

| Rule | Resource | Finding | Fix |
| --- | --- | --- | --- |
| `CDN-007` Web application firewall is not available on this plan | `mahshid-gallery.ir` | The free plan has no WAF | The WAF is not part of this plan. Upgrade the plan if the site needs one. |

## Coverage

| Product | Status | Resources | Gaps |
| --- | --- | ---: | ---: |
| Cloud Server | audited | 10 | 0 |
| CDN | audited | 24 | 1 |
| SSL | audited | 5 | 0 |
| Domains | audited | 6 | 0 |

## Notices

- `plan_limited` CDN: 1 check(s) not available on the current plan
- `unknown_status` Unknown SSL order status "on_hold" was treated as pending

---

<sub>parspack-auditor 0.1.1 · 36 rules · Unofficial: not affiliated with or endorsed by Parspack. Read-only: this report was produced without changing anything in the account.</sub>
