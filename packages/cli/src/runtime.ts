/**
 * Per-invocation state: global options, token, core config, output, and the
 * safety flow every command goes through (deny list, read-only, destructive
 * confirmation, billing quote + confirmation, dry-run).
 */
import {
  buildRequest,
  callApi,
  callRisk,
  ConfigError,
  denyReason,
  extractList,
  listAll,
  loadConfig,
  loadOperations,
  OperationIndex,
  operationsByName,
  redact,
  redactSecretFields,
  RequestError,
  ResolveError,
  SHOW_SECRETS_WARNING,
  type Config,
  type CuratedContext,
  type CuratedOutcome,
  type DryRunRequest,
  type Env,
  type OperationDef,
  type ResolveOutcome,
} from "@parspack/core";
import pc from "picocolors";
import { colorEnabled, stripAnsi } from "./colors.js";
import { formatQuoteDetails } from "./views.js";
import { apiError, authError, CliError, EXIT, safetyError, usageError } from "./errors.js";
import type { Io } from "./io.js";
import { parseFormat, render, renderKeyValue, type Colors, type Column, type OutputFormat } from "./output.js";
import { configPath, readConfig, resolveToken, selectedProfile, type ResolvedToken, type StoredConfig } from "./profiles.js";
import { ask, confirm } from "./prompt.js";
import { applyQuery } from "./query.js";
import { USER_AGENT } from "./version.js";

export interface GlobalOptions {
  output?: string;
  query?: string;
  all?: boolean;
  wait?: boolean;
  dryRun?: boolean;
  yes?: boolean;
  profile?: string;
  products?: string;
  debug?: boolean;
  showSecrets?: boolean;
  color?: boolean;
  timeout?: string;
  token?: string;
  allowDestructive?: boolean;
  allowBilling?: boolean;
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length]!;
}

/** Up to 3 operation ids close to a mistyped one: near spellings first, else the best search hits. */
export function similarOperations(name: string): string[] {
  const lower = name.toLowerCase();
  const near = loadOperations()
    .map((op) => ({ name: op.name, d: editDistance(lower, op.name) }))
    .filter((c) => c.d <= Math.max(2, Math.floor(lower.length / 6)))
    .sort((a, b) => a.d - b.d || a.name.localeCompare(b.name))
    .map((c) => c.name);
  if (near.length > 0) return near.slice(0, 3);
  return new OperationIndex(loadOperations())
    .search(lower.replace(/[_\W]+/g, " "))
    .hits.slice(0, 3)
    .map((h) => h.op.name);
}

/** Thrown to end a command early with a given exit code after output was written (e.g. a dry-run lookup). */
export class Stop extends Error {
  constructor(readonly exitCode: number) {
    super("stop");
  }
}

export interface Quote {
  /** Operation the quote came from. */
  source: string;
  /** Price details to show before asking. */
  details: unknown;
}

export type QuoteFn = (rt: Runtime, args: Record<string, unknown>) => Promise<Quote | undefined>;

export interface ExecuteOptions {
  /** Name of the resource the user must type to confirm a destructive call. */
  target?: string;
  /** What the target is ("VM", "zone"), for the prompt. */
  targetKind?: string;
  /** Price lookup shown before a billable call. */
  quote?: QuoteFn;
}

export interface ExecuteResult {
  data: unknown;
  status: number;
  dryRun?: DryRunRequest;
}

const TRUE = ["true", "1", "yes", "on"];
const envFlag = (env: Env, name: string): boolean => TRUE.includes(env[name]?.trim().toLowerCase() ?? "");
const isObj = (v: unknown): v is Record<string, any> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const ENVELOPE = new Set(["success", "status", "message", "code", "links", "meta", "errors", "error_code"]);

/** The payload of a response: `data`, or the single non-envelope key (`vm`, `zone`, …). */
export function unwrap(body: unknown): unknown {
  if (!isObj(body)) return body;
  if (body.data !== undefined && body.data !== null && typeof body.data === "object") return body.data;
  const payload = Object.keys(body).filter((k) => !ENVELOPE.has(k));
  if (payload.length === 1 && body[payload[0]!] && typeof body[payload[0]!] === "object") return body[payload[0]!];
  return body;
}

