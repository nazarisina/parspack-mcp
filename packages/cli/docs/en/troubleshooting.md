# Troubleshooting

[فارسی](../fa/troubleshooting.md) · [Docs home](../../README.md)

Run the failing command again with `--debug` to see every request (method, URL, status, duration, retries) on stderr. Tokens are redacted, so the log is safe to share.

| Symptom | Cause and fix |
|---|---|
| `error: No credentials …` (exit 4) | No token. Run `parspack login`, set `PARSPACK_API_TOKEN`, or pick a profile with `--profile`. `parspack whoami --offline` shows where the CLI looks. |
| `401` / `Unauthenticated` (exit 4) | Token wrong, expired or revoked. Create a new one and `parspack login` again. |
| `403` on one product (exit 4) | The token has no permission for that product. `parspack whoami` lists what it reaches; fix the token's permissions in the panel. |
| `403 … Not available on this zone's CDN plan` (exit 1) | The feature is not part of the zone's CDN plan; upgrade the plan or skip the feature. |
| `… is destructive; refusing to run without confirmation in non-interactive mode` (exit 3) | No terminal to ask. Add `--yes --allow-destructive` (or `--allow-billing` for billable commands) if that is really intended. |
| `… is blocked: denied by PARSPACK_DENY_OPERATIONS` (exit 3) | Your deny list matches the operation. Check `echo $PARSPACK_DENY_OPERATIONS`. |
| `… is blocked: product "x" is not enabled` (exit 3) | `--products` or `PARSPACK_PRODUCTS` excludes it. |
| `"web" matches 2 VMs` / `Did you mean …` (exit 2) | The name is ambiguous or only partly matches. Use the exact name or the id shown in the candidate list. |
| `No VM found for "x"` (exit 1) | No VM by that name, id or IP. `parspack server vm list --all` to check. |
| `Dry run: could not resolve "web-1" …` | A dry run sends the read-only name lookup for real, and that lookup failed. The rest of the message says why (unknown name, no token, API error). Fix that, or pass the id to preview without a lookup. || `429 Too Many Requests` | The CLI retries with backoff (respecting `Retry-After`). For big loops, slow down or raise `PARSPACK_RETRY_MAX_DELAY_MS`. |
| Timeouts | Raise `--timeout 60` (seconds) or `PARSPACK_TIMEOUT_MS`. |
| `Cannot read …/config.json` (exit 2) | The config file is not valid JSON. Fix or delete it, then `parspack login`. |
| Table columns cut with `…` | Tables fit the terminal width. Use `-o json` or `-o yaml` for full values. |
| Colors or odd characters in logs | Use `--no-color` or `NO_COLOR=1`; colors are off automatically when output is not a terminal. |
| `parspack: command not found` after `npm i -g` | npm's global bin directory is not on `PATH`. `npm prefix -g` shows it; add its `bin` (Linux/macOS) or the folder itself (Windows). |
| macOS blocks the downloaded binary | `xattr -d com.apple.quarantine ./parspack-darwin-arm64`, after checking `SHA256SUMS`. |
| Windows SmartScreen warns about `parspack.exe` | The binary is not code-signed. Check it against `SHA256SUMS`, or install with npm instead. |

## Still stuck

Open an issue with the command, the exit code, your OS, how you installed the CLI and the `--debug` output (never your token): <https://github.com/nazarisina/parspack-mcp/issues>. Security problems: see [SECURITY.md](https://github.com/nazarisina/parspack-mcp/blob/main/SECURITY.md).
