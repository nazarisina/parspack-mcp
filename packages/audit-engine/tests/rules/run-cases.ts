import { expect, it } from "vitest";
import { runRule, type RuleRun } from "../helpers/resources.js";
import type { Case } from "./cases.js";

/** Runs a case and returns the result (also used by the registry test for remediation checks). */
export const runCase = (c: Case): RuleRun => runRule(c.rule, c.specs, c.options);

export function runCases(cases: readonly Case[]): void {
  for (const c of cases) {
    it(`${c.rule}: ${c.name}`, () => {
      const r = runCase(c);
      const e = c.expect;
      expect(r.outcome, JSON.stringify(r)).toBe(e.outcome);
      if (e.outcome === "not_evaluated" && e.reason) expect(r.reason).toBe(e.reason);
      if (e.outcome !== "fail") return;
      expect(r.severity).toBe(e.severity);
      if (typeof e.message === "string") expect(r.message).toBe(e.message);
      else if (e.message) expect(r.message).toMatch(e.message);
      if (e.evidence) expect(Object.keys(r.evidence ?? {}).sort()).toEqual([...e.evidence].sort());
      expect(r.remediation?.text.length).toBeGreaterThan(0);
      if (e.text) expect(r.remediation?.text).toMatch(e.text);
      if (e.api) {
        expect(r.remediation?.api?.operation).toBe(e.api);
        // A curated parspack-cli command where one exists (it names the zone, never its UUID), else `parspack call`.
        expect(r.remediation?.api?.cli).toMatch(new RegExp(`^parspack (call ${e.api} |cdn )`));
        if (r.remediation?.api?.cli.startsWith("parspack cdn ")) expect(r.remediation.api.cli).not.toMatch(/zone_uuid|[0-9a-f]{8}-[0-9a-f]{4}-/);
      }
    });
  }
}
