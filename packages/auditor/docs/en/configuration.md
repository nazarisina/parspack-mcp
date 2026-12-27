# Configuration, flags and environment

[فارسی](../fa/configuration.md) · [Docs home](../../README.md)

Settings come from four places. The first that sets a value wins:

1. command-line flags;
2. environment variables;
3. the config file `.parspack-audit.yml`;
4. built-in defaults.

Two exceptions: `--exclude-rules` adds to the file's `rules.exclude` instead of replacing it, and `--strict` can only turn strict mode on.

## The config file

The auditor looks for `./.parspack-audit.yml`, then `./.parspack-audit.yaml`, in the working directory. `-c <path>` (or `PARSPACK_AUDIT_CONFIG`) names another file; `--no-config` ignores it. The file is validated: an unknown key, a wrong type or an invalid value is a config error (exit 2), and the message gives the key path, for example `Config error at thresholds.certExpiryDays.high: must be a non-negative integer`.

```yaml
version: 1                        # required, must be 1

label: acme-production            # name shown in reports
products: [server, cdn, ssl, domain]      # default: every product this version supports

rules:
  include: ["*"]                  # selectors, see below; default: all rules
  exclude: ["tag:email", "CDN-016"]
  severity:                       # per-rule override; also disables that rule's tiers
    CDN-013: info

thresholds:                       # any subset, see the table below
  certExpiryDays: { critical: 7, high: 21 }
  stoppedVmDays: 14

failOn: high                      # critical | high | medium | low | info | none
minScore: 70                      # 0..100
strict: false

ignore: []                        # see suppressions.md
waivers: []
allowLongWaivers: false

limits:
  concurrency: 4                  # 1..16
  rps: 5                          # 1..50
  maxRequests: 5000               # 1..1000000
  timeoutSeconds: 30              # 1..600
  deadlineSeconds: 900            # 1..86400
```

| Key | Type | Default | Notes |
|---|---|---|---|
| `version` | `1` | (required) | |
| `label` | string | profile name, else none | `--label` overrides it |
| `products` | list | `[server, cdn, ssl, domain]` | `hosting` and `paas` are an error in v0.1 (planned for v0.2) |
| `rules.include` | list of selectors | all rules | `--rules` replaces it |
| `rules.exclude` | list of selectors | none | `--exclude-rules` adds to it |
| `rules.severity` | map of rule id to severity | none | changes the rule's weight and every finding's severity |
| `thresholds` | map | see below | `--threshold` overrides single values |
| `failOn` | severity or `none` | `none` | exit 10 gate |
| `minScore` | integer 0 to 100 | none | exit 11 gate |
| `strict` | boolean | `false` | exit 12 gate |
| `ignore`, `waivers` | lists | empty | [Suppressions](suppressions.md) |
| `allowLongWaivers` | boolean | `false` | allows expiry dates more than 366 days ahead |
| `limits.*` | integers | as above | flags `--concurrency`, `--rps`, `--max-requests`, `--timeout`, `--deadline` override them |

### Rule selectors

Used by `rules.include`, `rules.exclude`, `--rules` and `--exclude-rules` (comma-separated or repeated):

| Selector | Selects |
|---|---|
| `CDN-003` | one rule |
| `SRV-*`, `CDN-01?` | a glob over rule ids |
| `tag:email` | rules with that tag |
| `category:security` | `security`, `reliability`, `cost` or `hygiene` |
| `product:cdn` | `server`, `cdn`, `ssl` or `domain` |
| `severity:high` | rules with that default severity |
| `severity>=medium` | rules at or above that severity |

Selected rules = include (default all) minus exclude, limited to the selected products. A selector that matches no rule is an error (exit 2). `parspack-audit --list-rules` shows ids, severities and categories.

## Thresholds

