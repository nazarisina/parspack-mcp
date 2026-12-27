# Scripting and CI

[فارسی](../fa/scripting.md) · [Docs home](../../README.md)

## Output for scripts

- When stdout is not a terminal, output is **JSON** by default; set it explicitly with `-o json` anyway, so a script behaves the same when you run it by hand.
- Data goes to **stdout**; prompts, progress, hints and warnings go to **stderr**. `parspack … -o json > file.json` captures only data.
- `-o yaml` for humans, `-o raw` for plain strings (a list of strings prints one per line; a list of objects prints one JSON object per line, NDJSON).
- `--query` filters the result before printing, with a JMESPath-style syntax: `a.b`, `[0]`, `[-1]`, `[*]`, `[]` (flatten), `[?status=='active']`, `` [?vcpus>=`2`] ``, `{name: name, ip: ip}`, pipes `|` and the functions `length`, `keys`, `values`, `sort`, `join`, `first`, `last`, `to_string`.
- List commands print an array, so a query can start with a projection: `[*].name` or `[].name`. A query that starts with a field name or `{…}` is applied to each item, so `--query name` is the same as `[*].name` and `--query '{name: name, status: status}'` gives one object per item. Indexes, filters and functions apply to the array itself: `[0].name`, `[?status=='off'].name`, `length(@)`.
- `-o yaml` quotes strings that YAML 1.1 parsers (PyYAML, Go `yaml.v2`, Ansible) would otherwise read as booleans, nulls or numbers, such as `"off"`, `"yes"`, `"n"`, `"~"` and `"123"`.
- `--all` follows pagination on list commands and on `call` for paginated GETs (up to `--max-pages`, default 100).
- `--no-color` or `NO_COLOR=1` turns colors off (they are already off when output is not a terminal). `FORCE_COLOR=1` keeps them on when piped (e.g. into `less -R`); `NO_COLOR` and `--no-color` still win. stdout and stderr decide separately.

```bash
# Names of running VMs
parspack server vm list --all -o json --query "[?status=='active'].name" | jq -r '.[]'

# Every VM name, one per line
parspack server vm list --all -o raw --query name

# IP of one VM
ip=$(parspack server vm show web-1 -o raw --query 'networks.v4[0].ip_address')

# Every A record value of a zone
parspack cdn dns list example.com -o json --query "[?type=='A'].records[].content"
```

## Exit codes

| Code | Meaning | Typical reaction |
|---|---|---|
| 0 | success | |
| 1 | API or network error | retry later, read stderr |
| 2 | usage error (bad flags, unknown or ambiguous name) | fix the script |
| 3 | blocked by a safety rule or missing confirmation | add `--yes --allow-…` deliberately, or remove the deny entry |
| 4 | authentication (no token, 401, 403) | check the token and its permissions |

## Non-interactive mode

The CLI never waits for input when stdin is not a terminal or `CI=true`: a command that would prompt fails with exit code 3 instead. To run destructive or billable commands in automation, opt in for each kind separately:

```bash
parspack server vm delete old-runner --yes --allow-destructive
parspack server vm create runner-7 --region tehran11 --size s-2vcpu-4gb --image ubuntu24-cloudinit-qcow2 --yes --allow-billing --wait
```

Combine with `PARSPACK_DENY_OPERATIONS` to make sure a job can never do the things it is not meant to, whatever flags it passes.

## Secrets

Put the token in your CI secret store and expose it as `PARSPACK_API_TOKEN`. Do not use `--token` in CI logs, and do not run `parspack login` on shared runners.

```bash
# Saving a token from a secret without a prompt (for a long-lived machine)
printf '%s' "$PARSPACK_TOKEN" | parspack login --with-token --profile ci
```

Passwords for mailboxes and database users are read from stdin with `--password-stdin` (or a hidden prompt), never from arguments.

## GitHub Actions

```yaml
jobs:
  dns:
    runs-on: ubuntu-latest
    env:
      PARSPACK_API_TOKEN: ${{ secrets.PARSPACK_API_TOKEN }}
      PARSPACK_DENY_OPERATIONS: "*_destroy_*,*_delete_*,cdn_order,domain_*"
      PARSPACK_PRODUCTS: cdn
    steps:
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm install -g parspack-cli
      - run: parspack cdn dns upsert example.com www A 203.0.113.10 --dry-run
      - run: parspack cdn dns upsert example.com www A 203.0.113.10 -o json
```

## GitLab CI with the binary

```yaml
deploy-dns:
  image: debian:stable-slim
  variables:
    PARSPACK_PRODUCTS: cdn
  script:
    - apt-get update && apt-get install -y curl ca-certificates
    - curl -fsSLo /usr/local/bin/parspack https://github.com/nazarisina/parspack-mcp/releases/download/cli-v0.1.1/parspack-linux-x64
    - chmod +x /usr/local/bin/parspack
    - parspack cdn dns upsert example.com www A 203.0.113.10 -o json
```

## Waiting for things

`--wait` makes action commands (`server vm reboot|power-on|power-off|rebuild|resize|snapshot`, `server vm create`, `call server_initiate_a_vm_action`) poll until the action completes or fails (`--wait-timeout`, default 600 s). A failed or timed-out action exits with code 1. `parspack server action wait <id> --vm <vm>` waits for an action started elsewhere.

## Idempotency

`cdn dns upsert` only changes what differs and reports `created`, `replaced`, `appended`, `updated` or `unchanged`, so it is safe to run on every deploy. Most other create commands are not idempotent; check first with a list command and `--query`.
