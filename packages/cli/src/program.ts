/** The commander tree and the top-level runner (error -> exit code mapping). */
import { redact, secretsFromEnv } from "@parspack/core";
import { Command, CommanderError, Option } from "commander";
import { registerAccount } from "./commands/account.js";
import { registerCdn } from "./commands/cdn.js";
import type { CliContext } from "./commands/common.js";
import { complete, registerCompletion } from "./commands/completion.js";
import { registerGeneric } from "./commands/generic.js";
import { registerDomain, registerHosting, registerPaas, registerSsl } from "./commands/products.js";
import { registerServer } from "./commands/server.js";
import { colorEnabled } from "./colors.js";
import { CliError, EXIT } from "./errors.js";
import type { Io } from "./io.js";
import { Stop } from "./runtime.js";
import { VERSION } from "./version.js";

export const DISCLAIMER = "Unofficial: parspack-cli is a community project, not affiliated with or endorsed by Parspack.";

export function buildProgram(cli: CliContext): Command {
  const { io } = cli;
  const program = new Command("parspack");
  // Settings that subcommands inherit must be set before they are added.
  program
    .exitOverride()
    .configureOutput({
      // Commander echoes arguments in its errors ("unknown option '--x=…'"): scrub known secrets.
      writeOut: (s) => void io.stdout.write(redact(s, cli.secrets ?? [])),
      writeErr: (s) => void io.stderr.write(redact(s, cli.secrets ?? [])),
      getOutHelpWidth: () => io.stdout.columns ?? 100,
      getErrHelpWidth: () => io.stderr.columns ?? 100,
      // Commander strips styling unless the stream has colors: decide like the rest of the CLI
      // (its default looks at the real process streams, not ours).
      getOutHasColors: () => colorEnabled(io.env, io.stdout, cli.noColor),
      getErrHasColors: () => colorEnabled(io.env, io.stderr, cli.noColor),
    })
    .configureHelp({ showGlobalOptions: true, sortSubcommands: false })
    .showSuggestionAfterError(true);

  program
    .description(`Command-line client for the Parspack API: Cloud Server, CDN, SSL, Domains, Hosting and PaaS.\n${DISCLAIMER}`)
    .version(VERSION, "-V, --version", "print the version")
    .helpOption("-h, --help", "show help")
    .addOption(new Option("-o, --output <format>", "output format (default: table on a terminal, json when piped)").choices(["table", "json", "yaml", "raw"]))
    .option("-q, --query <expr>", "JMESPath-style filter applied to the result, e.g. 'name' (on a list: each item's name), '[0].name'")
    .option("--all", "fetch every page of list results")
    .option("--wait", "wait for actions to finish")
    .option("--dry-run", "print the requests instead of sending them")
    .option("-y, --yes", "skip confirmations (needs --allow-destructive / --allow-billing for risky calls)")
    .option("--allow-destructive", "allow destructive calls without a prompt (with --yes)")
    .option("--allow-billing", "allow calls that spend money without a prompt (with --yes)")
    .option("--profile <name>", "use this saved profile")
    .option("--products <list>", "comma-separated products to enable (default: all)")
    .option("--timeout <seconds>", "HTTP timeout per request")
    .option("--token <token>", "API token (visible in shell history; prefer `parspack login`)")
    .option("--debug", "log requests to stderr (tokens redacted)")
    .option("--show-secrets", "print secrets from API responses (private keys, passwords) instead of [REDACTED]")
    .option("--no-color", "disable colors");
  program.addHelpText(
    "after",
    `
Examples:
  $ parspack login
  $ parspack overview
  $ parspack server vm list
  $ parspack cdn dns upsert example.com www A 203.0.113.10
  $ parspack search dns record
  $ parspack call server_list_all_vms --all -o json

Exit codes: 0 ok, 1 API error, 2 usage error, 3 blocked by a safety rule, 4 authentication.
Docs: https://github.com/nazarisina/parspack-mcp/tree/main/packages/cli#readme
`,
  );

  registerAccount(cli, program);
  registerGeneric(cli, program);
  registerServer(cli, program);
  registerCdn(cli, program);
  registerSsl(cli, program);
  registerDomain(cli, program);
  registerHosting(cli, program);
  registerPaas(cli, program);
  registerCompletion(cli, program);
  return program;
}