/** Body of a dry-run preview with secret-looking fields (passwords, tokens, private keys) masked (core's rule, shared with the MCP server). */
export function redactBody(value: unknown): unknown {
  return redactSecretFields(value);
}

/** Turn MCP-oriented wording in core hints into CLI commands. */
function cliHints(text: string): string {
  return text
    .replace("(for example with a list operation or parspack_find_vm / parspack_find_zone)", "(list them first, e.g. `parspack server vm list` or `parspack cdn zone list`)")
    .replace("Check PARSPACK_API_TOKEN (or PARSPACK_", "Run `parspack login`, or check PARSPACK_API_TOKEN (or PARSPACK_")
    .replace("raise PARSPACK_MAX_RESPONSE_CHARS or narrow the request", "use -o json or narrow the request");
}

export class Runtime {
  readonly format: OutputFormat;
  /** Colors for stdout (data). */
  readonly colors: Colors;
  /** Colors for stderr (messages, prompts). */
  readonly errColors: Colors;
  readonly interactive: boolean;
  readonly dryRun: boolean;
  private storedCache?: StoredConfig;
  private tokenCache?: ResolvedToken | null;
  private configCache?: Config;

  constructor(
    readonly io: Io,
    readonly opts: GlobalOptions,
  ) {
    const stdoutTTY = Boolean(io.stdout.isTTY);
    this.format = parseFormat(opts.output ?? io.env.PARSPACK_OUTPUT, stdoutTTY);
    this.colors = pc.createColors(colorEnabled(io.env, io.stdout, opts.color === false));
    this.errColors = pc.createColors(colorEnabled(io.env, io.stderr, opts.color === false));
    this.interactive = Boolean(io.stdin.isTTY) && !envFlag(io.env, "CI");
    this.dryRun = Boolean(opts.dryRun) || ["true", "1", "yes", "on", "all"].includes(io.env.PARSPACK_DRY_RUN?.trim().toLowerCase() ?? "");
    if (opts.token) {
      this.warn("--token is visible in your shell history and process list; prefer `parspack login` or PARSPACK_API_TOKEN.");
    }
    if (this.showSecrets) this.warn(SHOW_SECRETS_WARNING.replace(/^Warning: /, ""));
  }

  /** --show-secrets or PARSPACK_SHOW_SECRETS: secrets in API responses are printed instead of [REDACTED]. */
  get showSecrets(): boolean {
    return Boolean(this.opts.showSecrets) || envFlag(this.io.env, "PARSPACK_SHOW_SECRETS");
  }

  // ------------------------------------------------------------------ state

  get configFile(): string {
    return configPath(this.io);
  }

  get stored(): StoredConfig {
    this.storedCache ??= readConfig(this.configFile);
    return this.storedCache;
  }

  get profileName(): string {
    return selectedProfile(this.opts.profile, this.io.env, this.stored);
  }

  get token(): ResolvedToken | undefined {
    if (this.tokenCache === undefined) {
      this.tokenCache = resolveToken({ ...(this.opts.token ? { flag: this.opts.token } : {}), env: this.io.env, stored: this.stored, profile: this.profileName }) ?? null;
    }
    return this.tokenCache ?? undefined;
  }

  /** Secrets to scrub from anything printed. */
  get secrets(): string[] {
    const t = this.token?.token;
    return t && t.length >= 4 ? [t] : [];
  }

  get allowDestructive(): boolean {
    return Boolean(this.opts.allowDestructive) || envFlag(this.io.env, "PARSPACK_ALLOW_DESTRUCTIVE");
  }

  get allowBilling(): boolean {
    return Boolean(this.opts.allowBilling) || envFlag(this.io.env, "PARSPACK_ALLOW_BILLING");
  }

