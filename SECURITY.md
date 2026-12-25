# Security policy

`parspack-mcp` gives an AI assistant access to a cloud account, so security reports are taken seriously.

> This is an unofficial community project, not affiliated with Parspack. Vulnerabilities in Parspack's own services or APIs should be reported to Parspack, not here.

## Supported versions

Only the latest release (and the `main` branch) receives fixes.

## Reporting a vulnerability

Please **do not** open a public issue. Use GitHub's private vulnerability reporting instead: *Security → Report a vulnerability* on <https://github.com/nazarisina/parspack-mcp>.

Include what you found, how to reproduce it, and the impact you expect. Never include a real Parspack API token; revoke any token that may have leaked. You should get an answer within a week. Once a fix is released, you will be credited in the changelog unless you prefer otherwise.

## In scope

For example:

- the safety switches (`PARSPACK_READ_ONLY`, `PARSPACK_ALLOW_DESTRUCTIVE`, `PARSPACK_ALLOW_BILLING`, per-argument gates, dry run) being bypassable, or an operation being misclassified so a destructive or billable call is allowed by default;
- the API token leaking into tool results, errors, logs or dry-run output;
- the HTTP transport accepting requests it should reject (authentication, Host/Origin checks, binding);
- requests being sent to hosts other than Parspack's API.

## Your responsibilities as a user

- Treat your `PARSPACK_API_TOKEN` like a password. Keep it in your MCP client's config, not in shared files or repositories.
- Start with `PARSPACK_READ_ONLY=true` or `PARSPACK_DRY_RUN=writes` when trying the server, and enable `PARSPACK_ALLOW_DESTRUCTIVE` / `PARSPACK_ALLOW_BILLING` only when you need them.
- Remember that API responses are shown to your AI provider, and that content from your account (DNS records, app names, …) could contain text written by others. Review what the assistant proposes before approving changes.
- If you run the HTTP transport, keep it on loopback or protect it with `PARSPACK_HTTP_AUTH_TOKEN` and TLS. Anyone who can reach it acts with your Parspack token.

See [docs/en/safety.md](docs/en/safety.md) for details.
