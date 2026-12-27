# Troubleshooting

[فارسی](../fa/troubleshooting.md) · [Docs home](../../README.md)

Run again with `--debug` to see every request (operation, method, URL, status, time) on stderr. Tokens are redacted and response bodies are not printed, so the log is safe to share. `--products <one>` narrows a problem down.

| Symptom | Cause and fix |
|---|---|
| `No credentials for any selected product. Run parspack login or set PARSPACK_API_TOKEN.` (exit 4) | No token found. Set `PARSPACK_API_TOKEN`, a `PARSPACK_<PRODUCT>_TOKEN`, or log in with parspack-cli and pick the profile with `--profile`. |
| `Every selected product answered 401` (exit 4) | The token is wrong, expired or revoked. Create a new one in the panel. |
| A product shows `authentication failed`, others work | That product's token (`PARSPACK_<PRODUCT>_TOKEN`) is wrong, or the shared token is not valid for that product. |
| A product shows `no access (403)` | The token has no read permission for that product, or (Domains) the request came from an address outside the token's **IP allowlist**. Add the read permissions or the runner's IP in the panel. Use `--products` to leave the product out, or `--strict` to fail on it. |
| `N checks not available on the current plan` | CDN features not in the zone's plan (for example the WAF on a free plan). Not an error; they are not counted in the score. |
| `[partial]` after the score | Some data could not be read: a product without access, an API error, the request budget or deadline. The coverage section and `notEvaluated` in the JSON report say what and why. |
| `Collection stopped at the request budget or deadline` | Large account. Raise `--max-requests` or `--deadline`, or audit products separately. |
| `The API answered 429 (rate limited)` | The API asked to slow down; the auditor halved its rate and retried. Lower `--rps` or `--concurrency` next time. |
| Timeouts | Raise `--timeout 60` (seconds per request), or set `PARSPACK_TIMEOUT_MS=60000`. |
| `No selected product could be audited` (exit 1) | Every product failed for a reason other than 401. The message lists each product's status. Check the network path to the API and `--debug`. |
| `Unknown option --foo` (exit 2) | Typo; the message suggests the closest flag. `parspack-audit --help` lists them all. |
| `--deep is not available in this version` (exit 2) | Planned for a later version ([Limitations](limitations.md)). |
| `Config error at …` (exit 2) | The config file has an unknown key, a wrong type or an invalid value at that path. See [Configuration](configuration.md). |
| `… is more than 366 days away; set allowLongWaivers: true to allow it` | Waivers should be reviewed at least yearly. Use a nearer date, or set `allowLongWaivers: true`. |
| `Rule selector "x" matches no rule` (exit 2) | Check ids and tags with `parspack-audit --list-rules`. |
| `"hosting" is not audited by this version` (exit 2) | Hosting and PaaS come in v0.2. |
| `Profile "x" not found` (exit 2) | No such parspack-cli profile. `parspack profiles list` shows them; `PARSPACK_CONFIG_DIR` changes where they are read from. |
| `Unknown SSL order status "x" was treated as pending` | The API returned a status the auditor does not know. Add it to `sslIssuedStatuses` or `sslInactiveStatuses` if it means issued or inactive, and please open an issue. |
| `expired_suppression` / `unused_suppression` notices | A waiver has expired (the finding is open again) or matches nothing. Update or remove it ([Suppressions](suppressions.md)). |
| Exit 3 | The safety guard refused a request. This should never happen; please open an issue with the `--debug` output. |
| GitHub code scanning shows no alerts | The SARIF anchor file is not in the repository. Commit `.parspack-audit.yml` or pass `--sarif-anchor` with a committed file ([Outputs](outputs.md#sarif)). |
| Colour codes in logs | Use `--no-color` or `NO_COLOR=1`; colour is off automatically when stdout is not a terminal. |
| Output is JSON when you expected the terminal report | stdout is piped, so the default is `json`. Pass `-f terminal`. |
| `parspack-audit: command not found` after `npm i -g` | npm's global bin directory is not on `PATH`; `npm prefix -g` shows it. Or use `npx parspack-auditor`. |

## Still stuck

Open an issue with the command, the exit code, your OS, Node.js version and the `--debug` output (never your token): <https://github.com/nazarisina/parspack-mcp/issues>. Security problems: see [SECURITY.md](https://github.com/nazarisina/parspack-mcp/blob/main/SECURITY.md).