  /** Core config: environment + global flags + the resolved token. */
  get config(): Config {
    if (!this.configCache) {
      const env: Env = { ...this.io.env };
      const token = this.token;
      if (token) env.PARSPACK_API_TOKEN = token.token;
      if (this.opts.products) env.PARSPACK_PRODUCTS = this.opts.products;
      if (this.opts.debug) env.PARSPACK_DEBUG = "true";
      env.PARSPACK_SHOW_SECRETS = this.showSecrets ? "true" : "false";
      env.PARSPACK_DRY_RUN = this.dryRun ? "true" : env.PARSPACK_DRY_RUN?.trim().toLowerCase() === "writes" ? "writes" : "false";
      if (this.opts.timeout !== undefined) {
        const seconds = Number(this.opts.timeout);
        if (!Number.isFinite(seconds) || seconds <= 0) throw usageError(`--timeout must be a positive number of seconds, got "${this.opts.timeout}".`);
        env.PARSPACK_TIMEOUT_MS = String(Math.round(seconds * 1000));
      }
      try {
        const base = loadConfig(env, { userAgent: USER_AGENT });
        // The CLI asks before destructive / billable calls itself; core gates
        // (used by multi-step helpers) follow the explicit allowances.
        this.configCache = { ...base, allowDestructive: this.allowDestructive, allowBilling: this.allowBilling };
      } catch (error) {
        if (error instanceof ConfigError) throw usageError(error.message);
        throw error;
      }
    }
    return this.configCache;
  }

  /**
   * Config for lookups (name -> id resolution, reads that a write depends on).
   * In dry-run mode side-effect-free GETs are sent for real so the preview can
   * show the request with the resolved id; anything else stays simulated.
   */
  get lookupConfig(): Config {
    const config = this.config;
    return config.dryRun === "all" ? { ...config, dryRun: "writes" } : config;
  }

  /** Curated-helper context for lookups (see lookupConfig). */
  get lookupCtx(): CuratedContext {
    return { ...this.ctx, config: this.lookupConfig };
  }

  get ctx(): CuratedContext {
    return {
      config: this.config,
      byName: operationsByName(),
      deps: {
        ...(this.io.fetch ? { fetch: this.io.fetch } : {}),
        ...(this.io.sleep ? { sleep: this.io.sleep } : {}),
        ...(this.io.now ? { now: this.io.now } : {}),
      },
      labels: {
        overview: "`parspack overview`",
        listAll: "`parspack call <operation> --all`",
        findZone: "`parspack cdn zone list`",
        wait: "`parspack server action wait`",
        search: "`parspack search`",
        maxPages: "--max-pages",
        sizeLimit: "the output",
      },
    };
  }

  // ----------------------------------------------------------------- output

  get width(): number | undefined {
    return this.io.stdout.isTTY ? Math.max(40, this.io.stdout.columns ?? 120) : undefined;
  }

  /** Print data to stdout in the selected format (after --query). */
  print(data: unknown, view: { columns?: Column[]; emptyText?: string } = {}): void {
    const queried = applyQuery(data, this.opts.query);
    const text = render(queried, {
      format: this.format,
      colors: this.colors,
      ...(this.width ? { width: this.width } : {}),
      ...(view.columns && !this.opts.query ? { columns: view.columns } : {}),
      ...(view.emptyText ? { emptyText: view.emptyText } : {}),
    });
    this.io.stdout.write(`${redact(text, this.secrets)}\n`);
  }

  /** A status line on stderr (never mixed into the data on stdout). */
  info(message: string): void {
    // Messages may be styled with the stdout colors: stderr decides on its own.
    const text = this.errColors.isColorSupported ? message : stripAnsi(message);
    this.io.stderr.write(`${redact(text, this.secrets)}\n`);
  }

  warn(message: string): void {
    this.info(`${this.errColors.yellow("warning:")} ${message}`);
  }

  /**
   * Result of a write: the response body in json / yaml / raw; a one-line
   * confirmation (plus the payload, if any) in table mode.
   */
  printWrite(message: string, result: ExecuteResult, extra?: Record<string, unknown>): void {
    if (this.format !== "table" || this.opts.query) {
      this.print(result.data ?? { ok: true, status: result.status, ...extra });
      return;
    }
    this.io.stdout.write(`${this.colors.green("✓")} ${redact(message, this.secrets)}\n`);
    const payload = unwrap(result.data);
    if (isObj(payload) && Object.keys(payload).length > 0) this.print(payload);
    else if (isObj(result.data) && typeof result.data.message === "string" && result.data.message) this.info(this.colors.dim(result.data.message));
  }

