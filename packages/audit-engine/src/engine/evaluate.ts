/** Evaluation (section 6.2): checks per rule and resource -> check records, findings, not-evaluated entries. */
import { callRisk, operationsByName } from "@parspack/core";
import type { AnyRule, RuleContext } from "../rules/define.js";
import type {
  CheckRecord,
  Evidence,
  EvidenceValue,
  Finding,
  FindingRemediation,
  NotEvaluatedEntry,
  NotEvaluatedReason,
  Notice,
  Remediation,
  Resource,
  ResourceRef,
  Severity,
} from "../types.js";
import { fingerprint } from "./fingerprint.js";

export interface Evaluation {
  checks: CheckRecord[];
  /** Failures before suppression, in evaluation order. */
  findings: Finding[];
  notEvaluated: NotEvaluatedEntry[];
  notices: Notice[];
}

export const resourceRef = (r: Resource): ResourceRef => ({
  key: r.key,
  kind: r.kind,
  product: r.product,
  id: r.id,
  name: r.name,
  ...(r.parent ? { parent: r.parent } : {}),
});

const MAX_KEYS = 10;
const MAX_STRING = 200;
const MAX_ITEMS = 25;
const cutText = (s: string): string => (s.length > MAX_STRING ? `${s.slice(0, MAX_STRING - 1)}…` : s);

/** At most 10 keys; strings cut to 200 characters; arrays to 25 strings. */
export function clampEvidence(evidence: Evidence): Evidence {
  const out: Evidence = {};
  for (const [k, v] of Object.entries(evidence).slice(0, MAX_KEYS)) {
    let value: EvidenceValue = v;
    if (typeof v === "string") value = cutText(v);
    else if (Array.isArray(v)) value = v.slice(0, MAX_ITEMS).map((x) => cutText(String(x)));
    else if (typeof v === "number" && !Number.isFinite(v)) value = null;
    out[k] = value;
  }
  return out;
}

const JSONISH = /^(true|false|null|-?\d+(\.\d+)?([eE][+-]?\d+)?|\[.*\]|\{.*\}|".*")$/s;
const SAFE = /^[A-Za-z0-9._:/@%+=,-]+$/;

