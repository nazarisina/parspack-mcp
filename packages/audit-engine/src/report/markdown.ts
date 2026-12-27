/** Markdown reporter (section 9.3): GitHub-flavoured, English or Persian (RTL wrapper). */
import { PRODUCTS } from "@parspack/core";
import { CATEGORIES, SEVERITIES, atLeast, type Finding, type RenderOptions, type Report, type Score } from "../types.js";
import { ruleText, strings, type Lang } from "./i18n/index.js";

/** Escapes a table cell: pipes, newlines and HTML-significant characters. */
export function cell(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
/** Inline code that survives backticks inside the value. */
export function code(text: string): string {
  const t = text.replace(/\r?\n/g, " ");
  if (!t.includes("`")) return `\`${t}\``;
  return `\`\` ${t} \`\``;
}
const fmtScore = (s: Score | undefined): string => (s && s.score !== null ? String(s.score) : "-");

function remediationText(f: Finding, lang: Lang): string {
  if (lang === "en") return f.remediation.text;
  return ruleText(f.ruleId, "fa", { title: f.title, remediation: f.remediation.text }).remediation;
}

export function renderMarkdown(report: Report, opts: RenderOptions): string {
  const lang: Lang = opts.lang;
  const t = strings(lang);
  const out: string[] = [];
  const s = report.summary;
  const title = (f: { ruleId: string; title: string }): string => ruleText(f.ruleId, lang, { title: f.title }).title;

  out.push(`# ${t.reportTitle}${report.run.label ? `: ${code(report.run.label)}` : ""}`, "");
  out.push(`> ${t.disclaimer}`, "");
  const scoreText = s.score === null ? "-" : `${s.score}/100`;
  let gradeLine = `**${t.grade}: ${s.grade}** · ${t.score}: ${scoreText}`;
  if (s.suppressed > 0 && s.scoreWithoutSuppressions !== null) gradeLine += ` (${s.scoreWithoutSuppressions} ${t.withoutSuppressions})`;
  gradeLine += ` · ${t.generated}: ${code(report.run.startedAt.replace(/\.\d{3}Z$/, "Z"))} · ${t.source}: ${t.sourceName[report.run.source]}`;
  out.push(gradeLine, "");
  if (s.partial) out.push(`_${t.partialNote}_`, "");

  out.push(`## ${t.scores}`, "", `| ${t.product} | ${t.score} | ${t.grade} |`, "| --- | ---: | --- |");
  for (const p of PRODUCTS) {
    const sc = report.scores.byProduct[p];
    const cov = report.coverage.find((c) => c.product === p);
    if (!cov) continue;
    const ok = cov.status === "audited" || cov.status === "partial";
    out.push(`| ${t.product_[p]} | ${ok ? fmtScore(sc) : "-"} | ${ok ? `${sc?.grade ?? "N/A"}${sc?.partial ? "*" : ""}` : t.coverage_[cov.status]} |`);
  }
  out.push("", `| ${t.category} | ${t.score} | ${t.grade} |`, "| --- | ---: | --- |");
  for (const c of CATEGORIES) out.push(`| ${t.category_[c]} | ${fmtScore(report.scores.byCategory[c])} | ${report.scores.byCategory[c].grade} |`);
  out.push("");

  out.push(`## ${t.counts}`, "", `| ${SEVERITIES.map((x) => t.severity[x]).join(" | ")} |`, `| ${SEVERITIES.map(() => "---:").join(" | ")} |`);
  out.push(`| ${SEVERITIES.map((x) => s.findings[x]).join(" | ")} |`, "");

  out.push(`## ${t.findings}`, "");
  const shown = report.findings.filter((f) => atLeast(f.severity, opts.minSeverity));
  if (shown.length === 0) out.push(t.noFindings, "");
  for (const sev of SEVERITIES) {
    const group = shown.filter((f) => f.severity === sev);
    if (group.length === 0) continue;
    const max = opts.maxFindings && opts.maxFindings > 0 ? opts.maxFindings : group.length;
    out.push(`### ${t.severity[sev]} (${group.length})`, "", `| ${t.rule} | ${t.resource} | ${t.finding} | ${t.fix} |`, "| --- | --- | --- | --- |");
    for (const f of group.slice(0, max)) {
      const fix = f.remediation.api ? code(f.remediation.api.cli) : cell(remediationText(f, lang));
      out.push(`| ${code(f.ruleId)} ${cell(title(f))} | ${code(f.resource.name)} | ${cell(f.message)} | ${fix} |`);
    }
    if (group.length > max) out.push(`| | | ${t.more(group.length - max)} | |`);
    out.push("");
    if (opts.verbose) {
      for (const f of group.slice(0, max)) {
        const rt = ruleText(f.ruleId, lang, { title: f.title, remediation: f.remediation.text });
        out.push(`<details><summary>${code(f.ruleId)} ${code(f.resource.name)}</summary>`, "");
        out.push(`**${t.rationale}:** ${cell(rt.rationale)}`, "");
        out.push(`**${t.remediation}:** ${cell(remediationText(f, lang))}`, "");
        if (f.remediation.api) out.push("```sh", f.remediation.api.cli, "```", "");
        const ev = Object.entries(f.evidence);
        if (ev.length > 0) {
          out.push(`| ${t.evidence} | |`, "| --- | --- |");
          for (const [k, v] of ev) out.push(`| ${code(k)} | ${code(Array.isArray(v) ? v.join(", ") : String(v))} |`);
          out.push("");
        }
        out.push(`<sub>fingerprint ${code(f.fingerprint)}</sub>`, "", "</details>", "");
      }
    }
  }

  out.push(`## ${t.coverage}`, "", `| ${t.product} | ${t.status} | ${t.resources} | ${t.gaps} |`, "| --- | --- | ---: | ---: |");
  for (const c of report.coverage) {
    out.push(`| ${t.product_[c.product]} | ${t.coverage_[c.status]}${c.reason ? ` (${code(c.reason)})` : ""} | ${c.resources} | ${c.gaps.length} |`);
  }
  out.push("");
  const unknown = report.notEvaluated.filter((n) => n.reason === "insufficient_data");
  if (unknown.length > 0) {
    out.push(`**${t.notEvaluated}**`, "");
    for (const n of unknown) out.push(`- ${code(n.ruleId)} ${code(n.resource.name)}${n.detail ? `: ${cell(n.detail)}` : ""}`);
    out.push("");
  }

  if (report.suppressed.length > 0) {
    out.push(`## ${t.suppressed} (${report.suppressed.length})`, "", `| ${t.rule} | ${t.resource} | ${t.suppressionType} | ${t.reason} | ${t.expires} |`, "| --- | --- | --- | --- | --- |");
    for (const f of report.suppressed) {
      out.push(`| ${code(f.ruleId)} | ${code(f.resource.name)} | ${f.suppression.type} | ${cell(f.suppression.reason)} | ${code(f.suppression.expires)} |`);
    }
    out.push("");
  }
  if (report.notices.length > 0) {
    out.push(`## ${t.notices}`, "");
    for (const n of report.notices) out.push(`- ${code(n.code)} ${cell(n.message)}`);
    out.push("");
  }
  out.push("---", "", `<sub>${t.toolVersion(report.tool.version)} · ${report.tool.rules} rules · ${t.disclaimer}</sub>`, "");

  const body = out.join("\n");
  return lang === "fa" ? `<div dir="rtl">\n\n${body}\n</div>\n` : body;
}
