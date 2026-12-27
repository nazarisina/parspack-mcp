# FAQ

[فارسی](../fa/faq.md) · [Docs home](../../README.md)

**Is this an official Parspack tool?**
No. It is an unofficial community project, not affiliated with, endorsed by or supported by Parspack.

**Can it change or break anything in my account?**
No. It can only send `GET` requests for 28 named read operations, enforced by five independent layers ([Safety](safety.md)). Fixes are shown as commands for you to run.

**Does it see my private keys or passwords?**
Some read-only API responses contain them (for example the CDN certificate endpoint). The auditor deletes those fields inside its API client before anything else sees them, so they never appear in reports, the inventory file or logs.

**Where does my data go?**
Nowhere. The auditor talks only to the Parspack API and writes reports where you tell it. The HTML report makes no external requests either.

**Why is there no `--token` flag?**
Tokens on the command line end up in shell history and process lists. Use `PARSPACK_API_TOKEN`, a per-product `PARSPACK_<PRODUCT>_TOKEN`, or a parspack-cli profile.

**What permissions does the token need?**
Read access to each product you audit. `parspack-audit --plan` lists the exact operations. If the token has an IP allowlist, the machine running the audit must be on it.

**Why did my grade drop to C when the score is 86?**
Grades are capped by the worst open finding: any open high caps the grade at C, critical at D, medium at B. See [Scoring](scoring.md).

**Why does one failing DNS record cost as much as many?**
Each rule counts once. The first failing resource costs half the rule's weight so that a single exposed origin is not hidden by hundreds of good records; the rest scales with the share that fails.

**How do I accept a risk?**
Add a waiver with a reason and an expiry date to `.parspack-audit.yml` ([Suppressions](suppressions.md)). The report still lists it, and the score without suppressions stays visible.

**Can I get the report in Persian?**
Yes, the HTML and Markdown reports: `-f html --lang fa` or `-f markdown --lang fa`. The HTML file also has a language toggle. The terminal report is English only, because terminals handle mixed right-to-left text badly. The [Persian rule reference](../fa/rules.md) has every rule.

**How long does an audit take?**
Seconds for a small account. At the default 5 requests per second, an account with 100 CDN zones takes about six minutes, because each zone needs 16 reads.

**Can I re-run the rules without calling the API again?**
Yes: `--inventory-out inv.json` once, then `--inventory-in inv.json` as often as you like, with other rules, thresholds or formats. The file contains no secrets, but it does contain your resource names, IPs and DNS records, so keep it private.

**Does it work offline?**
`--demo`, `--plan`, `--list-rules`, `--explain` and `--inventory-in` need no network and no token.

**What about Hosting and PaaS, Docker, the `parspack audit` command and the MCP tool?**
All planned for v0.2. See the [changelog](../../CHANGELOG.md).

**Can I write my own rules?**
Not in v0.1. Rule contributions to the project are welcome.