function shellQuote(value: string): string {
  return SAFE.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`;
}

const DDOS_DEFAULTS = { trust_time: 3600, ban_time: 900 };
const HSTS_DEFAULT_MAX_AGE = 31_536_000;
const MIN_TLS = ["1.0", "1.1", "1.2", "1.3"];

/**
 * The curated parspack-cli command for an operation, when one exists. parspack-cli resolves a zone by its
 * domain, so these commands name the zone instead of printing its UUID. The syntax follows
 * packages/cli/src/commands/cdn.ts; anything the curated command cannot express gets undefined.
 */
export function curatedCommand(operation: string, args: Record<string, unknown>, zone: string | undefined): string | undefined {
  if (!zone) return undefined;
  const z = shellQuote(zone);
  switch (operation) {
    case "cdn_update_ddos_action": {
      if (!["none", "js", "recaptcha", "block"].includes(String(args.action))) return undefined;
      const trust = args.trust_time ?? DDOS_DEFAULTS.trust_time;
      const ban = args.ban_time ?? DDOS_DEFAULTS.ban_time;
      return [
        `parspack cdn ddos set ${z} ${String(args.action)}`,
        ...(trust !== DDOS_DEFAULTS.trust_time ? [`--trust-time ${shellQuote(String(trust))}`] : []),
        ...(ban !== DDOS_DEFAULTS.ban_time ? [`--ban-time ${shellQuote(String(ban))}`] : []),
      ].join(" ");
    }
    case "cdn_update_min_tls_version":
      return MIN_TLS.includes(String(args.min_tls_version)) ? `parspack cdn ssl set-min-tls ${z} ${String(args.min_tls_version)}` : undefined;
    case "cdn_update_hsts": {
      if (typeof args.enabled !== "boolean") return undefined;
      if (!args.enabled) return `parspack cdn ssl hsts ${z} off`;
      const maxAge = args.max_age ?? HSTS_DEFAULT_MAX_AGE;
      return `parspack cdn ssl hsts ${z} on${maxAge !== HSTS_DEFAULT_MAX_AGE ? ` --max-age ${shellQuote(String(maxAge))}` : ""}`;
    }
    case "cdn_update_dns_record": {
      // `dns upsert` replaces the values of host+type; with the same values and a new proxy mode it is the same update.
      const records = Array.isArray(args.records) ? (args.records as Array<Record<string, unknown>>) : [];
      const type = String(args.type ?? "");
      if (records.length === 0 || !["A", "AAAA", "CNAME"].includes(type) || records.some((r) => typeof r?.content !== "string" || Object.keys(r).length !== 1)) return undefined;
      return [
        `parspack cdn dns upsert ${z} ${shellQuote(String(args.host))} ${type}`,
        ...records.map((r) => shellQuote(String(r.content))),
        ...(args.ttl !== undefined ? [`--ttl ${shellQuote(String(args.ttl))}`] : []),
        ...(typeof args.proxy === "string" ? [`--proxy ${shellQuote(args.proxy)}`] : []),
      ].join(" ");
    }
    default:
      return undefined;
  }
}

/**
 * The command to run for a remediation (section 6.4): the curated parspack-cli command when one exists and the
 * zone's domain is known, else the equivalent `parspack call`.
 */
export function cliCommand(operation: string, args: Record<string, unknown>, names: { zone?: string } = {}): string {
  return curatedCommand(operation, args, names.zone) ?? callCommand(operation, args);
}

/** The generic `parspack call` command. */
export function callCommand(operation: string, args: Record<string, unknown>): string {
  const values = Object.values(args);
  if (values.some((v) => v !== null && typeof v === "object")) {
    return `parspack call ${operation} --data ${shellQuote(JSON.stringify(args))}`;
  }
  const params = Object.entries(args).map(([k, v]) => {
    if (typeof v === "string") {
      const sep = JSONISH.test(v.trim()) ? ":=" : "=";
      return `--param ${shellQuote(`${k}${sep}${v}`)}`;
    }
    return `--param ${shellQuote(`${k}=${String(v)}`)}`;
  });
  return [`parspack call ${operation}`, ...params].join(" ");
}

/** The domain of the CDN zone a remediation's zone_uuid names, for the curated command. */
function zoneNameOf(rem: Remediation, resource: Resource, ctx: RuleContext): string | undefined {
  const uuid = rem.api?.arguments.zone_uuid;
  if (typeof uuid !== "string") return undefined;
  if (resource.kind === "cdn.zone" && (resource.data as { uuid?: string }).uuid === uuid) return resource.name;
  return ctx.inv.byKind("cdn.zone").find((z) => z.data.uuid === uuid)?.name;
}

export function enrichRemediation(rem: Remediation, zone?: string): FindingRemediation {
  if (!rem.api) return { text: rem.text };
  const op = operationsByName().get(rem.api.operation);
  const risk = op ? callRisk(op, rem.api.arguments) : { destructive: false, billable: false };
  return {
    text: rem.text,
    api: {
      operation: rem.api.operation,
      arguments: rem.api.arguments,
      destructive: risk.destructive,
      billable: risk.billable,
      cli: cliCommand(rem.api.operation, rem.api.arguments, zone ? { zone } : {}),
    },
  };
}

export interface EvaluateOptions {
  /** User severity overrides by rule id (disable tiers). */
  severity: Record<string, Severity>;
}

/** Effective default severity of a rule (user override, else the rule's). */
export const ruleSeverity = (rule: AnyRule, overrides: Record<string, Severity>): Severity => overrides[rule.id] ?? rule.severity;

export function evaluate(rules: readonly AnyRule[], ctx: RuleContext, options: EvaluateOptions): Evaluation {
  const out: Evaluation = { checks: [], findings: [], notEvaluated: [], notices: [] };
  for (const rule of rules) {
    const resources = ctx.inv.byKind(rule.resourceKind);
    for (const resource of resources) {
      const base = { ruleId: rule.id, product: rule.product, category: rule.category, resourceKey: resource.key };
      const notEvaluated = (reason: NotEvaluatedReason, detail?: string): void => {
        out.checks.push({ ...base, outcome: "not_evaluated", reason });
        out.notEvaluated.push({ ruleId: rule.id, resource: resourceRef(resource), reason, ...(detail ? { detail: cutText(detail) } : {}) });
      };
      try {
        if (rule.appliesTo && !rule.appliesTo(resource, ctx)) continue;
      } catch (error) {
        notEvaluated("rule_error");
        out.notices.push({ code: "rule_error", message: `${rule.id} failed on ${resource.key}: ${(error as Error).message}`.slice(0, 300), data: { ruleId: rule.id, resource: resource.key } });
        continue;
      }
      const data = resource.data as unknown as Record<string, unknown>;
      const missing = (rule.requires ?? []).map((f) => data[f] as { ok: boolean; gap?: { reason: NotEvaluatedReason } } | undefined).find((f) => !f || !f.ok);
      if (missing !== undefined || (rule.requires ?? []).some((f) => data[f] === undefined)) {
        notEvaluated(missing?.gap?.reason ?? "api_error");
        continue;
      }
      if ((rule.requiresProducts ?? []).some((p) => !ctx.inv.has(p))) {
        notEvaluated("product_unavailable");
        continue;
      }
      let result;
      try {
        result = rule.check(resource, ctx);
      } catch (error) {
        notEvaluated("rule_error");
        out.notices.push({ code: "rule_error", message: `${rule.id} failed on ${resource.key}: ${(error as Error).message}`.slice(0, 300), data: { ruleId: rule.id, resource: resource.key } });
        continue;
      }
      if (result.status === "skip") continue;
      if (result.status === "unknown") {
        notEvaluated("insufficient_data", result.detail);
        continue;
      }
      if (result.status === "pass") {
        out.checks.push({ ...base, outcome: "pass" });
        continue;
      }
      const severity = options.severity[rule.id] ?? result.severity ?? rule.severity;
      const ruleRem = typeof rule.remediation === "function" ? rule.remediation(resource, ctx) : rule.remediation;
      const rem: Remediation = {
        text: result.remediation?.text ?? ruleRem.text,
        ...((result.remediation?.api ?? ruleRem.api) ? { api: (result.remediation?.api ?? ruleRem.api)! } : {}),
      };
      out.checks.push({ ...base, outcome: "fail", severity });
      out.findings.push({
        fingerprint: fingerprint(rule.id, resource.key, result.discriminator),
        ruleId: rule.id,
        severity,
        category: rule.category,
        product: rule.product,
        title: rule.title,
        message: cutText(result.message),
        resource: resourceRef(resource),
        evidence: clampEvidence(result.evidence),
        remediation: enrichRemediation(rem, zoneNameOf(rem, resource, ctx)),
        references: [...rule.references],
      });
    }
  }
  return out;
}
