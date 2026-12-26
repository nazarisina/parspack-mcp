# Example conversations

[فارسی](../fa/examples.md) · [Docs home](../../README.md)

These are prompts you can paste into your assistant once `parspack-mcp` is connected. Tool names in parentheses show what the assistant typically calls; in compact mode the generated ones run through `parspack_call_operation`.

## Get your bearings

- "Give me an overview of my Parspack account." (`parspack_account_overview`)
- "Which Parspack products and API sections can you use right now?" (`parspack_list_products_and_tags`)
- "Which of my domains expire in the next 60 days?" (`parspack_account_overview`, `domain_list_domains`)

## Cloud Server

- "Find the VM with IP 185.x.x.x and tell me its size and region." (`parspack_find_vm`)
- "List every VM, including all pages, with status and public IP." (`parspack_list_all` + `server_list_all_vms`)
- "Reboot the VM `api-1` and tell me when it is back." (`parspack_find_vm`, `server_initiate_a_vm_action` with `type: "reboot"`, `parspack_wait_for_action`)
- "Take a snapshot of `db-1` called `before-upgrade` and wait for it to finish."
- "Create a small Ubuntu VM in the cheapest region." Billable: needs `PARSPACK_ALLOW_BILLING=true`. Try the `create_vm` prompt.

## CDN and DNS

- "Point `app.example.com` to 203.0.113.10 with an A record, proxied." (`parspack_upsert_dns_record`)
- "Add these two TXT records to example.com without touching the others: …" (`parspack_upsert_dns_record` with `mode: "append"`)
- "Show me every DNS record for example.com as a table." (`parspack_find_zone`, `cdn_index_dns_record`)
- "Audit the CDN security of example.com." (`audit_cdn_security` prompt; read-only)
- "Purge the CDN cache of example.com." (`cdn_destroy_cache`; destructive, needs `PARSPACK_ALLOW_DESTRUCTIVE=true`)
- "Which rate limits and firewall rules are set on example.com?"

## SSL

- "List my SSL orders and which certificates expire soon."
- "What SSL products do you sell and at what price?" (read-only)

## Domains

- "Is `my-new-brand.ir` available, and how much is it?"
- "Show the nameservers of example.com."
- "Renew example.com for one year." Billable.

## Hosting

- "Check the backups of all my hosting services." (`check_hosting_backups` prompt)
- "List the databases on my hosting account for example.com."
- "How much disk space is my hosting plan using?"

## PaaS

- "List my PaaS applications and their status."
- "Show the last deploy logs of the app `shop`."
- "Restart the app `shop`." (asks for confirmation; a side effect, not destructive)

## Safe exploration

Use dry run to see exactly what would be sent:

```bash
PARSPACK_DRY_RUN=writes  # real reads, simulated writes
```

Then ask, for example, "Create a firewall that allows only 22 and 443 on `api-1`". The assistant gets back the request it would have sent (method, URL, body) with your token redacted, and nothing changes.
