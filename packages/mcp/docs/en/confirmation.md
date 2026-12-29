# Confirmation (prepare → confirm)

[فارسی](../fa/confirmation.md) · [Docs home](../../README.md)

New in 0.2.0, **on by default**. A risky call does not run on the first try. It returns a preview and a single-use `confirmation_token`, and sends nothing to Parspack. Only the tool `parspack_confirm` executes it, after the user has approved it.

The protocol never enables anything: the [safety gates](safety.md) (`PARSPACK_READ_ONLY`, `PARSPACK_ALLOW_BILLING`, `PARSPACK_ALLOW_DESTRUCTIVE`, `PARSPACK_DENY_OPERATIONS`, `PARSPACK_PRODUCTS`) are checked before a preview is issued and again at confirmation. A blocked call is refused, never previewed.

## Which calls need confirmation

`PARSPACK_CONFIRM_MODE` decides:

| Mode | Needs confirmation |
|---|---|
| `risky` (default) | billable calls, destructive calls, and two ordinary updates that can take a site down: `domain_update_name_servers` and `paas_update_environment_variables` (it replaces the whole set). For multi-purpose endpoints the argument counts: `server_initiate_a_vm_action` with `type=reboot` runs directly, with `type=power_off` it prepares. |
| `writes` | every call that is not a side-effect-free GET. |
| `off` | nothing: the 0.1.x behaviour. Not allowed in [multi-tenant mode](multi-tenant.md). |

A call simulated by `PARSPACK_DRY_RUN` is not prepared: the dry-run output is already a preview and nothing is sent.

`parspack_upsert_dns_record` goes through the protocol when its plan deletes records (mode `replace` with fewer records than exist), and in `writes` mode whenever it writes.

## The preview

```json
{
  "confirmation_required": true,
  "confirmation_token": "cfm_7K2M9Q4T8W1X5ZB3D6HN",
  "expires_in_seconds": 300,
  "valid_after_seconds": 3,
  "operation": "server_create_a_new_vm",
  "risk": ["billable"],
  "request": { "method": "POST", "url": "https://my.parspack.com/cserver/api/public/v1/vms", "headers": { "Authorization": "Bearer [REDACTED]" }, "body": { "name": "web-1", "size": "LinuxVPS2" } },
  "quote": { "status": "ok", "currency": "T", "lines": [{ "label": "VM size LinuxVPS2", "amount": 110000, "period": "month" }], "total": 110000, "source_operation": "server_list_all_vm_sizes" },
  "impact": { "summary": "Create a New VM. Spends money: billing starts or an invoice is issued.", "target": null, "notes": ["The VM reboots once 2 to 3 minutes after creation and joins its VPC only then."] },
  "next_step": "STOP. Do not call parspack_confirm yet. …"
}
```

- `request`: exactly what will be sent; credentials and secret-looking body fields (passwords, keys) are `[REDACTED]`.
- `quote` (billable calls): the price, from a side-effect-free pricing operation. `status` is `ok`, `unavailable` (no automatic quote; `suggested_operations` lists reads that show the price) or `error` (the price lookup failed; the message is included). Automatic quotes exist for new VMs and resizes, hosting orders, file scans, daily backups, host changes, and domain registration, renewal and transfer.
- `impact.target`: for PUT, PATCH and DELETE calls on a resource that has a GET with the same path (`DELETE /vms/{id}` → `GET /vms/{id}`), a short summary of what is about to change: name, status, IPs, domain.
- `impact.notes`: live-API quirks that matter at that moment (for example that a new VM reboots once, or that `paas_update_environment_variables` replaces the whole set).

The only requests sent while preparing are these side-effect-free reads (quote and target).

## Confirm and cancel

```
parspack_confirm { confirmation_token, user_approval_quote }
parspack_cancel  { confirmation_token }
```

`parspack_confirm` checks, in order:

1. The token exists, has not expired, and belongs to the **same Parspack credential** as this call. Otherwise: `Unknown or expired confirmation token. Prepare the action again.` (one answer for all three cases; a wrong-credential attempt does not use up the token). More than 5 unknown tokens per minute from one session are refused.
2. The minimum age (`PARSPACK_CONFIRM_MIN_AGE_MS`, 3 s by default) has passed. Otherwise `Too early: …`, and the token stays valid.
3. The safety gates still allow the call (the session may have become read-only, the deny list may have changed).
4. The stored arguments still build exactly the previewed request.
5. The token is deleted, **then** the request is sent: a token works once, even if the request times out. A timeout on a billable call says that the request may have been applied; read back before preparing again.

`user_approval_quote` must hold the user's approving words, verbatim (1 to 500 characters). The server cannot check them; it logs only their length. Its purpose is that a model that never asked has nothing to put there.

`parspack_cancel` discards a token and always answers `{"cancelled": true}`.

Read-only sessions (`PARSPACK_READ_ONLY=true`, or `X-Parspack-Read-Only: true` in multi-tenant mode) never prepare anything, so they do not list the two tools, and calling them is refused.

For `parspack_upsert_dns_record`, confirming re-reads the zone and runs the plan only if it is unchanged; otherwise `The zone's records changed since the preview. Prepare again.`

## What it guarantees, and what it cannot

The server guarantees that nothing risky runs on the first call, that what runs is exactly what was previewed, that a token is bound to the credential, expires and works once, and that `parspack_confirm` is the only tool that executes risky calls.

It cannot see the user, so it cannot prove that the model asked. Two client features close that gap:

- **Per-tool approval.** `parspack_confirm` has `destructiveHint: true` and `_meta: {"anthropic/requiresUserInteraction": true}`; Claude Code asks a human before it runs. In other clients, allow every other Parspack tool automatically and require approval for `parspack_confirm`.
- Minimum age and `user_approval_quote` are speed bumps for clients without approvals.

## Configuration

| Variable | Default | |
|---|---|---|
| `PARSPACK_CONFIRM_MODE` | `risky` | `risky`, `writes` or `off` |
| `PARSPACK_CONFIRM_TTL_SECONDS` | `300` | token lifetime, 30 to 900 |
| `PARSPACK_CONFIRM_MIN_AGE_MS` | `3000` | earliest confirmation, 0 to 30000 |
| `PARSPACK_CONFIRM_MAX_PENDING` | `20` | live tokens per tenant |
| `PARSPACK_CONFIRM_SECRET` | random | fingerprint key (hex, 32+ bytes), only for several replicas |

Preparing the same request again replaces the earlier token, so a stale token cannot stay executable.

## Migrating from 0.1.x

0.2.0 changes a default. With `PARSPACK_ALLOW_BILLING=true` or `PARSPACK_ALLOW_DESTRUCTIVE=true`, risky calls that 0.1.x executed directly now return a preview first, and the model must call `parspack_confirm`. Nothing else changes for read-only and ordinary write calls.

To keep the old behaviour, set:

```bash
PARSPACK_CONFIRM_MODE=off
```

Scripts or agents that called risky tools in one step either set that variable or learn the second step: read `confirmation_token` from the result, ask the user, then call `parspack_confirm`.

See also: [Safety](safety.md) · [Multi-tenant mode](multi-tenant.md) · [Configuration](configuration.md)
