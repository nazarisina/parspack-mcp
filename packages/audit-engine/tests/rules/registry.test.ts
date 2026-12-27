import { operationsByName } from "@parspack/core";
import { describe, expect, it } from "vitest";
import { FACT_FIELDS } from "../../src/inventory/model.js";
import { FA_RULES } from "../../src/report/i18n/fa.js";
import { describeRemediation } from "../../src/rules/define.js";
import { ID_PREFIX, RULES, RULES_BY_ID } from "../../src/rules/registry.js";
import { CATEGORIES, SEVERITIES } from "../../src/types.js";
import { CASES } from "./cases.js";
import { runCase } from "./run-cases.js";

/** Section 15: the 36 rules of v0.1. */
const V01 = [
  "SRV-001", "SRV-002", "SRV-003", "SRV-004", "SRV-005", "SRV-006", "SRV-007", "SRV-008", "SRV-009", "SRV-012", "SRV-013", "SRV-015",
  "CDN-001", "CDN-003", "CDN-004", "CDN-005", "CDN-006", "CDN-007", "CDN-009", "CDN-010", "CDN-011", "CDN-012", "CDN-013", "CDN-014",
  "CDN-015", "CDN-016", "CDN-017", "CDN-018", "CDN-020",
  "SSL-001", "SSL-003", "SSL-004",
  "DOM-001", "DOM-002", "DOM-004", "DOM-006",
];

const byName = operationsByName();

function checkApi(where: string, api: { operation: string; arguments: Record<string, unknown> }): void {
  const op = byName.get(api.operation);
  expect(op, `${where}: ${api.operation} is not in the catalog`).toBeDefined();
  expect(op!.readOnly, `${where}: ${api.operation} is read-only, not a fix`).toBe(false);
  const schema = op!.inputSchema as { properties?: Record<string, unknown>; required?: string[] };
  const props = Object.keys(schema.properties ?? {});
  for (const key of Object.keys(api.arguments)) expect(props, `${where}: ${api.operation} has no argument ${key}`).toContain(key);
  for (const req of schema.required ?? []) expect(Object.keys(api.arguments), `${where}: ${api.operation} needs ${req}`).toContain(req);
}

describe("rule registry", () => {
  it("has exactly the 36 rules of v0.1", () => {
    expect(RULES.map((r) => r.id).sort()).toEqual([...V01].sort());
  });

  it("ids are unique, well formed and match the product", () => {
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
    for (const r of RULES) {
      expect(r.id).toMatch(/^(SRV|CDN|SSL|DOM|HST|PAS)-\d{3}$/);
      expect(r.id.startsWith(`${ID_PREFIX[r.product]}-`), r.id).toBe(true);
      expect(RULES_BY_ID.get(r.id)).toBe(r);
    }
  });

  it("every rule has a short title, rationale, remediation and valid metadata", () => {
    for (const r of RULES) {
      expect(r.title.length, r.id).toBeGreaterThan(0);
      expect(r.title.length, r.id).toBeLessThanOrEqual(80);
      expect(r.rationale.length, r.id).toBeGreaterThan(40);
      expect(describeRemediation(r).text.length, r.id).toBeGreaterThan(0);
      expect(SEVERITIES).toContain(r.severity);
      expect(CATEGORIES).toContain(r.category);
      expect(r.resourceKind.startsWith(`${r.product}.`), r.id).toBe(true);
      expect(r.since).toBe("0.1.0");
      for (const ref of r.references) expect(ref, r.id).toMatch(/^https:\/\//);
    }
  });

  it("every `requires` entry names a Fact field of the rule's resource kind", () => {
    for (const r of RULES) {
      for (const f of r.requires ?? []) expect(FACT_FIELDS[r.resourceKind] ?? [], `${r.id} requires ${f}`).toContain(f);
    }
  });

  it("rule-level remediation operations exist, are not read-only and take the given arguments", () => {
    for (const r of RULES) {
      const api = describeRemediation(r).api;
      if (api) checkApi(r.id, api);
    }
  });

  it("remediation operations of failing cases exist, are not read-only and take the given arguments", () => {
    let seen = 0;
    for (const c of CASES.filter((x) => x.expect.outcome === "fail")) {
      const api = runCase(c).remediation?.api;
      if (!api) continue;
      checkApi(`${c.rule} ${c.name}`, api);
      seen++;
    }
    expect(seen).toBeGreaterThan(10);
  });

  it("every rule has a failing and a passing case in the shared table", () => {
    for (const r of RULES) {
      const cases = CASES.filter((c) => c.rule === r.id);
      expect(cases.some((c) => c.expect.outcome === "fail"), `${r.id} has no fail case`).toBe(true);
      expect(cases.some((c) => c.expect.outcome === "pass"), `${r.id} has no pass case`).toBe(true);
    }
    for (const c of CASES) expect(RULES_BY_ID.has(c.rule), `case for unknown rule ${c.rule}`).toBe(true);
  });

  it("tiered rules have a case for every tier they produce", () => {
    for (const r of RULES.filter((x) => x.tiered)) {
      const severities = new Set(CASES.filter((c) => c.rule === r.id && c.expect.outcome === "fail").map((c) => (c.expect as { severity: string }).severity));
      expect(severities.size, `${r.id} tiers`).toBeGreaterThanOrEqual(2);
    }
  });

  it("every rule has Persian text and there are no orphan ids", () => {
    for (const r of RULES) {
      const fa = FA_RULES[r.id];
      expect(fa, r.id).toBeDefined();
      for (const k of ["title", "rationale", "remediation"] as const) {
        expect(fa![k].length, `${r.id} ${k}`).toBeGreaterThan(0);
        expect(fa![k], `${r.id} ${k} is Persian`).toMatch(/[؀-ۿ]/);
      }
    }
    for (const id of Object.keys(FA_RULES)) expect(RULES_BY_ID.has(id), `orphan Persian text ${id}`).toBe(true);
  });
});
