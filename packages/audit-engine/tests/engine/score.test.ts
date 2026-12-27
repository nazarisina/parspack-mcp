/** Section 12.5: scoring formula, grades, caps (hand-computed) and the properties of 8.3 (fast-check, 500 runs each). */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { WEIGHTS, capGrade, computeScore, gradeOf, type ScoreRule } from "../../src/engine/score.js";
import { SEVERITIES, type CheckRecord, type Grade, type Severity } from "../../src/types.js";

const check = (ruleId: string, outcome: CheckRecord["outcome"], severity: Severity, i = 0, product: CheckRecord["product"] = "cdn"): CheckRecord => ({
  ruleId,
  product,
  category: "security",
  resourceKey: `r:${i}`,
  outcome,
  ...(outcome === "fail" || outcome === "suppressed" ? { severity } : {}),
  ...(outcome === "not_evaluated" ? { reason: "server_error" as const } : {}),
});
const rulesOf = (entries: Record<string, Severity>): Map<string, ScoreRule> => new Map(Object.entries(entries).map(([id, s]) => [id, { weightSeverity: s }]));
const all = () => true;

describe("formula, grades and caps", () => {
  it("weights", () => expect(WEIGHTS).toEqual({ critical: 10, high: 6, medium: 3, low: 1, info: 0 }));

  it.each([
    [100, "A"],
    [90, "A"],
    [89, "B"],
    [80, "B"],
    [79, "C"],
    [65, "C"],
    [64, "D"],
    [50, "D"],
    [49, "F"],
    [0, "F"],
    [null, "N/A"],
  ] as const)("score %s is grade %s", (score, grade) => expect(gradeOf(score)).toBe(grade));

  it("caps by the worst open severity", () => {
    const open = (s?: Severity) => Object.fromEntries(SEVERITIES.map((x) => [x, x === s ? 1 : 0])) as Record<Severity, number>;
    expect(capGrade("A", open("critical"))).toBe("D");
    expect(capGrade("F", open("critical"))).toBe("F");
    expect(capGrade("A", open("high"))).toBe("C");
    expect(capGrade("A", open("medium"))).toBe("B");
    expect(capGrade("A", open("low"))).toBe("A");
    expect(capGrade("A", open("info"))).toBe("A");
    expect(capGrade("N/A", open("critical"))).toBe("N/A");
  });

  it("hand-computed: critical half failing and a clean low rule", () => {
    // A: h = 0.5 * (1 - 1/2) = 0.25, w 10; B: h = 1, w 1 -> 100 * 3.5 / 11 = 31.8 -> 31, F
    const s = computeScore([check("A", "fail", "critical", 1), check("A", "pass", "critical", 2), check("B", "pass", "low", 3)], rulesOf({ A: "critical", B: "low" }), all);
    expect(s).toMatchObject({ score: 31, grade: "F", rulesEvaluated: 2, rulesFailing: 1, partial: false, open: { critical: 1, high: 0, medium: 0, low: 0, info: 0 } });
  });

  it("hand-computed: one medium failure out of four next to a clean high rule", () => {
    // A: h = 0.5 * 0.75 = 0.375, w 3; B: h 1, w 6 -> 100 * 7.125 / 9 = 79.2 -> 79, C
    const checks = [check("A", "fail", "medium", 1), ...[2, 3, 4].map((i) => check("A", "pass", "medium", i)), check("B", "pass", "high", 5)];
    expect(computeScore(checks, rulesOf({ A: "medium", B: "high" }), all)).toMatchObject({ score: 79, grade: "C" });
  });

  it("hand-computed: a score of 92 is capped to D by one open critical", () => {
    const checks = [check("A", "fail", "critical", 0), ...Array.from({ length: 99 }, (_, i) => check("A", "pass", "critical", i + 1))];
    const rules: Record<string, Severity> = { A: "critical" };
    for (let r = 0; r < 10; r++) {
      rules[`H${r}`] = "high";
      checks.push(check(`H${r}`, "pass", "high", 200 + r));
    }
    // (10 * 0.495 + 60) / 70 = 92.79 -> 92
    expect(computeScore(checks, rulesOf(rules), all)).toMatchObject({ score: 92, grade: "D" });
  });

  it("suppressed checks count as passing for the score but not for scoreWithoutSuppressions", () => {
    const checks = [check("A", "suppressed", "high", 1), check("A", "pass", "high", 2)];
    const s = computeScore(checks, rulesOf({ A: "high" }), all);
    expect(s).toMatchObject({ score: 100, grade: "A", scoreWithoutSuppressions: 25, gradeWithoutSuppressions: "F" });
  });

  it("no evaluated weighted rule gives null and N/A; only info rules give null too", () => {
    expect(computeScore([], rulesOf({}), all)).toMatchObject({ score: null, grade: "N/A" });
    expect(computeScore([check("I", "fail", "info")], rulesOf({ I: "info" }), all)).toMatchObject({ score: null, grade: "N/A", rulesEvaluated: 1, rulesFailing: 1 });
  });

  it("not-evaluated checks make the score partial, except plan limits", () => {
    expect(computeScore([check("A", "pass", "high"), check("A", "not_evaluated", "high", 2)], rulesOf({ A: "high" }), all).partial).toBe(true);
    const plan: CheckRecord = { ...check("A", "not_evaluated", "high", 3), reason: "plan_limit" };
    expect(computeScore([check("A", "pass", "high"), plan], rulesOf({ A: "high" }), all).partial).toBe(false);
    expect(computeScore([check("A", "pass", "high")], rulesOf({ A: "high" }), all, true).partial).toBe(true);
  });

  it("a severity override changes the weight", () => {
    const checks = [check("A", "fail", "low", 1), check("B", "pass", "low", 2)];
    expect(computeScore(checks, rulesOf({ A: "low", B: "low" }), all).score).toBe(50);
    expect(computeScore(checks, rulesOf({ A: "critical", B: "low" }), all).score).toBe(9);
  });
});

