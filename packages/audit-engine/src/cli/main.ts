/** runCli(argv, io): parse flags, resolve options (flags > env > config file > defaults), run, render, exit code. */
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { colorEnabled, PRODUCT_NAMES, PRODUCTS, redact, secretsFromEnv, type Product } from "@parspack/core";
import { DEFAULT_LIMITS, LIMIT_RANGES, defaultThresholds } from "../config/defaults.js";
import { loadConfigFile } from "../config/load.js";
import { applyThresholdFlag, mergeThresholds } from "../config/schema.js";
import { resolveToken } from "../config/token.js";
import { DEMO_LABEL } from "../demo/inventory.js";
import { parseInventory, serializeInventory } from "../inventory/serialize.js";
import { describeRemediation } from "../rules/define.js";
import { RULES, RULES_BY_ID } from "../rules/registry.js";
import { FACT_FIELDS } from "../inventory/model.js";
import { cliCommand } from "../engine/evaluate.js";
import { render } from "../report/index.js";
import { renderTerminal } from "../report/terminal.js";
import { ruleText, strings } from "../report/i18n/index.js";
import { auditPlan, runAudit } from "../run.js";
import { ENGINE_VERSION } from "../version.js";
import {
  AuditAbort,
  FORMATS,
  SEVERITIES,
  SUPPORTED_PRODUCTS,
  UsageError,
  atLeast,
  type Format,
  type Inventory,
  type RenderOptions,
  type Report,
  type ResolvedOptions,
  type Severity,
} from "../types.js";
import { HELP, parseFlags, type ParsedFlags } from "./args.js";
import type { Io } from "./io.js";

export const EXIT = { ok: 0, runtime: 1, usage: 2, safety: 3, auth: 4, findings: 10, score: 11, incomplete: 12 } as const;

// ---------------------------------------------------------------- small parsers

const flagStr = (f: ParsedFlags, k: string): string | undefined => (typeof f[k] === "string" ? (f[k] as string) : undefined);
const flagList = (f: ParsedFlags, k: string): string[] => (Array.isArray(f[k]) ? (f[k] as string[]) : []);
const flagBool = (f: ParsedFlags, k: string): boolean => f[k] === true;

function severityValue(value: string, name: string, allowNone = false): Severity | "none" {
  const v = value.trim().toLowerCase();
  if (allowNone && v === "none") return "none";
  if ((SEVERITIES as readonly string[]).includes(v)) return v as Severity;
  throw new UsageError(`${name} must be one of ${[...SEVERITIES, ...(allowNone ? ["none"] : [])].join(", ")}, got "${value}"`);
}

function intValue(value: string, name: string, min: number, max: number): number {
  const v = value.trim();
  const n = Number(v);
  if (!/^\d+$/.test(v) || n < min || n > max) throw new UsageError(`${name} must be an integer between ${min} and ${max}, got "${value}"`);
  return n;
}

function formatValue(value: string, name: string): Format {
  const v = value.trim().toLowerCase();
  if ((FORMATS as readonly string[]).includes(v)) return v as Format;
  throw new UsageError(`${name} must be one of ${FORMATS.join(", ")}, got "${value}"`);
}

function langValue(value: string, name: string): "en" | "fa" {
  const v = value.trim().toLowerCase();
  if (v === "en" || v === "fa") return v;
  throw new UsageError(`${name} must be en or fa, got "${value}"`);
}

function productsValue(value: string, name: string, strict: boolean): Product[] {
  const wanted = value.split(",").map((p) => p.trim().toLowerCase()).filter(Boolean);
  for (const p of wanted) {
    if (!(PRODUCTS as readonly string[]).includes(p)) throw new UsageError(`${name} has unknown product "${p}"`, `Valid: ${SUPPORTED_PRODUCTS.join(", ")}`);
    if (strict && !(SUPPORTED_PRODUCTS as readonly string[]).includes(p)) {
      throw new UsageError(`${name}: "${p}" is not audited by this version (planned for v0.2)`, `Supported: ${SUPPORTED_PRODUCTS.join(", ")}`);
    }
  }
  const out = SUPPORTED_PRODUCTS.filter((p) => wanted.includes(p));
  if (out.length === 0) throw new UsageError(`${name} selects no supported product`, `Supported: ${SUPPORTED_PRODUCTS.join(", ")}`);
  return out;
}

// ---------------------------------------------------------------- options

