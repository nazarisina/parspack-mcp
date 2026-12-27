/** JUnit XML reporter (section 9.6). */
import { PRODUCT_NAMES, PRODUCTS } from "@parspack/core";
import { atLeast, type Finding, type RenderOptions, type Report, type Severity } from "../types.js";

/** XML text escaping; control characters (except tab, LF, CR) removed. */
export function xml(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const line = (f: Finding): string =>
  `${f.resource.key}: ${f.message}\n  fix: ${f.remediation.api ? f.remediation.api.cli : f.remediation.text}`;

export function renderJunit(report: Report, opts: Pick<RenderOptions, "failOn">): string {
  const threshold: Severity = opts.failOn && opts.failOn !== "none" ? opts.failOn : "low";
  const suites: string[] = [];
  let totalTests = 0;
  let totalFailures = 0;
  let totalSkipped = 0;
  for (const product of PRODUCTS.filter((p) => report.run.products.includes(p))) {
    const rules = report.rules.filter((r) => r.product === product);
    const cases: string[] = [];
    let failures = 0;
    let skipped = 0;
    for (const r of rules) {
      const name = xml(`${r.id} ${r.title}`);
      const classname = `parspack.${r.product}.${r.category}`;
      const open = report.findings.filter((f) => f.ruleId === r.id);
      const failing = open.filter((f) => atLeast(f.severity, threshold));
      const below = open.filter((f) => !atLeast(f.severity, threshold));
      const supp = report.suppressed.filter((f) => f.ruleId === r.id);
      const notEval = report.notEvaluated.filter((n) => n.ruleId === r.id);
      let body = "";
      if (failing.length > 0) {
        failures++;
        const worst = failing.map((f) => f.severity).sort((a, b) => (atLeast(a, b) ? -1 : 1))[0]!;
        body = `\n      <failure message="${failing.length} resource(s)" type="${worst}">${xml(failing.map(line).join("\n"))}</failure>`;
        if (below.length > 0) body += `\n      <system-out>${xml(below.map(line).join("\n"))}</system-out>`;
      } else if (below.length > 0) {
        body = `\n      <system-out>${xml(below.map(line).join("\n"))}</system-out>`;
      } else if (supp.length > 0 && r.checks.pass === 0) {
        skipped++;
        body = `\n      <skipped message="${xml(`suppressed: ${[...new Set(supp.map((s) => s.suppression.reason))].join("; ")}`)}"/>`;
      } else if (r.checks.pass === 0 && r.checks.fail === 0 && r.checks.suppressed === 0 && notEval.length > 0) {
        skipped++;
        body = `\n      <skipped message="${xml(`not evaluated: ${[...new Set(notEval.map((n) => n.reason))].join(", ")}`)}"/>`;
      }
      cases.push(`    <testcase name="${name}" classname="${classname}" time="0">${body}${body ? "\n    " : ""}</testcase>`);
    }
    totalTests += rules.length;
    totalFailures += failures;
    totalSkipped += skipped;
    suites.push(
      `  <testsuite name="${xml(PRODUCT_NAMES[product])}" tests="${rules.length}" failures="${failures}" errors="0" skipped="${skipped}" time="0" timestamp="${report.run.startedAt.replace(/\.\d{3}Z$/, "")}">\n${cases.join("\n")}${cases.length ? "\n" : ""}  </testsuite>`,
    );
  }
  const time = (report.run.durationMs / 1000).toFixed(3);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="parspack-audit" tests="${totalTests}" failures="${totalFailures}" errors="0" skipped="${totalSkipped}" time="${time}">\n${suites.join("\n")}${suites.length ? "\n" : ""}</testsuites>\n`;
}
