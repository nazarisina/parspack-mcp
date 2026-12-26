# Hosting

[فارسی](../../fa/products/hosting.md) · [All Hosting tools](../../tools-reference.md#hosting) · [Docs home](../../../README.md)

Parspack Hosting is shared web hosting (control-panel based, such as DirectAdmin) with email, databases, FTP, backups, SSL and a WordPress manager, plus reseller ("retailer") services. parspack-mcp is an unofficial project; it exposes the Hosting API as tools with the prefix `hosting_` against the base URL `https://my.parspack.com`.

There are 162 tools: 73 read-only, 25 destructive and 15 billable. With the default settings 122 of them are enabled (162 minus 25 destructive minus 15 billable). Hosting is the largest product, so consider `PARSPACK_PRODUCTS` or `PARSPACK_TOOL_MODE=compact` if your client limits the number of tools.

## What you can do

### Host Management (14)

The starting point. `hosting_retrieve_client_hosts` lists your hosts with the `host_id` that almost every other tool needs; `hosting_retrieve_client_multiple_hosts_in_a_group` lists the hosts of a multi-host group. Per host: `hosting_host_detail`, `hosting_get_usages`, `hosting_host_info_usage_metrics`, `hosting_list_host_all_domains`, `hosting_check_email_dns_record`, and the document root (`hosting_get_docroot`, `hosting_update_docroot`). Changes: `hosting_change_host_domain`, `hosting_set_host_permissions` (apply or refresh the host's permissions on the server). Destructive: `hosting_change_host_password` (control panel password), `hosting_reset_host` (resets the host in a background job) and `hosting_delete_host` (asynchronous delete).

### Addon Domains (5), Subdomains (4), Domain Pointers (3) and Availability (2)

Extra domains on one host. Addon domains: `hosting_list_addon_domains`, `hosting_get_host_addon_domain`, `hosting_update_host_addon_domain`, `hosting_add_addon_domain` (billable, because it may create an invoice) and `hosting_remove_host_addon_domain` (destructive). Subdomains: `hosting_list_subdomains`, `hosting_get_host_subdomain`, `hosting_add_host_subdomain`, `hosting_remove_host_subdomain` (destructive). Domain pointers (aliases): `hosting_list_domain_pointer`, `hosting_add_domain_pointer`, `hosting_remove_domain_pointer` (destructive). Before adding or changing a domain, `hosting_additional_host_domain_availability_check` and `hosting_multiple_host_new_domain_availability_check` check that it is usable.

### DNS Records Management (3)

DNS records of a domain on the host's control panel (pass the domain as `zone`): `hosting_list_dns_records`, `hosting_create_dns_records` and `hosting_delete_dns_records` (destructive). Domains that use Parspack CDN are managed with the [CDN](cdn.md) tools instead.

### Email (6)

`hosting_list_email_accounts`, `hosting_create_email_account`, `hosting_update_email_account` (quota and sending limit) and `hosting_email_account_messages_list` (mail log). `hosting_change_email_account_password` and `hosting_delete_email_account` are destructive.

### FTP Accounts (3)

`hosting_list_ftp_accounts`, `hosting_create_ftp_account` and `hosting_delete_ftp_account` (destructive).

### Database Management (13)

Read-only: `hosting_host_info_databases` (count and disk use), `hosting_get_databases`, `hosting_get_databases_users`, `hosting_get_database_users`, `hosting_get_database_user_privileges_list` and `hosting_download_database`. Changes: `hosting_create_database`, `hosting_create_database_user`, `hosting_add_user_to_database`, `hosting_change_database_user_privileges`. Destructive: `hosting_delete_database`, `hosting_delete_database_user` and `hosting_reset_database_user_password`.

### Backup Management (9)

`hosting_list_backups`, `hosting_create_backup`, `hosting_generate_backup_download_link` and `hosting_transfer_backup_to_storage` (copy to cloud storage). Daily backups: `hosting_get_host_daily_backup`, `hosting_list_daily_backup`, and for suspended hosts `hosting_list_daily_backup_for_suspended_host` and `hosting_generate_daily_backup_download_link_for_suspended_host`. `hosting_restore_backup` overwrites the host with a backup; it is a GET request but destructive (see [Safety notes](#safety-notes)).

### CMS Manager (25)

A WordPress manager. Installations: `hosting_install_cms`, `hosting_list_cms`, `hosting_get_cms_detail`, `hosting_available_cms_versions`, `hosting_find_user_cms` (scans the host and registers WordPress sites it finds), `hosting_get_word_press_admin_url`. Core updates: `hosting_check_cms_upgrade`, `hosting_upgrade_cms`. Plugins: `hosting_plugin_versions`, `hosting_install_plugin`, `hosting_activate_plugin`, `hosting_deactivate_plugin`, `hosting_upgrade_plugin`, `hosting_uninstall_plugin` (destructive). Themes: `hosting_get_theme_installed_list`, `hosting_activate_theme`, `hosting_upgrade_theme`, `hosting_delete_theme` (destructive). Maintenance mode: `hosting_activate_maintenance_mode`, `hosting_deactivate_maintenance_mode`, `hosting_get_maintenance_mode_status`, `hosting_check_if_maintenance_mode_is_active`. Destructive: `hosting_reset_cms_admin_password` and `hosting_delete_cms` (check first with `hosting_check_delete_cms`). Installations are addressed by `cmsInstallation_uuid` from `hosting_list_cms`.

### Scripts (1)

`hosting_install_script` starts a one-click install of WordPress, Joomla, Drupal or PrestaShop. It queues a job; check the result afterwards.

### PHP Setting (12)

Versions: `hosting_get_php_versions`, `hosting_set_php_version`. `php.ini`: `hosting_get_php_ini_settings`, `hosting_change_php_ini_settings`, `hosting_reset_php_ini_settings` (destructive). Extensions: `hosting_list_php_extensions`, `hosting_add_php_extension`, `hosting_remove_php_extension` (destructive). Memcached: `hosting_active_memcached_extension_information`, `hosting_active_memcached_extension` (a GET that turns it on), `hosting_update_memcached_ram`, `hosting_deactivate_memcached_extension` (destructive).

### Cron Jobs (6)

`hosting_list_cron_jobs`, `hosting_create_cron_job`, `hosting_update_cron_job_email` (where output is mailed), `hosting_get_cron_job_status` / `hosting_update_cron_job_status`, and `hosting_delete_cron_job` (destructive).

### SSL (7)

`hosting_get_ssl_status`, `hosting_change_ssl_status` and `hosting_list_of_domains_ssl_status` show and switch SSL per host and domain. `hosting_install_ssl_free_certificate` installs a free certificate, `hosting_install_ssl_certificate` installs your own, and `hosting_toggle_ssl_force` turns the HTTP-to-HTTPS redirect on or off. `hosting_uninstall_ssl_certificate` is destructive.

### Scan (7)

File and WordPress security scans. `hosting_wordpress_scan` starts a WordPress scan (free); results come from `hosting_get_wordpress_scan_result` and `hosting_get_wordpress_scan_report`. `hosting_start_new_file_scan` (billable) starts a file scan; check its price first with `hosting_get_file_scan_price` and read results with `hosting_get_file_scan_results`. `hosting_get_current_scan_status` shows progress.

### Logs (1), SMTPIP (1)

`hosting_list_logs` returns the Apache logs of a host. `hosting_host_domains_smtpip` lists the host's domains with their dedicated SMTP IPs.

### Invoices (2)

`hosting_host_invoices` lists a host's invoices. `hosting_generate_host_invoices` (billable) creates one.

### Orders (16)

New services and package changes. Billable: `hosting_create_host_order`, `hosting_modify_host`, `hosting_daily_backup_order`, `hosting_wordpress_support_order`, `hosting_create_smtp_ip_order`, and the retailer orders (`hosting_create_retailer_order`, `hosting_modify_retailer`, `hosting_create_retailer_host_order`, `hosting_modify_retailer_host`, `hosting_convert_to_retailer_host_order`, `hosting_convert_retailer_host_to_host`, `hosting_transfer_host_between_retailers`). Free quotes in the same tag: `hosting_modify_host_cost`, `hosting_daily_backup_order_cost`, `hosting_modify_retailer_cost`, and `hosting_check_bulk_promotion_code` to validate promotion codes.

### Pricing (11) and Settings (1)

All free. Catalog and prices: `hosting_show_all_services_pricing`, `hosting_show_host_pricing` (product ids, billing cycles and `config_options` for orders), `hosting_show_host_plan`, `hosting_show_addon_domain_pricing`, `hosting_show_smtp_ip_pricing`, `hosting_show_wordpress_support_pricing`, `hosting_show_free_host`, `hosting_show_retailer_pricing` and `hosting_show_retailer_plan`. Quotes for a full order body: `hosting_get_host_order_price` and `hosting_get_convert_retailer_host_to_host_order_price`. `hosting_show_all_reseller_settings` returns the ordering rules (not prices) to combine with the pricing tools.

### Retailers (9)

Reseller management. Read-only: `hosting_list_retailers`, `hosting_retailer_resource_details`, `hosting_retailer_resource_details_by_service_id`, `hosting_list_retailer_hosts`, `hosting_get_retailers_dns`. `hosting_create_or_update_retailers_dns` sets the reseller's DNS. Host status changes are GET requests with side effects: `hosting_activate_retailer_hosts`, `hosting_suspend_retailer_hosts` (destructive) and `hosting_terminate_retailer_hosts` (destructive).

### Translations (1)

`hosting_get_all` returns the translation strings of your reseller panel. Rarely needed.

## Helpful curated tools

- `parspack_account_overview`: lists your hosting services (domain, status, plan, next due date) with the other products. A quick way to find a `host_id`.
- `parspack_list_all`: fetch every page of a paginated list such as `hosting_list_subdomains` or `hosting_list_addon_domains`. It refuses GET tools with side effects such as `hosting_restore_backup`.
- `parspack_find_zone` and `parspack_upsert_dns_record`: when the site's domain is on Parspack CDN, manage its DNS there rather than with `hosting_*_dns_records`.

## Safety notes

**Six GET tools change state.** They are not marked read-only and are hidden when `PARSPACK_READ_ONLY=true`:

| Tool | Effect | Destructive |
|---|---|---|
| `hosting_restore_backup` | overwrites the host with the backup | yes |
| `hosting_terminate_retailer_hosts` | terminates a reseller host | yes |
| `hosting_suspend_retailer_hosts` | takes a reseller host offline | yes |
| `hosting_activate_retailer_hosts` | reactivates a reseller host | no |
| `hosting_active_memcached_extension` | turns Memcached on | no |
| `hosting_find_user_cms` | registers found WordPress sites in CMS Manager | no |

Other points:

- **Password changes are destructive** because they lock out whoever uses the current password: `hosting_change_host_password`, `hosting_change_email_account_password`, `hosting_reset_database_user_password` and `hosting_reset_cms_admin_password`. A database password reset also breaks the site until its config file is updated.
- **Orders are billable, quotes are free.** `hosting_modify_host_cost`, `hosting_daily_backup_order_cost`, `hosting_modify_retailer_cost`, `hosting_get_host_order_price`, `hosting_get_convert_retailer_host_to_host_order_price` and the pricing GETs never charge, so the assistant can show a price before you enable billing.
- `hosting_add_addon_domain` and `hosting_start_new_file_scan` are billable even though they are not in the Orders tag.
- Enabled by default but still risky: `hosting_change_host_domain`, `hosting_update_docroot`, `hosting_set_php_version`, `hosting_change_php_ini_settings`, maintenance mode and plugin/theme changes can break a live site. Take a backup with `hosting_create_backup` first.
- Hosting tokens have per-route permissions and an optional IP allowlist. A missing permission returns HTTP 403.
- Recommended for day-to-day support work: default flags (no destructive, no billing). Turn on `PARSPACK_ALLOW_DESTRUCTIVE=true` only for a session in which you intend to restore, delete or reset something.

## Example prompts

- "How much disk and bandwidth is example.com using on its host?"
  → uses `hosting_retrieve_client_hosts`, `hosting_get_usages`
- "Create a mailbox info@example.com with a 2048 MB quota."
  → uses `hosting_retrieve_client_hosts`, `hosting_create_email_account`
- "Update all plugins on the WordPress site of example.com and tell me if the core needs an upgrade."
  → uses `hosting_list_cms`, `hosting_plugin_versions`, `hosting_upgrade_plugin`, `hosting_check_cms_upgrade`
- "Switch example.com to PHP 8.2 and raise memory_limit to 256M."
  → uses `hosting_get_php_versions`, `hosting_set_php_version`, `hosting_change_php_ini_settings`
- "What would it cost to add daily backups to my host, and what would upgrading to the next plan cost?"
  → uses `hosting_daily_backup_order_cost`, `hosting_show_host_pricing`, `hosting_modify_host_cost`

## Tips

- Almost every tool needs `host_id` (for example `abc1234567`) from `hosting_retrieve_client_hosts`.
- `hosting_modify_host` and `hosting_modify_host_cost` take `serviceId`, the host's billing service id, which is not the `host_id` used by Host Management.
- CMS Manager tools need `cmsInstallation_uuid` from `hosting_list_cms`. If a site is missing there, `hosting_find_user_cms` registers existing installations.
- Several operations run as background jobs (CMS install and delete, plugin install, script install, host reset and delete). A success response means the job was queued; check the result afterwards with the matching list or status tool.
- Email tools take a `domain` (the host's main domain or an addon domain; `hosting_list_email_accounts` requires it), and the DNS tools take the `zone` (the domain) as well as `host_id`. Creating an email account also needs a `username` and `password`; `quota` is in MB.
- For orders, read `hosting_show_host_pricing` / `hosting_show_host_plan` for valid `product_id`, `billing_cycle`, `plan_id` and `config_options`, and quote with `hosting_get_host_order_price` before placing the order.
