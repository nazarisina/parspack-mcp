/** Language selection for the bilingual reporters. Rule text: English from the registry, Persian from FA_RULES. */
import { describeRemediation } from "../../rules/define.js";
import { RULES_BY_ID } from "../../rules/registry.js";
import { EN, type Strings } from "./en.js";
import { FA, FA_RULES } from "./fa.js";

export type Lang = "en" | "fa";
export { EN, FA, FA_RULES, type Strings };

export const strings = (lang: Lang): Strings => (lang === "fa" ? FA : EN);

export interface RuleText {
  title: string;
  rationale: string;
  remediation: string;
}

/**
 * Title, rationale and remediation of a rule in a language. `fallback` is the
 * report's English text (used for en, and for fa when a translation is missing).
 */
export function ruleText(id: string, lang: Lang, fallback: { title: string; rationale?: string; remediation?: string }): RuleText {
  const en: RuleText = {
    title: fallback.title,
    rationale: fallback.rationale ?? RULES_BY_ID.get(id)?.rationale ?? "",
    remediation: fallback.remediation ?? "",
  };
  if (lang === "en") return en;
  const fa = FA_RULES[id];
  return fa ? { title: fa.title, rationale: fa.rationale, remediation: fa.remediation } : en;
}

/** Rule-level remediation text (per-resource remediations rendered with placeholders). */
export function staticRemediation(id: string): string {
  const rule = RULES_BY_ID.get(id);
  return rule ? describeRemediation(rule).text : "";
}
