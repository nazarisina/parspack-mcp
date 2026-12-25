# Cloud Server

[فارسی](../../fa/products/cloud-server.md) · [All Cloud Server tools](../../tools-reference.md#cloud-server) · [Docs home](../../../README.md)

Parspack Cloud Server provides virtual machines (VMs) with reserved IPs, firewalls, VPCs, snapshots and backups. parspack-mcp is an unofficial project; it exposes the API as tools with the prefix `server_` against the base URL `https://my.parspack.com/cserver`.

There are 44 tools: 24 read-only, 9 destructive and 2 billable. With the default settings 33 of them are enabled (44 minus 9 destructive minus 2 billable). Two action tools stay enabled but have some argument values gated (see [Safety notes](#safety-notes)).

## What you can do

### VMs (7)

List, inspect, create and destroy virtual machines. `server_list_all_vms` lists VMs (paginated, with an exact-name filter) and `server_retrieve_an_existing_vm` returns one VM with its size, region, image and networks. `server_create_a_new_vm` (billable) needs a `region`, a `size` and an `image`, and can also take SSH keys, a VPC, IPv6 and cloud-init `user_data`. `server_destroy_an_existing_vm` (destructive) deletes a VM. Per-VM read-only views: `server_list_backups_for_a_vm`, `server_list_snapshots_for_a_vm` and `server_retrieve_daily_traffic_usage_for_a_vm`.

### VM Actions (4)

`server_initiate_a_vm_action` is the single entry point for power and maintenance operations: reboot, power on/off, rename, resize, snapshot, rebuild, restore, password reset, IPv6 and backup settings. Which `type` values you may send depends on the safety flags (see below). `server_list_vm_actions` and `server_retrieve_a_vm_action` show the actions of one VM. `server_reset_vm_password_using_otp` (destructive) resets the root password with an OTP.

### Actions (2)

`server_list_actions` lists every action on the account and `server_retrieve_an_action` returns one by id. Use them to check what happened recently, or to follow an action when you do not know which VM it belongs to.

### Images, Sizes and Regions (1 each)

The catalog you need before creating or resizing a VM: `server_list_all_images` (operating system and private images), `server_list_all_vm_sizes` (the available VM sizes) and `server_list_all_data_center_regions`.

### Snapshots (3)

`server_list_all_snapshots` and `server_get_snapshot` show the snapshots on the account. `server_delete_snapshot` (destructive) removes one. Snapshots are created with `server_initiate_a_vm_action` and `type: snapshot` (billable).

### Reserved IPs (4) and Reserved IP Actions (2)

Reserved IPs are static public addresses you can move between VMs. `server_list_reserved_ips` and `server_retrieve_reserved_ip` are read-only. `server_create_new_reserved_ip` (billable) creates one, either assigned to a VM or reserved in a region, and `server_delete_reserved_ip` (destructive) releases it. `server_initiate_a_reserved_ip_action` assigns or unassigns an IP; `server_retrieve_a_reserved_ip_action` follows the result.

### Firewalls (9)

Cloud firewalls group inbound/outbound rules and apply them to VMs. `server_list_of_all_firewalls_for_a_user` and `server_retrieve_an_existing_firewall` are read-only. `server_create_a_new_firewall`, `server_update_a_firewall`, `server_add_vms_to_a_firewall` and `server_add_rules_to_firewall` are enabled by default. Removing things is destructive: `server_delete_a_firewall`, `server_remove_vms_from_a_firewall` and `server_remove_rules_from_firewall`.

### SSH Keys (5)

Manage the public keys that can be embedded in new VMs: `server_list_all_ssh_keys`, `server_retrieve_ssh_key`, `server_create_ssh_key` and `server_update_ssh_key` (keys are addressed by id or fingerprint). `server_delete_ssh_key` is destructive.

### VPCs (5)

Private networks for your VMs. `server_list_all_vpcs`, `server_retrieve_an_existing_vpc` and `server_list_the_member_resources_of_a_vpc` are read-only, `server_create_a_new_vpc` is enabled by default and `server_delete_a_vpc` is destructive.

## Helpful curated tools

- `parspack_find_vm`: find a VM by name (exact or partial, case-insensitive), id, or IP address, including a reserved IP assigned to it. Use it whenever the user names a VM instead of giving its id.
- `parspack_wait_for_action`: poll an action until it completes, errors or times out. Pass `vm_id` for VM actions, `reserved_ip` for reserved-IP actions, or neither for the account-wide actions endpoint.
- `parspack_list_all`: fetch every page of a list, for example `server_list_all_vms` or `server_list_reserved_ips`, and merge the items.
- `parspack_account_overview`: a one-call summary that includes the VM count, status and IPs next to the other products.

## Safety notes

`server_initiate_a_vm_action` is argument-gated (🎚️) on its `type` value:

| `type` | Needs |
|---|---|
| `reboot`, `power_on`, `rename`, `enable_ipv6` | nothing, always allowed |
| `power_off`, `restore`, `rebuild`, `password_reset`, `disable_backups` | `PARSPACK_ALLOW_DESTRUCTIVE=true` |
| `enable_backups`, `resize`, `snapshot`, `change_backup_policy` | `PARSPACK_ALLOW_BILLING=true` |

Gated values are removed from the advertised enum, so the assistant will not even see them unless the matching flag is on, and they are rejected at call time as well.

`server_initiate_a_reserved_ip_action` is gated the same way: `assign` is always allowed, `unassign` needs `PARSPACK_ALLOW_DESTRUCTIVE=true` because it takes the public IP away from the VM that serves it.

Other points:

- Creating a VM (`server_create_a_new_vm`) and creating a reserved IP (`server_create_new_reserved_ip`) are billable.
- Every `DELETE` is destructive, including removing rules or VMs from a firewall. Rule edits that are not deletions (`server_update_a_firewall`, `server_add_rules_to_firewall`) are enabled by default and can still lock you out of a VM; review them before confirming.
- For exploration, `PARSPACK_READ_ONLY=true` leaves only the 24 read-only tools. To manage power but not spend money, set `PARSPACK_ALLOW_DESTRUCTIVE=true` and leave `PARSPACK_ALLOW_BILLING` off.

## Example prompts

- "Which of my VMs are powered off, and what are their public IPs?"
  → uses `server_list_all_vms` (or `parspack_account_overview`)
- "Reboot the VM called web-01 and tell me when it is back."
  → uses `parspack_find_vm`, `server_initiate_a_vm_action` (`type: reboot`), `parspack_wait_for_action`
- "Which server has the IP 203.0.113.25?"
  → uses `parspack_find_vm`
- "Create a VM named staging-api in the smallest size with Ubuntu, using my SSH key laptop-key."
  → uses `server_list_all_vm_sizes`, `server_list_all_images`, `server_list_all_data_center_regions`, `server_list_all_ssh_keys`, `server_create_a_new_vm` (billable), `parspack_wait_for_action`
- "Move the reserved IP 192.0.2.10 to the VM db-02."
  → uses `parspack_find_vm`, `server_initiate_a_reserved_ip_action` (`type: assign`, `vm_id`), `parspack_wait_for_action`

## Tips

- Most tools take a VM `id`. Get it from `server_list_all_vms` or `parspack_find_vm`; the user usually knows only the name or IP.
- Actions and VM creation are asynchronous: the response contains an action id (or a VM that is still being created). A 202 response only means the request was accepted. Follow up with `parspack_wait_for_action`.
- Lists are paginated with `page` and `per_page` (default 20). Use `parspack_list_all` to get everything.
- `resize` needs `size` (and `disk`), `rebuild` needs `image`, `rename` and `snapshot` need `name`. Look up valid sizes and images first.
- Reserved IP tools take the IP address itself as `reservedIp`; assigning also needs the target `vm_id`.
