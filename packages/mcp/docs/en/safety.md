# Safety model

[فارسی](../fa/safety.md) · [Docs home](../../README.md)

An AI assistant with your Parspack token can do anything the token allows. `parspack-mcp` adds guard rails so that the dangerous things need an explicit decision from you, not just a confident model.

## The switches

| Setting | Default | What it controls |
|---|---|---|
| `PARSPACK_READ_ONLY=true` | off | Only side-effect-free GET operations are available (229 of 490). Wins over the other two switches. |
| `PARSPACK_ALLOW_DESTRUCTIVE=true` | off | Enables the **71 destructive** operations. |
| `PARSPACK_ALLOW_BILLING=true` | off | Enables the **31 billable** operations. |
| `PARSPACK_DRY_RUN=true` / `writes` | off | Shows requests instead of sending them (all of them, or only the non-read-only ones). |
| `PARSPACK_PRODUCTS` | all | Products you do not list are not loaded at all. |
| `PARSPACK_DENY_OPERATIONS` | empty | Comma-separated operation names or globs (`*`, `?`) that are **always** blocked, whatever else is allowed. Read-only operations can be denied too. |
| `PARSPACK_CONFIRM_MODE` | `risky` | An **enabled** risky call (billable, destructive, or one of the disruptive updates) returns a preview and a token instead of running; only `parspack_confirm` executes it. `writes` asks before every change, `off` restores the 0.1.x behaviour. See [Confirmation](confirmation.md). |

The switches decide what may run at all; confirmation adds a second step for what may run, and never enables anything. With the defaults, 388 of the 490 operations are available. Everything except destructive and billable operations works, including ordinary changes such as creating DNS records, editing firewall rules, restarting applications or installing WordPress plugins.

### How gating works

- In **full mode** a gated operation is **not registered**: the model never sees it. If it calls the name anyway, the call is refused with the setting that would enable it.
- In **compact mode** gated operations are hidden from search results (unless `include_disabled: true`), and `parspack_call_operation` refuses them with the same message.
- **Curated tools** apply the same checks to every operation they call. A curated tool that needs a disabled operation is not registered; for example `parspack_upsert_dns_record` disappears in read-only mode.
- Tools carry MCP annotations (`readOnlyHint`, `destructiveHint`), so clients that ask for confirmation on risky tools can do so. With confirmation on, `parspack_confirm` is the only tool that executes risky calls and the only one with `destructiveHint: true`; require human approval for it in your client.
- **Dry-run never bypasses gating.** A blocked operation is still blocked in dry-run mode.

### Deny list

`PARSPACK_DENY_OPERATIONS` hard-blocks specific operations. It is checked before every other switch, so a denied operation stays blocked even with `PARSPACK_ALLOW_DESTRUCTIVE=true` and `PARSPACK_ALLOW_BILLING=true`, in dry-run mode, and inside curated tools (for example denying `cdn_store_dns_record` makes `parspack_upsert_dns_record` refuse to create records). Patterns are case-insensitive and match the whole operation name; `*` matches any characters and `?` one character.

```bash
# Allow destructive operations in general, but never delete VMs, zones or hosts, and never order anything on the CDN
PARSPACK_ALLOW_DESTRUCTIVE=true
PARSPACK_DENY_OPERATIONS="server_destroy_*,cdn_destroy_service,hosting_delete_host,cdn_order"
```

At startup the server warns on stderr about patterns that match no operation (usually a typo). Invalid characters (anything other than letters, digits, `_`, `*`, `?`) stop the server with a configuration error. The same variable is honoured by `parspack-cli`.

## What counts as destructive (71)

An operation is destructive when it deletes or overwrites something that cannot simply be recreated, or takes a service offline:

- **every `DELETE`** (VMs, snapshots, DNS records, firewall rules, databases, email accounts, PaaS apps, …);
- operations named **delete, destroy, remove, uninstall, terminate, purge, restore, rollback, reset, rebuild, power off, shutdown, revoke, disconnect, wipe**, e.g. `server_destroy_an_existing_vm`, `cdn_destroy_cache`, `hosting_reset_host`, `paas_power_off_an_application`, `paas_restore_a_backup`, `paas_roll_back_an_application_image`;
- reviewed additions:
  - `hosting_restore_backup`, `hosting_terminate_retailer_hosts`, `hosting_suspend_retailer_hosts`: GET endpoints that overwrite or take down a host;
  - `hosting_change_host_password`, `hosting_change_email_account_password` (and the `reset_*_password` operations): they lock out whoever uses the current password;
  - `ssl_reissue_certificate_with_new_csr`: replaces the issued certificate;
  - `paas_sync_persistent_volumes`: "creates, resizes or deletes persistent volume claims";
  - `paas_set_the_backup_schedule_count`, `paas_set_image_retention_limit`: lowering a retention limit deletes old backups or the images needed for a rollback.

## What counts as billable (31)

An operation is billable when it places an order, creates an invoice or adds a paid resource:

- non-GET operations under order / invoice / billing tags or `/orders/` paths: domain register, renew and transfer, hosting and SSL orders, CDN plan orders, invoice generation, wallet charge;
- reviewed additions: `server_create_a_new_vm`, `server_create_new_reserved_ip`, `domain_renew_domain_invoice`, `domain_retry_register_domain`, `domain_retry_transfer_domain`, `hosting_add_addon_domain`, `hosting_start_new_file_scan`, `paas_create_an_application`, `paas_change_resources_v2_supports_disks`, `paas_change_replica_count`.