/** Option names that suggest a secret value (for options the CLI does not know, e.g. a misspelled --tokn). */
const SECRET_OPTION = /tok|secret|pass|pwd|key|auth|cred/i;

function knownOptionNames(program: Command): Set<string> {
  const names = new Set<string>();
  const walk = (cmd: Command): void => {
    for (const o of cmd.options) for (const n of [o.long, o.short]) if (n) names.add(n);
    cmd.commands.forEach(walk);
  };
  walk(program);
  return names;
}

/**
 * Secrets we can know without a runtime: every PARSPACK_* token / key / secret
 * in the environment, --token values, and the values of unknown options whose
 * name looks like a secret (`--tokn=…`, `--api-key …`): commander echoes
 * unknown options in its error message.
 */
function knownSecrets(argv: readonly string[], io: Io, program: Command): string[] {
  const out: string[] = [...secretsFromEnv(io.env)];
  const known = knownOptionNames(program);
  const end = argv.indexOf("--");
  (end >= 0 ? argv.slice(0, end) : argv).forEach((a, i) => {
    const next = argv[i + 1];
    if (a === "--token" && next) out.push(next);
    if (a.startsWith("--token=")) out.push(a.slice(8));
    const m = /^(--?[^=\s]+)(?:=(.*))?$/s.exec(a);
    if (!m || known.has(m[1]!) || !SECRET_OPTION.test(m[1]!)) return;
    if (m[2] !== undefined) out.push(m[2]);
    else if (next && !next.startsWith("-")) out.push(next);
  });
  return out.filter((s) => s.length >= 4);
}

/** Run the CLI; resolves to the process exit code. */
export async function run(argv: readonly string[], io: Io): Promise<number> {
  const noColorFlag = argv.includes("--no-color");
  const cli: CliContext = { io, examples: new Map(), secrets: [], noColor: noColorFlag };
  const program = buildProgram(cli);
  const secrets = knownSecrets(argv, io, program);
  cli.secrets = secrets;
  if (argv[0] === "__complete") {
    const index = Number(argv[1]);
    const words = argv.slice(2);
    for (const c of complete(program, Number.isInteger(index) && index >= 0 ? index : words.length, words)) io.stdout.write(`${c}\n`);
    return EXIT.OK;
  }
  const red = (s: string): string => (colorEnabled(io.env, io.stderr, noColorFlag) ? `\x1b[31m${s}\x1b[39m` : s);
  try {
    await program.parseAsync([...argv], { from: "user" });
    return EXIT.OK;
  } catch (error) {
    if (error instanceof CommanderError) {
      if (error.code === "commander.helpDisplayed" || error.code === "commander.version" || error.exitCode === 0) return EXIT.OK;
      return EXIT.USAGE;
    }
    if (error instanceof Stop) return error.exitCode;
    if (error instanceof CliError) {
      io.stderr.write(`${red("error:")} ${redact(error.message, secrets)}\n`);
      const candidates = (error.details as { candidates?: Record<string, unknown>[] } | undefined)?.candidates;
      if (candidates && candidates.length > 0) {
        for (const c of candidates.slice(0, 10)) io.stderr.write(`  - ${redact(Object.values(c).filter((v) => v !== undefined && v !== null).join("  "), secrets)}\n`);
      }
      if (error.hint) io.stderr.write(`${redact(error.hint, secrets)}\n`);
      return error.exitCode;
    }
    const message = error instanceof Error ? error.message : String(error);
    io.stderr.write(`${red("error:")} ${redact(message, secrets)}\n`);
    if (argv.includes("--debug") && error instanceof Error && error.stack) io.stderr.write(`${redact(error.stack, secrets)}\n`);
    return EXIT.API;
  }
}
