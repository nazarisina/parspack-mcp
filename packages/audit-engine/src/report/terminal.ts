/** Terminal reporter (section 9.2): English only, ANSI colour optional, lines fit the width. */
import { PRODUCT_NAMES, PRODUCTS } from "@parspack/core";
import { CATEGORIES, SEVERITIES, atLeast, type Finding, type RenderOptions, type Report, type Severity } from "../types.js";
import { daysUntil, parseDate } from "../rules/helpers/dates.js";
import { EN } from "./i18n/en.js";
import { SUPPORTED_PRODUCTS } from "../types.js";

// ---------------------------------------------------------------- ANSI (local helper, no dependency)
const CODES = { bold: [1, 22], dim: [2, 22], red: [31, 39], yellow: [33, 39], cyan: [36, 39], green: [32, 39] } as const;
type Style = keyof typeof CODES;
export function paint(enabled: boolean, text: string, ...styles: Style[]): string {
  if (!enabled || styles.length === 0) return text;
  return styles.reduce((t, s) => `\x1b[${CODES[s][0]}m${t}\x1b[${CODES[s][1]}m`, text);
}
const SEVERITY_STYLE: Record<Severity, Style[]> = { critical: ["bold", "red"], high: ["red"], medium: ["yellow"], low: ["cyan"], info: ["dim"] };
const GRADE_STYLE: Record<string, Style[]> = { A: ["green"], B: ["green"], C: ["yellow"], D: ["red"], F: ["bold", "red"], "N/A": ["dim"] };
export const stripAnsi = (s: string): string => s.replace(/\x1b\[[0-9;]*m/g, "");

/** Cuts a line to `width` visible characters (ANSI codes kept intact). */
function fit(line: string, width: number): string {
  const visible = stripAnsi(line);
  if ([...visible].length <= width) return line;
  // Rebuild without colour when cutting: simpler and never leaves an open escape sequence.
  return `${[...visible].slice(0, Math.max(1, width - 1)).join("")}…`;
}

const pad = (s: string, n: number): string => s + " ".repeat(Math.max(0, n - [...s].length));
const padStart = (s: string, n: number): string => " ".repeat(Math.max(0, n - [...s].length)) + s;

function header(report: Report): string {
  const date = report.run.startedAt.slice(0, 16).replace("T", " ");
  const parts = ["Parspack audit"];
  if (report.run.label) parts.push(report.run.label);
  parts.push(`${date} UTC`);
  const seconds = Math.round(report.run.durationMs / 1000);
  parts.push(`${report.summary.resources} resources, ${report.run.requests.total} requests, ${seconds} s`);
  return parts.join("  ·  ");
}

export function gradeLine(report: Report, color: boolean): string {
  const s = report.summary;
  const score = s.score === null ? "-" : `${s.score}/100`;
  let line = `  Grade  ${paint(color, pad(s.grade, 4), ...(GRADE_STYLE[s.grade] ?? []))}   Score ${score}`;
  if (report.summary.suppressed > 0 && s.scoreWithoutSuppressions !== null) {
    line += `   (${s.scoreWithoutSuppressions} without ${report.summary.suppressed} suppression${report.summary.suppressed === 1 ? "" : "s"})`;
  }
  if (s.partial) line += "   [partial]";
  return line;
}

export function countsLine(report: Report, color: boolean): string {
  return `  ${SEVERITIES.map((sev) => paint(color, `${report.summary.findings[sev]} ${sev}`, ...SEVERITY_STYLE[sev])).join("   ")}`;
}

function coverageText(report: Report, product: (typeof PRODUCTS)[number]): string {
  const c = report.coverage.find((x) => x.product === product);
  if (!c) return EN.notSelected;
  const status = EN.coverage_[c.status];
  return c.reason && c.status !== "audited" && c.status !== "partial" ? `${status} (${c.reason.replace(/^HTTP /, "")})` : status;
}

function scoreTable(report: Report): string[] {
  const left: string[] = [`  ${pad("Product", 15)}${padStart("Score", 5)}  ${pad("Grade", 8)}`];
  for (const p of PRODUCTS) {
    const s = report.scores.byProduct[p];
    const c = report.coverage.find((x) => x.product === p);
    const audited = c && (c.status === "audited" || c.status === "partial");
    if (s && audited) left.push(`  ${pad(PRODUCT_NAMES[p], 15)}${padStart(s.score === null ? "-" : String(s.score), 5)}  ${pad(s.grade + (s.partial ? "*" : ""), 8)}`);
    else {
      const reason = (SUPPORTED_PRODUCTS as readonly string[]).includes(p) ? coverageText(report, p) : EN.notSelected;
      left.push(`  ${pad(PRODUCT_NAMES[p], 15)}${padStart("-", 5)}  ${reason}`);
    }
  }
  const right: string[] = [`${pad("Category", 13)}${padStart("Score", 5)}  Grade`];
  for (const cat of CATEGORIES) {
    const s = report.scores.byCategory[cat];
    right.push(`${pad(EN.category_[cat], 13)}${padStart(s.score === null ? "-" : String(s.score), 5)}  ${s.grade}`);
  }
  const width = Math.max(...left.map((l) => [...l].length)) + 3;
  return left.map((l, i) => (right[i] ? pad(l, width) + right[i] : l).trimEnd());
}

function fixLine(f: Finding): string {
  return f.remediation.api ? f.remediation.api.cli : f.remediation.text.replace(/\.$/, "");
}

function findingBlock(f: Finding, report: Report, opts: RenderOptions): string[] {
  const color = opts.color;
  const lines = [`  ${paint(color, pad(f.ruleId, 8), "bold")} ${pad(f.resource.name, 20)}  ${f.title}`, `           ${f.message}`];
  if (opts.verbose) {
    const rule = report.rules.find((r) => r.id === f.ruleId);
    if (rule) lines.push(`           ${paint(color, "why:", "dim")} ${rule.rationale}`);
    for (const [k, v] of Object.entries(f.evidence)) lines.push(`           ${paint(color, `${k}:`, "dim")} ${Array.isArray(v) ? v.join(", ") : String(v)}`);
  }
  lines.push(`           ${paint(color, "fix:", "dim")} ${fixLine(f)}`);
  return lines;
}

function footer(report: Report, now: number): string[] {
  const out: string[] = [];
  const cov: string[] = [];
  for (const c of report.coverage) {
    if (c.status !== "audited") cov.push(`${PRODUCT_NAMES[c.product]}: ${EN.coverage_[c.status]}${c.reason ? ` (${c.reason})` : ""}`);
    const plan = c.gaps.filter((g) => g.reason === "plan_limit").length;
    if (plan > 0) cov.push(`${PRODUCT_NAMES[c.product]}: ${plan} check${plan === 1 ? "" : "s"} not available on the current plan`);
  }
  if (cov.length > 0) out.push(`Coverage: ${cov.join(". ")}.`);
  for (const n of report.notEvaluated.filter((x) => x.reason === "insufficient_data")) {
    out.push(`Not evaluated: ${n.ruleId} ${n.resource.name}${n.detail ? ` (${n.detail})` : ""}.`);
  }
  const supp = report.suppressed;
  const parts: string[] = [];
  if (supp.length > 0) {
    const soon = supp.filter((s) => {
      const t = parseDate(s.suppression.expires);
      return t !== undefined && daysUntil(t, now) <= 30;
    }).length;
    parts.push(`Suppressed: ${supp.length}${soon > 0 ? ` (${soon} expire${soon === 1 ? "s" : ""} within 30 days)` : ""}.`);
  }
  const expired = report.notices.filter((n) => n.code === "expired_suppression");
  if (expired.length > 0) {
    const list = expired.map((n) => `${n.data?.rule ?? ""}${n.data?.resource ? ` ${n.data.resource}` : ""}, expired ${n.data?.expires ?? ""}`).join("; ");
    parts.push(`Expired waivers: ${expired.length} (${list}).`);
  }
  if (parts.length > 0) out.push(parts.join(" "));
  for (const n of report.notices.filter((x) => x.code !== "expired_suppression" && x.code !== "plan_limited")) out.push(`Notice: ${n.message}`);
  return out;
}

export function renderTerminal(report: Report, opts: RenderOptions): string {
  const width = Math.max(40, opts.width ?? 100);
  const color = opts.color;
  const lines: string[] = [];
  if (opts.quiet) {
    lines.push(gradeLine(report, color), countsLine(report, color));
    if (opts.exitLine) lines.push(opts.exitLine);
    return `${lines.map((l) => fit(l, width)).join("\n")}\n`;
  }
  lines.push(paint(color, header(report), "bold"), "", gradeLine(report, color), "", ...scoreTable(report), "", countsLine(report, color));
  const shown = report.findings.filter((f) => atLeast(f.severity, opts.minSeverity));
  for (const sev of SEVERITIES) {
    const group = shown.filter((f) => f.severity === sev);
    if (group.length === 0) continue;
    lines.push("", paint(color, `${sev.toUpperCase()} (${group.length})`, ...SEVERITY_STYLE[sev]));
    const max = opts.maxFindings && opts.maxFindings > 0 ? opts.maxFindings : group.length;
    for (const f of group.slice(0, max)) lines.push(...findingBlock(f, report, opts));
    if (group.length > max) lines.push(`  ${EN.more(group.length - max)}`);
  }
  if (report.findings.length === 0) lines.push("", `  ${EN.noFindings}`);
  const foot = footer(report, Date.parse(report.run.startedAt));
  if (foot.length > 0) lines.push("", ...foot);
  if (opts.exitLine) lines.push(opts.exitLine);
  return `${lines.map((l) => fit(l, width)).join("\n")}\n`;
}
