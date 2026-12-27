# Implementation decisions (v0.1.0)

`AUDITOR_DESIGN.md` is the authoritative spec. This file records the places where it was ambiguous, silent, or in tension with the API or the existing packages, and what v0.1.0 does. Each entry: the question, the decision, and why.

## Scope

- **v0.1 scope.** v0.1 ships only `packages/audit-engine` (private, bundled) and `packages/auditor` (`parspack-auditor`, bin `parspack-audit`). Out of scope for v0.1: the `parspack audit` CLI subcommand, the MCP tool, Docker, baselines (`--baseline`, `--new-only`), `--deep`, and the Hosting and PaaS collectors. Core, cli and mcp are unchanged.
- **Future flags.** `--deep`, `--baseline` and `--new-only` are known to the parser. Each one is a usage error (exit 2) that names the release that adds it, instead of an "unknown option" with a misleading suggestion.
- **Unsupported products.** `--products hosting|paas`, or the same values in the config file, are a usage error that says the product is planned. `PARSPACK_PRODUCTS` is shared with the MCP server, where those values are valid, so the auditor silently drops them there instead of failing.
- **Help text.** The spec's help listing included Hosting/PaaS and the future flags. The shipped `--help` lists only what v0.1 accepts.

## Read-only guarantee

- **Allowlist.** There are 28 GET operations (`AUDIT_OPERATIONS`) and 22 operations that must never be called (`NEVER_CALL`, for example `*_show_password`, the EPP code and certificate downloads). `assertAllowlist` checks both against the catalog at start-up. A test also fails if any collector can reach a non-GET operation.
- **Guarded fetch, layered under core's own gating.** Core runs with `PARSPACK_READ_ONLY=true` and with `NEVER_CALL` added to the deny list. Beneath that, the auditor's fetch:
  - allows only GET without a body;
  - pins the URL to the operation's base followed by `/`, so `https://api.example` does not match `https://api.example.evil`;
  - uses `redirect: "manual"`;
  - enforces the request budget and the deadline.
  
  Any violation aborts the run with exit 3.
- **Per-request timeout signal.** The timeout signal is created when the request is dispatched, not when it is queued. Requests that waited in the rate limiter therefore get the full timeout.
- **Requests sent vs. reserved.** The guard counts requests in two ways. Requests admitted against `--max-requests` are *reserved* when queued. Requests are *counted* only when actually sent. `run.requests` and the budget notice report requests sent. If the deadline passes, queued requests are dropped without being sent.
- **Static scan vocabulary.** The source scan rejects any string literal that names a catalog operation outside the allowlist. One literal, `"server_error"`, is an error-reason name and not an operation (verified against the catalog), so it is allowed explicitly (`NOT_OPERATIONS` in the safety test).
- **Sanitizer.** Secret-bearing keys are deleted at any depth before data enters the inventory: `private_key`, `credentials`, `certificate`, `ca_bundle`, `cab`, `password`, `admin_password`, `db_password`, `epp_code`, `secret`, `token`. A key named `key` is deleted only for the one operation where it holds a private key (`hosting_list_of_domains_ssl_status`, kept for v0.2).

## Collection

- **Probe first.** Each product's first list call is its probe. A 401 marks the product `auth_failed`, a 403 `no_access`, and anything else `error`. When every selected product is `auth_failed`, the run exits 4.
- **A failed list after a successful probe** (for example, firewalls return 500 after VMs succeed) marks the product `partial` and records a gap. Rules that need that list skip instead of passing. For example, SRV-001 skips when the firewall list could not be read: with no firewall data, "no firewall attached" would be a false positive.
- **Duplicate ids.** When two resources of a kind share an id, the second gets the key `<id>~2` (`~3`, …), so fingerprints stay stable and nothing is dropped.
- **Firewall rules with an empty protocol** are treated as "all protocols", which is what the panel shows. `null` VM ids in firewall attachments are ignored.
- **Unknown backup state.** When `backupsEnabled` is missing from the VM payload, the backup rules skip ("the API did not report the backup state") instead of failing.
- **Collector plan.** `--plan` prints, per product, the exact GET operations, how often each is called ("1 per zone", …), and their paths. It makes no requests.
- **WHOIS.** `domain_get_whois_protection` is the only WHOIS call. `domain_get_domain_whois_information` returns contact data that the auditor never needs, so it is in `NEVER_CALL`.