// ---------------------------------------------------------------- properties

const RUNS = { numRuns: 500 };
const PRODUCTS = ["server", "cdn", "ssl", "domain"] as const;
const OUTCOMES = ["pass", "fail", "suppressed", "not_evaluated"] as const;

interface World {
  rules: Map<string, ScoreRule & { product: (typeof PRODUCTS)[number] }>;
  checks: CheckRecord[];
}

const world = fc
  .array(fc.record({ severity: fc.constantFrom(...SEVERITIES), product: fc.constantFrom(...PRODUCTS) }), { minLength: 1, maxLength: 8 })
  .chain((rs) => {
    const rules = new Map(rs.map((r, i) => [`R${i}`, { weightSeverity: r.severity, product: r.product }]));
    const ids = [...rules.keys()];
    return fc.array(fc.record({ rule: fc.constantFrom(...ids), outcome: fc.constantFrom(...OUTCOMES) }), { maxLength: 40 }).map((cs) => ({
      rules,
      checks: cs.map((c, i) => check(c.rule, c.outcome, rules.get(c.rule)!.weightSeverity, i, rules.get(c.rule)!.product)),
    }));
  });

const score = (w: World) => computeScore(w.checks, w.rules, all);
const gradeRank = (g: Grade): number => ["A", "B", "C", "D", "F", "N/A"].indexOf(g);

