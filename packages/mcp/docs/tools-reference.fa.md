<!-- این فایل با `npm run docs` از `packages/core/specs/all-api.openapi.yaml` ساخته می‌شود. آن را دستی ویرایش نکنید. -->

<div dir="rtl">

# مرجع ابزارها

[English](tools-reference.md)

490 عملیات: 229 فقط‌خواندنی، 71 مخرب و 31 هزینه‌دار. با تنظیمات پیش‌فرض 388 عملیات فعال است (عملیات مخرب و هزینه‌دار به PARSPACK_ALLOW_DESTRUCTIVE و PARSPACK_ALLOW_BILLING نیاز دارند). در حالت compact همین عملیات از طریق `parspack_search_operations`، `parspack_describe_operation` و `parspack_call_operation` در دسترس‌اند و شناسهٔ عملیات همان نام ابزار در جدول‌های زیر است. توضیح ابزارها همان متن انگلیسی مستندات API است.

**نشان‌ها:** 🟢 فقط‌خواندنی (GET بدون اثر جانبی) · 🔴 مخرب (نیازمند `PARSPACK_ALLOW_DESTRUCTIVE=true`) · 💰 هزینه‌دار (نیازمند `PARSPACK_ALLOW_BILLING=true`) · ⚠️ GET با اثر جانبی (فقط‌خواندنی نیست) · 🎚️ بعضی مقادیر آرگومان مخرب یا هزینه‌دارند

## ابزارهای سطح‌بالا

ابزارهایی که روی عملیات‌های زیر ساخته شده‌اند. در هر دو حالت full و compact در دسترس‌اند و همان قواعد ایمنی را رعایت می‌کنند.

| ابزار | کاربرد |
|---|---|
| `parspack_account_overview` | خلاصهٔ کل حساب در یک فراخوانی: ماشین‌های مجازی، زون‌های CDN، سفارش‌های SSL، دامنه‌ها، هاست‌ها و اپلیکیشن‌های PaaS. خطای هر محصول جداگانه گزارش می‌شود. |
| `parspack_list_all` | همهٔ صفحه‌های یک عملیات فهرستی (GET) را می‌گیرد و نتایج را یکجا برمی‌گرداند. |
| `parspack_wait_for_action` | وضعیت یک اکشن سرور ابری (یا IP رزروشده) را تا پایان، خطا یا رسیدن به مهلت بررسی می‌کند. |
| `parspack_find_vm` | پیدا کردن ماشین مجازی با نام، شناسه یا IP. |
| `parspack_find_zone` | پیدا کردن زون CDN یک دامنه، ساب‌دامین یا URL و برگرداندن zone_uuid. |
| `parspack_upsert_dns_record` | ساخت یا به‌روزرسانی رکورد DNS در زون CDN در یک فراخوانی (اول فهرست، بعد ساخت یا ویرایش). |

## فهرست