## Rules

- **36 rules in v0.1:** SRV 12, CDN 17, SSL 3, DOM 4. Rule ids are matched case-insensitively (`--rules cdn-010`, `--explain ssl-004`).
- **CDN-005 remediation.** `cdn_update_ddos_action` requires `trust_time` and `ban_time`, so the suggested call keeps the zone's current values (default 3600/900) and changes only `action` to `js`.
- **CDN-020 (edge certificate).** Inactive certificates are ignored. Expiry within `certExpiryDays.critical` (including already expired) is critical, and within `.high` is high. A certificate whose status is anything other than `ok` is high even with a distant expiry date.
- **SSL-004 (order domain typo).** The rule flags an order whose name is not under any owned base domain (CDN zones and registered domains) but is within the edit distance `min(fuzzyMaxDistance, floor(len/5))` of one. The length cap keeps short names (`ab.ir` vs `ac.ir`) from matching.
- **DOM-004 (nameservers vs. CDN zone).** The expected set is the zone's assigned nameservers, or failing that the domain's `cdnNameservers`. No overlap with the expected set is high. A mixed set (some of the zone's nameservers, some not) is medium, because only some resolvers reach the zone.
- **SSL order statuses.** The spec lists the status names but not every value the API returns. `sslIssuedStatuses` and `sslInactiveStatuses` classify them. Any other status is treated as pending, with an `unknown_status` notice. This classification happens at collection time, so changing these thresholds has no effect when the report is built from `--inventory-in`.
- **Unused thresholds.** Some thresholds in the config schema have no v0.1 rule, for example `hstsMinMaxAge`, `zoneExpiryDays`, `whoisExemptTlds`, and the hosting and PaaS ones. They are still accepted, so v0.2 configs validate.

- **Not evaluated: insufficient data.** A rule can return "unknown" when the data was read but does not settle the check. The check is then reported as not evaluated with reason `insufficient_data` and a short `detail`:
  - in `notEvaluated` in JSON, an additive schema change (one enum value and an optional `detail`);
  - on a "Not evaluated:" line in the terminal, Markdown and HTML;
  - as a JUnit skip.
  
  It is never a finding. It does not mark the score partial, because nothing failed to load.
- **Suggested commands.** The command on `fix:` lines (and `remediation.api.cli` in JSON) is the curated parspack-cli command where one exists. Those commands name the zone by its domain, since parspack-cli resolves it:
  - `parspack cdn ddos set <zone> js`
  - `parspack cdn ssl set-min-tls <zone> 1.2`
  - `parspack cdn ssl hsts <zone> on --max-age N`
  - `parspack cdn dns upsert <zone> <host> <type> <values…> --ttl N --proxy direct`
  
  All other cases fall back to `parspack call <operation> --param …`: DNSSEC, the HTTPS redirect, the edge-to-origin connection, domains and VM backups have no curated command. `remediation.api.operation` and `.arguments` still carry the raw API call, including the zone UUID. A test runs each curated command through parspack-cli with `--dry-run` and checks that it plans the same write.

## Verified against the live API

A read-only run of v0.1.0 against a real account confirmed these rules against real data:
- Cloud Server: SRV-001 and SRV-008.
- CDN: CDN-001, CDN-003, CDN-005, CDN-006, CDN-011, CDN-012, CDN-013, CDN-014, CDN-015, CDN-016 and CDN-017.
- SSL: SSL-001 and SSL-004.

Fixes from that run:
- **CDN-018 false positive.** It fired (high) with "Current nameservers (none) are not the assigned …" on a zone that *is* delegated, and public DNS confirmed the Parspack nameservers. On the live API, `ns-records` returns `current_ns: []` (with `ns3`/`ns4` `null`) for such a zone, while the zone detail has `ns_status: true`. The rule now works as follows:
  - The zone's `ns_status` is the primary signal: `false` fires and `true` passes.
  - Only when `ns_status` is not reported does a non-empty `current_ns` get compared with the assigned set.
  - An empty `current_ns` means unknown, never "none". When neither signal is available, the check is not evaluated (`insufficient_data`).
  
  The live bodies are in `packages/audit-engine/tests/fixtures/api-live/` and are covered by `tests/collectors/live-shapes.test.ts`.
- **SRV-008 with no stop date.** The VM action history often has no power-off entry. The finding stays low, and now reads "VM is powered off; the API does not report since when", with `evidence.state` saying the same. Previously it said "(since an unknown date)".
- **UUIDs in fix commands.** See "Suggested commands" above.

## Scoring, suppressions, exit codes

- **Score.** The score follows the spec's per-rule health formula. When a category has a single rule and that rule fails on every resource it evaluates, the category shows 0 (as "Hygiene" does in the demo).
- **Waiver expiry.** A waiver is honoured through the end of its expiry day (UTC). From the next day it is ignored and reported in an `expired_suppression` notice. Suppressions that never matched produce an `unused_suppression` notice.
- **Exit codes.** When several gates trip, `--fail-on` (10) wins over `--min-score` (11), which wins over `--strict` (12). The "Exit NN: …" line goes in the terminal report, or on stderr when stdout carries a machine format.
- **JUnit "skipped".** A test case is "skipped" only when it had no passing checks and either all its findings were suppressed or it was not evaluated. A rule that passed on some resources and was suppressed or skipped on others is a pass. Findings below `--fail-on` go in `<system-out>`, not `<failure>`.

## Configuration

- **Precedence.** The order is flag > environment > config file > default. For the report label: `--label` > config `label` > profile name > none.
- **`PARSPACK_TIMEOUT_MS`.** The engine's timeout is configured in seconds (`--timeout`, `limits.timeoutSeconds`). The shared `PARSPACK_TIMEOUT_MS` from core is honoured only as a fallback when neither is set, and is capped at 600000 ms.
- **Default format.** The default format is `terminal` on a TTY and `json` otherwise, unless `-f` or `PARSPACK_AUDIT_FORMAT` is given. With `-o` or `--report` and no explicit `-f`, stdout gets only the quiet summary.

## Reports

- **`tool.catalogOperations`.** This is the number of operations in core's catalog (490 at release), so a report records which catalog it was audited against.
- **Jalali dates.** HTML reports carry ISO dates in `data-jdate`, and a few lines of inline JavaScript convert them to Jalali when the page is shown in Persian. Without JavaScript, readers still see Gregorian ISO dates, and no fonts or scripts are loaded from outside.
- **Persian Markdown and HTML.** Prose is wrapped in `dir="rtl"`. Code, commands and identifiers are in separate `dir="ltr"` blocks so they do not reorder.
- **Rule anchors.** The `###` headings in both `docs/en/rules.md` and `docs/fa/rules.md` use the English title, so the SARIF `helpUri` anchors (`ruleAnchor`) resolve in both languages.

## Demo

- **Relative dates.** Demo dates are computed from the current time (for example, "expires in 20 days"), so the demo looks the same whenever it is run. Tests pin the clock.
- **Demo findings.** The demo account is tuned to show each motivating live finding once:
  - an SSL order domain typo vs. the CDN zone;
  - an MX record behind the CDN proxy;
  - missing SPF/DMARC;
  - DDoS action none;
  - a powered-off VM still billed.
  
  It also includes a spread of other severities (grade D, 66). It is not meant to be a realistic account.