| Key | Default | Used by |
|---|---|---|
| `certExpiryDays` | `{ critical: 7, high: 30 }` | CDN-020, SSL-003 |
| `domainExpiryDays` | `{ critical: 7, high: 30, medium: 60 }` | DOM-001 |
| `sslPendingDays` | `3` | SSL-001 |
| `stoppedVmDays` | `7` | SRV-008 |
| `sshRsaMinBits` | `2048` | SRV-013 |
| `sensitivePorts` | `[3306, 5432, 1433, 1521, 27017, 6379, 11211, 9200, 5984, 2375, 5900]` | SRV-004 |
| `loginPathPattern` | `"(login\|signin\|sign-in\|wp-login\|wp-admin\|admin\|auth\|oauth\|otp\|register\|xmlrpc\|/api/)"` (case-insensitive regex) | CDN-006 |
| `fuzzyMaxDistance` | `2` | SSL-004 |
| `lockExemptTlds` | `["ir"]` | DOM-002 |
| `sslIssuedStatuses` | `["active", "final_verify", "final_certificate", "issued", "completed"]` | SSL order status, read at collection time |
| `sslInactiveStatuses` | `["suspended", "cancelled", "canceled", "revoked", "refunded", "terminated"]` | SSL order status, read at collection time |

These are accepted and validated but used only by rules planned for later versions: `zoneExpiryDays` (14), `unpaidOrderDays` (14), `snapshotMaxAgeDays` (180), `hstsMinMaxAge` (15552000), `trafficUsagePercent` (80), `whoisExemptTlds` (`["ir"]`), `backupMaxAgeDays` (7), `hostUsagePercent` (90), `hostDueDays` (14), `maxExtraFtpAccounts` (3), `podRestartMax` (5), `paasCreditRunwayDays` (7), `idleTrafficBytesPerDay` (10485760).

Rules: numbers are non-negative integers; tiers must be ascending (`critical <= high <= medium`); ports are 0 to 65535; `loginPathPattern` must compile. SSL order statuses not in either list (and not a known pending status) count as pending and add an `unknown_status` notice.

On the command line, `--threshold key=value` sets one value (repeatable). Tiers use a dot, lists are comma-separated:

```bash
parspack-audit --threshold certExpiryDays.high=21 --threshold stoppedVmDays=14 --threshold lockExemptTlds=ir,de
```

## Flags

| Flag | Argument | Default | Description |
|---|---|---|---|
| **Scope** | | | |
| `--products` | `<list>` | all supported | Comma-separated: `server,cdn,ssl,domain` |
| `--rules` | `<selectors>` | all | Only these rules (repeatable) |
| `--exclude-rules` | `<selectors>` | none | Leave these rules out (repeatable) |
| **Account** | | | |
| `--profile` | `<name>` | see below | Saved parspack-cli profile to use |
| `--label` | `<text>` | profile name | Name shown in reports (never the token) |
| **Configuration** | | | |
| `-c`, `--config` | `<path>` | `./.parspack-audit.yml` | Config file |
| `--no-config` | | | Ignore the config file |
| `--threshold` | `<key=value>` | | Override one threshold (repeatable) |
| `--no-suppressions` | | | Ignore the `ignore` and `waivers` lists for display, scores and gates |
| **Output** | | | |
| `-f`, `--format` | `<format>` | `terminal` on a terminal, `json` when piped | `terminal`, `json`, `markdown`, `html`, `sarif`, `junit` |
| `-o`, `--output` | `<path>` | stdout | Write the report to a file |
| `--report` | `<format=path>` | | Write an additional report (repeatable) |
| `--lang` | `en` \| `fa` | `en` | Language of HTML and Markdown (and `--list-rules -f markdown`) |
| `--min-severity` | `<level>` | `info` | Show findings at or above this level (display only; scores and gates are unaffected) |
| `--max-findings` | `<n>` | `20` | Terminal and Markdown: findings shown per severity; `0` = all |
| `--include-inventory` | | | JSON: include the normalized resources |
| `--sarif-anchor` | `<path>` | config file path, else `.parspack-audit.yml` | SARIF: the file results are attached to |
| `--quiet` | | | Terminal: grade, counts and exit reason only |
| `--verbose` | | | Terminal and Markdown: add rationale and full evidence |
| `--no-color` | | | No ANSI colours (also `NO_COLOR`, `TERM=dumb`, or a non-terminal stdout unless `FORCE_COLOR` is set) |
| **Gates** | | | |
| `--fail-on` | `<level>` | `none` | Exit 10 when an open finding is at or above this level |
| `--min-score` | `<0-100>` | none | Exit 11 when the overall score is lower (or null) |
| `--strict` | | | Exit 12 when a selected product was not fully audited |
| **Run** | | | |
| `--concurrency` | `<n>` | `4` | Parallel requests, 1 to 16 |
| `--rps` | `<n>` | `5` | Requests per second, 1 to 50 |
| `--max-requests` | `<n>` | `5000` | Stop collecting after this many requests |
| `--timeout` | `<seconds>` | `30` | Per request |
| `--deadline` | `<seconds>` | `900` | Whole collection phase |
| `--inventory-out` | `<path>` | | Save the collected inventory (no secrets) for later runs |
| `--inventory-in` | `<path>` | | Evaluate a saved inventory; no API calls, no token |
| `--demo` | | | Evaluate the built-in sample account; no token, no API calls |
| `--plan` | | | Print the operations that could be called, then exit; no network, no token |
| **Information** | | | |
| `--list-rules` | | | Print the rule catalogue (honours `--format json\|markdown` and `--lang`) |
| `--explain` | `<RULE-ID>` | | Print one rule: rationale, data it reads, remediation, references |
| `--debug` | | | Log every request to stderr (method, URL, status, timing; tokens redacted) |
| `-V`, `--version` | | | Print the version |
| `-h`, `--help` | | | Print the help |

