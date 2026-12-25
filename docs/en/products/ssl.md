# SSL

[فارسی](../../fa/products/ssl.md) · [All SSL tools](../../tools-reference.md#ssl) · [Docs home](../../../README.md)

Parspack SSL sells commercial TLS certificates (domain-validated, multi-domain, wildcard and OV/EV, depending on the product) and handles ordering, domain validation and issuance. parspack-mcp is an unofficial project; it exposes the SSL API as tools with the prefix `ssl_` against the base URL `https://my.parspack.com/sslv2`.

There are 11 tools: 6 read-only, 1 destructive and 1 billable. With the default settings 9 of them are enabled (11 minus 1 destructive minus 1 billable).

## What you can do

### General Information (3)

`ssl_get_available_ssl_products` lists the certificate products you can order, with the `product_slug` that ordering needs. `ssl_get_countries_list` and `ssl_get_states_provinces_list` return valid country codes and states/provinces for the contact details.

### SSL Orders (2)

`ssl_list_all_ssl_orders` lists your certificate orders with their domain, status and payment status (paginated). `ssl_create_a_new_ssl_order` (billable) creates an order for a product, domain and billing cycle (`annually`, `biennially` or `triennially`) and returns the `order_id` and an invoice.

### SSL Order Processing (4)

After the invoice is paid, `ssl_process_ssl_order_complete_workflow` submits the CSR and contact details in one call and returns the domain-validation challenges. `ssl_show_challenge_verification_methods` shows the challenges again, `ssl_reload_challenge_verification_method` switches to another method (DNS TXT, DNS CNAME, file upload or email to an admin address), and `ssl_verify_domain_ownership_challenge` asks the CA to check the challenge you completed.

### SSL Certificate Management (2)

`ssl_get_ssl_certificate` downloads an issued certificate (PEM) with its CA bundle. `ssl_reissue_certificate_with_new_csr` (destructive) reissues an issued certificate with a new CSR, for example after a private key was lost or leaked.

## The order workflow

1. `ssl_get_available_ssl_products`: pick a product and note its `product_slug`.
2. `ssl_create_a_new_ssl_order` (billable): returns `order_id` and an invoice.
3. Pay the invoice in the Parspack panel.
4. `ssl_process_ssl_order_complete_workflow`: send the CSR and contact details. The response contains the validation challenges.
5. Complete one challenge: add the DNS TXT or CNAME record, upload the file to the web server, or answer the email. Use `ssl_reload_challenge_verification_method` to change method.
6. `ssl_verify_domain_ownership_challenge` with the method you used.
7. `ssl_get_ssl_certificate`: download the certificate and CA bundle once it is issued.

If the domain is on Parspack CDN, step 5 can be done with `parspack_upsert_dns_record`.

## Helpful curated tools

- `parspack_upsert_dns_record`: place the DNS TXT or CNAME validation record in a Parspack CDN zone in one call (use `mode: append` for TXT so existing records stay).
- `parspack_find_zone`: confirm that the domain is on Parspack CDN and get its zone.
- `parspack_list_all`: fetch every page of `ssl_list_all_ssl_orders`.
- `parspack_account_overview`: shows your SSL orders next to the other products.

## Safety notes

- `ssl_create_a_new_ssl_order` is the only billable tool and needs `PARSPACK_ALLOW_BILLING=true`. It creates an invoice; nothing is issued until the invoice is paid.
- `ssl_reissue_certificate_with_new_csr` is destructive (needs `PARSPACK_ALLOW_DESTRUCTIVE=true`) because it replaces the certificate that is currently issued; servers still using the old certificate and key need to be updated.
- `ssl_process_ssl_order_complete_workflow` and `ssl_reload_challenge_verification_method` are enabled by default. They change the order, not a live certificate.
- The CSR contains only the public key. Generate the private key on your own machine and never paste it into a chat.

## Example prompts

- "Which SSL certificates do I have, and which are still waiting for validation?"
  → uses `ssl_list_all_ssl_orders`
- "What SSL products can I buy for a wildcard on example.com?"
  → uses `ssl_get_available_ssl_products`
- "Order a one-year DV certificate for example.com."
  → uses `ssl_get_available_ssl_products`, `ssl_create_a_new_ssl_order` (billable)
- "Here is the CSR for order 07e0-32ff-f210-b126. Process it with my contact details, then add the DNS validation record to example.com on the CDN."
  → uses `ssl_get_countries_list`, `ssl_process_ssl_order_complete_workflow`, `parspack_upsert_dns_record`
- "The TXT record is in place. Verify the order and give me the certificate and CA bundle."
  → uses `ssl_verify_domain_ownership_challenge`, `ssl_get_ssl_certificate`

## Tips

- `order_id` is an encrypted id such as `07e0-32ff-f210-b126`, returned by `ssl_create_a_new_ssl_order` and listed by `ssl_list_all_ssl_orders`.
- `country` is an ISO 3166-1 alpha-2 code (`US`, `IR`); check it with `ssl_get_countries_list`. The phone number is digits only, including the country code.
- DNS validation can take a while to propagate. If verification fails, wait and retry, or check the record with `cdn_index_dns_record`.
- OV/EV products need extra organization fields in the process step (`business_category`, `registration_number`, `joisocn`).
