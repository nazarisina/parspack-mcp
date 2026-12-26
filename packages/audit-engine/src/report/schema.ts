/**
 * REPORT_JSON_SCHEMA: the JSON Schema (draft 2020-12) of the report, the single
 * source of packages/auditor/schema/report-v1.schema.json. Plus a small
 * validator (types, required, enum, const, additionalProperties false, items,
 * $ref) used by the tests; no dependency.
 */
import { GAP_REASONS, RESOURCE_KINDS, SEVERITIES, CATEGORIES } from "../types.js";
import { PRODUCTS } from "@parspack/core";
import { REPORT_SCHEMA_URL } from "../version.js";

type Schema = Record<string, unknown>;

const str = { type: "string" };
const int = { type: "integer" };
const bool = { type: "boolean" };
const nullable = (s: Schema): Schema => ({ type: [s.type as string, "null"] });
const strArr = { type: "array", items: str };
const obj = (properties: Record<string, Schema>, required: string[] = Object.keys(properties)): Schema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const enumOf = (values: readonly string[]): Schema => ({ type: "string", enum: [...values] });
const ref = (name: string): Schema => ({ $ref: `#/$defs/${name}` });
const severityCounts = obj(Object.fromEntries(SEVERITIES.map((s) => [s, int])));

const evidenceValue = { type: ["string", "number", "boolean", "null", "array"], items: str };

export const REPORT_JSON_SCHEMA: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: REPORT_SCHEMA_URL,
  title: "parspack-auditor report",
  description: "Report produced by parspack-audit (schema version 1.0).",
  ...obj({
    $schema: { type: "string", const: REPORT_SCHEMA_URL },
    schemaVersion: { type: "string", const: "1.0" },
    tool: obj({ name: { type: "string", const: "parspack-auditor" }, version: str, rules: int, catalogOperations: int }),
    run: obj({
      id: str,
      startedAt: str,
      finishedAt: str,
      durationMs: int,
      label: nullable(str),
      source: enumOf(["api", "inventory", "demo"]),
      products: { type: "array", items: ref("product") },
      complete: bool,
      requests: obj({ total: int, failed: int, retried: int }),
      options: obj({
        failOn: enumOf([...SEVERITIES, "none"]),
        minScore: nullable(int),
        strict: bool,
        rulesSelected: int,
        suppressionsApplied: bool,
        configFile: nullable(str),
        thresholds: ref("thresholds"),
      }),
    }),
    summary: obj({
      grade: ref("grade"),
      score: nullable(int),
      scoreWithoutSuppressions: nullable(int),
      partial: bool,
      findings: obj({ ...Object.fromEntries(SEVERITIES.map((s) => [s, int])), total: int }),
      suppressed: int,
      resources: int,
      checks: ref("checkCounts"),
    }),
    scores: obj({
      overall: ref("score"),
      byCategory: obj(Object.fromEntries(CATEGORIES.map((c) => [c, ref("score")]))),
      byProduct: obj(Object.fromEntries(PRODUCTS.map((p) => [p, ref("score")])), []),
    }),
    coverage: { type: "array", items: ref("coverage") },
    inventory: obj({ counts: obj(Object.fromEntries(RESOURCE_KINDS.map((k) => [k, int])), []), resources: { type: "array", items: ref("resource") } }, ["counts"]),
    rules: {
      type: "array",
      items: obj({
        id: str,
        title: str,
        severity: ref("severity"),
        category: ref("category"),
        product: ref("product"),
        resourceKind: ref("resourceKind"),
        tags: strArr,
        rationale: str,
        references: strArr,
        checks: ref("checkCounts"),
      }),
    },
    findings: { type: "array", items: ref("finding") },
    suppressed: { type: "array", items: ref("suppressedFinding") },
    notEvaluated: {
      type: "array",
      items: obj(
        { ruleId: str, resource: ref("resourceRef"), reason: enumOf([...GAP_REASONS, "product_unavailable", "rule_error", "insufficient_data"]), detail: str },
        ["ruleId", "resource", "reason"],
      ),
    },
    notices: {
      type: "array",
      items: obj(
        {
          code: enumOf(["expired_suppression", "unused_suppression", "unknown_status", "rule_error", "rate_limited", "budget_reached", "plan_limited"]),
          message: str,
          data: { type: "object", additionalProperties: evidenceValue },
        },
        ["code", "message"],
      ),
    },
  }),
  $defs: {
    severity: enumOf(SEVERITIES),
    category: enumOf(CATEGORIES),
    product: enumOf(PRODUCTS),
    resourceKind: enumOf(RESOURCE_KINDS),
    grade: enumOf(["A", "B", "C", "D", "F", "N/A"]),
    checkCounts: obj({ pass: int, fail: int, suppressed: int, notEvaluated: int }),
    score: obj({
      score: nullable(int),
      grade: ref("grade"),
      scoreWithoutSuppressions: nullable(int),
      gradeWithoutSuppressions: ref("grade"),
      partial: bool,
      rulesEvaluated: int,
      rulesFailing: int,
      open: severityCounts,
    }),
    gap: obj({ operation: str, reason: enumOf(GAP_REASONS), httpStatus: int, message: str, resource: str }, ["operation", "reason", "message"]),
    coverage: obj(
      {
        product: ref("product"),
        status: enumOf(["audited", "partial", "no_access", "auth_failed", "skipped", "error"]),
        resources: int,
        gaps: { type: "array", items: ref("gap") },
        reason: str,
      },
      ["product", "status", "resources", "gaps"],
    ),
    resourceRef: obj({ key: str, kind: ref("resourceKind"), product: ref("product"), id: str, name: str, parent: str }, ["key", "kind", "product", "id", "name"]),
    resource: {
      type: "object",
      properties: { key: str, kind: ref("resourceKind"), product: ref("product"), id: str, name: str, parent: str, data: { type: "object" } },
      required: ["key", "kind", "product", "id", "name", "data"],
      additionalProperties: false,
    },
    remediation: obj(
      {
        text: str,
        api: obj({ operation: str, arguments: { type: "object" }, destructive: bool, billable: bool, cli: str }),
      },
      ["text"],
    ),
    finding: obj(
      {
        fingerprint: { type: "string", pattern: "^[0-9a-f]{20}$" },
        ruleId: str,
        severity: ref("severity"),
        category: ref("category"),
        product: ref("product"),
        title: str,
        message: str,
        resource: ref("resourceRef"),
        evidence: { type: "object", additionalProperties: evidenceValue },
        remediation: ref("remediation"),
        references: strArr,
        baseline: enumOf(["new", "existing"]),
      },
      ["fingerprint", "ruleId", "severity", "category", "product", "title", "message", "resource", "evidence", "remediation", "references"],
    ),
    suppressedFinding: obj(
      {
        fingerprint: { type: "string", pattern: "^[0-9a-f]{20}$" },
        ruleId: str,
        severity: ref("severity"),
        category: ref("category"),
        product: ref("product"),
        title: str,
        message: str,
        resource: ref("resourceRef"),
        evidence: { type: "object", additionalProperties: evidenceValue },
        remediation: ref("remediation"),
        references: strArr,
        baseline: enumOf(["new", "existing"]),
        suppression: obj({ type: enumOf(["ignore", "waiver"]), reason: str, expires: str, approvedBy: str }, ["type", "reason", "expires"]),
      },
      ["fingerprint", "ruleId", "severity", "category", "product", "title", "message", "resource", "evidence", "remediation", "references", "suppression"],
    ),
    thresholds: obj({
      certExpiryDays: obj({ critical: int, high: int }),
      domainExpiryDays: obj({ critical: int, high: int, medium: int }),
      zoneExpiryDays: int,
      sslPendingDays: int,
      unpaidOrderDays: int,
      stoppedVmDays: int,
      snapshotMaxAgeDays: int,
      hstsMinMaxAge: int,
      sshRsaMinBits: int,
      sensitivePorts: { type: "array", items: int },
      loginPathPattern: str,
      trafficUsagePercent: int,
      fuzzyMaxDistance: int,
      lockExemptTlds: strArr,
      whoisExemptTlds: strArr,
      sslIssuedStatuses: strArr,
      sslInactiveStatuses: strArr,
      backupMaxAgeDays: int,
      hostUsagePercent: int,
      hostDueDays: int,
      maxExtraFtpAccounts: int,
      podRestartMax: int,
      paasCreditRunwayDays: int,
      idleTrafficBytesPerDay: int,
    }),
  },
};