export interface OutputOptions {
  format: Format;
  /** True when -f was given (or PARSPACK_AUDIT_FORMAT). */
  formatExplicit: boolean;
  output?: string;
  reports: Array<{ format: Format; path: string }>;
  render: RenderOptions;
  inventoryOut?: string;
}

export interface Resolved {
  options: ResolvedOptions;
  output: OutputOptions;
  token?: string;
}

export function resolveOptions(flags: ParsedFlags, io: Io, now: number): Resolved {
  const env = io.env;
  const explicitConfig = flagStr(flags, "config") ?? (env.PARSPACK_AUDIT_CONFIG?.trim() || undefined);
  const loaded = loadConfigFile({ cwd: io.cwd, now, disabled: flagBool(flags, "no-config"), ...(explicitConfig ? { explicit: explicitConfig } : {}) });
  const file = loaded?.config;

  // products
  let products: Product[] = [...SUPPORTED_PRODUCTS];
  if (flagStr(flags, "products")) products = productsValue(flagStr(flags, "products")!, "--products", true);
  else if (env.PARSPACK_PRODUCTS?.trim()) products = productsValue(env.PARSPACK_PRODUCTS, "PARSPACK_PRODUCTS", false);
  else if (file?.products) products = SUPPORTED_PRODUCTS.filter((p) => file.products!.includes(p));

  // thresholds
  let thresholds = mergeThresholds(defaultThresholds(), file?.thresholds);
  for (const t of flagList(flags, "threshold")) thresholds = applyThresholdFlag(thresholds, t);

  // gates
  const failOnRaw = flagStr(flags, "fail-on") ?? env.PARSPACK_AUDIT_FAIL_ON?.trim();
  const failOn = failOnRaw ? severityValue(failOnRaw, flagStr(flags, "fail-on") ? "--fail-on" : "PARSPACK_AUDIT_FAIL_ON", true) : (file?.failOn ?? "none");
  const minScoreRaw = flagStr(flags, "min-score") ?? env.PARSPACK_AUDIT_MIN_SCORE?.trim();
  const minScore = minScoreRaw ? intValue(minScoreRaw, flagStr(flags, "min-score") ? "--min-score" : "PARSPACK_AUDIT_MIN_SCORE", 0, 100) : (file?.minScore ?? null);
  const strict = flagBool(flags, "strict") || (file?.strict ?? false);

  // limits
  const fl = file?.limits ?? {};
  const lim = (flag: string, key: keyof typeof LIMIT_RANGES, fallback: number): number => {
    const raw = flagStr(flags, flag);
    if (raw !== undefined) return intValue(raw, `--${flag}`, LIMIT_RANGES[key][0], LIMIT_RANGES[key][1]);
    return (fl as Record<string, number | undefined>)[key] ?? fallback;
  };
  // PARSPACK_TIMEOUT_MS (core's variable) is the fallback below --timeout and limits.timeoutSeconds.
  const envTimeout = /^\d+$/.test(env.PARSPACK_TIMEOUT_MS?.trim() ?? "") ? Number(env.PARSPACK_TIMEOUT_MS!.trim()) : undefined;
  const timeoutSeconds = lim("timeout", "timeoutSeconds", Number.NaN);
  const limits = {
    concurrency: lim("concurrency", "concurrency", DEFAULT_LIMITS.concurrency),
    rps: lim("rps", "rps", DEFAULT_LIMITS.rps),
    maxRequests: lim("max-requests", "maxRequests", DEFAULT_LIMITS.maxRequests),
    timeoutMs: Number.isNaN(timeoutSeconds) ? (envTimeout && envTimeout > 0 ? Math.min(envTimeout, 600_000) : DEFAULT_LIMITS.timeoutMs) : timeoutSeconds * 1000,
    deadlineMs: lim("deadline", "deadlineSeconds", DEFAULT_LIMITS.deadlineMs / 1000) * 1000,
  };

  // source
  const demo = flagBool(flags, "demo");
  const inventoryIn = flagStr(flags, "inventory-in");
  if (demo && inventoryIn) throw new UsageError("--demo and --inventory-in cannot be combined");
  let source: ResolvedOptions["source"] = { kind: "api" };
  if (demo) source = { kind: "demo" };
  else if (inventoryIn) {
    const path = isAbsolute(inventoryIn) ? inventoryIn : join(io.cwd, inventoryIn);
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch (error) {
      throw new UsageError(`Cannot read --inventory-in ${inventoryIn}: ${(error as Error).message}`);
    }
    source = { kind: "inventory", inventory: parseInventory(text, inventoryIn) as Inventory };
  }

  // token and label
  let token: string | undefined;
  let profileLabel: string | null = null;
  if (source.kind === "api") {
    const resolved = resolveToken(io, flagStr(flags, "profile"));
    token = resolved.token?.token;
    if (resolved.token?.source === "profile" || flagStr(flags, "profile")) profileLabel = resolved.profile;
  }
  const label = flagStr(flags, "label") ?? file?.label ?? (demo ? DEMO_LABEL : profileLabel);

  const severityOverrides = file?.rules?.severity ?? {};
  const options: ResolvedOptions = {
    products,
    rules: {
      include: flagList(flags, "rules").length > 0 ? flagList(flags, "rules") : (file?.rules?.include ?? []),
      exclude: [...(file?.rules?.exclude ?? []), ...flagList(flags, "exclude-rules")],
      severity: severityOverrides,
    },
    thresholds,
    suppressions: { ignore: file?.ignore ?? [], waivers: file?.waivers ?? [], enabled: !flagBool(flags, "no-suppressions") },
    gates: { failOn, minScore, strict },
    limits,
    source,
    label,
    configFile: loaded?.path ?? null,
    includeInventory: flagBool(flags, "include-inventory"),
  };

  // output
  const formatRaw = flagStr(flags, "format") ?? env.PARSPACK_AUDIT_FORMAT?.trim();
  const format = formatRaw ? formatValue(formatRaw, flagStr(flags, "format") ? "--format" : "PARSPACK_AUDIT_FORMAT") : io.stdout.isTTY ? "terminal" : "json";
  const langRaw = flagStr(flags, "lang") ?? env.PARSPACK_AUDIT_LANG?.trim();
  const lang = langRaw ? langValue(langRaw, flagStr(flags, "lang") ? "--lang" : "PARSPACK_AUDIT_LANG") : "en";
  const reports = flagList(flags, "report").map((r) => {
    const eq = r.indexOf("=");
    if (eq <= 0 || eq === r.length - 1) throw new UsageError(`--report expects format=path, got "${r}"`);
    return { format: formatValue(r.slice(0, eq), "--report format"), path: r.slice(eq + 1) };
  });
  const minSeverity = flagStr(flags, "min-severity") ? (severityValue(flagStr(flags, "min-severity")!, "--min-severity") as Severity) : "info";
  const maxFindings = flagStr(flags, "max-findings") !== undefined ? intValue(flagStr(flags, "max-findings")!, "--max-findings", 0, 100_000) : 20;
  // Same rules as parspack-cli: --no-color, NO_COLOR (wins), FORCE_COLOR, TERM=dumb, then a terminal.
  const color = colorEnabled(env, io.stdout, flagBool(flags, "no-color"));
  const output: OutputOptions = {
    format,
    formatExplicit: Boolean(formatRaw),
    ...(flagStr(flags, "output") ? { output: flagStr(flags, "output")! } : {}),
    reports,
    render: {
      lang,
      color,
      width: io.stdout.columns && io.stdout.columns > 0 ? io.stdout.columns : 100,
      maxFindings,
      minSeverity,
      sarifAnchor: flagStr(flags, "sarif-anchor") ?? loaded?.path ?? ".parspack-audit.yml",
      quiet: flagBool(flags, "quiet"),
      verbose: flagBool(flags, "verbose"),
      failOn,
    },
    ...(flagStr(flags, "inventory-out") ? { inventoryOut: flagStr(flags, "inventory-out")! } : {}),
  };
  return { options, output, ...(token ? { token } : {}) };
}

