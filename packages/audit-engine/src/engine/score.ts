/** Scoring (section 8.2): per-rule health weighted by severity, 0 to 100, grade capped by the worst open severity. */
import { SEVERITIES, type CheckRecord, type Grade, type Score, type Severity } from "../types.js";

export const WEIGHTS: Record<Severity, number> = { critical: 10, high: 6, medium: 3, low: 1, info: 0 };

export function gradeOf(score: number | null): Grade {
  if (score === null) return "N/A";
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 65) return "C";
  if (score >= 50) return "D";
  return "F";
}

const ORDER: Grade[] = ["A", "B", "C", "D", "F"];
const worse = (a: Grade, b: Grade): Grade => (ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b);

/** Caps: open critical -> at most D, high -> C, medium -> B. */
export function capGrade(grade: Grade, open: Record<Severity, number>): Grade {
  if (grade === "N/A") return grade;
  if (open.critical > 0) return worse(grade, "D");
  if (open.high > 0) return worse(grade, "C");
  if (open.medium > 0) return worse(grade, "B");
  return grade;
}

const emptyCounts = (): Record<Severity, number> => ({ critical: 0, high: 0, medium: 0, low: 0, info: 0 });

function formula(checks: readonly CheckRecord[], weights: ReadonlyMap<string, number>, suppressedAsFail: boolean): { score: number | null; evaluated: number; failing: number } {
  const per = new Map<string, { n: number; open: number }>();
  for (const c of checks) {
    if (c.outcome === "not_evaluated") continue;
    const e = per.get(c.ruleId) ?? { n: 0, open: 0 };
    e.n++;
    if (c.outcome === "fail" || (suppressedAsFail && c.outcome === "suppressed")) e.open++;
    per.set(c.ruleId, e);
  }
  let num = 0;
  let den = 0;
  let evaluated = 0;
  let failing = 0;
  for (const [ruleId, e] of per) {
    if (e.n === 0) continue;
    evaluated++;
    if (e.open > 0) failing++;
    const w = weights.get(ruleId) ?? 0;
    if (w <= 0) continue;
    const h = e.open === 0 ? 1 : 0.5 * (1 - e.open / e.n);
    num += w * h;
    den += w;
  }
  // Integer arithmetic guard: 100 * sum / sum may produce 99.99999 for exact 100.
  const score = den === 0 ? null : Math.floor(Math.round((100 * num * 1e9) / den) / 1e9);
  return { score, evaluated, failing };
}

export interface ScoreRule {
  /** Severity that decides the weight: the user's override if set, else the default. */
  weightSeverity: Severity;
}

/**
 * Score of the checks selected by `scope`.
 * `partialReason(check)` returns true for not-evaluated checks that make the score partial;
 * `extraPartial` adds scope-level partiality (a product in scope not fully audited).
 */
export function computeScore(
  checks: readonly CheckRecord[],
  rules: ReadonlyMap<string, ScoreRule>,
  scope: (c: CheckRecord) => boolean,
  extraPartial = false,
): Score {
  const inScope = checks.filter(scope);
  const weights = new Map([...rules].map(([id, r]) => [id, WEIGHTS[r.weightSeverity]]));
  const withSupp = formula(inScope, weights, false);
  const withoutSupp = formula(inScope, weights, true);
  const open = emptyCounts();
  const openAll = emptyCounts();
  for (const c of inScope) {
    if (c.outcome === "fail" && c.severity) open[c.severity]++;
    if ((c.outcome === "fail" || c.outcome === "suppressed") && c.severity) openAll[c.severity]++;
  }
  const partial = extraPartial || inScope.some((c) => c.outcome === "not_evaluated" && c.reason !== "plan_limit" && c.reason !== "insufficient_data");
  return {
    score: withSupp.score,
    grade: capGrade(gradeOf(withSupp.score), open),
    scoreWithoutSuppressions: withoutSupp.score,
    gradeWithoutSuppressions: capGrade(gradeOf(withoutSupp.score), openAll),
    partial,
    rulesEvaluated: withSupp.evaluated,
    rulesFailing: withSupp.failing,
    open: Object.fromEntries(SEVERITIES.map((s) => [s, open[s]])) as Record<Severity, number>,
  };
}