**Not billable:** price quotes and checks, such as `hosting_modify_host_cost`, `hosting_daily_backup_order_cost`, `hosting_get_host_order_price`, `domain_show_tld_pricing`, `domain_get_ir_domain_renew_periods` (a POST that only returns prices) and `hosting_check_bulk_promotion_code`. `paas_claim_a_gift` adds credit and spends nothing.

## Argument-gated operations

Two multi-purpose endpoints stay registered, but some argument values are gated. Blocked values are removed from the advertised enum and rejected at call time:

| Tool | Always allowed | Needs `ALLOW_DESTRUCTIVE` | Needs `ALLOW_BILLING` |
|---|---|---|---|
| `server_initiate_a_vm_action` (`type`) | `reboot`, `power_on`, `rename`, `enable_ipv6` | `power_off`, `restore`, `rebuild`, `password_reset`, `disable_backups` | `enable_backups`, `resize`, `snapshot`, `change_backup_policy` |
| `server_initiate_a_reserved_ip_action` (`type`) | `assign` | `unassign` (takes the public IP away from a VM) | none |

## GET endpoints that change state

Six GET endpoints have side effects, so they get no `readOnlyHint` and are hidden in read-only mode. Read-only mode therefore exposes 229 tools although the spec has 235 GETs:

| Operation | Effect |
|---|---|
| `hosting_restore_backup` | restores a backup over the live host (also destructive) |
| `hosting_terminate_retailer_hosts` | terminates a reseller host (also destructive) |
| `hosting_suspend_retailer_hosts` | suspends a reseller host (also destructive) |
| `hosting_activate_retailer_hosts` | re-activates a reseller host |
| `hosting_active_memcached_extension` | activates Memcached on a host |
| `hosting_find_user_cms` | scans the host and registers WordPress sites it finds |

These are never retried automatically, and `parspack_list_all` refuses to run them.

## Secrets in responses

Some responses carry secrets: the private key of a CDN edge certificate (`cdn_index_ssl_certificate`, base64-encoded PEM), the hosting account password (`hosting_host_detail`), CMS admin and database passwords (`hosting_list_cms`, `hosting_get_cms_detail`), a VM root password (`server_reset_vm_password_using_otp`), a PaaS backup archive password and a CI webhook secret. Before a tool result reaches the model, every value whose field name looks like a private key, password, secret, token, API key or credential is replaced with `"[REDACTED]"` (the key stays), at any depth, and so is any string that contains a PEM private key, also when it is base64-encoded. Public certificates (`BEGIN CERTIFICATE`) stay visible. Error messages are redacted the same way.

`PARSPACK_SHOW_SECRETS=true` turns this off (with a warning on stderr at startup). Use it only for a session in which the model must hand you a secret.

## Sensitive but not gated

Redaction recognises secrets by field name and PEM content only. Some read operations return secrets under ordinary names, which stay visible: `domain_send_domain_epp_code` (the transfer code of a domain), `hosting_generate_backup_download_link`, `paas_prepare_a_backup_download` (download link and archive password), `hosting_get_word_press_admin_url`, `paas_get_environment_variables` and `paas_list_secrets`. They are available in read-only mode because they change nothing. Whatever the model reads ends up in the conversation, so keep that in mind when you share transcripts.

## Limits of the classification

Classification is heuristics plus hand-reviewed lists in [`packages/core/src/classify.ts`](https://github.com/nazarisina/parspack-mcp/blob/main/packages/core/src/classify.ts). It is a guard rail, not a guarantee:

- **Ordinary updates can still break things.** Changing DNS records, firewall rules, name servers, environment variables (`paas_update_environment_variables` replaces the whole set) or the PHP version is not "destructive" in this model, but can take a site down. Since 0.2.0, `domain_update_name_servers` and `paas_update_environment_variables` go through [confirmation](confirmation.md) anyway; `PARSPACK_CONFIRM_MODE=writes` extends it to every change.
- **Parspack may charge for things this project does not flag**, and prices can change.
- The spec can change. The generator fails if an override names an operation that no longer exists, but new endpoints are classified by the heuristics until someone reviews them.

The strongest protection is on Parspack's side: **give the token only the permissions it needs**, and use an IP allowlist where the panel offers one.

## Recommended setups

| Situation | Settings |
|---|---|
| First steps, audits, reporting | `PARSPACK_READ_ONLY=true` |
| Daily operations without risk of loss or spending | defaults (no extra flags) |
| Planning a risky change | `PARSPACK_DRY_RUN=writes` plus the flag the change needs: see the exact request, then turn dry-run off |
| Cleaning up resources | `PARSPACK_ALLOW_DESTRUCTIVE=true`, ideally with `PARSPACK_PRODUCTS` limited to the product in question, and only for the session |
| Ordering services | `PARSPACK_ALLOW_BILLING=true` for that session only |
| Shared or remote HTTP deployment | `PARSPACK_READ_ONLY=true`, `PARSPACK_HTTP_AUTH_TOKEN`, TLS proxy, least-privilege token |
| Many users, each with their own token | [multi-tenant mode](multi-tenant.md): `--http --multi-tenant`, gateway secret, no server-side token |

Good habits:

- Keep separate client entries, for example `parspack` (read-only) and `parspack-admin` (destructive allowed), and enable the admin one only when needed.
- Ask the assistant to **show the plan before acting**. The built-in prompts (see [Tool modes](tool-modes.md#prompts)) do this by default.
- Use `PARSPACK_DEBUG=true` to keep an audit trail of every request on stderr (tokens redacted).