// ---------------------------------------------------------------- gates

export function exitFor(report: Report, gates: ResolvedOptions["gates"]): { code: number; line?: string } {
  if (gates.failOn !== "none") {
    const failOn = gates.failOn;
    const hit = report.findings.filter((f) => atLeast(f.severity, failOn)).length;
    if (hit > 0) return { code: EXIT.findings, line: `Exit 10: ${hit} finding${hit === 1 ? "" : "s"} at or above --fail-on ${gates.failOn}.` };
  }
  if (gates.minScore !== null) {
    const s = report.summary.score;
    if (s === null || s < gates.minScore) return { code: EXIT.score, line: `Exit 11: score ${s ?? "n/a"} is below --min-score ${gates.minScore}.` };
  }
  if (gates.strict && !report.run.complete) {
    const missing = report.coverage.filter((c) => c.status !== "audited").map((c) => `${PRODUCT_NAMES[c.product]} ${c.status}`);
    return { code: EXIT.incomplete, line: `Exit 12: the audit is incomplete (${missing.join(", ")}) and --strict is set.` };
  }
  return { code: EXIT.ok };
}

// ---------------------------------------------------------------- output helpers

function writeAtomic(io: Io, path: string, content: string): void {
  const full = isAbsolute(path) ? path : join(io.cwd, path);
  const dir = dirname(full);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const tmp = `${full}.${process.pid}.${Date.now()}.tmp`;
  try {
    writeFileSync(tmp, content, "utf8");
    renameSync(tmp, full);
  } catch (error) {
    try {
      unlinkSync(tmp);
    } catch {
      // nothing to clean up
    }
    throw new AuditAbort("runtime", `Cannot write ${path}: ${(error as Error).message}`);
  }
}

