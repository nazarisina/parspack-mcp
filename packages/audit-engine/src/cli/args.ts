/** Flag table, parser (node:util parseArgs, strict) and help text (section 11.4). */
import { parseArgs } from "node:util";
import { damerauLevenshtein } from "../rules/helpers/fuzzy.js";
import { UsageError } from "../types.js";

type Opt = { type: "string" | "boolean"; short?: string; multiple?: boolean };

export const FLAGS: Record<string, Opt> = {
  products: { type: "string" },
  rules: { type: "string", multiple: true },
  "exclude-rules": { type: "string", multiple: true },
  profile: { type: "string" },
  label: { type: "string" },
  config: { type: "string", short: "c" },
  "no-config": { type: "boolean" },
  threshold: { type: "string", multiple: true },
  "no-suppressions": { type: "boolean" },
  format: { type: "string", short: "f" },
  output: { type: "string", short: "o" },
  report: { type: "string", multiple: true },
  lang: { type: "string" },
  "min-severity": { type: "string" },
  "max-findings": { type: "string" },
  "include-inventory": { type: "boolean" },
  "sarif-anchor": { type: "string" },
  quiet: { type: "boolean" },
  verbose: { type: "boolean" },
  "no-color": { type: "boolean" },
  "fail-on": { type: "string" },
  "min-score": { type: "string" },
  strict: { type: "boolean" },
  concurrency: { type: "string" },
  rps: { type: "string" },
  "max-requests": { type: "string" },
  timeout: { type: "string" },
  deadline: { type: "string" },
  "inventory-out": { type: "string" },
  "inventory-in": { type: "string" },
  demo: { type: "boolean" },
  plan: { type: "boolean" },
  "list-rules": { type: "boolean" },
  explain: { type: "string" },
  debug: { type: "boolean" },
  version: { type: "boolean", short: "V" },
  help: { type: "boolean", short: "h" },
  // Planned for v0.2/v0.3: recognised so the error can say so.
  deep: { type: "boolean" },
  baseline: { type: "string" },
  "new-only": { type: "boolean" },
};

export const FUTURE_FLAGS: Record<string, string> = { deep: "v0.3", baseline: "v0.2", "new-only": "v0.2" };

export type ParsedFlags = Record<string, string | boolean | string[] | undefined>;

/** Every documented flag (long form), for the docs test. */
export const DOCUMENTED_FLAGS = Object.keys(FLAGS)
  .filter((f) => !(f in FUTURE_FLAGS))
  .map((f) => `--${f}`);

export const ENV_VARS = [
  "PARSPACK_AUDIT_CONFIG",
  "PARSPACK_AUDIT_FORMAT",
  "PARSPACK_AUDIT_LANG",
  "PARSPACK_AUDIT_FAIL_ON",
  "PARSPACK_AUDIT_MIN_SCORE",
  "PARSPACK_API_TOKEN",
  "PARSPACK_<PRODUCT>_TOKEN",
  "PARSPACK_PROFILE",
  "PARSPACK_CONFIG_DIR",
  "PARSPACK_PRODUCTS",
  "PARSPACK_DENY_OPERATIONS",
  "PARSPACK_TIMEOUT_MS",
  "PARSPACK_MAX_RETRIES",
  "PARSPACK_DEBUG",
  "PARSPACK_BASE_URL_<PRODUCT>",
  "NO_COLOR",
  "FORCE_COLOR",
];

function nearest(flag: string): string | undefined {
  const names = Object.keys(FLAGS).filter((f) => !(f in FUTURE_FLAGS));
  let best: { name: string; d: number } | undefined;
  for (const n of names) {
    const d = damerauLevenshtein(flag, n);
    if (!best || d < best.d) best = { name: n, d };
  }
  return best && best.d <= Math.max(2, Math.floor(flag.length / 3)) ? `--${best.name}` : undefined;
}

