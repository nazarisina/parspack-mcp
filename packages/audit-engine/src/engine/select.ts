/** Rule selectors (section 6.3). */
import { globToRegExp, type Product } from "@parspack/core";
import type { AnyRule } from "../rules/define.js";
import { SEVERITIES, UsageError, atLeast, type Severity } from "../types.js";

/** Rules matched by one selector; throws UsageError on a malformed selector. */
export function matchSelector(selector: string, rules: readonly AnyRule[]): AnyRule[] {
  const s = selector.trim();
  const lower = s.toLowerCase();
  const sev = (v: string): Severity => {
    if (!(SEVERITIES as readonly string[]).includes(v)) throw new UsageError(`Unknown severity "${v}" in selector "${s}"`, `Use one of ${SEVERITIES.join(", ")}.`);
    return v as Severity;
  };
  let m: RegExpExecArray | null;
  if ((m = /^severity\s*>=\s*([a-z]+)$/.exec(lower))) {
    const min = sev(m[1]!);
    return rules.filter((r) => atLeast(r.severity, min));
  }
  if ((m = /^(tag|category|product|severity):(.+)$/.exec(lower))) {
    const value = m[2]!.trim();
    switch (m[1]) {
      case "tag":
        return rules.filter((r) => r.tags.includes(value));
      case "category":
        return rules.filter((r) => r.category === value);
      case "product":
        return rules.filter((r) => r.product === value);
      default:
        return rules.filter((r) => r.severity === sev(value));
    }
  }
  if (!/^[a-z0-9*?-]+$/.test(lower)) throw new UsageError(`Invalid rule selector "${s}"`);
  const re = globToRegExp(s);
  return rules.filter((r) => re.test(r.id));
}

export const splitSelectors = (values: readonly string[]): string[] =>
  values.flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean);

/**
 * Selected = (include, default "*") minus exclude, intersected with the products.
 * A selector that matches no rule in the registry is a usage error.
 */
export function selectRules(
  rules: readonly AnyRule[],
  include: readonly string[],
  exclude: readonly string[],
  products: readonly Product[],
): AnyRule[] {
  const inc = splitSelectors(include);
  const exc = splitSelectors(exclude);
  const resolve = (selectors: string[]): Set<string> => {
    const ids = new Set<string>();
    for (const s of selectors) {
      const hit = matchSelector(s, rules);
      if (hit.length === 0) throw new UsageError(`Rule selector "${s}" matches no rule`, "Run parspack-audit --list-rules to see rule ids and tags.");
      for (const r of hit) ids.add(r.id);
    }
    return ids;
  };
  const included = resolve(inc.length > 0 ? inc : ["*"]);
  const excluded = resolve(exc);
  return rules.filter((r) => included.has(r.id) && !excluded.has(r.id) && products.includes(r.product));
}