function listRules(format: Format, lang: "en" | "fa"): string {
  if (format === "json") {
    const rules = RULES.map((r) => {
      const rem = describeRemediation(r);
      return {
        id: r.id,
        title: r.title,
        severity: r.severity,
        tiered: Boolean(r.tiered),
        category: r.category,
        product: r.product,
        resourceKind: r.resourceKind,
        tags: [...r.tags],
        rationale: r.rationale,
        remediation: rem.text,
        ...(rem.api ? { remediationOperation: rem.api.operation } : {}),
        references: [...r.references],
        since: r.since,
      };
    });
    return `${JSON.stringify(rules, null, 2)}\n`;
  }
  if (format === "markdown") {
    const t = strings(lang);
    const rows = RULES.map((r) => {
      const text = ruleText(r.id, lang, { title: r.title });
      return `| \`${r.id}\` | ${t.severity[r.severity]}${r.tiered ? "*" : ""} | ${t.category_[r.category]} | ${t.product_[r.product]} | ${text.title.replace(/\|/g, "\\|")} |`;
    });
    const body = [`| ${t.rule} | ${t.severity.high === "High" ? "Severity" : "شدت"} | ${t.category} | ${t.product} | ${lang === "fa" ? "عنوان" : "Title"} |`, "| --- | --- | --- | --- | --- |", ...rows].join("\n");
    return lang === "fa" ? `<div dir="rtl">\n\n${body}\n\n</div>\n` : `${body}\n`;
  }
  const w = Math.max(...RULES.map((r) => r.id.length));
  return `${RULES.map((r) => `${r.id.padEnd(w)}  ${(r.severity + (r.tiered ? "*" : "")).padEnd(9)} ${r.category.padEnd(12)} ${r.title}`).join("\n")}\n\n${RULES.length} rules. * = tiered (severity depends on the finding).\n`;
}

function explain(id: string): string {
  const rule = RULES_BY_ID.get(id.trim().toUpperCase());
  if (!rule) throw new UsageError(`Unknown rule "${id}"`, "Run parspack-audit --list-rules to see rule ids.");
  const rem = describeRemediation(rule);
  const facts = (rule.requires ?? []).filter((f) => FACT_FIELDS[rule.resourceKind]?.includes(f));
  const lines = [
    `${rule.id}  ${rule.title}`,
    "",
    `Severity:   ${rule.severity}${rule.tiered ? " (tiered: the finding may raise or lower it)" : ""}`,
    `Category:   ${rule.category}`,
    `Product:    ${PRODUCT_NAMES[rule.product]}`,
    `Checks:     ${rule.resourceKind}`,
    `Tags:       ${rule.tags.join(", ") || "-"}`,
    `Since:      ${rule.since}`,
    "",
    "Why it matters",
    `  ${rule.rationale}`,
    "",
    "Data it reads",
    `  ${rule.resourceKind} resources${facts.length > 0 ? `; required facts: ${facts.join(", ")}` : ""}${rule.requiresProducts?.length ? `; also needs: ${rule.requiresProducts.join(", ")}` : ""}`,
    "",
    "Remediation",
    `  ${rem.text}`,
  ];
  if (rem.api) {
    // Placeholder values (describeRemediation); a curated parspack-cli command names the zone by its domain.
    const zone = rem.api.arguments.zone_uuid === "<zone_uuid>" ? { zone: "ZONE" } : {};
    lines.push(`  ${cliCommand(rem.api.operation, rem.api.arguments, zone).replace(/\bZONE\b/, "<zone>")}`);
  }
  if (rule.references.length > 0) lines.push("", "References", ...rule.references.map((r) => `  ${r}`));
  return `${lines.join("\n")}\n`;
}

