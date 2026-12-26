# Scoring and grades

[فارسی](../fa/scoring.md) · [Docs home](../../README.md)

Every report has a score from 0 to 100 and a grade from A to F, overall, per product and per category (security, reliability, cost, hygiene).

## Severity and weight

| Severity | Weight | Meaning |
|---|---|---|
| critical | 10 | Exploitable or failing now (a database port open to the internet) |
| high | 6 | Likely incident or outage without action (SSH open to the world, an exposed origin IP) |
| medium | 3 | A real weakness, not urgent (HSTS off, no backups) |
| low | 1 | Hardening and housekeeping (DNSSEC off, an unassigned reserved IP) |
| info | 0 | Context only, never counted |

The weight comes from the rule's severity: your override in the config file (`rules.severity`) if set, else the default. Some rules are *tiered*: a single finding can be more or less severe than the rule (a domain expiring in 5 days is critical, in 50 days medium). Tiers change the finding's severity and the grade cap below, but not the rule's weight.

## The formula

Each rule is checked against each resource it applies to. A check is `pass`, `fail`, `suppressed` (a fail covered by an [ignore or waiver](suppressions.md)) or `not evaluated` (the data could not be read).

For a scope (overall, one product or one category), for each rule `r` with weight `W_r > 0`:

- `n_r` = number of pass + fail + suppressed checks of `r` (not-evaluated checks are left out; a rule with `n_r = 0` is left out);
- `open_r` = number of fail checks;
- health `h_r = 1` when `open_r = 0`, else `h_r = 0.5 × (1 − open_r / n_r)`.

```
score = floor(100 × Σ(W_r × h_r) / Σ(W_r))        no rule left: score is null, grade N/A
```

Why it is built this way:

- **Per rule, not per check.** A rule that looks at 300 DNS records must not outweigh a rule that looks at 3 zones. Every rule counts once, by its weight.
- **The 0.5 step.** One failing resource costs at least half of the rule's weight, so one exposed origin among 100 records is not rounded away. The rest scales with the share of failing resources, so fixing some of them shows progress.
- **Ratios**, so the score does not depend on the size of the account.
- **`floor`**, so 100 appears only when nothing weighted is open.
- **Suppressed checks count as passing** (a waiver is an accepted risk). The report also gives the score *without suppressions* (suppressed counted as fail), so a reviewer sees how much of the grade comes from waivers.

## Grades and caps

| Score | Grade |
|---|---|
| 90 and above | A |
| 80 to 89 | B |
| 65 to 79 | C |
| 50 to 64 | D |
| below 50 | F |

The grade is then capped by the worst **open** finding in the scope, using each finding's own severity:

- any open critical: at most **D**;
- any open high: at most **C**;
- any open medium: at most **B**.

So **A** means nothing above low is open.

## Worked example 1

An account with these rules evaluated (info rules have weight 0 and are left out):

| Rule | Severity (weight) | Checks | Failing | Health | W × h |
|---|---|---|---|---|---|
| SRV-002 SSH open to the internet | high (6) | 3 firewalls | 1 | 0.5 × (1 − 1/3) = 0.333 | 2.000 |
| CDN-003 Minimum TLS below 1.2 | high (6) | 4 zones | 0 | 1 | 6.000 |
| CDN-001 HSTS disabled | medium (3) | 4 zones | 1 | 0.5 × (1 − 1/4) = 0.375 | 1.125 |
| DOM-002 Registrar lock off | medium (3) | 2 domains | 0 | 1 | 3.000 |
| CDN-013 DNSSEC disabled | low (1) | 4 zones | 4 | 0.5 × (1 − 4/4) = 0 | 0.000 |
| SRV-012 Unassigned reserved IP | low (1) | 2 IPs | 0 | 1 | 1.000 |
| **Total** | **20** | | | | **13.125** |

Score = floor(100 × 13.125 / 20) = floor(65.625) = **65**, grade **C**. The open high finding (SRV-002) caps the grade at C, which it already is. Fixing the firewall raises SRV-002's health to 1, the score to floor(100 × 17.125 / 20) = **85**, and the grade to **B** (capped at B by the open medium CDN-001).

## Worked example 2: a cap and a waiver

| Rule | Severity (weight) | Checks | Failing | Health | W × h |
|---|---|---|---|---|---|
| SRV-001 VM without a firewall | high (6) | 10 VMs | 1 | 0.5 × (1 − 1/10) = 0.45 | 2.7 |
| CDN-003 | high (6) | 3 zones | 0 | 1 | 6 |
| DOM-001 Domain expires soon | high (6) | 3 domains | 0 | 1 | 6 |
| CDN-001 | medium (3) | 3 zones | 0 | 1 | 3 |
| CDN-004 HTTP not redirected | medium (3) | 3 zones | 0 | 1 | 3 |
| CDN-013 | low (1) | 3 zones | 0 | 1 | 1 |
| **Total** | **25** | | | | **21.7** |

Score = floor(100 × 21.7 / 25) = floor(86.8) = **86**. By score alone that is B, but one high finding is open, so the grade is capped at **C**.

Now the team adds a [waiver](suppressions.md) for that VM (say it is a bastion protected another way). The suppressed check counts as passing, SRV-001's health becomes 1, and the score is floor(100 × 25 / 25) = **100**, grade **A**. The report still shows the honest picture next to it: `scoreWithoutSuppressions` is 86, and in the terminal the grade line reads `(86 without 1 suppression)`.

## Partial scores

A score is marked partial (`partial: true` in JSON, `[partial]` on the grade line, `*` after a product grade) when some check in the scope could not be evaluated for a reason other than a plan limit, or when a selected product was not fully audited (no access, authentication failed, skipped, error, or partial). Checks that are unavailable on your CDN plan (`plan_limit`) do not make a score partial; they are listed in the coverage section instead.

## Properties you can rely on

- The score is an integer from 0 to 100, or null.
- It is 100 exactly when no weighted rule has an open failure.
- Fixing or suppressing a finding never lowers the score or the grade.
- The size of the account and the order of the checks do not change it.
- Info rules never change it.
- The score without suppressions is never higher than the score.

These properties are covered by property-based tests.