export function parseFlags(argv: readonly string[]): ParsedFlags {
  try {
    const { values, positionals } = parseArgs({ args: [...argv], options: FLAGS, strict: true, allowPositionals: true });
    if (positionals.length > 0) throw new UsageError(`Unexpected argument "${positionals[0]}"`, "parspack-audit takes options only; see --help.");
    for (const [flag, version] of Object.entries(FUTURE_FLAGS)) {
      if ((values as Record<string, unknown>)[flag] !== undefined) throw new UsageError(`--${flag} is not available in this version (planned for ${version})`);
    }
    return values as ParsedFlags;
  } catch (error) {
    if (error instanceof UsageError) throw error;
    const message = (error as Error).message;
    const m = /Unknown option '(-{1,2})([^']+)'/.exec(message);
    if (m) {
      const hint = nearest(m[2]!);
      throw new UsageError(`Unknown option ${m[1]}${m[2]}`, hint ? `Did you mean ${hint}?` : "See parspack-audit --help.");
    }
    throw new UsageError(message.split("\n")[0]!);
  }
}

export const HELP = `Usage: parspack-audit [options]

Audit a Parspack account, read-only: security, reliability, cost and hygiene
across Cloud Server, CDN, SSL and Domains (Hosting and PaaS from v0.2).
Unofficial: not affiliated with or endorsed by Parspack.

Scope
  --products <list>          comma-separated: server,cdn,ssl,domain (default: all supported)
  --rules <selectors>        only these rules (ids, globs, tag:, category:, product:, severity:, severity>=)
  --exclude-rules <selectors>

Account
  --profile <name>           saved profile to use (token order: PARSPACK_API_TOKEN, then the profile)
  --label <text>             name shown in reports (default: the profile name)

Configuration
  -c, --config <path>        config file (default: ./.parspack-audit.yml)
  --no-config                ignore the config file
  --threshold <key=value>    override one threshold (repeatable)
  --no-suppressions          ignore the ignore and waivers lists

Output
  -f, --format <format>      terminal | json | markdown | html | sarif | junit
                             (default: terminal on a terminal, json when piped)
  -o, --output <path>        write the report to a file instead of stdout
  --report <format=path>     write an additional report (repeatable)
  --lang <en|fa>             language of html and markdown (default: en)
  --min-severity <level>     show findings at or above this level (display only)
  --max-findings <n>         terminal, markdown: findings shown per severity (default: 20; 0 = all)
  --include-inventory        json: include the normalized resources
  --sarif-anchor <path>      sarif: file that results are attached to
  --quiet                    grade, counts and exit reason only
  --verbose                  add rationale and full evidence
  --no-color

Gates
  --fail-on <level>          exit 10 when a finding at or above this level is open (default: none)
  --min-score <0-100>        exit 11 when the overall score is lower
  --strict                   exit 12 when any selected product was not fully audited

Run
  --concurrency <n>          parallel requests, 1-16 (default: 4)
  --rps <n>                  requests per second, 1-50 (default: 5)
  --max-requests <n>         stop collecting after this many requests (default: 5000)
  --timeout <seconds>        per request (default: 30)
  --deadline <seconds>       whole collection phase (default: 900)
  --inventory-out <path>     save the collected inventory (no secrets) for later runs
  --inventory-in <path>      evaluate a saved inventory; no API calls
  --demo                     evaluate the built-in sample account; no token, no API calls
  --plan                     print the operations that would be called, then exit

Information
  --list-rules               print the rule catalogue (honours --format json|markdown and --lang)
  --explain <RULE-ID>        print one rule: rationale, condition data, remediation, references
  --debug                    log requests to stderr (tokens redacted)
  -V, --version
  -h, --help

Examples
  $ parspack-audit
  $ parspack-audit --products cdn,domain --fail-on high
  $ parspack-audit -f html -o audit.html --lang fa
  $ parspack-audit --report json=audit.json --report sarif=audit.sarif --report junit=audit.xml --quiet
  $ parspack-audit --demo

Exit codes: 0 ok, 1 runtime error, 2 usage or config error, 3 blocked by a safety rule,
4 authentication, 10 findings at or above --fail-on, 11 score below --min-score,
12 incomplete audit with --strict.
`;
