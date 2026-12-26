/** Assemble the Report (section 9.1) from the stages' plain-data outputs. */
import { PRODUCTS, loadOperations, type Product } from "@parspack/core";
import { computeScore, type ScoreRule } from "../engine/score.js";
import { ruleSeverity } from "../engine/evaluate.js";
import type { AnyRule } from "../rules/define.js";
import { ENGINE_VERSION, REPORT_SCHEMA_URL, SCHEMA_VERSION, TOOL_NAME } from "../version.js";
import {
  CATEGORIES,
  SEVERITIES,
  severityRank,
  type Category,
  type CheckCounts,
  type CheckRecord,
  type Finding,
  type Inventory,
  type NotEvaluatedEntry,
  type Notice,
  type Report,
  type ResolvedOptions,
  type ResourceKind,
  type Severity,
  type SuppressedFinding,
} from "../types.js";

export interface BuildInput {
  runId: string;
  startedAt: number;
  finishedAt: number;
  source: "api" | "inventory" | "demo";
  options: ResolvedOptions;
  rules: readonly AnyRule[];
  inventory: Inventory;
  checks: readonly CheckRecord[];
  findings: readonly Finding[];
  suppressed: readonly SuppressedFinding[];
  notEvaluated: readonly NotEvaluatedEntry[];
  notices: readonly Notice[];
  requests: { total: number; failed: number; retried: number };
}

/** Common ordering: severity, product (PRODUCTS order), rule id, resource key. */
export function compareFindings(a: Finding, b: Finding): number {
  return (
    severityRank(a.severity) - severityRank(b.severity) ||
    PRODUCTS.indexOf(a.product) - PRODUCTS.indexOf(b.product) ||
    (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0) ||
    (a.resource.key < b.resource.key ? -1 : a.resource.key > b.resource.key ? 1 : 0) ||
    (a.fingerprint < b.fingerprint ? -1 : a.fingerprint > b.fingerprint ? 1 : 0)
  );
}

const counts = (checks: readonly CheckRecord[]): CheckCounts => ({
  pass: checks.filter((c) => c.outcome === "pass").length,
  fail: checks.filter((c) => c.outcome === "fail").length,
  suppressed: checks.filter((c) => c.outcome === "suppressed").length,
  notEvaluated: checks.filter((c) => c.outcome === "not_evaluated").length,
});

const iso = (t: number): string => new Date(t).toISOString();

export function buildReport(input: BuildInput): Report {
  const { options, inventory } = input;
  const products = options.products;
  const overrides = options.rules.severity;
  const scoreRules = new Map<string, ScoreRule>(input.rules.map((r) => [r.id, { weightSeverity: ruleSeverity(r, overrides) }]));
  const coverage = inventory.coverage;
  const notAudited = (p: Product): boolean => coverage.find((c) => c.product === p)?.status !== "audited";
  const anyNotAudited = products.some(notAudited);

  const overall = computeScore(input.checks, scoreRules, () => true, anyNotAudited);
  const byCategory = Object.fromEntries(
    CATEGORIES.map((cat) => [cat, computeScore(input.checks, scoreRules, (c) => c.category === cat, anyNotAudited)]),
  ) as Record<Category, ReturnType<typeof computeScore>>;
  const byProduct: Report["scores"]["byProduct"] = {};
  for (const p of PRODUCTS.filter((x) => products.includes(x))) {
    byProduct[p] = computeScore(input.checks, scoreRules, (c) => c.product === p, notAudited(p));
  }

  const findings = [...input.findings].sort(compareFindings);
  const suppressed = [...input.suppressed].sort(compareFindings);
  const bySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, findings.filter((f) => f.severity === s).length])) as Record<Severity, number>;

  const kindCounts: Partial<Record<ResourceKind, number>> = {};
  for (const r of inventory.resources) kindCounts[r.kind] = (kindCounts[r.kind] ?? 0) + 1;

  const rules = input.rules.map((r) => ({
    id: r.id,
    title: r.title,
    severity: ruleSeverity(r, overrides),
    category: r.category,
    product: r.product,
    resourceKind: r.resourceKind,
    tags: [...r.tags],
    rationale: r.rationale,
    references: [...r.references],
    checks: counts(input.checks.filter((c) => c.ruleId === r.id)),
  }));

  return {
    $schema: REPORT_SCHEMA_URL,
    schemaVersion: SCHEMA_VERSION,
    tool: { name: TOOL_NAME, version: ENGINE_VERSION, rules: input.rules.length, catalogOperations: loadOperations().length },
    run: {
      id: input.runId,
      startedAt: iso(input.startedAt),
      finishedAt: iso(input.finishedAt),
      durationMs: Math.max(0, input.finishedAt - input.startedAt),
      label: options.label,
      source: input.source,
      products: [...products],
      complete: !anyNotAudited,
      requests: { ...input.requests },
      options: {
        failOn: options.gates.failOn,
        minScore: options.gates.minScore,
        strict: options.gates.strict,
        rulesSelected: input.rules.length,
        suppressionsApplied: options.suppressions.enabled,
        configFile: options.configFile,
        thresholds: options.thresholds,
      },
    },
    summary: {
      grade: overall.grade,
      score: overall.score,
      scoreWithoutSuppressions: overall.scoreWithoutSuppressions,
      partial: overall.partial,
      findings: { ...bySeverity, total: findings.length },
      suppressed: suppressed.length,
      resources: inventory.resources.length,
      checks: counts(input.checks),
    },
    scores: { overall, byCategory, byProduct },
    coverage,
    inventory: { counts: kindCounts, ...(options.includeInventory ? { resources: inventory.resources } : {}) },
    rules,
    findings,
    suppressed,
    notEvaluated: [...input.notEvaluated],
    notices: [...input.notices],
  };
}