function planText(products: readonly Product[], format: Format): string {
  const plan = auditPlan(products);
  if (format === "json") return `${JSON.stringify(plan, null, 2)}\n`;
  const out: string[] = ["Read-only plan: these GET operations are the only ones parspack-audit can call.", ""];
  for (const p of plan) {
    out.push(`${PRODUCT_NAMES[p.product]}`);
    for (const o of p.operations) out.push(`  ${o.method} ${o.operation.padEnd(40)} ${o.per.padEnd(18)} ${o.path}`);
    out.push("");
  }
  return `${out.join("\n")}`;
}

// ---------------------------------------------------------------- main

export async function runCli(argv: readonly string[], io: Io): Promise<number> {
  const secrets = new Set<string>(secretsFromEnv(io.env));
  const scrub = (text: string): string => redact(text, [...secrets]);
  const out = (text: string): void => void io.stdout.write(scrub(text));
  const err = (text: string): void => void io.stderr.write(scrub(text));

  try {
    const flags = parseFlags(argv);
    if (flagBool(flags, "help")) {
      out(HELP);
      return EXIT.ok;
    }
    if (flagBool(flags, "version")) {
      out(`${ENGINE_VERSION}\n`);
      return EXIT.ok;
    }
    const lang = flagStr(flags, "lang") ? langValue(flagStr(flags, "lang")!, "--lang") : "en";
    if (flagBool(flags, "list-rules")) {
      const f = flagStr(flags, "format") ? formatValue(flagStr(flags, "format")!, "--format") : "terminal";
      out(listRules(f, lang));
      return EXIT.ok;
    }
    if (flagStr(flags, "explain") !== undefined) {
      out(explain(flagStr(flags, "explain")!));
      return EXIT.ok;
    }
    if (flagBool(flags, "plan")) {
      const products = flagStr(flags, "products") ? productsValue(flagStr(flags, "products")!, "--products", true) : [...SUPPORTED_PRODUCTS];
      const f = flagStr(flags, "format") ? formatValue(flagStr(flags, "format")!, "--format") : "terminal";
      out(planText(products, f));
      return EXIT.ok;
    }

    const now = io.now ?? Date.now;
    const { options, output, token } = resolveOptions(flags, io, now());
    if (token) secrets.add(token);
    const env = { ...io.env, ...(token ? { PARSPACK_API_TOKEN: token } : {}), ...(flagBool(flags, "debug") ? { PARSPACK_DEBUG: "true" } : {}) };
    const progress = Boolean(io.stderr.isTTY) && !output.render.quiet;
    let inventory: Inventory | undefined;
    const report = await runAudit(env, options, {
      ...(io.fetch ? { fetch: io.fetch } : {}),
      ...(io.sleep ? { sleep: io.sleep } : {}),
      now,
      ...(io.runId ? { runId: io.runId } : {}),
      onInventory: (inv) => (inventory = inv),
      onProgress: (e) => {
        if (progress && e.type === "product") err(`${e.product}: ${e.status}, ${e.resources} resources\n`);
      },
    });

    if (output.inventoryOut && inventory) writeAtomic(io, output.inventoryOut, scrub(serializeInventory(inventory)));
    const gate = exitFor(report, options.gates);
    const renderOpts: RenderOptions = { ...output.render, ...(gate.line ? { exitLine: gate.line } : {}) };

    for (const r of output.reports) writeAtomic(io, r.path, scrub(render(r.format, report, { ...renderOpts, color: false })));
    const toFile = output.output !== undefined;
    if (toFile) writeAtomic(io, output.output!, scrub(render(output.format, report, { ...renderOpts, color: false })));
    if (toFile || (output.reports.length > 0 && !output.formatExplicit)) {
      out(renderTerminal(report, { ...renderOpts, quiet: true }));
    } else {
      out(render(output.format, report, renderOpts));
      if (gate.line && output.format !== "terminal") err(`${gate.line}\n`);
    }
    return gate.code;
  } catch (error) {
    if (error instanceof UsageError) {
      err(`error: ${error.message}\n${error.hint ? `hint: ${error.hint}\n` : ""}`);
      return EXIT.usage;
    }
    if (error instanceof AuditAbort) {
      err(`error: ${error.message}\n`);
      return error.kind === "safety" ? EXIT.safety : error.kind === "auth" ? EXIT.auth : EXIT.runtime;
    }
    err(`error: ${error instanceof Error ? error.message : String(error)}\n`);
    return EXIT.runtime;
  }
}