  /** Print what dry-run would send (redacted) and nothing else. */
  printDryRun(requests: DryRunRequest[], note?: string): void {
    const planned = requests.map((r) => (r.body === undefined ? r : { ...r, body: redactBody(r.body) }));
    if (this.format === "table") {
      const lines = [this.colors.yellow("DRY RUN: nothing was sent.") + (note ? ` ${note}` : "")];
      for (const req of planned) {
        lines.push("", `${this.colors.bold(req.method)} ${req.url}`);
        for (const [k, v] of Object.entries(req.headers)) lines.push(`  ${k}: ${v}`);
        if (req.body !== undefined) lines.push("", JSON.stringify(req.body, null, 2).replace(/^/gm, "  "));
      }
      this.io.stdout.write(`${redact(lines.join("\n"), this.secrets)}\n`);
      return;
    }
    const value = planned.length === 1 ? { dry_run: true, ...(note ? { note } : {}), request: planned[0] } : { dry_run: true, ...(note ? { note } : {}), requests: planned };
    this.print(value);
  }

  // -------------------------------------------------------------- operations

  op(name: string): OperationDef {
    const op = operationsByName().get(name.trim());
    if (!op) {
      const close = similarOperations(name.trim());
      throw usageError(`Unknown operation "${name}".${close.length > 0 ? ` Did you mean ${close.join(", ")}?` : ""}`, "Find operation ids with `parspack search <keywords>`.");
    }
    return op;
  }

  /** Deny list, enabled products and read-only mode: checked before anything else, also in dry-run. */
  assertAllowed(op: OperationDef): void {
    const denied = denyReason(op, this.config);
    if (denied) throw safetyError(`${op.name} is blocked: ${denied}.`);
    if (!this.config.products.includes(op.product)) {
      throw safetyError(`${op.name} is blocked: product "${op.product}" is not enabled (--products / PARSPACK_PRODUCTS).`);
    }
    if (this.config.readOnly && !op.readOnly) {
      throw safetyError(`${op.name} is blocked: PARSPACK_READ_ONLY=true allows only side-effect-free GET operations.`);
    }
  }

  /** Destructive / billable confirmation. Read-only operations never prompt. */
  async confirmRisk(op: OperationDef, args: Record<string, unknown>, options: ExecuteOptions): Promise<void> {
    const risk = callRisk(op, args);
    if (!risk.destructive && !risk.billable) return;
    if (risk.billable) await this.showQuote(op, args, options.quote);
    const kinds = [risk.destructive ? "destructive" : "", risk.billable ? "billable" : ""].filter(Boolean).join(" and ");
    const allowed = (!risk.destructive || this.allowDestructive) && (!risk.billable || this.allowBilling);
    if (this.opts.yes && allowed) return;
    if (!this.interactive) {
      const needs = [risk.destructive ? "--allow-destructive (or PARSPACK_ALLOW_DESTRUCTIVE=true)" : "", risk.billable ? "--allow-billing (or PARSPACK_ALLOW_BILLING=true)" : ""]
        .filter(Boolean)
        .join(" and ");
      throw safetyError(
        `${op.name} is ${kinds}; refusing to run without confirmation in non-interactive mode.`,
        `Pass --yes together with ${needs}, or run it in a terminal to confirm interactively. Preview it with --dry-run.`,
      );
    }
    const c = this.errColors;
    if (risk.destructive) {
      const expected = (options.target ?? op.name).trim();
      const what = options.targetKind ? `${options.targetKind} ${c.bold(expected)}` : c.bold(expected);
      this.io.stderr.write(`${c.red("DESTRUCTIVE:")} ${op.summary} (${op.method} ${op.path}) on ${what}. This cannot be undone.\n`);
      const answer = await ask(this.io.stdin, this.io.stderr, `Type ${c.bold(expected)} to confirm: `);
      if (answer !== expected) throw safetyError("Confirmation did not match; nothing was done.");
    }
    if (risk.billable) {
      if (!(await confirm(this.io.stdin, this.io.stderr, `${c.yellow("BILLABLE:")} ${op.summary} spends money on your Parspack account. Continue?`))) {
        throw safetyError("Cancelled; nothing was ordered.");
      }
    }
  }

