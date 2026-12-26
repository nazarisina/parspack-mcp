# Output formats

[فارسی](../fa/outputs.md) · [Docs home](../../README.md)

Six formats, all rendered from the same report object, so they never disagree:

| Format | For | Language |
|---|---|---|
| `terminal` | people at a terminal (default on a TTY) | English |
| `json` | scripts and other tools (default when piped) | English (localize by `ruleId`) |
| `markdown` | `$GITHUB_STEP_SUMMARY`, pull-request and issue comments, wikis | `--lang en` or `fa` |
| `html` | a report to send or archive | both, with a toggle; `--lang` sets the initial one |
| `sarif` | GitHub code scanning and other SARIF viewers | English |
| `junit` | CI test-report views (GitLab, Jenkins, Azure DevOps) | English |

```bash
parspack-audit -f html -o audit.html --lang fa              # one report to a file
parspack-audit --report json=audit.json --report sarif=audit.sarif --report junit=audit.xml
parspack-audit -f json | jq '.summary'                      # stdout
```

`-f`/`-o` choose the main report; `--report format=path` writes more (repeatable). With `-o` or only `--report`, stdout shows the short terminal summary. Order everywhere: severity (critical first), then product, rule id and resource. `--min-severity` and `--max-findings` change what is displayed, never scores or gates.

## Terminal

Header, grade line, score tables by product and category, counts by severity, findings grouped by severity (rule id, resource, title, evidence line, `fix:` line) and a footer with coverage, suppressions, notices and the exit reason. `--verbose` adds the rationale and full evidence; `--quiet` keeps only the grade, the counts and the exit line. Colours are off with `--no-color`, `NO_COLOR`, `TERM=dumb` or when stdout is not a terminal. Progress lines go to stderr, and only when stderr is a terminal. See [Getting started](getting-started.md#5-reading-the-report).

## JSON

The complete report, 2-space indented, with a trailing newline and no colour codes. Top-level keys:

| Key | Content |
|---|---|
| `$schema`, `schemaVersion` | schema URL and version (`"1.0"`) |
| `tool` | name, version, number of rules and catalog operations |
| `run` | id, start and finish time (UTC), duration, label, source (`api`, `inventory` or `demo`), products, `complete`, request counts, effective options and thresholds |
| `summary` | grade, score, score without suppressions, `partial`, open findings by severity, suppressed, resources, check counts |
| `scores` | `overall`, `byCategory`, `byProduct` |
| `coverage` | per product: status (`audited`, `partial`, `no_access`, `auth_failed`, `skipped`, `error`), resources and gaps |
| `inventory` | resource counts by kind; the resources themselves only with `--include-inventory` |
| `rules` | every selected rule with its check counts |
| `findings` | open findings |
| `suppressed` | suppressed findings with their suppression |
| `notEvaluated` | checks that could not run, with the reason: a gap reason such as `forbidden` or `server_error`, `product_unavailable`, `rule_error`, or `insufficient_data` (the API answered but did not say either way; `detail` explains; never a finding) |
| `notices` | `expired_suppression`, `unused_suppression`, `unknown_status`, `rule_error`, `rate_limited`, `budget_reached`, `plan_limited` |

Each finding has a `fingerprint` (20 hex characters) that stays the same across runs for the same rule and resource, regardless of language or severity overrides, plus `ruleId`, `severity`, `category`, `product`, `title`, `message`, `resource`, `evidence`, `remediation` (text and, when one API operation fixes it, the operation, its arguments, whether it is destructive or billable, and the command: the curated `parspack-cli` command that names the zone by its domain where one exists, else `parspack call`) and `references`.

### Schema and versioning

The JSON Schema (draft 2020-12) ships in the package at [`schema/report-v1.schema.json`](../../schema/report-v1.schema.json) and every report links to it in `$schema`. Versioning:

- Adding optional fields bumps the minor version (`1.1`); readers of `1.0` keep working.
- Any other change bumps the major version and the schema file name (`report-v2.schema.json`), and is listed under "Changed" in the changelog.

Check `schemaVersion` before reading a report you did not produce yourself:

```bash
jq -e '.schemaVersion | startswith("1.")' audit.json
```

## Markdown

GitHub-flavoured: title and grade, score tables, counts, one table per severity (`Rule | Resource | Finding | Fix`), coverage, suppressions and a footer with the version and the disclaimer. `--verbose` adds a collapsible `<details>` block per finding with rationale, evidence and fingerprint. With `--lang fa` the document is wrapped in `<div dir="rtl">`, text and rule titles are Persian, and domains, ids and commands stay in code spans.

```bash
parspack-audit -f markdown --lang fa -o audit.fa.md
```

## HTML

One self-contained file: inline CSS and a small script, no fonts, CDNs or external requests of any kind (a Content-Security-Policy meta tag enforces it), so it can be emailed or archived safely. It contains English and Persian side by side with a language toggle (the choice is remembered in the browser); `--lang` sets the initial language and the file reads correctly with JavaScript disabled. Persian uses a right-to-left layout and Jalali dates; domains, IPs and commands stay left-to-right. Score cards, filters by severity and product, finding cards with evidence and a copyable fix command, coverage, collapsed suppressed findings, and a print stylesheet. Every value from the API is HTML-escaped.

## SARIF

SARIF 2.1.0 for GitHub code scanning (`github/codeql-action/upload-sarif`) and other viewers.

- Every selected rule is a SARIF rule with its title, rationale, remediation, a link to the [rule reference](rules.md), and `security-severity` (critical 9.5, high 8.0, medium 5.5, low 3.0, info 0.0). Levels: critical and high `error`, medium `warning`, low and info `note`.
- Every finding is a result with the fingerprint in `partialFingerprints`, so GitHub tracks the same alert across runs.
- GitHub only shows results that point at a file, but findings are about cloud resources. Each result is therefore attached to line 1 of an *anchor file*: the config file if one was loaded, else `.parspack-audit.yml`, or the path given with `--sarif-anchor`. **Commit that file to the repository** (a config file with only `version: 1` is enough). The cloud resource is in `logicalLocations` and in the message.
- Suppressed findings are included as dismissed (`suppressions` with your reason as justification).

```yaml
- uses: github/codeql-action/upload-sarif@v3
  with:
    sarif_file: audit.sarif
    category: parspack-audit
```

The job needs `permissions: security-events: write`. A full workflow is in [CI](ci.md).

## JUnit XML

`<testsuites name="parspack-audit">` with one `<testsuite>` per selected product and one `<testcase>` per selected rule, named like `CDN-003 Minimum TLS version is below 1.2`, with `classname` `parspack.<product>.<category>`.

- A rule with open findings at or above the threshold has a `<failure>` listing each resource, message and fix. The threshold is `--fail-on` if set, else `low`.
- Open findings below the threshold pass, listed in `<system-out>`.
- A rule with nothing to report because its failures are all suppressed, or because nothing could be evaluated, is `<skipped>` with the reason.
- `errors` is always 0: API gaps fail a build only through `--strict` and exit code 12.
