# Getting started

[فارسی](../fa/getting-started.md) · [Docs home](../../README.md)

> Unofficial community project, not affiliated with or endorsed by Parspack.

## 1. Install

With Node.js 18 or newer:

```bash
npm install -g parspack-cli
parspack --version
```

Without Node.js, download the binary for your platform from the [releases](https://github.com/nazarisina/parspack-mcp/releases) page (tags `cli-v*`), check it against `SHA256SUMS`, make it executable and put it on your `PATH`:

```bash
sha256sum -c SHA256SUMS --ignore-missing
chmod +x parspack-linux-x64 && sudo mv parspack-linux-x64 /usr/local/bin/parspack
```

On Windows, rename `parspack-windows-x64.exe` to `parspack.exe` and put it in a folder on your `PATH`.

## 2. Create an API token

In the Parspack panel, open your profile, create an API token and give it access to the products you want to manage. One token can cover several products. For PaaS you can also use an API key from *Developer settings* (see [Configuration](configuration.md#environment-variables)).

## 3. Log in

```bash
parspack login
```

The token is read with a hidden prompt, checked with one cheap read-only call per product, and saved in your config file with owner-only permissions. The output says which products the token can reach. Use `--profile work` to keep several accounts side by side ([profiles](configuration.md#profiles)).

In CI, skip the config file and set `PARSPACK_API_TOKEN` instead ([Scripting and CI](scripting.md)).

## 4. Look around

```bash
parspack whoami         # profile, masked token, reachable products
parspack overview       # VMs, CDN zones, SSL orders, domains, hosting services, PaaS apps
parspack server vm list
parspack cdn zone list
```

Output is a table on a terminal and JSON when piped. Pick a format with `-o table|json|yaml|raw` and filter with `--query`:

```bash
parspack server vm list -o json --query '[*].{name: name, ip: networks.v4[0].ip_address}'
```

## 5. Make a change safely

Preview first, then run:

```bash
parspack cdn dns upsert example.com www A 203.0.113.10 --dry-run
parspack cdn dns upsert example.com www A 203.0.113.10
```

Destructive commands ask you to type the resource name; billable commands show a price quote and ask for confirmation. See [Safety](safety.md).

## 6. Reach any operation

Curated commands cover the common tasks. For anything else:

```bash
parspack search php version                    # find the operation id
parspack describe hosting_set_php_version      # its parameters and an example
parspack call hosting_set_php_version -p host_id=abc1234567 -p version=8.3 --dry-run
```

## 7. Shell completion

```bash
source <(parspack completion bash)                                # bash (add to ~/.bashrc)
source <(parspack completion zsh)                                 # zsh (add to ~/.zshrc)
parspack completion fish > ~/.config/fish/completions/parspack.fish
parspack completion powershell | Out-String | Invoke-Expression   # PowerShell (add to $PROFILE)
```

Next: the [command reference](commands.md) and the [recipes](recipes.md).
