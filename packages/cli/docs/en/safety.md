# Safety

[فارسی](../fa/safety.md) · [Docs home](../../README.md)

Every command, curated or `call`, goes through the same checks, in this order:

1. **Deny list** (`PARSPACK_DENY_OPERATIONS`): blocked, always.
2. **Products** (`--products` / `PARSPACK_PRODUCTS`): operations of other products are blocked.
3. **Read-only mode** (`PARSPACK_READ_ONLY=true`): only side-effect-free GETs run.
4. **Dry run** (`--dry-run`): the request is printed and not sent (only read-only name lookups are); no confirmation is needed because nothing changes.
5. **Confirmation** for destructive and billable operations (below).

A blocked call exits with code **3** and sends nothing, also in dry-run mode.

## Destructive operations

Deletes, power-off, rebuilds, restores, cache purges, password resets and similar operations (71 of the 490 API operations, plus action types such as `rebuild` or `power_off` of the VM action endpoint) cannot be undone.

- **On a terminal**, the CLI shows what will happen and asks you to **type the name of the resource**: the VM name, the zone domain, the database name, the host domain. Anything else cancels. When you pass an id, the CLI looks the name up first, so you still type a name you recognise.
- **Without a terminal** (pipes, CI, `CI=true`), the command fails with exit code 3 unless you pass **both** `--yes` and `--allow-destructive` (or set `PARSPACK_ALLOW_DESTRUCTIVE=true`). `--yes` alone is not enough, on purpose.

```bash
parspack server vm delete web-1                                    # asks: Type web-1 to confirm
parspack server vm delete web-1 --yes --allow-destructive          # scripts
```

## Billable operations

Creating VMs, resizing, snapshots, ordering zones, certificates, domains or hosting, renewals (31 operations plus billable action types):

- the CLI first shows a **price quote** when the API has a pricing endpoint for it (VM sizes for `server vm create` / `resize`, CDN packages for `cdn zone create`, SSL products, TLD prices for domain orders, hosting order and modification costs, file-scan prices). When there is no quote, it says so;
- then asks `Continue? [y/N]` on a terminal;
- without a terminal it needs **both** `--yes` and `--allow-billing` (or `PARSPACK_ALLOW_BILLING=true`).

## Read-only operations

Lists, shows, searches and quotes never prompt and never need `--yes`. The deny list still applies to them.

## Deny list

`PARSPACK_DENY_OPERATIONS` is a comma-separated list of operation ids or globs (`*` any characters, `?` one character, case-insensitive, matched against the whole id). It is checked before everything else, so it also wins over `--yes --allow-destructive` and applies to `call`, to dry runs and to the lookups that curated commands make.

```bash
# Never delete VMs, zones or hosts, never order on the CDN, never touch domains' name servers
export PARSPACK_DENY_OPERATIONS="server_destroy_*,cdn_destroy_service,hosting_delete_host,cdn_order,domain_update_name_servers"
```

Find operation ids with `parspack search` and `parspack describe`. Invalid characters in a pattern are a usage error (exit 2). The same variable is honoured by [parspack-mcp](https://github.com/nazarisina/parspack-mcp/blob/main/packages/mcp/docs/en/safety.md#deny-list).

## Dry run

`--dry-run` (or `PARSPACK_DRY_RUN=true`) prints the method, URL, headers and JSON body of every request that would be sent, with the token replaced by `[REDACTED]`, and exits 0.

Some commands need a lookup first: a VM, firewall or SSH key name, a zone domain, a host domain, a PaaS app name. Others need the current state: `cdn dns upsert` reads the zone's records, and `paas env set|unset` reads the current variables. These lookups are side-effect-free GETs, so a dry run sends them for real. It then prints the write request with the resolved id and values, for example `DELETE …/vms/<id>` for `server vm delete web-1 --dry-run`. The resolved id goes to stderr (`Resolved "web-1" to id …`). The deny list and `--products` still apply to the lookups.

If a lookup fails, the dry run stops with `Dry run: could not resolve "<name>" …` and the usual exit code (2 for an ambiguous name, 1 for an unknown name or an API error, 4 for a missing or rejected token). Nothing is previewed in that case. Pass ids instead of names to preview without touching the API.

Values of secret-looking fields in the previewed body (`password`, `token`, `secret`, `api_key`, `private_key`) are shown as `[REDACTED]`.

## Tokens

Secrets in API responses are redacted too, in every output format (`table`, `json`, `yaml`, `raw`) and in error messages: a field named like a private key, password, secret, token, API key or credential prints as `"[REDACTED]"` (the key stays), and so does any string holding a PEM private key, also base64-encoded. That covers the private key of a CDN edge certificate (`cdn ssl show` prints a summary in table mode: type, status, expiry, active, domains), the hosting account password (`hosting show`) and CMS passwords. Public certificates stay visible. `--show-secrets` (or `PARSPACK_SHOW_SECRETS=true`) prints them, with a warning on stderr.

The token is never printed: output, error messages, dry runs and `--debug` logs are scrubbed. `whoami` and `profiles list` show it masked (`abcd…wxyz`). Prefer `parspack login` or `PARSPACK_API_TOKEN` over `--token`, which leaks into shell history.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | success (also: dry runs, help, version) |
| 1 | API or network error |
| 2 | usage error: bad arguments, unknown or ambiguous name |
| 3 | blocked: deny list, product or read-only mode, missing confirmation, cancelled prompt |
| 4 | authentication: no token, 401, 403 |