// ------------------------------------------------------------------ validator

function typeOf(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

function typeMatches(expected: string | string[], actual: string): boolean {
  const list = Array.isArray(expected) ? expected : [expected];
  return list.includes(actual) || (actual === "integer" && list.includes("number"));
}

/** Validates a value against a schema; returns the list of errors (empty when valid). */
export function validateSchema(value: unknown, schema: Schema = REPORT_JSON_SCHEMA, root: Schema = schema, path = "$"): string[] {
  if (typeof schema.$ref === "string") {
    const name = schema.$ref.replace("#/$defs/", "");
    const target = (root.$defs as Record<string, Schema>)[name];
    if (!target) return [`${path}: unknown $ref ${schema.$ref}`];
    return validateSchema(value, target, root, path);
  }
  const errors: string[] = [];
  const actual = typeOf(value);
  if (schema.type !== undefined && !typeMatches(schema.type as string | string[], actual)) {
    return [`${path}: expected ${JSON.stringify(schema.type)}, got ${actual}`];
  }
  if (schema.const !== undefined && value !== schema.const) errors.push(`${path}: expected ${JSON.stringify(schema.const)}`);
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) errors.push(`${path}: ${JSON.stringify(value)} not in enum`);
  if (typeof schema.pattern === "string" && typeof value === "string" && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: does not match ${schema.pattern}`);
  if (actual === "array" && schema.items) {
    (value as unknown[]).forEach((item, i) => errors.push(...validateSchema(item, schema.items as Schema, root, `${path}[${i}]`)));
  }
  if (actual === "object") {
    const o = value as Record<string, unknown>;
    const props = (schema.properties ?? {}) as Record<string, Schema>;
    for (const r of (schema.required ?? []) as string[]) if (!(r in o)) errors.push(`${path}: missing ${r}`);
    for (const [k, v] of Object.entries(o)) {
      if (props[k]) errors.push(...validateSchema(v, props[k], root, `${path}.${k}`));
      else if (schema.additionalProperties === false) errors.push(`${path}: unexpected property ${k}`);
      else if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
        errors.push(...validateSchema(v, schema.additionalProperties as Schema, root, `${path}.${k}`));
      }
    }
  }
  return errors;
}