  private async showQuote(op: OperationDef, args: Record<string, unknown>, quoteFn: QuoteFn | undefined): Promise<void> {
    const c = this.errColors;
    if (!quoteFn) {
      this.info(c.dim(`No price endpoint for ${op.name}; check the price in the Parspack panel.`));
      return;
    }
    let quote: Quote | undefined;
    try {
      quote = await quoteFn(this, args);
    } catch (error) {
      this.warn(`Could not fetch a price quote: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
      return;
    }
    if (!quote) {
      this.info(c.dim("No matching price found; check the price in the Parspack panel."));
      return;
    }
    const body = renderKeyValue(formatQuoteDetails(quote.details), { colors: c });
    this.info(`${c.bold("Price quote")} ${c.dim(`(${quote.source})`)}\n${body}`);
  }

  /** Map a failed API call to a CLI error with the right exit code. */
  failure(op: OperationDef, status: number, error: string | undefined): CliError {
    const message = cliHints(redact(error ?? `${op.name}: request failed`, this.secrets));
    if (status === 0 && /No credentials|cannot be sent in an HTTP header/.test(message)) {
      return authError(message.split("\n")[0]!, "Run `parspack login`, set PARSPACK_API_TOKEN, or pass --profile.");
    }
    if (status === 0 && /(Missing required argument|Path parameter|Invalid value for path parameter|Header parameter|Invalid value for header parameter|must be an http)/.test(message)) {
      return usageError(message, `See \`parspack describe ${op.name}\` for the parameters.`);
    }
    if (status === 401) return authError(message);
    // A 403 that core recognises as a plan limit or a validation rule is not an authentication problem.
    if (status === 403 && !/Not available on this zone's CDN plan|is a validation rule, not a token permission problem/.test(message)) return authError(message);
    return apiError(message);
  }

  /** Run one operation with the full safety flow. */
  async execute(name: string, args: Record<string, unknown>, options: ExecuteOptions = {}): Promise<ExecuteResult> {
    const op = this.op(name);
    this.assertAllowed(op);
    if (!this.dryRun) {
      // Reject bad arguments / missing credentials before showing a quote and asking to confirm.
      try {
        buildRequest(op, args, this.config);
      } catch (error) {
        if (error instanceof RequestError) throw this.failure(op, 0, `${op.name}: ${error.message}`);
        throw error;
      }
      await this.confirmRisk(op, args, options);
    }
    const res = await callApi(op, args, this.config, {
      ...(this.io.fetch ? { fetch: this.io.fetch } : {}),
      ...(this.io.sleep ? { sleep: this.io.sleep } : {}),
    });
    if (res.dryRun) return { data: null, status: 0, dryRun: res.dryRun };
    if (!res.ok) throw this.failure(op, res.status, res.error);
    return { data: res.data, status: res.status };
  }

  /** Run and print a dry run when simulated; returns undefined in that case. */
  async run(name: string, args: Record<string, unknown>, options: ExecuteOptions = {}): Promise<ExecuteResult | undefined> {
    const result = await this.execute(name, args, options);
    if (result.dryRun) {
      this.printDryRun([result.dryRun]);
      return undefined;
    }
    return result;
  }

  /**
   * A read-only call that skips prompts (quotes, lookups); the deny list still
   * applies. Side-effect-free GETs are sent even in dry-run mode; anything else
   * is simulated and returns undefined.
   */
  async read(name: string, args: Record<string, unknown>): Promise<unknown> {
    const op = this.op(name);
    const denied = denyReason(op, this.config);
    if (denied) throw safetyError(`${op.name} is blocked: ${denied}.`);
    const res = await callApi(op, args, this.lookupConfig, {
      ...(this.io.fetch ? { fetch: this.io.fetch } : {}),
      ...(this.io.sleep ? { sleep: this.io.sleep } : {}),
    });
    if (res.dryRun) return undefined;
    if (!res.ok) throw this.failure(op, res.status, res.error);
    return res.data;
  }

  /**
   * List items of a list operation: one page, or every page with --all.
   * Prints the dry run and stops when simulated.
   */
  async list(name: string, args: Record<string, unknown> = {}, options: { maxPages?: number } = {}): Promise<{ items: unknown[]; body?: unknown; complete: boolean }> {
    const op = this.op(name);
    this.assertAllowed(op);
    if (this.opts.all && op.pagination) {
      const out = await listAll(this.ctx, op, args, options.maxPages ?? 100);
      if (out.dryRun) {
        this.printDryRun([out.dryRun], "With --all the request repeats with the next page number until the last page.");
        throw new Stop(EXIT.OK);
      }
      if (!out.ok) throw this.failure(op, out.status ?? 0, out.error);
      if (out.error) this.warn(`Stopped after ${out.pages} page(s): ${out.error.split("\n")[0]}`);
      return { items: out.items, complete: out.complete };
    }
    const res = await this.execute(name, args);
    if (res.dryRun) {
      this.printDryRun([res.dryRun]);
      throw new Stop(EXIT.OK);
    }
    const list = extractList(res.data);
    const info = list ? undefined : res.data;
    if (op.pagination && !this.opts.all && list && list.items.length > 0) {
      const body = res.data as Record<string, any>;
      const more =
        Boolean(body?.links?.pages?.next) ||
        Boolean(body?.links?.next) ||
        (body?.meta?.current_page !== undefined && body?.meta?.last_page !== undefined && body.meta.current_page < body.meta.last_page) ||
        (body?.data?.current_page !== undefined && body?.data?.last_page !== undefined && body.data.current_page < body.data.last_page);
      if (more) this.info(this.colors.dim("More results are available: add --all to fetch every page."));
    }
    return { items: list?.items ?? (Array.isArray(info) ? info : []), body: res.data, complete: true };
  }

  /**
   * Resolve a name to an id. The lookup is read-only, so it is sent for real
   * even in dry-run mode; the caller then previews the request with the
   * resolved id. A failed lookup in dry-run mode says so explicitly.
   */
  async resolve<T extends Record<string, any>>(resolver: (ctx: CuratedContext, input: string) => Promise<ResolveOutcome<T>>, input: string) {
    let outcome: ResolveOutcome<T>;
    const prefix = this.dryRun ? `Dry run: could not resolve "${input}", so nothing can be previewed. ` : "";
    try {
      outcome = await resolver(this.lookupCtx, input);
    } catch (error) {
      if (error instanceof ResolveError) {
        const code = error.kind === "ambiguous" ? EXIT.USAGE : error.kind === "blocked" ? EXIT.SAFETY : error.httpStatus === 401 || error.httpStatus === 403 ? EXIT.AUTH : EXIT.API;
        const message = prefix + cliHints(redact(error.message, this.secrets));
        if (/No credentials/.test(message)) throw authError(message.split("\n")[0]!, "Run `parspack login`, set PARSPACK_API_TOKEN, or pass --profile. Or pass an id instead of a name to preview without a lookup.");
        throw new CliError(message, code, undefined, error.candidates.length > 0 ? { candidates: error.candidates } : undefined);
      }
      if (error instanceof CliError && prefix) throw new CliError(prefix + error.message, error.exitCode, error.hint, error.details);
      throw error;
    }
    if (outcome.kind === "dry_run") {
      // Only reachable when the lookup itself is not a plain GET (should not happen).
      this.printDryRun(outcome.planned, `${outcome.note} Pass an id instead of a name to preview the request itself.`);
      throw new Stop(EXIT.OK);
    }
    if (this.dryRun && outcome.lookedUp) this.info(this.colors.dim(`Resolved "${input}" to id ${outcome.id} (read-only lookup sent).`));
    return outcome;
  }

  /** Handle a core curated outcome: print dry runs, raise errors, return the result. */
  outcome(outcome: CuratedOutcome, errorPrefix = ""): Record<string, any> {
    if (outcome.status === "dry_run") {
      this.printDryRun(outcome.planned, outcome.note);
      throw new Stop(EXIT.OK);
    }
    if (outcome.status === "error") {
      const message = errorPrefix + cliHints(redact(outcome.message, this.secrets));
      if (outcome.blocked) throw safetyError(message);
      if (/No credentials/.test(message)) throw authError(message.split("\n")[0]!, "Run `parspack login`, set PARSPACK_API_TOKEN, or pass --profile.");
      if (outcome.httpStatus === 401 || outcome.httpStatus === 403) throw authError(message);
      throw apiError(message);
    }
    return outcome.result;
  }
}
