# Configuration and profiles

[فارسی](../fa/configuration.md) · [Docs home](../../README.md)

## Where the token comes from

For every command the token is taken from the first of:

1. `--token <token>`: works, but prints a warning, because the token ends up in your shell history and the process list;
2. the `PARSPACK_API_TOKEN` environment variable (product-specific variables such as `PARSPACK_CDN_TOKEN` still override it for their product);
3. the selected profile in the config file.

The selected profile is `--profile <name>`, else `PARSPACK_PROFILE`, else the active profile, else `default`.

## Profiles

```bash
parspack login                      # saves into the active profile ("default" the first time)
parspack login --profile work       # a second account
parspack profiles list              # NAME, ACTIVE, masked TOKEN, PRODUCTS, SAVED
parspack profiles use work          # make it the active profile
parspack --profile default server vm list   # one command with another profile
parspack logout                     # remove the active profile's token
parspack profiles remove old
```

`login` reads the token with a hidden prompt (or from stdin with `--with-token`), checks it with one cheap read-only list call per product, and refuses to save a token the API rejects. `--no-verify` saves without checking (useful offline). `login` makes the profile active.

`whoami` shows the profile, where the token comes from, the masked token and which products it can reach (`--offline` skips the API calls).

## Config file

| OS | Path |
|---|---|
| Linux, macOS | `$XDG_CONFIG_HOME/parspack/config.json`, default `~/.config/parspack/config.json` |
| Windows | `%APPDATA%\parspack\config.json` |
| Any (override) | `$PARSPACK_CONFIG_DIR/config.json` |

The directory is created with mode `0700` and the file is written atomically with mode `0600` (on Windows the file lives in your user profile, which only you can read by default). The file holds tokens in plain text, like most CLIs' credential files: do not commit or share it.

```json
{
  "active": "work",
  "profiles": {
    "work": { "token": "…", "products": ["server", "cdn"], "saved_at": "2026-12-26T10:00:00.000Z" }
  }
}
```

## Environment variables

The CLI reads the same variables as [parspack-mcp](https://github.com/nazarisina/parspack-mcp/blob/main/packages/mcp/docs/en/configuration.md), plus a few of its own.

| Variable | Default | Description |
|---|---|---|
| `PARSPACK_API_TOKEN` | none | Token for every product (wins over profiles). |
| `PARSPACK_<PRODUCT>_TOKEN` | none | Token for one product: `SERVER`, `CDN`, `SSL`, `DOMAIN`, `HOSTING`, `PAAS`. |
| `PARSPACK_PAAS_API_KEY` | none | PaaS API key, sent as `x-api-key`. |
| `PARSPACK_PROFILE` | active profile | Profile to use when `--profile` is not given. |
| `PARSPACK_CONFIG_DIR` | see above | Directory of `config.json`. |
| `PARSPACK_OUTPUT` | `table` on a terminal, else `json` | Default for `-o`. |
| `PARSPACK_PRODUCTS` | all | Products the CLI may call (same as `--products`). |
| `PARSPACK_READ_ONLY` | `false` | `true`: only side-effect-free GET operations run. |
| `PARSPACK_ALLOW_DESTRUCTIVE` | `false` | `true`: with `--yes`, destructive commands run without a prompt. |
| `PARSPACK_ALLOW_BILLING` | `false` | `true`: with `--yes`, billable commands run without a prompt. |
| `PARSPACK_DENY_OPERATIONS` | empty | Operation names or globs that are always blocked ([Safety](safety.md#deny-list)). |
| `PARSPACK_DRY_RUN` | `false` | `true`: same as `--dry-run` for every command. |
| `PARSPACK_TIMEOUT_MS` | `30000` (`120000` for `cdn_order` and `hosting_create_host_order`) | Per-request timeout (`--timeout` takes seconds). When set, it applies to every operation, the slow orders included. |
| `PARSPACK_MAX_RETRIES` | `3` | Retries on 429/502/503/504 for idempotent requests, and on connection errors (not timeouts) for side-effect-free reads. |
| `PARSPACK_MAX_RESPONSE_BYTES` | `16777216` | Responses larger than this (16 MiB) are not read; the command fails with a hint. |
| `PARSPACK_BASE_URL_<PRODUCT>` | from the spec | Alternative base URL, e.g. a proxy. |
| `PARSPACK_PAAS_NAMESPACE` | none | Default `namespace` header for PaaS calls. |
| `PARSPACK_LANG` | `en` | `Accept-Language`; `fa` for Persian API messages. |
| `PARSPACK_DEBUG` | `false` | Same as `--debug`: log requests to stderr, tokens redacted. |
| `PARSPACK_SHOW_SECRETS` | `false` | Same as `--show-secrets`. By default secrets in API responses (CDN certificate private keys, the hosting password from `hosting show`, CMS passwords, any PEM private key) print as `[REDACTED]` in every output format; `true` prints them, with a warning on stderr. |
| `NO_COLOR` | unset | Any non-empty value disables colors (same as `--no-color`); wins over `FORCE_COLOR`. |
| `FORCE_COLOR` | unset | Colors even when output is piped (`0` or `false`: never color). `NO_COLOR` and `--no-color` take precedence. |
| `CI` | unset | `true` makes the CLI non-interactive even on a terminal. |

## Products

`--products server,cdn` (or `PARSPACK_PRODUCTS`) limits what the CLI may call; commands for other products fail with exit code 3. This is a cheap way to make a shell or a CI job unable to touch, say, your domains.
