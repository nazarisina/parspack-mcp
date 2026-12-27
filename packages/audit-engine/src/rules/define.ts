/** Rule definition (section 6.1). Rules are pure, synchronous and cannot reach the API. */
import type { Product } from "@parspack/core";
import type { InventoryView } from "../inventory/indexes.js";
import type { Category, CheckResult, Evidence, Remediation, Resource, ResourceKind, Severity, Thresholds } from "../types.js";

export interface RuleContext {
  inv: InventoryView;
  thresholds: Thresholds;
  /** Milliseconds; the audit's clock. Rules must not call Date.now(). */
  now: number;
}

export interface RuleDef<K extends ResourceKind = ResourceKind> {
  id: string;
  title: string;
  severity: Severity;
  category: Category;
  product: Product;
  resourceKind: K;
  tags: readonly string[];
  rationale: string;
  remediation: Remediation | ((resource: Resource<K>, ctx: RuleContext) => Remediation);
  references: readonly string[];
  requires?: ReadonlyArray<string>;
  requiresProducts?: readonly Product[];
  since: string;
  /** "tiered" when check() sets severity per finding. */
  tiered?: boolean;
  appliesTo?(resource: Resource<K>, ctx: RuleContext): boolean;
  check(resource: Resource<K>, ctx: RuleContext): CheckResult;
}

/** Identity, for type inference. */
export function defineRule<K extends ResourceKind>(rule: RuleDef<K>): RuleDef<K> {
  return rule;
}

export type AnyRule = RuleDef<ResourceKind>;

export const pass = (): CheckResult => ({ status: "pass" });
export const skip = (reason: string): CheckResult => ({ status: "skip", reason });
/** The data was read but does not settle the check: reported as not evaluated (insufficient_data), never a finding. */
export const unknown = (detail: string): CheckResult => ({ status: "unknown", detail });
export const fail = (
  message: string,
  evidence: Evidence,
  extra: { severity?: Severity; remediation?: Partial<Remediation>; discriminator?: string } = {},
): CheckResult => ({ status: "fail", message, evidence, ...extra });

/**
 * The rule-level remediation for documentation (--explain, --list-rules, rules.md):
 * per-resource remediations are rendered with placeholder values.
 */
export function describeRemediation(rule: AnyRule): Remediation {
  if (typeof rule.remediation !== "function") return rule.remediation;
  const placeholder = {
    kind: rule.resourceKind,
    product: rule.product,
    key: `${rule.resourceKind}:<id>`,
    id: "<id>",
    name: "<name>",
    data: { uuid: "<zone_uuid>", hashId: "<domainId>", ddos: { ok: false } },
  } as unknown as Resource<ResourceKind>;
  try {
    return rule.remediation(placeholder, { inv: undefined as unknown as InventoryView, thresholds: undefined as unknown as Thresholds, now: 0 });
  } catch {
    return { text: "" };
  }
}

/** The value of a fact the evaluator already checked (rules list it in `requires`). */
export function factValue<T>(fact: { ok: true; value: T } | { ok: false }): T | undefined {
  return fact.ok ? fact.value : undefined;
}
