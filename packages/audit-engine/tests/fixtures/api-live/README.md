# Live API response shapes

Responses observed from the real Parspack API during a read-only audit. Domains and identifiers are replaced with
example values, but the shapes (keys, `null`s, empty lists, envelopes) are verbatim. `tests/collectors/live-shapes.test.ts`
serves them over the mock API as regression tests. `../api/` holds the spec's own examples, one per audited operation.

| File | Observed |
| --- | --- |
| `cdn/cdn_get_ns_records.json` | `GET /external/api/v1/orders/{zone}/ns-records` on a free-plan zone that is delegated (public DNS shows the assigned nameservers): `ns3`/`ns4` are `null` and `current_ns` is empty. |
| `cdn/cdn_get_service.json` | `GET /external/api/v1/zones/{zone}` on the same zone: `ns_status: true`, `billing_cycle` and `remaining_days` are `null` on the free plan. |
