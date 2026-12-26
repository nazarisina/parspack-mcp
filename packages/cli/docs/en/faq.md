# FAQ

[فارسی](../fa/faq.md) · [Docs home](../../README.md)

**Is this an official Parspack tool?**
No. It is an unofficial community project, not affiliated with, endorsed by, or supported by Parspack. It uses Parspack's public APIs with your own token.

**How is it related to parspack-mcp?**
Both are built from the same shared core in one repository: the same generated catalog of 490 operations, HTTP client, safety classification, deny list and name lookups. `parspack-mcp` exposes them to AI assistants over MCP; `parspack-cli` to you and your scripts.

**Which operations are not covered by curated commands?**
Most of the 490. Curated commands cover the everyday tasks; `parspack search`, `parspack describe` and `parspack call` reach every operation with the same safety rules, pagination (`--all`) and output options.

**Why do I have to type the VM name to delete it?**
A mistyped id or a shell-history accident should not destroy a server. Typing the name is a deliberate act. Scripts opt in with `--yes --allow-destructive`.

**Why does `--yes` alone not skip the confirmation?**
So that a habitually added `-y` cannot delete or order anything. Destructive and billable operations each need their own explicit allowance.

**Does `--dry-run` contact the API?**
Only for read-only lookups. Nothing that changes anything is sent. When you pass a name (a VM name, a zone domain, an app name), the CLI sends the lookup GET for real, because it has no side effects. It then prints the create/update/delete request with the resolved id. If the lookup fails (unknown name, no token, API error), the dry run says so and exits non-zero. Pass ids instead of names to preview without any network access.

**Where is my token stored?**
In `~/.config/parspack/config.json` (Linux/macOS, respecting `XDG_CONFIG_HOME`) or `%APPDATA%\parspack\config.json` (Windows), with owner-only permissions. Or nowhere, if you use `PARSPACK_API_TOKEN`.

**Can I use several accounts?**
Yes: `parspack login --profile <name>`, then `--profile <name>` per command or `parspack profiles use <name>`.

**Does it work offline?**
`search`, `describe`, `completion`, `profiles`, `whoami --offline` and `--dry-run` with ids (not names) work without network access.

**Which Node.js versions are supported?**
Node.js 18 and newer. The standalone binaries need no Node.js at all.

**Why is the binary large?**
It contains the Bun runtime plus the full API catalog. If size matters, install with npm.

**Can I get Persian messages from the API?**
Set `PARSPACK_LANG=fa`. The CLI's own messages are in English.

**How do I report a bug or ask for a command?**
Open an issue at <https://github.com/nazarisina/parspack-mcp/issues>.