describe("score properties (8.3)", () => {
  it("1. the score is an integer in 0..100 or null", () => {
    fc.assert(
      fc.property(world, (w) => {
        const s = score(w).score;
        return s === null || (Number.isInteger(s) && s >= 0 && s <= 100);
      }),
      RUNS,
    );
  });

  it("2. the score is 100 exactly when no weighted rule has an open failure", () => {
    fc.assert(
      fc.property(world, (w) => {
        const s = score(w).score;
        if (s === null) return true;
        const openWeighted = w.checks.some((c) => c.outcome === "fail" && WEIGHTS[w.rules.get(c.ruleId)!.weightSeverity] > 0);
        return (s === 100) === !openWeighted;
      }),
      RUNS,
    );
  });

  it("3. turning a fail into pass or suppressed never lowers the score or the grade", () => {
    fc.assert(
      fc.property(world, fc.nat(), fc.constantFrom("pass" as const, "suppressed" as const), (w, pick, to) => {
        const fails = w.checks.map((c, i) => [c, i] as const).filter(([c]) => c.outcome === "fail");
        if (fails.length === 0) return true;
        const [, idx] = fails[pick % fails.length]!;
        const before = score(w);
        const checks = w.checks.map((c, i) => (i === idx ? { ...c, outcome: to } : c));
        if (to === "pass") delete (checks[idx] as { severity?: Severity }).severity;
        const after = computeScore(checks, w.rules, all);
        return (after.score ?? 0) >= (before.score ?? 0) && gradeRank(after.grade) <= gradeRank(before.grade);
      }),
      RUNS,
    );
  });

  it("4. the order of checks does not matter", () => {
    fc.assert(
      fc.property(world, fc.integer(), (w, seed) => {
        const shuffled = [...w.checks].sort((a, b) => ((a.resourceKey.length * 31 + seed) % 7) - ((b.resourceKey.length * 17 + seed) % 5));
        return JSON.stringify(computeScore(shuffled.reverse(), w.rules, all)) === JSON.stringify(score(w));
      }),
      RUNS,
    );
  });

  it("5. repeating every check k times gives the same score", () => {
    fc.assert(
      fc.property(world, fc.integer({ min: 2, max: 4 }), (w, k) => {
        const repeated = w.checks.flatMap((c) => Array.from({ length: k }, (_, j) => ({ ...c, resourceKey: `${c.resourceKey}#${j}` })));
        const a = score(w);
        const b = computeScore(repeated, w.rules, all);
        return a.score === b.score && a.grade === b.grade && a.scoreWithoutSuppressions === b.scoreWithoutSuppressions;
      }),
      RUNS,
    );
  });

  it("6. adding, removing or flipping checks of info rules changes nothing", () => {
    fc.assert(
      fc.property(world, fc.array(fc.constantFrom(...OUTCOMES), { maxLength: 5 }), (w, extra) => {
        const rules = new Map(w.rules);
        rules.set("INFO", { weightSeverity: "info", product: "cdn" });
        const base = w.checks.filter((c) => w.rules.get(c.ruleId)!.weightSeverity !== "info");
        const withInfo = [...base, ...extra.map((o, i) => check("INFO", o, "info", 900 + i))];
        const noInfoRules = new Map([...w.rules].filter(([, r]) => r.weightSeverity !== "info"));
        const a = computeScore(base, noInfoRules, all);
        const b = computeScore(withInfo, rules, all);
        return a.score === b.score && a.grade === b.grade;
      }),
      RUNS,
    );
  });

  it("7. open critical -> D or F; open high -> C or worse; open medium -> B or worse", () => {
    fc.assert(
      fc.property(world, (w) => {
        const s = score(w);
        if (s.grade === "N/A") return true;
        if (s.open.critical > 0 && !["D", "F"].includes(s.grade)) return false;
        if (s.open.high > 0 && !["C", "D", "F"].includes(s.grade)) return false;
        if (s.open.medium > 0 && s.grade === "A") return false;
        return true;
      }),
      RUNS,
    );
  });

  it("8. the overall score lies between the lowest and highest product score (within 1)", () => {
    fc.assert(
      fc.property(world, (w) => {
        const overall = score(w).score;
        const per = PRODUCTS.map((p) => computeScore(w.checks, w.rules, (c) => c.product === p).score).filter((s): s is number => s !== null);
        if (overall === null) return per.length === 0;
        return overall >= Math.min(...per) - 1 && overall <= Math.max(...per) + 1;
      }),
      RUNS,
    );
  });

  it("9. scoreWithoutSuppressions <= score", () => {
    fc.assert(
      fc.property(world, (w) => {
        const s = score(w);
        return s.score === null || (s.scoreWithoutSuppressions ?? 0) <= s.score;
      }),
      RUNS,
    );
  });
});
