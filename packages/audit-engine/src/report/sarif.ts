/** SARIF 2.1.0 reporter (section 9.5) for GitHub code scanning. */
import type { Finding, RenderOptions, Report, Severity } from "../types.js";
import { INFORMATION_URI, RULES_DOC_URI } from "../version.js";
import { RULES_BY_ID } from "../rules/registry.js";
import { describeRemediation } from "../rules/define.js";

export const SARIF_SCHEMA = "https://json.schemastore.org/sarif-2.1.0.json";
const LEVEL: Record<Severity, { level: "error" | "warning" | "note"; score: string }> = {
  critical: { level: "error", score: "9.5" },
  high: { level: "error", score: "8.0" },
  medium: { level: "warning", score: "5.5" },
  low: { level: "note", score: "3.0" },
  info: { level: "note", score: "0.0" },
};

/** "Minimum TLS version is below 1.2" -> "MinimumTlsVersionIsBelow12". */
export function pascalCase(title: string): string {
  return title
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join("");
}

/** Anchor of a rule's section in docs/en/rules.md (GitHub heading slug of "SRV-001: Title"). */
export function ruleAnchor(id: string, title: string): string {
  return `${id}-${title}`
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, "")
    .replace(/ /g, "-");
}

export function renderSarif(report: Report, opts: RenderOptions): string {
  const rules = report.rules.map((r) => {
    const def = RULES_BY_ID.get(r.id);
    const remediation = def ? describeRemediation(def).text : "";
    const refs = r.references.length > 0 ? `\n\nReferences:\n${r.references.map((u) => `- ${u}`).join("\n")}` : "";
    const tags = [r.category, r.product, ...r.tags];
    return {
      id: r.id,
      name: pascalCase(r.title),
      shortDescription: { text: r.title },
      fullDescription: { text: r.rationale },
      help: {
        text: `${r.rationale}\n\nRemediation: ${remediation}${refs}`,
        markdown: `${r.rationale}\n\n**Remediation:** ${remediation}${refs}`,
      },
      helpUri: `${RULES_DOC_URI}#${ruleAnchor(r.id, r.title)}`,
      defaultConfiguration: { level: LEVEL[r.severity].level },
      properties: { tags: r.category === "security" ? [...tags, "security"] : tags, "security-severity": LEVEL[r.severity].score },
    };
  });
  const index = new Map(report.rules.map((r, i) => [r.id, i]));
  const result = (f: Finding, suppression?: { reason: string }) => ({
    ruleId: f.ruleId,
    ruleIndex: index.get(f.ruleId) ?? 0,
    level: LEVEL[f.severity].level,
    message: { text: `${f.resource.name}: ${f.message}` },
    locations: [
      {
        physicalLocation: { artifactLocation: { uri: opts.sarifAnchor }, region: { startLine: 1 } },
        logicalLocations: [{ fullyQualifiedName: f.resource.key, kind: "resource" }],
      },
    ],
    partialFingerprints: { "parspackAudit/v1": f.fingerprint },
    ...(suppression ? { suppressions: [{ kind: "external", justification: suppression.reason }] } : {}),
    properties: { resource: f.resource, evidence: f.evidence, remediation: f.remediation },
  });
  const sarif = {
    $schema: SARIF_SCHEMA,
    version: "2.1.0",
    runs: [
      {
        tool: { driver: { name: "parspack-auditor", version: report.tool.version, informationUri: INFORMATION_URI, rules } },
        automationDetails: { id: `parspack-audit/${report.run.label ?? "account"}/` },
        invocations: [{ executionSuccessful: true, startTimeUtc: report.run.startedAt, endTimeUtc: report.run.finishedAt }],
        results: [...report.findings.map((f) => result(f)), ...report.suppressed.map((f) => result(f, f.suppression))],
      },
    ],
  };
  return `${JSON.stringify(sarif, null, 2)}\n`;
}