- [سرور ابری](#سرور-ابری) (44)
- [CDN (شبکه توزیع محتوا)](#cdn-شبکه-توزیع-محتوا) (108)
- [گواهی SSL](#گواهی-ssl) (11)
- [دامنه](#دامنه) (34)
- [هاست](#هاست) (162)
- [PaaS (پلتفرم ابری)](#paas-پلتفرم-ابری) (131)

## سرور ابری

پیشوند `server_` · آدرس پایه `https://my.parspack.com/cserver` · 44 ابزار: 24 فقط‌خواندنی، 9 مخرب، 2 هزینه‌دار.

### اکشن‌ها · Actions (2)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `server_retrieve_an_action` | GET | `/api/public/v1/actions/{actionId}` | Retrieve an action by ID. | 🟢 |
| `server_list_actions` | GET | `/api/public/v1/actions` | List Actions. List all actions. | 🟢 |

</div>

### فایروال‌ها · Firewalls (9)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `server_list_of_all_firewalls_for_a_user` | GET | `/api/public/v1/firewalls` | List of all firewalls for a user. This endpoint returns a paginated list of all firewalls for a user. | 🟢 |
| `server_create_a_new_firewall` | POST | `/api/public/v1/firewalls` | Create a new firewall. This endpoint creates a new firewall for a user. |  |
| `server_retrieve_an_existing_firewall` | GET | `/api/public/v1/firewalls/{firewall_id}` | Retrieve an existing firewall. This endpoint retrieves an existing firewall for a user. | 🟢 |
| `server_update_a_firewall` | PUT | `/api/public/v1/firewalls/{firewall_id}` | Update a firewall. |  |
| `server_delete_a_firewall` | DELETE | `/api/public/v1/firewalls/{firewall_id}` | Delete a firewall. | 🔴 |
| `server_add_vms_to_a_firewall` | POST | `/api/public/v1/firewalls/{firewall_id}/vms` | Add VMs to a firewall. |  |
| `server_remove_vms_from_a_firewall` | DELETE | `/api/public/v1/firewalls/{firewall_id}/vms` | Remove VMs from a firewall. | 🔴 |
| `server_add_rules_to_firewall` | POST | `/api/public/v1/firewalls/{firewall_id}/rules` | Add rules to firewall. |  |
| `server_remove_rules_from_firewall` | DELETE | `/api/public/v1/firewalls/{firewall_id}/rules` | Remove rules from firewall. | 🔴 |

</div>

### ایمیج‌ها · Images (1)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `server_list_all_images` | GET | `/api/public/v1/images` | List All Images. To list all of the images available on your account, send a GET request to this endpoint. | 🟢 |

</div>

### مناطق (دیتاسنترها) · Regions (1)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `server_list_all_data_center_regions` | GET | `/api/public/v1/regions` | List All Data Center Regions. To list all of the regions that are available, send a GET request to this endpoint. | 🟢 |

</div>

### عملیات IP رزروشده · Reserved IP Actions (2)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `server_initiate_a_reserved_ip_action` | POST | `/api/public/v1/reserved_ips/{reservedIp}/actions` | Initiate a Reserved IP Action. | 🎚️ |
| `server_retrieve_a_reserved_ip_action` | GET | `/api/public/v1/reserved_ips/{reservedIp}/actions/{actionId}` | Retrieve a Reserved IP Action. | 🟢 |

</div>

### IPهای رزروشده · Reserved IPs (4)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `server_list_reserved_ips` | GET | `/api/public/v1/reserved_ips` | List Reserved IPs. List all reserved IPs. | 🟢 |
| `server_create_new_reserved_ip` | POST | `/api/public/v1/reserved_ips` | Create New Reserved IP. On creation, a reserved IP must be either assigned to a VM or reserved to a region. | 💰 |
| `server_retrieve_reserved_ip` | GET | `/api/public/v1/reserved_ips/{reservedIp}` | Retrieve Reserved IP. Retrieve an existing reserved IP. | 🟢 |
| `server_delete_reserved_ip` | DELETE | `/api/public/v1/reserved_ips/{reservedIp}` | Delete Reserved IP. Delete an existing reserved IP. | 🔴 |

</div>

### کلیدهای SSH · SSH Keys (5)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `server_list_all_ssh_keys` | GET | `/api/public/v1/account/keys` | List All SSH Keys. To list all of the SSH keys available on your account, send a GET request to this endpoint. | 🟢 |
| `server_create_ssh_key` | POST | `/api/public/v1/account/keys` | Create SSH Key. To create a new SSH key, send a POST request to this endpoint. |  |
| `server_retrieve_ssh_key` | GET | `/api/public/v1/account/keys/{idOrFingerPrint}` | Retrieve SSH Key. To retrieve a specific SSH key, send a GET request to this endpoint. | 🟢 |
| `server_update_ssh_key` | PUT | `/api/public/v1/account/keys/{idOrFingerPrint}` | Update SSH Key. To update a specific SSH key, send a PUT request to this endpoint. |  |
| `server_delete_ssh_key` | DELETE | `/api/public/v1/account/keys/{idOrFingerPrint}` | Delete SSH Key. To delete a specific SSH key, send a DELETE request to this endpoint. | 🔴 |

</div>

### اندازه‌ها (پلن‌ها) · Sizes (1)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `server_list_all_vm_sizes` | GET | `/api/public/v1/sizes` | List All VM Sizes. List all available vm sizes. | 🟢 |

</div>

### اسنپ‌شات‌ها · Snapshots (3)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `server_list_all_snapshots` | GET | `/api/public/v1/snapshots` | List All Snapshots. To list all of the snapshots available on your account, send a GET request to this endpoint. | 🟢 |
| `server_get_snapshot` | GET | `/api/public/v1/snapshots/{snapshotId}` | Get Snapshot. To get a specific snapshot, send a GET request to this endpoint. | 🟢 |
| `server_delete_snapshot` | DELETE | `/api/public/v1/snapshots/{snapshotId}` | Delete Snapshot. To delete a specific snapshot, send a DELETE request to this endpoint. | 🔴 |

</div>

### عملیات ماشین مجازی · VM Actions (4)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `server_list_vm_actions` | GET | `/api/public/v1/vms/{id}/actions` | List VM Actions. | 🟢 |
| `server_initiate_a_vm_action` | POST | `/api/public/v1/vms/{id}/actions` | Initiate a VM Action. | 🎚️ |
| `server_retrieve_a_vm_action` | GET | `/api/public/v1/vms/{id}/actions/{actionId}` | Retrieve A VM Action. | 🟢 |
| `server_reset_vm_password_using_otp` | POST | `/api/public/v1/vms/{id}/password/reset` | Reset VM Password using OTP. | 🔴 |

</div>

### ماشین‌های مجازی · VMs (7)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `server_list_all_vms` | GET | `/api/public/v1/vms` | List All VMs. | 🟢 |
| `server_create_a_new_vm` | POST | `/api/public/v1/vms` | Create a New VM. A VM will be created using the provided information. The response body will contain a JSON object with a key called VM. The value will be an… | 💰 |
| `server_retrieve_an_existing_vm` | GET | `/api/public/v1/vms/{id}` | Retrieve an Existing VM. | 🟢 |
| `server_destroy_an_existing_vm` | DELETE | `/api/public/v1/vms/{id}` | Destroy an Existing VM. | 🔴 |
| `server_list_backups_for_a_vm` | GET | `/api/public/v1/vms/{id}/backups` | List Backups for a VM. To retrieve any backups associated with a VM, send a GET request to this endpoint. | 🟢 |
| `server_retrieve_daily_traffic_usage_for_a_vm` | GET | `/api/public/v1/vms/{id}/traffic` | Retrieve Daily Traffic Usage for a VM. To retrieve the daily network traffic usage for a VM, send a GET request to this endpoint. | 🟢 |
| `server_list_snapshots_for_a_vm` | GET | `/api/public/v1/vms/{id}/snapshots` | List Snapshots For A VM. To retrieve the snapshots that have been created from a VM, send a GET request to this endpoint. | 🟢 |

</div>

### شبکه‌های خصوصی (VPC) · VPCs (5)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `server_list_all_vpcs` | GET | `/api/public/v1/vpcs` | List All VPCs. To list all of the VPCs on your account, send a GET request to this endpoint. | 🟢 |
| `server_create_a_new_vpc` | POST | `/api/public/v1/vpcs` | Create a New VPC. To create a new VPC, send a POST request to this endpoint. |  |
| `server_retrieve_an_existing_vpc` | GET | `/api/public/v1/vpcs/{vpcId}` | Retrieve an Existing VPC. To retrieve an existing VPC, send a GET request to this endpoint. | 🟢 |
| `server_delete_a_vpc` | DELETE | `/api/public/v1/vpcs/{vpcId}` | Delete a VPC. To delete a VPC, send a DELETE request to this endpoint. | 🔴 |
| `server_list_the_member_resources_of_a_vpc` | GET | `/api/public/v1/vpcs/{vpcId}/members` | List the Member Resources of a VPC. To list all of the resources that are members of a VPC, send a GET request to this endpoint. | 🟢 |

</div>

## CDN (شبکه توزیع محتوا)

پیشوند `cdn_` · آدرس پایه `https://my.parspack.com/cdnapi` · 108 ابزار: 49 فقط‌خواندنی، 13 مخرب، 1 هزینه‌دار.

### آنتی‌ویروس · Antivirus (2)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_get_antivirus_status` | GET | `/external/api/v1/zones/{zone_uuid}/settings/get-antivirus-status` | Get Antivirus Status. Get the current antivirus status for a specific zone. | 🟢 |
| `cdn_update_antivirus_status` | PUT | `/external/api/v1/zones/{zone_uuid}/settings/update-antivirus-status` | Update Antivirus Status. Update the antivirus status for a specific zone. |  |

</div>

### فهرست‌های گروهی · Bulklist (5)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_get_all_bulklist` | GET | `/external/api/v1/user/bulklists` | Get all bulklist for a specific user. | 🟢 |
| `cdn_create_a_new_bulklist` | POST | `/external/api/v1/user/bulklists` | Create a new bulklist for a specific user. |  |
| `cdn_get_a_specific_bulklist` | GET | `/external/api/v1/user/bulklists/{bulklist_id}` | Get a specific bulklist for a specific user. | 🟢 |
| `cdn_update_a_bulklist` | PUT | `/external/api/v1/user/bulklists/{bulklist_id}` | Update a bulklist. Update a specific bulklist for a specific user. |  |
| `cdn_delete_a_bulklist` | DELETE | `/external/api/v1/user/bulklists/{bulklist_id}` | Delete a bulklist. Delete a specific bulklist for a specific user. | 🔴 |

</div>

### مدیریت کش · Cache Management (7)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_update_cache_ttl` | PUT | `/external/api/v1/zones/{zone_uuid}/cache/ttl` | Update Cache TTL. Update the TTL value for edge cache. |  |
| `cdn_update_cache_rule` | PUT | `/external/api/v1/zones/{zone_uuid}/cache/rule` | Update Cache Rule. Update the cache rule for a specific zone. |  |
| `cdn_update_cache_per_user_agent` | PUT | `/external/api/v1/zones/{zone_uuid}/cache/user-agent` | Update Cache Per User Agent. Update the cache per user agent status for a specific zone. |  |
| `cdn_index_cache_settings` | GET | `/external/api/v1/zones/{zone_uuid}/cache/settings` | Index cache settings for a specific zone. | 🟢 |
| `cdn_index_cache` | GET | `/external/api/v1/zones/{zone_uuid}/cache` | Index Cache. | 🟢 |
| `cdn_destroy_cache` | DELETE | `/external/api/v1/zones/{zone_uuid}/cache` | Destroy Cache. | 🔴 |
| `cdn_show_cache_management` | GET | `/external/api/v1/zones/{zone_uuid}/cache/{id}` | Show Cache Management. | 🟢 |

</div>

### کشورها · Country (1)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_index_countries` | GET | `/external/api/v1/zones/{zone_uuid}/firewalls/countries` | Index countries list. | 🟢 |

</div>

### DNS · Dns (6)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_index_dns_sec_status` | GET | `/external/api/v1/zones/{zone_uuid}/dns-sec` | Index Dns Sec Status. Get the DNSSEC status for a specific zone, including the DS record when enabled. | 🟢 |
| `cdn_update_dns_sec_status` | PUT | `/external/api/v1/zones/{zone_uuid}/dns-sec` | Update DNSSEC status for a specific zone. |  |
| `cdn_index_dns_record` | GET | `/external/api/v2/zones/{zone_uuid}/dns-records` | Index Dns Record. Get the list of dns records. | 🟢 |
| `cdn_store_dns_record` | POST | `/external/api/v2/zones/{zone_uuid}/dns-records` | Store Dns Record. Create a new dns record for the specified zone. The record will be added to the DNS configuration and will be available based on the TTL… |  |
| `cdn_update_dns_record` | PUT | `/external/api/v2/zones/{zone_uuid}/dns-records` | Update Dns Record. Update existing DNS records for a specific host and record type. This endpoint allows you to modify properties like TTL, proxy settings… |  |
| `cdn_delete_dns_record` | DELETE | `/external/api/v2/zones/{zone_uuid}/dns-records` | Delete Dns Record. Delete existing DNS records for a specific host, type and content. | 🔴 |

</div>

### فایروال · Firewall (9)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_index_firewall_rules` | GET | `/external/api/v1/zones/{zone_uuid}/firewalls/access-management` | Index firewall rules for a specific zone. | 🟢 |
| `cdn_store_firewall_rule` | POST | `/external/api/v1/zones/{zone_uuid}/firewalls/access-management` | Store Firewall Rule. Create a new firewall rule for a specific zone. |  |
| `cdn_show_firewall_rule` | GET | `/external/api/v1/zones/{zone_uuid}/firewalls/access-management/{access_management_id}` | Show Firewall Rule. Show a specific firewall rule for a specific zone. | 🟢 |
| `cdn_update_firewall_rule` | PUT | `/external/api/v1/zones/{zone_uuid}/firewalls/access-management/{access_management_id}` | Update Firewall Rule. Update a specific firewall rule for a specific zone. |  |
| `cdn_destroy_firewall_rule` | DELETE | `/external/api/v1/zones/{zone_uuid}/firewalls/access-management/{access_management_id}` | Destroy Firewall Rule. Delete a specific firewall rule for a specific zone. | 🔴 |
| `cdn_index_ip_reputation` | GET | `/external/api/v1/zones/{zone_uuid}/firewalls/ip-reputation` | Index ip reputation for a specific zone. | 🟢 |
| `cdn_update_ip_reputation` | PUT | `/external/api/v1/zones/{zone_uuid}/firewalls/ip-reputation` | Update ip reputation for a specific zone. |  |
| `cdn_index_ddos_action` | GET | `/external/api/v1/zones/{zone_uuid}/ddos-actions` | Index DDOS Action. Get the current DDOS action for a specific zone. | 🟢 |
| `cdn_update_ddos_action` | PUT | `/external/api/v1/zones/{zone_uuid}/ddos-actions` | Update DDOS Action. Update the DDOS action for a specific zone. |  |

</div>

### توزیع بار · Load Balance (10)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_index_load_balance` | GET | `/external/api/v1/zones/{zone_uuid}/load-balance` | Index load balances for a specific zone. | 🟢 |
| `cdn_store_load_balance` | POST | `/external/api/v1/zones/{zone_uuid}/load-balance` | Store Load Balance. Create a new load balance for a specific zone. |  |
| `cdn_show_load_balance` | GET | `/external/api/v1/zones/{zone_uuid}/load-balance/{load_balance}` | Show Load Balance. Show a specific load balance for a specific zone. | 🟢 |
| `cdn_update_load_balance` | PUT | `/external/api/v1/zones/{zone_uuid}/load-balance/{load_balance}` | Update Load Balance. |  |
| `cdn_destroy_load_balance` | DELETE | `/external/api/v1/zones/{zone_uuid}/load-balance/{load_balance}` | Destroy Load Balance. Delete a specific load balance for a specific zone. | 🔴 |
| `cdn_index_load_balance_servers` | GET | `/external/api/v1/zones/{zone_uuid}/load-balance-server` | Index load balance servers for a specific zone. | 🟢 |
| `cdn_store_load_balance_server` | POST | `/external/api/v1/zones/{zone_uuid}/load-balance-server` | Store Load Balance Server. Create a new load balance server for a specific zone. |  |
| `cdn_show_load_balance_server` | GET | `/external/api/v1/zones/{zone_uuid}/load-balance-server/{load_balance_server}` | Show Load Balance Server. Show a specific load balance server for a specific zone. | 🟢 |
| `cdn_update_load_balance_server` | PUT | `/external/api/v1/zones/{zone_uuid}/load-balance-server/{load_balance_server}` | Update Load Balance Server. Update a specific load balance server for a specific zone. |  |
| `cdn_destroy_load_balance_server` | DELETE | `/external/api/v1/zones/{zone_uuid}/load-balance-server/{load_balance_server}` | Destroy Load Balance Server. Delete a specific load balance server for a specific zone. | 🔴 |

</div>

### ModSecurity (فایروال وب) · ModSec (12)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_index_modsec_rules` | GET | `/external/api/v1/zones/{zone_uuid}/firewalls/mod-security` | Index ModSec Rules. List ModSecRules. | 🟢 |
| `cdn_set_zone_modsecrules` | POST | `/external/api/v1/zones/{zone_uuid}/firewalls/mod-security` | Set Zone ModSecRules. Set the modsec rules for a specific zone. |  |
| `cdn_data_index` | GET | `/external/api/v1/zones/{zone_uuid}/firewalls/mod-security/data` | Data Index. List Zone ModSecData. | 🟢 |
| `cdn_data_store` | POST | `/external/api/v1/zones/{zone_uuid}/firewalls/mod-security/data` | Data Store. Store New Zone ModSecData. |  |
| `cdn_data_show` | GET | `/external/api/v1/zones/{zone_uuid}/firewalls/mod-security/data/{id}` | Data Show. Show ModSecData, value is base64 encoded. | 🟢 |
| `cdn_data_update` | PUT | `/external/api/v1/zones/{zone_uuid}/firewalls/mod-security/data/{id}` | Data Update. Update Zone ModSecData. |  |
| `cdn_data_delete` | DELETE | `/external/api/v1/zones/{zone_uuid}/firewalls/mod-security/data/{id}` | Data Delete. Delete Zone ModSecData. | 🔴 |
| `cdn_index_modsec_custom_rule` | GET | `/external/api/v1/zones/{zone_uuid}/firewalls/mod-security/rules` | Index ModSec Custom Rule. | 🟢 |
| `cdn_store_modsec_custom_rule` | POST | `/external/api/v1/zones/{zone_uuid}/firewalls/mod-security/rules` | Store ModSec Custom Rule. |  |
| `cdn_show_modsec_custom_rule` | GET | `/external/api/v1/zones/{zone_uuid}/firewalls/mod-security/rules/{mod_sec_rule}` | Show ModSec Custom Rule. rule_value is base64 encoded. | 🟢 |
| `cdn_update_modsec_custom_rule` | PUT | `/external/api/v1/zones/{zone_uuid}/firewalls/mod-security/rules/{mod_sec_rule}` | Update ModSec Custom Rule. |  |
| `cdn_delete_modsec_custom_rule` | DELETE | `/external/api/v1/zones/{zone_uuid}/firewalls/mod-security/rules/{mod_sec_rule}` | Delete ModSec Custom Rule. Delete a specific modsec custom rule for a specific zone. | 🔴 |

</div>

### شبکه · Network (8)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_index_https_convertor` | GET | `/external/api/v1/zones/{zone_uuid}/https-convertor` | Index HTTPS Convertor. Get the current HTTPS convertor status for a specific zone. | 🟢 |
| `cdn_update_https_convertor` | PUT | `/external/api/v1/zones/{zone_uuid}/https-convertor` | Update HTTPS Convertor. Update the HTTPS convertor status for a specific zone. |  |
| `cdn_index_edge_to_upstream_connection` | GET | `/external/api/v1/zones/{zone_uuid}/edge-to-upstream-connection` | Index Edge To Upstream Connection. Get the current edge to upstream connection for a specific zone. | 🟢 |
| `cdn_update_edge_to_upstream_connection` | PUT | `/external/api/v1/zones/{zone_uuid}/edge-to-upstream-connection` | Update Edge To Upstream Connection. Update the edge to upstream connection for a specific zone. |  |
| `cdn_index_www_redirection` | GET | `/external/api/v1/zones/{zone_uuid}/www-redirection` | Index WWW Redirection. Get the current WWW redirection status for a specific zone. | 🟢 |
| `cdn_update_www_redirection` | PUT | `/external/api/v1/zones/{zone_uuid}/www-redirection` | Update WWW Redirection. Update the WWW redirection status for a specific zone. |  |
| `cdn_index_websocket` | GET | `/external/api/v1/zones/{zone_uuid}/web-socket` | Index WebSocket. Get the current WebSocket status for a specific zone. | 🟢 |
| `cdn_update_websocket` | PUT | `/external/api/v1/zones/{zone_uuid}/web-socket` | Update WebSocket. Update the WebSocket status for a specific zone. |  |

</div>

### بهینه‌سازی · Optimization (2)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_get_optimization_status` | GET | `/external/api/v1/zones/{zone_uuid}/optimization/status` | Get Optimization Status. Get the optimization status for a specific zone. | 🟢 |
| `cdn_update_optimization_status` | PUT | `/external/api/v1/zones/{zone_uuid}/optimization/update` | Update Optimization Status. Update the optimization status for a specific zone. |  |

</div>

### سفارش · Order (3)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_get_ns_records` | GET | `/external/api/v1/orders/{zone_uuid}/ns-records` | Get Ns Records. Get the NS records for a specific zone. | 🟢 |
| `cdn_index_order_packages` | GET | `/external/api/v1/orders/packages` | Index Order Packages. Get all order packages for a specific user. | 🟢 |
| `cdn_order` | POST | `/external/api/v2/orders` | Order. Create and setup a new zone with DNS records. This endpoint handles domain registration, plan selection, billing configuration, and initial DNS record… | 💰 |

</div>

### قوانین مبدأ · Origin Rules (6)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_index_origin_rules` | GET | `/external/api/v1/zones/{zone_uuid}/origin-rules` | Index Origin Rules. List origin rules for a specific zone. | 🟢 |
| `cdn_store_origin_rule` | POST | `/external/api/v1/zones/{zone_uuid}/origin-rules` | Store Origin Rule. Create a new origin rule for a specific zone. |  |
| `cdn_show_origin_rule` | GET | `/external/api/v1/zones/{zone_uuid}/origin-rules/{origin_rule}` | Show Origin Rule. Show a specific origin rule for a zone. | 🟢 |
| `cdn_update_origin_rule` | PUT | `/external/api/v1/zones/{zone_uuid}/origin-rules/{origin_rule}` | Update Origin Rule. Update a specific origin rule for a zone. |  |
| `cdn_delete_origin_rule` | DELETE | `/external/api/v1/zones/{zone_uuid}/origin-rules/{origin_rule}` | Delete Origin Rule. Delete a specific origin rule for a zone. | 🔴 |
| `cdn_update_origin_rule_status` | PUT | `/external/api/v1/zones/{zone_uuid}/origin-rules/{origin_rule}/toggle-status` | Update Origin Rule Status. Enable or disable a specific origin rule for a zone. |  |

</div>

### قوانین صفحه · Page Rules (5)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_index_page_rules` | GET | `/external/api/v1/zones/{zone_uuid}/page-rules` | Index Page Rules. List page rules for a specific zone. | 🟢 |
| `cdn_store_page_rule` | POST | `/external/api/v1/zones/{zone_uuid}/page-rules` | Store Page Rule. Create a new page rule for a specific zone. |  |
| `cdn_show_page_rule` | GET | `/external/api/v1/zones/{zone_uuid}/page-rules/{page_rule}` | Show Page Rule. Show a specific page rule for a zone. | 🟢 |
| `cdn_update_page_rule` | PUT | `/external/api/v1/zones/{zone_uuid}/page-rules/{page_rule}` | Update Page Rule. Update a specific page rule for a zone. |  |
| `cdn_destroy_page_rule` | DELETE | `/external/api/v1/zones/{zone_uuid}/page-rules/{page_rule}` | Destroy Page Rule. Delete a specific page rule for a zone. | 🔴 |

</div>

### محدودیت نرخ درخواست · Rate Limit Rule (6)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_index_rate_limit_rule` | GET | `/external/api/v1/zones/{zone_uuid}/firewalls/rate-limit` | Index rate limit rules for a specific zone. | 🟢 |
| `cdn_store_rate_limit_rule` | POST | `/external/api/v1/zones/{zone_uuid}/firewalls/rate-limit` | Store Rate Limit Rule. Create a new rate limit rule for a specific zone. |  |
| `cdn_show_rate_limit_rule` | GET | `/external/api/v1/zones/{zone_uuid}/firewalls/rate-limit/{rate_limit_rule_id}` | Show Rate Limit Rule. Show a specific rate limit rule for a specific zone. | 🟢 |
| `cdn_update_rate_limit_rule` | PUT | `/external/api/v1/zones/{zone_uuid}/firewalls/rate-limit/{rate_limit_rule_id}` | Update Rate Limit Rule. Update a specific rate limit rule for a specific zone. |  |
| `cdn_delete_rate_limit_rule` | DELETE | `/external/api/v1/zones/{zone_uuid}/firewalls/rate-limit/{rate_limit_rule_id}` | Delete Rate Limit Rule. Delete a specific rate limit rule for a specific zone. | 🔴 |
| `cdn_update_priority_rate_limit_rule` | PUT | `/external/api/v1/zones/{zone_uuid}/firewalls/rate-limit/{rate_limit_rule_id}/update-priority` | Update Priority Rate Limit Rule. Update the priority of a specific rate limit rule for a specific zone. |  |

</div>

### گزارش‌ها و آمار · Report (6)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_index_access_log` | GET | `/external/api/v1/zones/{zone_uuid}/report/access-log` | Index access logs for a specific zone. | 🟢 |
| `cdn_index_security_log` | GET | `/external/api/v1/zones/{zone_uuid}/report/security-log` | Index Security Log. | 🟢 |
| `cdn_index_error_log` | GET | `/external/api/v1/zones/{zone_uuid}/report/error-log` | Index error logs for a specific zone. | 🟢 |
| `cdn_index_waf_log` | GET | `/external/api/v1/zones/{zone_uuid}/report/waf-log` | Index WAF Log. | 🟢 |
| `cdn_get_top_visitors` | GET | `/external/api/v1/zones/{zone_uuid}/analytics/top-visitors` | Get top visitors. Get the top visitors for a specific zone. | 🟢 |
| `cdn_get_monthly_traffic_usage` | GET | `/external/api/v1/zones/{zone_uuid}/analytics/monthly-traffic-usage` | Get Monthly Traffic Usage. Get the monthly traffic usage for a specific zone. | 🟢 |

</div>

### SSL (5)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_index_min_tls_version` | GET | `/external/api/v1/zones/{zone_uuid}/ssl/min-tls-version` | Index MIN TLS Version. Get the MIN TLS version for a specific zone. | 🟢 |
| `cdn_update_min_tls_version` | PUT | `/external/api/v1/zones/{zone_uuid}/ssl/min-tls-version` | Update MIN TLS Version. Update the MIN TLS version for a specific zone. |  |
| `cdn_index_ssl_certificate` | GET | `/external/api/v1/zones/{zone_uuid}/ssl/certificates` | Index SSL certificates for a specific zone. Certificate fields (certificate, private_key, ca_bundle) are nested under credentials and always returned… | 🟢 |
| `cdn_index_hsts` | GET | `/external/api/v1/zones/{zone_uuid}/hsts` | Index HSTS. Get the current HSTS for a specific zone. | 🟢 |
| `cdn_update_hsts` | PUT | `/external/api/v1/zones/{zone_uuid}/hsts` | Update HSTS. Update the HSTS for a specific zone. |  |

</div>

### سرویس (زون) · Service (3)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_get_service_list` | GET | `/external/api/v1/zones` | Get Service List. Get the list of services for a specific user. | 🟢 |
| `cdn_get_service` | GET | `/external/api/v1/zones/{zone_uuid}` | Get Service. Get a specific service for a specific user. | 🟢 |
| `cdn_destroy_service` | DELETE | `/external/api/v1/zones/{zone_uuid}` | Destroy Service. Destroy a specific service for a specific user. | 🔴 |

</div>

### تنظیمات سرویس · Service Settings (4)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_update_developer_mode` | PUT | `/external/api/v1/zones/{zone_uuid}/settings/developer-mode` | Update Developer Mode. Update the developer mode status for a specific zone. |  |
| `cdn_update_maintenance_mode` | PUT | `/external/api/v1/zones/{zone_uuid}/settings/maintenance-mode` | Update Maintenance Mode. Update the maintenance mode status for a specific zone. |  |
| `cdn_update_query_string_status` | PUT | `/external/api/v1/zones/{zone_uuid}/settings/query-string` | Update Query String Status. Update the query string ignore status for a specific zone. |  |
| `cdn_update_origin_offline` | PUT | `/external/api/v1/zones/{zone_uuid}/settings/origin-offline` | Update Origin Offline. Update the origin offline status for a specific zone. |  |

</div>

### قوانین تبدیل · Transform Rules (6)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_index_transform_rules` | GET | `/external/api/v1/zones/{zone_uuid}/transform-rules` | Index Transform Rules. List transform rules for a specific zone. | 🟢 |
| `cdn_store_transform_rule` | POST | `/external/api/v1/zones/{zone_uuid}/transform-rules` | Store Transform Rule. Create a new transform rule for a specific zone. |  |
| `cdn_show_transform_rule` | GET | `/external/api/v1/zones/{zone_uuid}/transform-rules/{transform_rule}` | Show Transform Rule. Show a specific transform rule for a zone. | 🟢 |
| `cdn_update_transform_rule` | PUT | `/external/api/v1/zones/{zone_uuid}/transform-rules/{transform_rule}` | Update Transform Rule. Update a specific transform rule for a zone. |  |
| `cdn_delete_transform_rule` | DELETE | `/external/api/v1/zones/{zone_uuid}/transform-rules/{transform_rule}` | Delete Transform Rule. Delete a specific transform rule for a zone. | 🔴 |
| `cdn_update_transform_rule_status` | PUT | `/external/api/v1/zones/{zone_uuid}/transform-rules/{transform_rule}/toggle-status` | Update Transform Rule Status. Enable or disable a specific transform rule for a zone. |  |

</div>

### خطاهای سرور مبدأ · Upstream Errors (2)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `cdn_index_upstream_errors` | GET | `/external/api/v1/zones/{zone_uuid}/upstream-errors` | Index Upstream Errors. Get the current upstream errors status for a specific zone. | 🟢 |
| `cdn_update_upstream_errors` | PUT | `/external/api/v1/zones/{zone_uuid}/upstream-errors` | Update Upstream Errors. Update the upstream errors status for a specific zone. |  |

</div>

## گواهی SSL

پیشوند `ssl_` · آدرس پایه `https://my.parspack.com/sslv2` · 11 ابزار: 6 فقط‌خواندنی، 1 مخرب، 1 هزینه‌دار.

### اطلاعات عمومی · General Information (3)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `ssl_get_available_ssl_products` | GET | `/api/public/v1/products` | Get Available SSL Products. Retrieve list of available SSL certificate products. This endpoint returns all SSL certificate products available for your… | 🟢 |
| `ssl_get_countries_list` | GET | `/api/public/v1/countries` | Get Countries List. Retrieve list of countries for SSL certificate orders. This endpoint returns a paginated list of countries that are supported for SSL… | 🟢 |
| `ssl_get_states_provinces_list` | GET | `/api/public/v1/states` | Get States/Provinces List. Retrieve list of states/provinces for a country. This endpoint returns a paginated list of states, provinces, or regions for SSL… | 🟢 |

</div>

### مدیریت گواهی SSL · SSL Certificate Management (2)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `ssl_get_ssl_certificate` | GET | `/api/public/v1/order/{order_id}/certificate` | Get SSL Certificate. Download issued SSL certificate. This endpoint retrieves the issued SSL certificate for an order. The certificate must be in issued… | 🟢 |
| `ssl_reissue_certificate_with_new_csr` | POST | `/api/public/v1/order/{order_id}/reissue` | Reissue Certificate with New CSR. Reissue an already issued certificate. This endpoint allows you to reissue an existing SSL certificate with a new… | 🔴 |

</div>

### پردازش سفارش SSL · SSL Order Processing (4)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `ssl_process_ssl_order_complete_workflow` | POST | `/api/public/v1/order/{order_id}/process` | Process SSL Order (Complete Workflow). Complete SSL order processing in one request. This endpoint performs all necessary steps to process a SSL certificate… |  |
| `ssl_show_challenge_verification_methods` | GET | `/api/public/v1/order/{order_id}/challenge` | Show Challenge Verification Methods. Retrieve domain verification challenges. This endpoint returns the available domain verification methods and challenge… | 🟢 |
| `ssl_reload_challenge_verification_method` | POST | `/api/public/v1/order/{order_id}/reloadChallenge` | Reload Challenge Verification Method. Change domain verification method. This endpoint allows you to change the domain verification method after the order has… |  |
| `ssl_verify_domain_ownership_challenge` | POST | `/api/public/v1/order/{order_id}/verifyChallenge` | Verify Domain Ownership Challenge. Verify domain ownership and get certificate. After completing the domain verification challenge (placing DNS record… |  |

</div>

### سفارش‌های SSL · SSL Orders (2)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `ssl_list_all_ssl_orders` | GET | `/api/public/v1/order/index` | List All SSL Orders. Retrieve all SSL certificate orders. This endpoint returns a paginated list of all SSL certificate orders associated with your account… | 🟢 |
| `ssl_create_a_new_ssl_order` | POST | `/api/public/v1/order/addOrder` | Create a New SSL Order. An SSL certificate order will be created using the provided information. The response body will contain a JSON object with order… | 💰 |

</div>

## دامنه

پیشوند `domain_` · آدرس پایه `https://my.parspack.com` · 34 ابزار: 14 فقط‌خواندنی، 2 مخرب، 8 هزینه‌دار.

### دامنه · Domain (21)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `domain_get_domain_features` | GET | `/api/chost/v1/domains/domain/{domainId}/features` | Get Domain Features. This endpoint retrieves TLD and registry features for the specified domain, including renewal and redemption pricing when available. | 🟢 |
| `domain_get_domain_invoice` | GET | `/api/chost/v1/domains/domain/{domainId}/invoice` | Get Domain Invoice. Get the domain invoice. | 🟢 |
| `domain_update_domain_lock` | PUT | `/api/chost/v1/domains/domain/{domainId}/lock` | Update Domain Lock. Updates the lock status of a domain. |  |
| `domain_get_name_servers` | GET | `/api/chost/v1/domains/domain/{domainId}/nameservers` | Get name servers of a domain. | 🟢 |
| `domain_update_name_servers` | PUT | `/api/chost/v1/domains/domain/{domainId}/nameservers` | Update Name Servers. Updates name servers of a domain. |  |
| `domain_list_private_name_servers` | GET | `/api/chost/v1/domains/domain/{domainId}/private-nameservers` | List Private Name Servers. Lists all private name servers for a domain. | 🟢 |
| `domain_add_private_name_server` | POST | `/api/chost/v1/domains/domain/{domainId}/private-nameservers` | Add Private Name Server. Adds a private name server to a domain. |  |
| `domain_update_private_name_server` | PUT | `/api/chost/v1/domains/domain/{domainId}/private-nameservers` | Update Private Name Server. Updates a private name server for a domain. |  |
| `domain_delete_private_name_server` | DELETE | `/api/chost/v1/domains/domain/{domainId}/private-nameservers/{nsHost}` | Delete Private Name Server. Deletes a private name server for a domain. | 🔴 |
| `domain_get_whois_protection` | GET | `/api/chost/v1/domains/domain/{domainId}/whois/protection` | Get whois protection of a domain. | 🟢 |
| `domain_update_whois_protection` | PUT | `/api/chost/v1/domains/domain/{domainId}/whois/protection` | Update Whois Protection. Updates whois protection for the specified domain. |  |
| `domain_get_domain_whois_information` | GET | `/api/chost/v1/domains/domain/{domainId}/whois/information` | Get domain WHOIS information. | 🟢 |
| `domain_update_whois_information` | PUT | `/api/chost/v1/domains/domain/{domainId}/whois/information` | Update Whois Information. Updates whois information of a domain. |  |
| `domain_send_domain_epp_code` | GET | `/api/chost/v1/domains/domain/{domainId}/epp-code` | Send Domain Epp Code. This endpoint retrieves the EPP authorization code for the specified domain. | 🟢 |
| `domain_get_ir_domain_renew_periods` | POST | `/api/chost/v1/domains/domain/ir-renew-periods` | Get Ir Domain Renew Periods. This endpoint retrieves available renewal periods and prices for an.ir domain. |  |
| `domain_get_domain_renew_periods` | GET | `/api/chost/v1/domains/domain/{domainId}/renew-periods` | Get Domain Renew Periods. This endpoint retrieves available renewal periods and prices for the specified domain. | 🟢 |
| `domain_renew_domain_invoice` | POST | `/api/chost/v1/domains/domain/{domainId}/renew-invoice` | Renew Domain Invoice. | 💰 |
| `domain_retry_transfer_domain` | PUT | `/api/chost/v1/domains/domain/{domainId}/retry-transfer` | Retry Transfer Domain. Retry a failed domain transfer. | 💰 |
| `domain_retry_register_domain` | PUT | `/api/chost/v1/domains/domain/{domainId}/retry-register` | Retry Register Domain. Retry a failed domain register. | 💰 |
| `domain_list_domains` | GET | `/api/chost/v1/domains/domain/list` | List Domains. Returns a paginated list of domains with links and meta at the root of the response. | 🟢 |
| `domain_get_domain_details_by_hash` | GET | `/api/chost/v1/domains/domain/{domainId}` | Get Domain Details by Hash. This endpoint retrieves the available details for the specified domain. | 🟢 |

</div>

### بررسی آزاد بودن · Availability (3)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `domain_domain_availability_check` | GET | `/api/chost/v1/domains/available/domain` | Domain Availability Check. Checks whether a domain can be registered and returns suggested TLDs when available. | 🟢 |
| `domain_domain_transfer_availability_check` | GET | `/api/chost/v1/domains/available/domain-transfer` | Domain Transfer Availability Check. Checks whether a domain can be transferred in and returns transfer pricing when applicable. | 🟢 |
| `domain_domain_availability_bulk_check` | POST | `/api/chost/v1/domains/available/bulk/availability` | Domain Availability Bulk check. Check the availability of a list of domains with a given TLD. |  |

</div>

### مخاطبین · Contacts (4)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `domain_get_contacts` | GET | `/api/chost/v1/domains/contacts` | Get Contacts. Returns the authenticated client's domain contacts (non-IR). | 🟢 |
| `domain_create_contact` | POST | `/api/chost/v1/domains/contacts` | Create Contact. Creates a domain contact and returns the new contact record. |  |
| `domain_update_contact` | PUT | `/api/chost/v1/domains/contacts/{id}` | Update Contact. |  |
| `domain_delete_contact` | DELETE | `/api/chost/v1/domains/contacts/{contact_id}` | Delete Contact. | 🔴 |

</div>

### سفارش‌ها · Orders (5)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `domain_register_domain` | POST | `/api/chost/v1/domains/orders/domain-register` | Register Domain. | 💰 |
| `domain_renew_domain` | POST | `/api/chost/v1/domains/orders/domain-renew/{domain}` | Renew Domain. | 💰 |
| `domain_transfer_domain` | POST | `/api/chost/v1/domains/orders/domain-transfer` | Transfer Domain. | 💰 |
| `domain_ir_transfer_domain` | POST | `/api/chost/v1/domains/orders/ir-domain-transfer` | Ir Transfer Domain. | 💰 |
| `domain_bulk_register_domain` | POST | `/api/chost/v1/domains/orders/bulk-domain-register` | Bulk Register Domain. | 💰 |

</div>

### قیمت‌ها · Pricing (1)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `domain_show_tld_pricing` | GET | `/api/chost/v1/domains/pricing/tld` | Show Tld Pricing. Returns domain TLD pricing for the authenticated client, including types, EPP support, promotions, and rules. | 🟢 |

</div>

## هاست

پیشوند `hosting_` · آدرس پایه `https://my.parspack.com` · 162 ابزار: 73 فقط‌خواندنی، 25 مخرب، 15 هزینه‌دار.

### دامنه‌های افزوده (Addon) · Addon Domains (5)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_get_host_addon_domain` | GET | `/api/chost/v1/hosting/hosts/{host_id}/addondomains/{addonDomain_id}` | Get Host Addon Domain. | 🟢 |
| `hosting_update_host_addon_domain` | PUT | `/api/chost/v1/hosting/hosts/{host_id}/addondomains/{addonDomain_id}` | Update Host Addon Domain. |  |
| `hosting_remove_host_addon_domain` | DELETE | `/api/chost/v1/hosting/hosts/{host_id}/addondomains/{addonDomain_id}` | Remove Host Addon Domain. | 🔴 |
| `hosting_list_addon_domains` | GET | `/api/chost/v1/hosting/hosts/{host_id}/addondomains` | List Addon Domains. Get paginated list of a host Addon Domains. | 🟢 |
| `hosting_add_addon_domain` | POST | `/api/chost/v1/hosting/hosts/{host_id}/addondomains` | Add Addon Domain. Registers an addon domain on the host and may return an invoice when payment is required. | 💰 |

</div>

### بررسی آزاد بودن · Hosting / Availability (2)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_multiple_host_new_domain_availability_check` | GET | `/api/chost/v1/hosting/hosts/{host_id}/available/new-domain` | Multiple Host New Domain Availability Check. Checks domain availability to change hosts domain. | 🟢 |
| `hosting_additional_host_domain_availability_check` | GET | `/api/chost/v1/hosting/hosts/{host_id}/available/additional-domain` | Additional Host Domain Availability Check. Checks domain availability to add additional domain to host. | 🟢 |

</div>

### مدیریت بکاپ · Backup Management (9)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_list_backups` | GET | `/api/chost/v1/hosting/hosts/{host_id}/backups` | List Backups. | 🟢 |
| `hosting_create_backup` | POST | `/api/chost/v1/hosting/hosts/{host_id}/backups` | Create Backup. |  |
| `hosting_generate_backup_download_link` | GET | `/api/chost/v1/hosting/hosts/{host_id}/backups/{backup_id}/dlink` | Generate Backup Download Link. | 🟢 |
| `hosting_transfer_backup_to_storage` | POST | `/api/chost/v1/hosting/hosts/{host_id}/backups/{backup_id}/transfer-backup-to-storage` | Transfer Backup To Storage. Transfer a backup to a cloud storage. |  |
| `hosting_list_daily_backup` | GET | `/api/chost/v1/hosting/hosts/{host_id}/backups/daily-backups` | List Daily Backup. | 🟢 |
| `hosting_restore_backup` | GET | `/api/chost/v1/hosting/hosts/{host_id}/backups/{backup_id}/restore` | Restore Backup. Restore a backup to a host. | 🔴 ⚠️ |
| `hosting_list_daily_backup_for_suspended_host` | GET | `/api/chost/v1/hosting/hosts/{host_id}/backups/daily-backups/suspended` | List Daily Backup For Suspended Host. | 🟢 |
| `hosting_generate_daily_backup_download_link_for_suspended_host` | GET | `/api/chost/v1/hosting/hosts/{host_id}/backups/daily-backups/suspended/{backup_id}/generate-download-link` | Generate Daily Backup Download Link For Suspended Host. | 🟢 |
| `hosting_get_host_daily_backup` | GET | `/api/chost/v1/hosting/hosts/{host_id}/daily-backup` | Get Host Daily Backup. | 🟢 |

</div>

### مدیریت CMS (وردپرس) · CMS Manager (25)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_install_cms` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/install` | Install CMS. Start a WordPress CMS installation on the host. On DirectAdmin hosts the platform may use the WP Persian installer; otherwise the standard CMS… |  |
| `hosting_find_user_cms` | GET | `/api/chost/v1/hosting/hosts/{host_id}/cms/find-user-cms` | Find User CMS. Scan the host for existing WordPress sites and register them in CMS Manager when they are not linked yet. | ⚠️ |
| `hosting_available_cms_versions` | GET | `/api/chost/v1/hosting/hosts/{host_id}/cms/versions` | Available CMS Versions. List WordPress core versions available for install or upgrade on this host. | 🟢 |
| `hosting_list_cms` | GET | `/api/chost/v1/hosting/hosts/{host_id}/cms/list` | List CMS. Return all CMS installations tracked for this host (UUID, domain, path, version, and related metadata). | 🟢 |
| `hosting_get_cms_detail` | GET | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/details` | Get CMS Detail. Return detailed information for one CMS installation identified by its UUID. | 🟢 |
| `hosting_reset_cms_admin_password` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/reset-admin-password` | Reset CMS Admin Password. Set a new WordPress administrator password for the installation. When two-factor authentication is enabled on your account, send the… | 🔴 |
| `hosting_check_cms_upgrade` | GET | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/check-upgrade` | Check CMS Upgrade. Compare the installation's WordPress core version with the latest available version and return whether an upgrade is recommended. | 🟢 |
| `hosting_upgrade_cms` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/upgrade` | Upgrade CMS. Start a WordPress core upgrade for this installation. You can pass a target cms_version or leave it empty to use the latest version resolved by… |  |
| `hosting_check_delete_cms` | GET | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/check-delete` | Check Delete CMS. Check whether WordPress files are still present in the installation directory before you delete the CMS record. | 🟢 |
| `hosting_delete_cms` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/delete` | Delete CMS. Remove the CMS installation after confirming the admin username. Deletion runs as a background job. | 🔴 |
| `hosting_get_word_press_admin_url` | GET | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/wp-admin-link` | Get Word Press Admin Url. Retrieves the WordPress admin URL for a specific CMS installation. | 🟢 |
| `hosting_install_plugin` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/plugins` | Install Plugin. Install a WordPress plugin by slug on this CMS installation. The job runs asynchronously on the server. |  |
| `hosting_uninstall_plugin` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/plugins/uninstall` | Uninstall Plugin. Uninstall a WordPress plugin from this installation. | 🔴 |
| `hosting_activate_plugin` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/plugins/activate` | Activate Plugin. Activate an installed WordPress plugin. |  |
| `hosting_deactivate_plugin` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/plugins/deactivate` | Deactivate Plugin. Deactivate an installed WordPress plugin without removing its files. |  |
| `hosting_upgrade_plugin` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/plugins/upgrade` | Upgrade Plugin. Update an installed WordPress plugin to the latest version available for this site. |  |
| `hosting_plugin_versions` | GET | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/plugins/version` | Plugin Versions. Return version information for installed plugins. Filter by plugin_name in the query string when you need one plugin. | 🟢 |
| `hosting_activate_maintenance_mode` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/maintenance/activate` | Activate Maintenance Mode. Turn on WordPress maintenance mode so visitors see a maintenance page instead of the live site. |  |
| `hosting_deactivate_maintenance_mode` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/maintenance/deactivate` | Deactivate Maintenance Mode. Turn off maintenance mode and restore normal public access to the site. |  |
| `hosting_get_maintenance_mode_status` | GET | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/maintenance/status` | Get Maintenance Mode Status. Return maintenance mode status details for the installation (for example whether it is enabled and related metadata). | 🟢 |
| `hosting_check_if_maintenance_mode_is_active` | GET | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/maintenance/is-active` | Check If Maintenance Mode Is Active. Return a simple yes/no style answer for whether maintenance mode is currently active. | 🟢 |
| `hosting_get_theme_installed_list` | GET | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/themes` | Get Theme Installed List. List WordPress themes installed on this CMS installation. | 🟢 |
| `hosting_activate_theme` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/themes` | Activate Theme. Switch the active WordPress theme for this installation. |  |
| `hosting_upgrade_theme` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/themes/upgrade` | Upgrade Theme. Update an installed theme to the latest available version. |  |
| `hosting_delete_theme` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cms/{cmsInstallation_uuid}/themes/delete` | Delete Theme. Delete a theme from the installation. You cannot delete the theme that is currently active. | 🔴 |

</div>

### کران‌جاب‌ها · Cron Jobs (6)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_list_cron_jobs` | GET | `/api/chost/v1/hosting/hosts/{host_id}/cronjobs` | List Cron Jobs. Get list of all cron jobs for the host. | 🟢 |
| `hosting_create_cron_job` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cronjobs` | Create Cron Job. Add a new cron job for the host. |  |
| `hosting_update_cron_job_email` | PUT | `/api/chost/v1/hosting/hosts/{host_id}/cronjobs` | Update Cron Job Email. Update email for sending all cron output to email. |  |
| `hosting_delete_cron_job` | DELETE | `/api/chost/v1/hosting/hosts/{host_id}/cronjobs/{cronId}` | Delete Cron Job. Delete specified cron job from the host. | 🔴 |
| `hosting_get_cron_job_status` | GET | `/api/chost/v1/hosting/hosts/{host_id}/cronjobs/status` | Get cron job status of host. | 🟢 |
| `hosting_update_cron_job_status` | POST | `/api/chost/v1/hosting/hosts/{host_id}/cronjobs/status` | Update cron job status of host. |  |

</div>

### مدیریت رکوردهای DNS · DNS Records Management (3)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_list_dns_records` | GET | `/api/chost/v1/hosting/hosts/{host_id}/dnsrecords` | List DNS Records. Get a list of DNS records for the given host and domain. | 🟢 |
| `hosting_create_dns_records` | POST | `/api/chost/v1/hosting/hosts/{host_id}/dnsrecords` | Create DNS Records. Create a DNS record for the given host and domain. |  |
| `hosting_delete_dns_records` | DELETE | `/api/chost/v1/hosting/hosts/{host_id}/dnsrecords` | Delete DNS Records. Delete a DNS record for the given host and domain. | 🔴 |

</div>

### مدیریت پایگاه داده · Database Management (13)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_host_info_databases` | GET | `/api/chost/v1/hosting/hosts/{host_id}/databases/stat` | Host Info Databases. Get list of host Databases count and disk usage. | 🟢 |
| `hosting_get_databases` | GET | `/api/chost/v1/hosting/hosts/{host_id}/databases` | Get Databases. Get All Databases For Given Host. | 🟢 |
| `hosting_create_database` | POST | `/api/chost/v1/hosting/hosts/{host_id}/databases/create` | Create Database. For Given Host. |  |
| `hosting_get_databases_users` | GET | `/api/chost/v1/hosting/hosts/{host_id}/databases/users` | Get Databases Users. Get All Database Users For Given Host. | 🟢 |
| `hosting_add_user_to_database` | POST | `/api/chost/v1/hosting/hosts/{host_id}/databases/users/add` | Add User To Database. For Given Host. |  |
| `hosting_create_database_user` | POST | `/api/chost/v1/hosting/hosts/{host_id}/databases/users/create` | Create Database User. For Given Database. |  |
| `hosting_download_database` | GET | `/api/chost/v1/hosting/hosts/{host_id}/databases/{database}/download` | Download Database. Download specific database. | 🟢 |
| `hosting_delete_database` | DELETE | `/api/chost/v1/hosting/hosts/{host_id}/databases/{database}` | Delete Database. For Given Host. | 🔴 |
| `hosting_get_database_users` | GET | `/api/chost/v1/hosting/hosts/{host_id}/databases/{database}/users` | Get Database Users. Get users for a specific database. | 🟢 |
| `hosting_delete_database_user` | DELETE | `/api/chost/v1/hosting/hosts/{host_id}/databases/{database}/users/{username}` | Delete Database User. For Given Database. | 🔴 |
| `hosting_reset_database_user_password` | POST | `/api/chost/v1/hosting/hosts/{host_id}/databases/{database}/users/{username}/reset` | Reset Database User Password. For Given Database. | 🔴 |
| `hosting_change_database_user_privileges` | PUT | `/api/chost/v1/hosting/hosts/{host_id}/databases/{database_id}/users/{username}/privileges` | Change Database User Privileges. For Given Database. |  |
| `hosting_get_database_user_privileges_list` | GET | `/api/chost/v1/hosting/hosts/{host_id}/databases/{database}/users/{username}/privileges` | Get Database User Privileges List. For Given Database. | 🟢 |

</div>

### دامنه‌های پارک‌شده (Pointer) · Domain Pointers (3)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_list_domain_pointer` | GET | `/api/chost/v1/hosting/hosts/{host_id}/domainpointers` | List Domain Pointer. | 🟢 |
| `hosting_add_domain_pointer` | POST | `/api/chost/v1/hosting/hosts/{host_id}/domainpointers` | Add Domain Pointer. |  |
| `hosting_remove_domain_pointer` | DELETE | `/api/chost/v1/hosting/hosts/{host_id}/domainpointers/{domainPointer_id}` | Remove Domain Pointer. | 🔴 |

</div>

### ایمیل · Email (6)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_email_account_messages_list` | GET | `/api/chost/v1/hosting/hosts/email/{host_id}/log/message/{domain}` | Email Account Messages List. | 🟢 |
| `hosting_list_email_accounts` | GET | `/api/chost/v1/hosting/hosts/{host_id}/email-accounts` | List Email Accounts. List all email accounts for the given host and domain. | 🟢 |
| `hosting_create_email_account` | POST | `/api/chost/v1/hosting/hosts/{host_id}/email-accounts` | Create Email Account. Create an email account for the given host. The domain defaults to the host's main domain if not provided. Only the host's main domain… |  |
| `hosting_update_email_account` | PUT | `/api/chost/v1/hosting/hosts/{host_id}/email-accounts` | Update Email Account. Update the quota and sending limit for an existing email account on the given host. |  |
| `hosting_delete_email_account` | DELETE | `/api/chost/v1/hosting/hosts/{host_id}/email-accounts` | Delete Email Account. Delete a specified email account from the given host. | 🔴 |
| `hosting_change_email_account_password` | PUT | `/api/chost/v1/hosting/hosts/{host_id}/email-accounts/change-password` | Change Email Account Password. Change the password for an email account on the given host. | 🔴 |

</div>

### حساب‌های FTP · FTP Accounts (3)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_list_ftp_accounts` | GET | `/api/chost/v1/hosting/hosts/{host_id}/ftp-accounts` | List FTP Accounts. Get a list of FTP accounts for the given host and domain. | 🟢 |
| `hosting_create_ftp_account` | POST | `/api/chost/v1/hosting/hosts/{host_id}/ftp-accounts` | Create FTP Account. Add a new FTP account for the host. |  |
| `hosting_delete_ftp_account` | DELETE | `/api/chost/v1/hosting/hosts/{host_id}/ftp-accounts` | Delete FTP Account. Delete an FTP account for the given host. | 🔴 |

</div>

### مدیریت هاست · Host Management (14)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_set_host_permissions` | POST | `/api/chost/v1/hosting/hosts/{host_id}/permissions` | Set Host Permissions. Apply or refresh permissions for the host on the server. |  |
| `hosting_check_email_dns_record` | GET | `/api/chost/v1/hosting/hosts/{host_id}/check-email-dns-record` | Check Email DNS Record. | 🟢 |
| `hosting_list_host_all_domains` | GET | `/api/chost/v1/hosting/hosts/{host_id}/all-domains` | List Host All Domains. | 🟢 |
| `hosting_host_detail` | GET | `/api/chost/v1/hosting/hosts/{host_id}` | Host Detail. Get list of host Detail. | 🟢 |
| `hosting_delete_host` | DELETE | `/api/chost/v1/hosting/hosts/{host_id}` | Delete Host. Delete a host. This starts an asynchronous delete job; the host may remain until the job finishes. | 🔴 |
| `hosting_host_info_usage_metrics` | GET | `/api/chost/v1/hosting/hosts/{host_id}/usage-metrics` | Host Info Usage Metrics. Get list of host usage metrics. | 🟢 |
| `hosting_change_host_domain` | PUT | `/api/chost/v1/hosting/hosts/{host_id}/change-domain` | Change Host Domain. |  |
| `hosting_get_docroot` | GET | `/api/chost/v1/hosting/hosts/{host_id}/docroot` | Get Docroot. Get the document root for the host main domain or one addon domain. Pass domain as a query parameter. If it is omitted, the main domain is used. | 🟢 |
| `hosting_update_docroot` | PUT | `/api/chost/v1/hosting/hosts/{host_id}/docroot` | Update Docroot. Update the document root for the host main domain or one addon domain. Pass an optional domain in the body. If it is omitted, the main domain… |  |
| `hosting_reset_host` | PUT | `/api/chost/v1/hosting/hosts/{host_id}/reset-host` | Reset Host. Starts the host reset background job. | 🔴 |
| `hosting_change_host_password` | PUT | `/api/chost/v1/hosting/hosts/{host_id}/password` | Change Host Password. Change the control panel password for the host. | 🔴 |
| `hosting_get_usages` | GET | `/api/chost/v1/hosting/hosts/{host_id}/usages` | Get Usages. Get the usages of the host. | 🟢 |
| `hosting_retrieve_client_hosts` | GET | `/api/chost/v1/hosting/hosts` | Retrieve Client Hosts. This method fetches a list of hosts for the authenticated client. | 🟢 |
| `hosting_retrieve_client_multiple_hosts_in_a_group` | GET | `/api/chost/v1/hosting/hosts/multiple/{hostGroup_id}/list` | Retrieve Client Multiple Hosts In a Group. This method fetches a list of hosts for the authenticated client. | 🟢 |

</div>

### صورت‌حساب‌ها · Invoices (2)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_host_invoices` | GET | `/api/chost/v1/hosting/hosts/{host_id}/invoices` | Host Invoices. | 🟢 |
| `hosting_generate_host_invoices` | POST | `/api/chost/v1/hosting/hosts/{host_id}/invoices` | Generate Host Invoices. | 💰 |

</div>

### لاگ‌ها · Logs (1)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_list_logs` | GET | `/api/chost/v1/hosting/hosts/{host_id}/logs` | List Logs. Get list of apache logs. | 🟢 |

</div>

### سفارش‌ها · Hosting / Orders (16)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_check_bulk_promotion_code` | POST | `/api/chost/v1/hosting/orders/promotion-code/check-bulk` | Check Bulk Promotion Code. |  |
| `hosting_create_host_order` | POST | `/api/chost/v1/hosting/orders/hosts` | Create Host Order. Places a new host order (and optionally domain registration orders in the same request). Product fields (data.products[]) — get id, allowed… | 💰 |
| `hosting_modify_host` | PUT | `/api/chost/v1/hosting/orders/hosts/modify/{serviceId}` | Modify Host. Upgrades or downgrades an existing host. {serviceId} is the host's billing service ID (not the host slug from Host Management). Send product_id… | 💰 |
| `hosting_modify_host_cost` | POST | `/api/chost/v1/hosting/orders/hosts/modify-cost/{serviceId}` | Modify Host Cost. Quote only — calculates the price to change an existing host to a new product/configuration. Does not modify the host or create an invoice… |  |
| `hosting_convert_to_retailer_host_order` | POST | `/api/chost/v1/hosting/orders/hosts/{host_id}/retailers/{retailer_id}/convert` | Convert To Retailer Host Order. Converts an existing normal host into a host under a retailer. product_id and config_options must match a retailer host… | 💰 |
| `hosting_daily_backup_order_cost` | POST | `/api/chost/v1/hosting/orders/hosts/{host_id}/daily-backups/cost` | Daily Backup Order Cost. Quote only — returns the price to add or change daily backup on the host. Does not enable backup or create an invoice. Call Daily… |  |
| `hosting_daily_backup_order` | POST | `/api/chost/v1/hosting/orders/hosts/{host_id}/daily-backups` | Daily Backup Order. Places the daily backup order for the host (invoice / credit flow). Use Daily Backup Order Cost first to read data.cost for the same host. | 💰 |
| `hosting_wordpress_support_order` | POST | `/api/chost/v1/hosting/orders/support/wordpress` | Wordpress Support Order. | 💰 |
| `hosting_create_smtp_ip_order` | POST | `/api/chost/v1/hosting/orders/smtp-ip` | Create SMTP Ip Order. | 💰 |
| `hosting_create_retailer_order` | POST | `/api/chost/v1/hosting/orders/retailers` | Create Retailer Order. | 💰 |
| `hosting_modify_retailer_cost` | POST | `/api/chost/v1/hosting/orders/retailers/modify-cost/{retailerServiceId}` | Modify Retailer Cost. Quote only — price to change an existing retailer service (product, billing cycle, plan, config). Same body shape as Modify Retailer… |  |
| `hosting_modify_retailer` | POST | `/api/chost/v1/hosting/orders/retailers/modify/{retailerServiceId}` | Modify Retailer. Applies a retailer package change (invoice / job). Use Modify Retailer Cost with the same body to preview data.cost first. Target product_id… | 💰 |
| `hosting_create_retailer_host_order` | POST | `/api/chost/v1/hosting/orders/retailers/{retailer_id}/host` | Create Retailer Host Order. Creates a new host under the given retailer. data.products / data.domains follow the same rules as Create Host Order: product IDs… | 💰 |
| `hosting_modify_retailer_host` | POST | `/api/chost/v1/hosting/orders/retailers/{retailer_id}/hosts/modify/{retailerHostServiceId}` | Modify Retailer Host. Changes an existing retailer host package. product_id, billing_cycle, plan_id, and config_options come from Show Host Pricing /… | 💰 |
| `hosting_convert_retailer_host_to_host` | POST | `/api/chost/v1/hosting/orders/retailers/{retailer_id}/hosts/{retailerHost_id}/convert` | Convert Retailer Host To Host. Converts a retailer host back to a standard (non-retailer) host order. Use Show Host Pricing for the destination product_id and… | 💰 |
| `hosting_transfer_host_between_retailers` | POST | `/api/chost/v1/hosting/orders/retailers/{retailer_id}/hosts/{retailerHost_id}/transfer/{destinationRetailer_id}` | Transfer Host Between Retailers. | 💰 |

</div>

### تنظیمات PHP · PHP Setting (12)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_list_php_extensions` | GET | `/api/chost/v1/hosting/hosts/{host_id}/php-extensions` | List PHP Extensions. | 🟢 |
| `hosting_add_php_extension` | POST | `/api/chost/v1/hosting/hosts/{host_id}/php-extensions` | Add PHP Extension. |  |
| `hosting_remove_php_extension` | DELETE | `/api/chost/v1/hosting/hosts/{host_id}/php-extensions` | Remove PHP Extension. | 🔴 |
| `hosting_active_memcached_extension` | GET | `/api/chost/v1/hosting/hosts/{host_id}/php-extensions/memcached/activate` | Active Memcached Extension. | ⚠️ |
| `hosting_deactivate_memcached_extension` | DELETE | `/api/chost/v1/hosting/hosts/{host_id}/php-extensions/memcached/deactivate` | Deactivate Memcached Extension. | 🔴 |
| `hosting_active_memcached_extension_information` | GET | `/api/chost/v1/hosting/hosts/{host_id}/php-extensions/memcached` | Active Memcached Extension Information. | 🟢 |
| `hosting_update_memcached_ram` | POST | `/api/chost/v1/hosting/hosts/{host_id}/php-extensions/memcached` | Update Memcached Ram. |  |
| `hosting_get_php_ini_settings` | GET | `/api/chost/v1/hosting/hosts/{host_id}/php-settings/phpini` | Get PHP INI settings for the given host. | 🟢 |
| `hosting_change_php_ini_settings` | PUT | `/api/chost/v1/hosting/hosts/{host_id}/php-settings/phpini` | Change PHP INI settings for the given host. |  |
| `hosting_reset_php_ini_settings` | PUT | `/api/chost/v1/hosting/hosts/{host_id}/php-settings/phpini/reset` | Reset PHP Ini Settings. | 🔴 |
| `hosting_get_php_versions` | GET | `/api/chost/v1/hosting/hosts/{host_id}/php-version` | Get PHP Versions. Get list of available PHP versions, servers default version, and host current version. | 🟢 |
| `hosting_set_php_version` | PUT | `/api/chost/v1/hosting/hosts/{host_id}/php-version` | Set PHP Version. Set host PHP version. |  |

</div>

### قیمت‌ها · Hosting / Pricing (11)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_show_all_services_pricing` | GET | `/api/chost/v1/hosting/pricing` | Show All Services Pricing. Show All Services Of Reseller Pricing List. | 🟢 |
| `hosting_show_host_pricing` | GET | `/api/chost/v1/hosting/pricing/host` | Show Host Pricing. Lists host products for your reseller: product ids, billing cycles, config keys, and option IDs used in config_options on Create Host… | 🟢 |
| `hosting_show_smtp_ip_pricing` | GET | `/api/chost/v1/hosting/pricing/smtp-ips` | Show SMTP Ip Pricing. Show SMTP IP Of Reseller Pricing. | 🟢 |
| `hosting_show_addon_domain_pricing` | GET | `/api/chost/v1/hosting/pricing/addon-domain` | Show Addon Domain Pricing. Show Addon Domain Of Reseller Pricing List. | 🟢 |
| `hosting_show_free_host` | GET | `/api/chost/v1/hosting/pricing/free-host` | Show Free Host. Of Reseller. | 🟢 |
| `hosting_show_host_plan` | GET | `/api/chost/v1/hosting/pricing/host-plans` | Show Host Plan. Lists plan IDs (plan_id) for products that use fixed plans instead of fully custom config_options. Used with create/modify host and retailer… | 🟢 |
| `hosting_show_wordpress_support_pricing` | GET | `/api/chost/v1/hosting/pricing/support/wordpress` | Show Wordpress Support Pricing. | 🟢 |
| `hosting_get_host_order_price` | POST | `/api/chost/v1/hosting/pricing/host-order` | Get Host Order Price. Returns the price for a host order payload without placing the order. Request body matches Create Host Order (data.products… |  |
| `hosting_get_convert_retailer_host_to_host_order_price` | POST | `/api/chost/v1/hosting/pricing/convert-retailer-host-to-host-order` | Get Convert Retailer Host To Host Order Price. Quote only for converting a retailer host back to a normal host. Request body matches Create Host Order / Get… |  |
| `hosting_show_retailer_pricing` | GET | `/api/chost/v1/hosting/pricing/retailer` | Show Retailer Pricing. Product ids and config option ids for retailer and retailer host orders (under Orders → Retailers). Pair with Show All Reseller… | 🟢 |
| `hosting_show_retailer_plan` | GET | `/api/chost/v1/hosting/pricing/retailer-plans` | Show Retailer Plan. Show Retailer Of Reseller Plan List. | 🟢 |

</div>

### نمایندگی (Retailer) · Retailers (9)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_list_retailers` | GET | `/api/chost/v1/hosting/retailers` | List Retailers. Show Retailers of Client. | 🟢 |
| `hosting_retailer_resource_details` | GET | `/api/chost/v1/hosting/retailers/{retailer_id}/resource-details` | Retailer Resource Details. Show Retailer Resource Details of Client. | 🟢 |
| `hosting_get_retailers_dns` | GET | `/api/chost/v1/hosting/retailers/{retailer_id}/dns` | Get Retailers DNS. | 🟢 |
| `hosting_create_or_update_retailers_dns` | POST | `/api/chost/v1/hosting/retailers/{retailer_id}/dns` | Create Or Update Retailers DNS. |  |
| `hosting_list_retailer_hosts` | GET | `/api/chost/v1/hosting/retailers/{retailer_id}/hosts` | List Retailer Hosts. Show Retailer Hosts of Client. | 🟢 |
| `hosting_activate_retailer_hosts` | GET | `/api/chost/v1/hosting/retailers/{retailer_id}/hosts/{retailerHost_id}/activate` | Activate Retailer Hosts. Change Retailer Host Status to Active. | ⚠️ |
| `hosting_suspend_retailer_hosts` | GET | `/api/chost/v1/hosting/retailers/{retailer_id}/hosts/{retailerHost_id}/suspend` | Suspend Retailer Hosts. Change Retailer Host Status to Suspend. | 🔴 ⚠️ |
| `hosting_terminate_retailer_hosts` | GET | `/api/chost/v1/hosting/retailers/{retailer_id}/hosts/{retailerHost_id}/terminate` | Terminate Retailer Hosts. Change Retailer Host Status to Terminate. | 🔴 ⚠️ |
| `hosting_retailer_resource_details_by_service_id` | GET | `/api/chost/v1/hosting/services/retailer/{retailerServiceId}/resource-details` | Retailer Resource Details By Service Id. Get Retailer Resource Details by Service Id. | 🟢 |

</div>

### IP اختصاصی SMTP · SMTPIP (1)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_host_domains_smtpip` | GET | `/api/chost/v1/hosting/hosts/{host_id}/domains-smtpip` | Host Domains SMTPIP. Get list of host domains with smtpips. | 🟢 |

</div>

### SSL · Hosting / SSL (7)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_list_of_domains_ssl_status` | GET | `/api/chost/v1/hosting/hosts/{host_id}/certificate-status` | List Of Domains SSL Status. Get ssl status for all domains of a host. | 🟢 |
| `hosting_install_ssl_free_certificate` | POST | `/api/chost/v1/hosting/hosts/{host_id}/ssl-free` | Install SSL Free Certificate. |  |
| `hosting_install_ssl_certificate` | POST | `/api/chost/v1/hosting/hosts/{host_id}/ssl-cert` | Install SSL Certificate. |  |
| `hosting_uninstall_ssl_certificate` | POST | `/api/chost/v1/hosting/hosts/{host_id}/ssl-uninstall` | Uninstall SSL Certificate. | 🔴 |
| `hosting_toggle_ssl_force` | POST | `/api/chost/v1/hosting/hosts/{host_id}/ssl-force` | Toggle SSL force redirect for a domain. |  |
| `hosting_get_ssl_status` | GET | `/api/chost/v1/hosting/hosts/{host_id}/ssl` | Get SSL Status. Get the SSL status for the host. | 🟢 |
| `hosting_change_ssl_status` | PUT | `/api/chost/v1/hosting/hosts/{host_id}/ssl` | Change SSL Status. Change the SSL status for the host. |  |

</div>

### اسکن امنیتی · Scan (7)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_get_current_scan_status` | GET | `/api/chost/v1/hosting/hosts/{host_id}/scan/current` | Get Current Scan Status. Get current scan progress details. | 🟢 |
| `hosting_wordpress_scan` | POST | `/api/chost/v1/hosting/hosts/{host_id}/scan/wordpress` | Wordpress Scan. start wordpress scan. |  |
| `hosting_get_wordpress_scan_result` | GET | `/api/chost/v1/hosting/hosts/{host_id}/scan/wordpress/result` | Get wordpress scan result details. | 🟢 |
| `hosting_get_wordpress_scan_report` | GET | `/api/chost/v1/hosting/hosts/{host_id}/scan/wordpress/report/{requestId}` | Get Wordpress Scan Report. | 🟢 |
| `hosting_get_file_scan_results` | GET | `/api/chost/v1/hosting/hosts/{host_id}/scan/file` | Get file scan results details. | 🟢 |
| `hosting_start_new_file_scan` | POST | `/api/chost/v1/hosting/hosts/{host_id}/scan/file/start` | Start New File Scan. | 💰 |
| `hosting_get_file_scan_price` | GET | `/api/chost/v1/hosting/hosts/{host_id}/scan/file/price` | Get File Scan Price. | 🟢 |

</div>

### اسکریپت‌ها (نصب خودکار) · Scripts (1)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_install_script` | POST | `/api/chost/v1/hosting/hosts/{host_id}/scripts/install` | Install Script. Start a one-click CMS install (WordPress, Joomla, Drupal, or PrestaShop) on the host. The platform queues an install job; success means the… |  |

</div>

### تنظیمات · Settings (1)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_show_all_reseller_settings` | GET | `/api/chost/v1/hosting/settings/reseller` | Show All Reseller Settings. Reseller-specific rules for ordering and product changes—not prices. Use together with Pricing (/pricing/host, /pricing/retailer… | 🟢 |

</div>

### ساب‌دامین‌ها · Subdomains (4)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_get_host_subdomain` | GET | `/api/chost/v1/hosting/hosts/{host_id}/subdomains/{subdomain_id}` | Get Host Subdomain. | 🟢 |
| `hosting_remove_host_subdomain` | DELETE | `/api/chost/v1/hosting/hosts/{host_id}/subdomains/{subdomain_id}` | Remove Host Subdomain. | 🔴 |
| `hosting_list_subdomains` | GET | `/api/chost/v1/hosting/hosts/{host_id}/subdomains` | List Subdomains. Get paginated list of a host subdomains. | 🟢 |
| `hosting_add_host_subdomain` | POST | `/api/chost/v1/hosting/hosts/{host_id}/subdomains` | Add Host Subdomain. |  |

</div>

### ترجمه‌ها · Translations (1)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `hosting_get_all` | GET | `/api/chost/v1/hosting/translations` | Get all translations for user reseller. | 🟢 |

</div>

## PaaS (پلتفرم ابری)

پیشوند `paas_` · آدرس پایه `https://my.parspack.com/api/paas` · 131 ابزار: 63 فقط‌خواندنی، 21 مخرب، 4 هزینه‌دار.

### اپلیکیشن‌ها · Applications (55)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `paas_put_delete_an_application` | PUT | `/public/v2/applications/{id}` | Delete an application. Deletes the application and everything that belongs to it. This cannot be undone. The deletion is asynchronous: the application row… | 🔴 |
| `paas_delete_an_application` | DELETE | `/public/v2/applications/{id}` | Delete an application. Deletes the application and everything that belongs to it. This cannot be undone. The deletion is asynchronous: the application row… | 🔴 |
| `paas_generate_a_signed_upload_url` | POST | `/public/v1/generate-signed-url` | Generate a signed upload URL. Returns a short lived URL for uploading a file (source archive, certificate, env file,.). Pass the returned path to the endpoint… |  |
| `paas_check_application_name_availability` | POST | `/public/v1/applications/{application}/exists` | Check application name availability. Checks whether an application with the given name already exists for the current user. Send an empty JSON body. |  |
| `paas_list_delete_reasons` | GET | `/public/v1/applications/delete-reasons` | List delete reasons. Returns the allowed reason keys for deleting an application. | 🟢 |
| `paas_list_application_images` | GET | `/public/v1/applications/{application_id}/images` | List application images. Lists the images (builds) of a source based application, newest first. | 🟢 |
| `paas_update_application_parameters` | PUT | `/public/v1/applications/{application_id}/parameters` | Update application parameters. Updates the application template parameters and starts a rebuild when a build-required parameter changed. |  |
| `paas_set_image_retention_limit` | POST | `/public/v1/applications/{application}/image-retention-limit` | Set image retention limit. Sets how many old images are kept for the application. | 🔴 |
| `paas_roll_back_an_application_image` | POST | `/public/v1/applications/{application}/images/{imageTag}/rollback` | Roll back an application image. Rolls the application back to a previous image tag. | 🔴 |
| `paas_delete_an_application_image` | DELETE | `/public/v1/applications/{application_id}/images/{imageTag}` | Delete an application image. Deletes a previous image of the application. The current image cannot be removed. | 🔴 |
| `paas_get_the_ai_response` | GET | `/public/v1/applications/{application_id}/ai-response` | Get the AI response. Returns the AI assistant result and the relevant build, pod or job log for the application. | 🟢 |
| `paas_generate_an_ai_response` | PUT | `/public/v1/applications/{application}/generate-ai-response` | Generate an AI response. Queues an AI assistant response for the application job when a log exists and one has not already been generated. |  |
| `paas_list_deployments_in_the_namespace` | GET | `/public/v1/deployment-configs` | List deployments in the namespace. Returns the deployments stored for the current namespace. | 🟢 |
| `paas_get_source_code_info` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/source-info` | Get source code info. Returns encrypted Git or binary source details for the deployment. | 🟢 |
| `paas_validate_a_file_path` | POST | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/validate-file-path` | Validate a file path. Checks that the deployment exists before a file path is used. |  |
| `paas_deploy_an_uploaded_file` | PUT | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/deploy` | Deploy an uploaded file. Queues a binary image update for the application using the uploaded file and context directory. |  |
| `paas_get_template_config_details` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/config-details` | Get template config details. Returns template parameters that can appear in the summary, with their current values. | 🟢 |
| `paas_change_the_image_tag` | PUT | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/change-tag` | Change the image tag. Updates the Helm value docker_container_image_tag and rolls the deployment out with that tag. |  |
| `paas_change_replica_count` | PUT | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/change-replicas/{count}` | Change replica count. Scales the deployment. Not available for non-scalable applications or applications with persistent volumes. | 💰 |
| `paas_generate_the_ci_cd_webhook` | PUT | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/generate-webhook` | Generate the CI/CD webhook. Creates the webhook for a Git based application, or updates its branch. |  |
| `paas_remove_the_ci_cd_webhook` | DELETE | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/remove-webhook` | Remove the CI/CD webhook. Deletes the Git webhook of the application. | 🔴 |
| `paas_get_the_ci_cd_webhook` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/get-webhook` | Get the CI/CD webhook. Returns the Git webhook (URL, secret and branch) for applications built from a Git repository. | 🟢 |
| `paas_delete_an_application_service` | DELETE | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}` | Delete an application service. Deletes the deployment and its related routes, services, builds, volumes, secrets and config maps. | 🔴 |
| `paas_switch_the_source_to_git` | PUT | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/update-with-git` | Switch the source to Git. Converts the deployment source to a Git repository and applies the given repository settings. |  |
| `paas_switch_the_source_to_a_binary_file` | PUT | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/update-with-binary` | Switch the source to a binary file. Converts the deployment source to a binary upload and applies the given file path. |  |
| `paas_deploy_from_a_file_path` | POST | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/deploy-from-file` | Deploy from a file path. Starts a binary build for the deployment from the given file path. |  |
| `paas_check_readiness` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/check-ready` | Check readiness. Returns whether all containers of all pods are ready. | 🟢 |
| `paas_sync_persistent_volumes` | POST | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/persistent-volume-claim/sync` | Sync persistent volumes. Creates, resizes or deletes persistent volume claims of the deployment. | 🔴 |
| `paas_list_application_features` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/features` | List application features. Lists optional features (management panels such as the file manager or phpMyAdmin) and whether each one is enabled. | 🟢 |
| `paas_run_a_feature_action` | POST | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/features/{feature}/{action}` | Run a feature action. Enables or disables a feature, for example POST./features/filemanager_panel_slug/enable. Send an empty JSON body. |  |
| `paas_list_pods` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/pods` | List pods. Lists pods of the deployment with container statuses. | 🟢 |
| `paas_get_pod_logs` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/pods/{pod}/logs` | Get pod logs. Returns the log output of the pod. | 🟢 |
| `paas_pod_metrics` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/pods/{pod}/monitoring` | Pod metrics. Returns Prometheus matrix data for one or more metric types of a pod (cpu, memory, disk, bandwidth). | 🟢 |
| `paas_pod_metric_series` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/pods/{pod}/monitoring/{type}` | Pod metric series. Returns a Prometheus range query for one metric type of the pod. | 🟢 |
| `paas_restart_a_pod` | PUT | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/pods/{pod}/restart` | Restart a pod. Deletes the pod so that it is recreated. Send an empty body. |  |
| `paas_get_a_pod` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/pods/{id}` | Get a pod. Returns one pod of the deployment. | 🟢 |
| `paas_list_events` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/events` | List events. Returns recent Kubernetes events of the application, its pods and volumes. | 🟢 |
| `paas_list_builds` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/builds` | List builds. Lists builds of the deployment and whether another deploy can start. | 🟢 |
| `paas_redeploy_a_build` | POST | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/builds/{build}/deploy` | Redeploy a build. Clones a finished build, or starts a new binary build from the file attached to a binary build. |  |
| `paas_update_the_build_history_limit` | PUT | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/build-configs/{buildConfig}` | Update the build history limit. Sets how many successful builds the build config keeps. |  |
| `paas_list_deployment_names_for_an_application` | GET | `/public/v1/application-services/{applicationServiceKind}/names-by-application/{applicationName}` | List deployment names for an application. Returns the deployment names that belong to the named application in the current namespace. | 🟢 |
| `paas_get_application_service_details` | GET | `/public/v1/application-services/{applicationServiceKind}` | Get application service details. Returns the details of one deployment. This is the source of truth for status: status.phase, status.ready and… | 🟢 |
| `paas_validate_an_application_source` | PUT | `/public/v1/validate` | Validate an application source. Validates a Git repository or uploaded archive before an application is created (no resources are chosen at this step)… |  |
| `paas_list_applications` | GET | `/public/v2/all-application-services` | List applications. Lists all application services of the user across namespaces and clusters. One row is returned per deployment: for example n8n returns… | 🟢 |
| `paas_power_on_an_application` | PUT | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/power-on` | Power on an application. Starts a powered-off application. Send an empty body. Follow the transition with status.phase. |  |
| `paas_power_off_an_application` | PUT | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/power-off` | Power off an application. Stops the application. The phase becomes Poweredoff asynchronously. Send an empty body. | 🔴 |
| `paas_restart_an_application` | PUT | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/restart` | Restart an application. Restarts the application. It becomes ready again after a short time. Send an empty body. |  |
| `paas_create_an_application` | POST | `/public/v2/templates/{template}/applications` | Create an application. Creates an application from a template. The request is accepted synchronously and the application becomes ready after a few minutes… | 💰 |
| `paas_rate_an_ai_response` | POST | `/public/v2/applications/{application}/ai-response/{jobId}` | Rate an AI response. Stores a rating for the AI assistant response of an application job. |  |
| `paas_update_application_source` | POST | `/public/v2/applications/{application_id}/images` | Update application source. Builds and deploys a new image from a new source (uploaded archive or Git repository). For an uploaded archive first call POST… |  |
| `paas_get_application_parameters` | GET | `/public/v2/applications/{application_id}/parameters` | Get application parameters. Returns the current template parameters of the application. | 🟢 |
| `paas_get_the_upgrade_template` | GET | `/public/v2/applications/{application_id}/upgrade-template` | Get the upgrade template. Returns the current template and the latest compatible template the application can upgrade to. | 🟢 |
| `paas_upgrade_the_application_template` | POST | `/public/v2/applications/{application_id}/upgrade-template` | Upgrade the application template. Upgrades the application to the latest template version, or re-applies parameters with upgrade_template: false. The… |  |
| `paas_list_application_services_for_a_template_upgrade` | GET | `/public/v2/applications/{application}/upgrade-template/application-services` | List application services for a template upgrade. Returns the application services that take part in upgrading the application template. | 🟢 |
| `paas_change_resources_v2_supports_disks` | PUT | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}` | Change resources (v2, supports disks). Same as the v1 endpoint, with support for adding persistent volumes (disks) through pvc entries. | 💰 |

</div>

### حساب کاربری · Account (8)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `paas_list_my_namespaces` | GET | `/public/v1/my-namespaces` | List my namespaces. Returns the user projects, with namespaces that still have applications first. | 🟢 |
| `paas_create_a_namespace` | POST | `/public/v1/namespaces` | Create a namespace. Creates the namespace on every cluster and stores the project. |  |
| `paas_delete_a_namespace` | DELETE | `/public/v1/namespaces/{namespace}` | Delete a namespace. Deletes the namespace from every cluster and removes the project and its domains. | 🔴 |
| `paas_list_api_keys` | GET | `/public/v1/developer-settings/api-keys` | List API keys. Returns the authenticated user API keys ordered by creation date. | 🟢 |
| `paas_create_an_api_key` | POST | `/public/v1/developer-settings/api-keys` | Create an API key. Validates the key fields, generates a unique key, and stores it for the authenticated user. |  |
| `paas_update_an_api_key` | PUT | `/public/v1/developer-settings/api-keys/{apiKey_id}` | Update an API key. Validates the key fields and updates the API key. |  |
| `paas_delete_an_api_key` | DELETE | `/public/v1/developer-settings/api-keys/{apiKey_id}` | Delete an API key. Deletes the API key. | 🔴 |
| `paas_get_user_settings` | GET | `/public/v1/user-setting` | Get user settings. Returns menu access, platform features, and reseller defaults for the user. | 🟢 |

</div>

### بکاپ‌ها · Backups (11)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `paas_list_backups` | GET | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/backups` | List backups. Lists backups of the application service. | 🟢 |
| `paas_create_a_backup` | POST | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/backups` | Create a backup. Starts an on-demand backup. Send an empty JSON body. The backup appears in the list when it completes. |  |
| `paas_restore_a_backup` | POST | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/backups/{backup}/restore` | Restore a backup. Restores the application from the backup. Current data is replaced. Asynchronous. | 🔴 |
| `paas_preview_a_restore` | GET | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/backups/{backup}/restore/confirm` | Preview a restore. Returns which persistent volumes will be deleted and restored. Call it before restore. | 🟢 |
| `paas_pause_or_resume_the_backup_schedule` | POST | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/backups/toggle-schedule` | Pause or resume the backup schedule. Pauses or resumes scheduled backups. |  |
| `paas_set_the_backup_schedule_count` | POST | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/backups/schedule-count` | Set the backup schedule count. Sets how many scheduled backups are kept for the application service. | 🔴 |
| `paas_delete_a_backup` | DELETE | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/backups/{backup}` | Delete a backup. Deletes a backup. | 🔴 |
| `paas_list_buckets_available_for_a_backup` | GET | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/backups/{backup}/available-buckets` | List buckets available for a backup. Lists cloud-storage buckets the backup can be uploaded to. | 🟢 |
| `paas_upload_a_backup_to_cloud_storage` | POST | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/backups/{backup}/upload-to-cloud-storage` | Upload a backup to cloud storage. Queues an upload of the backup into a cloud-storage bucket. |  |
| `paas_prepare_a_backup_download` | GET | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/backups/{backup}/download/confirm` | Prepare a backup download. Returns the download link, its expiry and the archive password for a backup. | 🟢 |
| `paas_download_a_backup` | POST | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/backups/{backup}/download` | Download a backup. Starts preparing the backup archive for download. |  |

</div>

### صورت‌حساب و اعتبار · Billing (6)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `paas_show_credit` | GET | `/public/v1/my-credit` | Show credit. Returns credit and daily cost, optionally scoped to an application name. | 🟢 |
| `paas_show_the_credit_chart` | GET | `/public/v1/my-credit/chart` | Show the credit chart. Returns credit chart data between the given start and end. | 🟢 |
| `paas_charge_the_wallet` | POST | `/public/v1/my-credit/charge` | Charge the wallet. Forwards the wallet event and payload to billing and returns the result. | 💰 |
| `paas_list_usage_by_namespace` | GET | `/public/v1/usage-resources` | List usage by namespace. Returns resource usage for the user namespaces in the given range. | 🟢 |
| `paas_list_usage_by_deployment` | GET | `/public/v1/usage-resources/namespaces/{namespace}` | List usage by deployment. Returns resource usage of applications in the namespace. | 🟢 |
| `paas_claim_a_gift` | POST | `/public/v1/gifts/claim` | Claim a gift. Claims a gift by code and returns the claimed user gift. |  |

</div>

### کاتالوگ (قالب‌ها و پلن‌ها) · Catalog (11)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `paas_list_active_templates` | GET | `/public/v1/active-templates` | List active templates. Returns the catalog of templates (databases, platforms, programming languages and customized apps) that can be used to create an… | 🟢 |
| `paas_get_a_template` | GET | `/public/v1/templates/{id}` | Get a template. Returns full template details including the parameters that must be sent when creating an application, deploymentConfigs minimum resources… | 🟢 |
| `paas_list_active_clusters` | GET | `/public/v1/active-clusters` | List active clusters. Returns clusters that are available, have an active reseller, and still have free resources. | 🟢 |
| `paas_list_allowed_resource_values` | GET | `/public/v1/resources` | List allowed resource values. Returns the allowed values for CPU (millicores), RAM (MiB) and storage (GiB). Values chosen for an application must come from… | 🟢 |
| `paas_list_plans` | GET | `/public/v1/plans` | List plans. Returns every plan. | 🟢 |
| `paas_list_plans_for_a_template` | GET | `/public/v1/templates/{templateSlug}/plans` | List plans for a template. Builds up to three plans from the template minimum CPU and memory. | 🟢 |
| `paas_list_template_categories` | GET | `/public/v1/template-categories` | List template categories. Returns template categories: databases, platforms, programming-languages and customized. | 🟢 |
| `paas_list_cost_plans_for_the_default_cluster` | GET | `/public/v1/cost-plans` | List cost plans for the default cluster. Loads cost plans for the first cluster from the billing API. | 🟢 |
| `paas_list_cost_plans_for_a_cluster` | GET | `/public/v1/clusters/{cluster_id}/cost-plans` | List cost plans for a cluster. Loads cost plans for the given cluster from the billing API. | 🟢 |
| `paas_list_zones_data_centers` | GET | `/public/v1/zones` | List zones (data centers). Returns data centers with their active clusters. Use activeClusters[].id as cluster_id when creating applications. | 🟢 |
| `paas_get_template_total_cost` | GET | `/public/v1/templates-total-cost` | Get template total cost. Calculates template costs, optionally for one cluster. | 🟢 |

</div>

### متغیرهای محیطی · Environment (10)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `paas_get_environment_variables` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/env` | Get environment variables. Returns environment variables of each container, including values that come from secrets and config maps. | 🟢 |
| `paas_update_environment_variables` | PUT | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/env` | Update environment variables. Replaces the environment variables. This one endpoint is also used to attach or detach config maps and secrets (through… |  |
| `paas_delete_a_config_map` | DELETE | `/public/v1/configmaps` | Delete a config map. Deletes a config map from the namespace. | 🔴 |
| `paas_delete_a_secret` | DELETE | `/public/v1/secrets` | Delete a secret. Deletes a secret from the namespace. | 🔴 |
| `paas_parse_an_env_file` | POST | `/public/v1/configs/parser` | Parse an env file. Parses an uploaded env file into key/value pairs marked as config or secret. |  |
| `paas_list_config_maps` | GET | `/public/v2/configmaps` | List config maps. Lists config maps in the namespace. | 🟢 |
| `paas_list_secrets` | GET | `/public/v2/secrets` | List secrets. Lists secrets in the namespace. Secret values are not returned. | 🟢 |
| `paas_list_configs_and_secrets` | GET | `/public/v2/configs` | List configs and secrets. Lists config maps and secrets of the namespace with their keys. | 🟢 |
| `paas_create_or_update_a_config_map` | PUT | `/public/v3/configmaps` | Create or update a config map. Creates the config map when it does not exist, otherwise replaces its data. |  |
| `paas_create_or_update_a_secret` | PUT | `/public/v3/secrets` | Create or update a secret. Creates the secret when it does not exist, otherwise replaces its data. |  |

</div>

### جاب‌ها · Jobs (3)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `paas_list_jobs` | GET | `/public/v1/jobs` | List jobs. Lists asynchronous jobs of the current user (create, power, backup, update,.). Poll it to follow long-running operations. | 🟢 |
| `paas_get_a_job` | GET | `/public/v1/jobs/{jobId}` | Get a job. Returns a single job with its child jobs and progress. | 🟢 |
| `paas_get_job_logs` | GET | `/public/v1/jobs/{taskModel}/logs` | Get job logs. Returns build or pod logs and the AI assistant response for a failed job. | 🟢 |

</div>

### شبکه و دامنه · Networking (10)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `paas_check_whether_a_domain_exists` | POST | `/public/v1/domains/exists` | Check whether a domain exists. Looks up the domain and reports whether it exists and whether it is allowed. |  |
| `paas_list_domains_of_a_service` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/routes/service/{service}` | List domains of a service. Lists domains attached to a service. The platform default domain is flagged with is_default_domain. | 🟢 |
| `paas_list_services` | GET | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/services` | List services. Lists Kubernetes services of the application. | 🟢 |
| `paas_create_a_service` | POST | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/services` | Create a service. Creates a service exposing ports of the application. |  |
| `paas_add_or_change_service_ports` | PUT | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/services/{service}/add-port` | Add or change service ports. Adds ports to an existing service. Send the full list of ports that the service must have. |  |
| `paas_add_a_load_balancer_service` | POST | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/services/{service}/add-load-balancer-type` | Add a load balancer service. Creates a LoadBalancer service copied from a ClusterIP service. |  |
| `paas_delete_a_service` | DELETE | `/public/v1/application-services/{applicationServiceKind}/{deploymentConfig}/services/{id}` | Delete a service. Deletes a service. | 🔴 |
| `paas_add_a_domain_route` | POST | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/routes` | Add a domain (route). Attaches a domain to a service of the application. For a custom certificate upload the key and certificate with generate-signed-url and… |  |
| `paas_update_a_domain_route` | PUT | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/routes/{id}` | Update a domain (route). Updates a domain attached to the application, including its target service, port and certificate. |  |
| `paas_delete_a_domain` | DELETE | `/public/v2/application-services/{applicationServiceKind}/{deploymentConfig}/routes/{id}` | Delete a domain. Detaches a domain from the application. | 🔴 |

</div>

### رجیستری‌ها · Registries (4)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `paas_list_registries` | GET | `/public/v1/registries` | List registries. Lists registry secrets in the current project. | 🟢 |
| `paas_create_a_registry` | POST | `/public/v1/registries` | Create a registry. Creates a registry secret from the validated name, host, username and password. |  |
| `paas_get_a_registry` | GET | `/public/v1/registries/{name}` | Get a registry. Returns the registry secret for the validated name. | 🟢 |
| `paas_delete_a_registry` | DELETE | `/public/v1/registries/{name}` | Delete a registry. Deletes the registry secret for the validated name. | 🔴 |

</div>

### کنترل نسخه (Git) · Source control (12)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `paas_start_the_github_redirect` | GET | `/public/v1/github/redirect` | Start the GitHub redirect. Returns an authorized payload when a token exists, otherwise the GitHub authorization redirect. | 🟢 |
| `paas_complete_the_github_callback` | POST | `/public/v1/github/callback` | Complete the GitHub callback. Stores the GitHub token when it is missing and returns the user with repositories. |  |
| `paas_list_github_repositories` | GET | `/public/v1/github/repositories` | List GitHub repositories. Returns repositories of the authenticated GitHub user. | 🟢 |
| `paas_disconnect_github` | DELETE | `/public/v1/github` | Disconnect GitHub. Revokes the authenticated user GitHub access. | 🔴 |
| `paas_list_github_branches` | GET | `/public/v1/github/branches` | List GitHub branches. Fetches repository branches and sorts them, rejecting an empty or invalid repo. | 🟢 |
| `paas_list_private_git_accounts` | GET | `/public/v1/private-git-accounts` | List private Git accounts. Returns the authenticated user private Git accounts. | 🟢 |
| `paas_create_a_private_git_account` | POST | `/public/v1/private-git-accounts` | Create a private Git account. Creates a private Git account from the validated credentials. |  |
| `paas_get_a_private_git_account` | GET | `/public/v1/private-git-accounts/{privateGitAccount}` | Get a private Git account. Returns the private Git account and its secret when one is stored. | 🟢 |
| `paas_update_a_private_git_account` | PUT | `/public/v1/private-git-accounts/{privateGitAccount}` | Update a private Git account. Updates the private Git account credentials. |  |
| `paas_delete_a_private_git_account` | DELETE | `/public/v1/private-git-accounts/{privateGitAccount}` | Delete a private Git account. Deletes the authenticated user private Git account. | 🔴 |
| `paas_list_private_git_branches` | GET | `/public/v1/private-git-accounts/{privateGitAccount}/branches` | List private Git branches. Returns branches of a repository on the private Git account. | 🟢 |
| `paas_list_private_git_repositories` | GET | `/public/v1/private-git-accounts/{privateGitAccount}/repositories` | List private Git repositories. Returns repositories of the private Git account. | 🟢 |

</div>

### سیستم · System (1)

<div dir="ltr">

| ابزار | متد | مسیر | توضیح | نشان |
|---|---|---|---|---|
| `paas_show_healthcheck` | GET | `/public/v1/healthcheck` | Show healthcheck. Returns the maintenance health message and global messages from settings. | 🟢 |

</div>

</div>
