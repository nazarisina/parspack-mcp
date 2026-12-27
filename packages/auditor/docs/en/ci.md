# CI and scheduled audits

[فارسی](../fa/ci.md) · [Docs home](../../README.md)

`parspack-audit` is built for unattended runs: output is deterministic, reports are written before the process exits, progress goes to stderr only on a terminal, and exit codes tell the pipeline what happened.

## Exit codes

Checked in this order; the first that applies wins.

| Code | Meaning |
|---|---|
| `2` | Usage or config error: bad flag or value, invalid config file, unknown rule selector, unreadable `--inventory-in` |
| `3` | Blocked by a safety rule: the allowlist assertion failed or the fetch guard refused a request. This should never happen; it means a bug or a tampered build. Please report it |
| `4` | Authentication: no credentials for any selected product, or every selected product answered 401 |
| `1` | Runtime error: no selected product could be audited for another reason, a report file could not be written, or an unexpected error |
| `10` | An open finding is at or above `--fail-on` |
| `11` | The overall score is below `--min-score` (or null) |
| `12` | `--strict` is set and at least one selected product was not fully audited |
| `0` | Otherwise |

Reports given with `-o` and `--report` are always written before exiting with 10, 11 or 12, so later steps can upload them. A product that answers 403 (`no access`) does not fail the run by itself; add `--strict` if it should.

Gates can also live in the config file (`failOn`, `minScore`, `strict`) or the environment (`PARSPACK_AUDIT_FAIL_ON`, `PARSPACK_AUDIT_MIN_SCORE`). See [Configuration](configuration.md).

## Secrets

Store the token as a CI secret and pass it as `PARSPACK_API_TOKEN`. Never put it on the command line (there is no `--token` flag) or in the config file. Use a read-only token; if it has an IP allowlist, the runner's address must be on it ([Getting started](getting-started.md#2-get-a-token)).

## GitHub Actions

A weekly audit that fails on high findings, uploads SARIF to code scanning, writes the Markdown report to the job summary and keeps the HTML report as an artifact:

```yaml
name: parspack-audit
on:
  schedule:
    - cron: "0 5 * * 1"         # Mondays 05:00 UTC
  workflow_dispatch:

permissions:
  contents: read
  security-events: write        # for upload-sarif

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4                # brings .parspack-audit.yml (config and SARIF anchor)
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Audit
        env:
          PARSPACK_API_TOKEN: ${{ secrets.PARSPACK_API_TOKEN }}
        run: >
          npx --yes parspack-auditor
          --report sarif=audit.sarif
          --report markdown=audit.md
          --report html=audit.html
          --report json=audit.json
          --fail-on high
      - name: Job summary
        if: always()
        run: cat audit.md >> "$GITHUB_STEP_SUMMARY"
      - uses: github/codeql-action/upload-sarif@v3
        if: always()
        with:
          sarif_file: audit.sarif
          category: parspack-audit
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: parspack-audit
          path: |
            audit.html
            audit.json
```

`if: always()` keeps the upload steps running when the audit step fails with exit 10. Commit `.parspack-audit.yml` (at least `version: 1`): SARIF results are attached to it, see [Outputs](outputs.md#sarif). Pin a version (`npx --yes parspack-auditor@0.1.1`) if you want reproducible runs.

## GitLab CI

```yaml
parspack-audit:
  image: node:22-alpine
  rules:
    - if: $CI_PIPELINE_SOURCE == "schedule"
    - if: $CI_PIPELINE_SOURCE == "web"
  script:
    - npx --yes parspack-auditor --report junit=audit.xml --report html=audit.html --report json=audit.json --fail-on high
  artifacts:
    when: always
    paths:
      - audit.html
      - audit.json
    reports:
      junit: audit.xml
```

Add `PARSPACK_API_TOKEN` as a masked, protected CI/CD variable and create a pipeline schedule. The JUnit report shows one test per rule; failing rules list the affected resources.

## Cron on a server

```sh
#!/bin/sh
# /opt/parspack-audit/run.sh
set -eu
cd /opt/parspack-audit
. ./token.env                  # contains: export PARSPACK_API_TOKEN=<your-token>   (chmod 600)
day=$(date -u +%F)
parspack-audit --quiet --min-score 70 \
  --report html=reports/audit-$day.html \
  --report json=reports/audit-$day.json
```

```cron
# crontab -e: every Monday at 06:00
0 6 * * 1  /opt/parspack-audit/run.sh >> /opt/parspack-audit/audit.log 2>&1
```

The log then holds the grade line, the counts and the exit reason of every run. Compare `summary.score` in the JSON files to follow the trend.

## Docker

There is no Docker image yet; it is planned for v0.2. Until then use `npx` on any image with Node.js 18.3 or later, as in the GitLab example.

## Tips

- Large accounts: the default is 5 requests per second and at most 5000 requests. Raise `--rps` only after a small run shows the API accepts it; on a 429 the auditor halves its rate for the rest of the run.
- `--strict` turns any missing coverage (no access, a failed product, the request budget reached) into exit 12. Without it, those show up as `partial` in the report.
- Collect once, evaluate many times: `--inventory-out inv.json` saves the sanitized inventory; `--inventory-in inv.json` evaluates it again with other rules or thresholds without calling the API.