`--demo` and `--inventory-in` cannot be combined. Output rules: with `-o`, or with only `--report`, stdout gets the short (`--quiet`) terminal summary. Files are written atomically (temporary file, then rename) and parent directories are created. An unknown flag is a usage error (exit 2) with the closest flag as a hint. `--deep`, `--baseline` and `--new-only` are recognised but answer "planned for v0.3 / v0.2" with exit 2.

## Environment variables

| Variable | Equivalent | Notes |
|---|---|---|
| `PARSPACK_AUDIT_CONFIG` | `--config` | |
| `PARSPACK_AUDIT_FORMAT` | `--format` | |
| `PARSPACK_AUDIT_LANG` | `--lang` | |
| `PARSPACK_AUDIT_FAIL_ON` | `--fail-on` | |
| `PARSPACK_AUDIT_MIN_SCORE` | `--min-score` | |
| `PARSPACK_API_TOKEN` | | Token for every product |
| `PARSPACK_<PRODUCT>_TOKEN` | | Token for one product, used before `PARSPACK_API_TOKEN`: `PARSPACK_SERVER_TOKEN`, `PARSPACK_CDN_TOKEN`, `PARSPACK_SSL_TOKEN`, `PARSPACK_DOMAIN_TOKEN` |
| `PARSPACK_PROFILE` | `--profile` | |
| `PARSPACK_CONFIG_DIR` | | Where parspack-cli profiles live (default `%APPDATA%\parspack` on Windows, `$XDG_CONFIG_HOME/parspack` or `~/.config/parspack` elsewhere) |
| `PARSPACK_PRODUCTS` | `--products` | Products not audited by this version are ignored here |
| `PARSPACK_DENY_OPERATIONS` | | Extra operations to block (comma-separated, globs allowed); blocked data becomes a `denied` gap. Added to the built-in `NEVER_CALL` list, never replacing it |
| `PARSPACK_TIMEOUT_MS` | `--timeout` | Per-request timeout in milliseconds, used when neither `--timeout` nor `limits.timeoutSeconds` is set (at most 600000) |
| `PARSPACK_MAX_RETRIES` | | Retries for 429, 502, 503, 504 (default 3) |
| `PARSPACK_DEBUG` | `--debug` | |
| `PARSPACK_BASE_URL_<PRODUCT>` | | Override an API base URL, for example `PARSPACK_BASE_URL_CDN` (testing against a mock). Only `http(s)` URLs; the safety guard pins requests to these |
| `NO_COLOR` | `--no-color` | Any value turns colours off; wins over `FORCE_COLOR` |
| `FORCE_COLOR` | | Colours on even when stdout is not a terminal (for example `FORCE_COLOR=1` in CI logs); `0` or `false` turns them off. Same rules as parspack-cli |

`PARSPACK_SHOW_SECRETS` is ignored: secrets in API responses (private keys, passwords) are always redacted before they reach the inventory or a report.

Token order: `PARSPACK_<PRODUCT>_TOKEN`, then `PARSPACK_API_TOKEN`, then the profile chosen by `--profile`, `PARSPACK_PROFILE`, the active profile, or `default`, read from `config.json` in the parspack-cli config directory. There is deliberately no `--token` flag.
