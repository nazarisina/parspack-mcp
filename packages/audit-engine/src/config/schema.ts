/**
 * validateConfig(unknown): AuditConfig — the hand-written validator of
 * .parspack-audit.yml (section 11.2). Unknown keys are errors with their path.
 */
import { PRODUCTS, type Product } from "@parspack/core";
import { RULES_BY_ID } from "../rules/registry.js";
import { expiryEnd } from "../engine/suppress.js";
import { SEVERITIES, SUPPORTED_PRODUCTS, UsageError, type IgnoreEntry, type Severity, type Thresholds, type WaiverEntry } from "../types.js";
import { DEFAULT_THRESHOLDS, LIMIT_RANGES } from "./defaults.js";

export interface AuditConfig {
  version: 1;
  label?: string;
  products?: Product[];
  rules?: { include?: string[]; exclude?: string[]; severity?: Record<string, Severity> };
  thresholds?: Partial<Thresholds>;
  failOn?: Severity | "none";
  minScore?: number;
  strict?: boolean;
  ignore?: IgnoreEntry[];
  waivers?: WaiverEntry[];
  allowLongWaivers?: boolean;
  limits?: Partial<{ concurrency: number; rps: number; maxRequests: number; timeoutSeconds: number; deadlineSeconds: number }>;
}

const TOP_KEYS = ["version", "label", "products", "rules", "thresholds", "failOn", "minScore", "strict", "ignore", "waivers", "allowLongWaivers", "limits"];
const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const err = (path: string, message: string): never => {
  throw new UsageError(`Config error at ${path}: ${message}`);
};

function onlyKeys(o: Record<string, unknown>, allowed: readonly string[], path: string): void {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) err(path ? `${path}.${k}` : k, `unknown key "${k}"`);
}

const string = (v: unknown, path: string): string => (typeof v === "string" ? v : err(path, "must be a string"));
const strings = (v: unknown, path: string): string[] =>
  Array.isArray(v) ? v.map((x, i) => (typeof x === "string" || typeof x === "number" ? String(x) : err(`${path}[${i}]`, "must be a string"))) : err(path, "must be a list");
const bool = (v: unknown, path: string): boolean => (typeof v === "boolean" ? v : err(path, "must be true or false"));
const nonNegInt = (v: unknown, path: string): number => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : err(path, "must be a non-negative integer"));
const severity = (v: unknown, path: string): Severity =>
  typeof v === "string" && (SEVERITIES as readonly string[]).includes(v.toLowerCase()) ? (v.toLowerCase() as Severity) : err(path, `must be one of ${SEVERITIES.join(", ")}`);

/** Date as YYYY-MM-DD; YAML may parse an unquoted date into a Date object. */
function dateText(v: unknown, path: string): string {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = typeof v === "string" ? v.trim() : err(path, "must be a date YYYY-MM-DD");
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) err(path, "must be a date YYYY-MM-DD");
  const t = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== s) err(path, `"${s}" is not a valid date`);
  return s;
}

const NUMBER_KEYS = [
  "zoneExpiryDays",
  "sslPendingDays",
  "unpaidOrderDays",
  "stoppedVmDays",
  "snapshotMaxAgeDays",
  "hstsMinMaxAge",
  "sshRsaMinBits",
  "trafficUsagePercent",
  "fuzzyMaxDistance",
  "backupMaxAgeDays",
  "hostUsagePercent",
  "hostDueDays",
  "maxExtraFtpAccounts",
  "podRestartMax",
  "paasCreditRunwayDays",
  "idleTrafficBytesPerDay",
] as const;
const LIST_KEYS = ["lockExemptTlds", "whoisExemptTlds", "sslIssuedStatuses", "sslInactiveStatuses"] as const;
const TIER_KEYS = { certExpiryDays: ["critical", "high"], domainExpiryDays: ["critical", "high", "medium"] } as const;
export const THRESHOLD_KEYS: readonly string[] = [...Object.keys(TIER_KEYS), ...NUMBER_KEYS, "sensitivePorts", "loginPathPattern", ...LIST_KEYS];

/** Validates a partial thresholds object (from the file) merged over `base`; returns the merged, validated result. */
export function mergeThresholds(base: Thresholds, raw: unknown, path = "thresholds"): Thresholds {
  if (raw === undefined || raw === null) return base;
  if (!isObj(raw)) return err(path, "must be a mapping");
  onlyKeys(raw, THRESHOLD_KEYS, path);
  const out: Thresholds = structuredClone(base);
  for (const [key, tiers] of Object.entries(TIER_KEYS)) {
    const v = raw[key];
    if (v === undefined) continue;
    if (!isObj(v)) err(`${path}.${key}`, "must be a mapping");
    const obj = v as Record<string, unknown>;
    onlyKeys(obj, tiers, `${path}.${key}`);
    const target = out[key as keyof typeof TIER_KEYS] as unknown as Record<string, number>;
    for (const tier of tiers) if (obj[tier] !== undefined) target[tier] = nonNegInt(obj[tier], `${path}.${key}.${tier}`);
  }
  for (const key of NUMBER_KEYS) if (raw[key] !== undefined) out[key] = nonNegInt(raw[key], `${path}.${key}`);
  if (raw.sensitivePorts !== undefined) {
    if (!Array.isArray(raw.sensitivePorts)) err(`${path}.sensitivePorts`, "must be a list of ports");
    out.sensitivePorts = (raw.sensitivePorts as unknown[]).map((p, i) => {
      const n = typeof p === "string" && /^\d+$/.test(p) ? Number(p) : p;
      return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 65535 ? n : err(`${path}.sensitivePorts[${i}]`, "must be a port number 0-65535");
    });
  }
  if (raw.loginPathPattern !== undefined) out.loginPathPattern = string(raw.loginPathPattern, `${path}.loginPathPattern`);
  for (const key of LIST_KEYS) if (raw[key] !== undefined) out[key] = strings(raw[key], `${path}.${key}`).map((s) => s.trim().toLowerCase().replace(/^\./, ""));
  validateThresholds(out, path);
  return out;
}

export function validateThresholds(t: Thresholds, path = "thresholds"): void {
  if (!(t.certExpiryDays.critical <= t.certExpiryDays.high)) err(`${path}.certExpiryDays`, "tiers must be ascending (critical <= high)");
  const d = t.domainExpiryDays;
  if (!(d.critical <= d.high && d.high <= d.medium)) err(`${path}.domainExpiryDays`, "tiers must be ascending (critical <= high <= medium)");
  try {
    new RegExp(t.loginPathPattern, "i");
  } catch (e) {
    err(`${path}.loginPathPattern`, `does not compile: ${(e as Error).message}`);
  }
}

/** Applies one --threshold key=value (dotted tiers, comma-separated lists). */
export function applyThresholdFlag(t: Thresholds, assignment: string): Thresholds {
  const eq = assignment.indexOf("=");
  if (eq <= 0) throw new UsageError(`--threshold expects key=value, got "${assignment}"`);
  const key = assignment.slice(0, eq).trim();
  const value = assignment.slice(eq + 1).trim();
  const [head, tier] = key.split(".") as [string, string | undefined];
  const asInt = (v: string): number => {
    if (!/^\d+$/.test(v)) throw new UsageError(`--threshold ${key} must be a non-negative integer, got "${v}"`);
    return Number(v);
  };
  let raw: Record<string, unknown>;
  if (head in TIER_KEYS) {
    if (!tier) throw new UsageError(`--threshold ${head} needs a tier, e.g. ${head}.high=21`);
    raw = { [head]: { [tier]: asInt(value) } };
  } else if (tier) {
    throw new UsageError(`--threshold ${head} has no tiers`);
  } else if ((NUMBER_KEYS as readonly string[]).includes(head)) {
    raw = { [head]: asInt(value) };
  } else if (head === "sensitivePorts") {
    raw = { sensitivePorts: value.split(",").map((p) => asInt(p.trim())) };
  } else if (head === "loginPathPattern") {
    raw = { loginPathPattern: value };
  } else if ((LIST_KEYS as readonly string[]).includes(head)) {
    raw = { [head]: value.split(",").map((s) => s.trim()).filter(Boolean) };
  } else {
    throw new UsageError(`Unknown threshold "${head}"`, `Known thresholds: ${THRESHOLD_KEYS.join(", ")}`);
  }
  return mergeThresholds(t, raw, "--threshold");
}

function suppressionEntry(raw: unknown, path: string, waiver: boolean, now: number, allowLong: boolean): IgnoreEntry | WaiverEntry {
  if (!isObj(raw)) return err(path, "must be a mapping");
  onlyKeys(raw, waiver ? ["rule", "resource", "reason", "expires", "approvedBy"] : ["rule", "reason", "expires", "approvedBy"], path);
  const rule = string(raw.rule, `${path}.rule`).trim().toUpperCase();
  const def = RULES_BY_ID.get(rule);
  if (!def) err(`${path}.rule`, `unknown rule id "${raw.rule}" (an exact rule id is required, no globs)`);
  if (raw.reason === undefined) err(`${path}.reason`, "a reason is required");
  const reason = string(raw.reason, `${path}.reason`).trim();
  if (reason.length < 10) err(`${path}.reason`, "must be at least 10 characters");
  if (raw.expires === undefined) err(`${path}.expires`, "an expiry date is required");
  const expires = dateText(raw.expires, `${path}.expires`);
  if (!allowLong && expiryEnd(expires) - now > 366 * 86_400_000) {
    err(`${path}.expires`, `${expires} is more than 366 days away; set allowLongWaivers: true to allow it`);
  }
  const approvedBy = raw.approvedBy === undefined ? undefined : string(raw.approvedBy, `${path}.approvedBy`);
  const base: IgnoreEntry = { rule, reason, expires, ...(approvedBy ? { approvedBy } : {}) };
  if (!waiver) return base;
  const resource = string(raw.resource, `${path}.resource`).trim();
  if (!resource) err(`${path}.resource`, "must not be empty");
  const colon = resource.indexOf(":");
  const prefix = colon > 0 ? resource.slice(0, colon) : "";
  if (prefix && !/[*?]/.test(prefix) && prefix.toLowerCase() !== def!.resourceKind) {
    err(`${path}.resource`, `"${resource}" names a ${prefix}, but ${rule} checks ${def!.resourceKind}`);
  }
  return { ...base, resource };
}

/** Validates the parsed YAML. `now` is the run date (for the waiver expiry limit). */
export function validateConfig(raw: unknown, now: number): AuditConfig {
  if (!isObj(raw)) return err("(root)", "the config file must be a mapping");
  onlyKeys(raw, TOP_KEYS, "");
  if (raw.version !== 1) err("version", "is required and must be 1");
  const out: AuditConfig = { version: 1 };
  if (raw.label !== undefined) out.label = string(raw.label, "label");
  if (raw.products !== undefined) {
    const products = strings(raw.products, "products").map((p) => p.trim().toLowerCase());
    for (const [i, p] of products.entries()) {
      if (!(PRODUCTS as readonly string[]).includes(p)) err(`products[${i}]`, `unknown product "${p}"`);
      if (!(SUPPORTED_PRODUCTS as readonly string[]).includes(p)) err(`products[${i}]`, `"${p}" is not audited by this version (planned for v0.2)`);
    }
    out.products = products as Product[];
  }
  if (raw.rules !== undefined) {
    if (!isObj(raw.rules)) err("rules", "must be a mapping");
    const r = raw.rules as Record<string, unknown>;
    onlyKeys(r, ["include", "exclude", "severity"], "rules");
    out.rules = {};
    if (r.include !== undefined) out.rules.include = strings(r.include, "rules.include");
    if (r.exclude !== undefined) out.rules.exclude = strings(r.exclude, "rules.exclude");
    if (r.severity !== undefined) {
      if (!isObj(r.severity)) err("rules.severity", "must be a mapping of rule id to severity");
      out.rules.severity = {};
      for (const [id, sev] of Object.entries(r.severity as Record<string, unknown>)) {
        const rid = id.toUpperCase();
        if (!RULES_BY_ID.has(rid)) err(`rules.severity.${id}`, `unknown rule id "${id}"`);
        out.rules.severity[rid] = severity(sev, `rules.severity.${id}`);
      }
    }
  }
  if (raw.thresholds !== undefined) {
    mergeThresholds(DEFAULT_THRESHOLDS, raw.thresholds);
    out.thresholds = raw.thresholds as Partial<Thresholds>;
  }
  if (raw.failOn !== undefined) {
    const f = typeof raw.failOn === "string" ? raw.failOn.toLowerCase() : raw.failOn;
    out.failOn = f === "none" ? "none" : severity(f, "failOn");
  }
  if (raw.minScore !== undefined) {
    const s = nonNegInt(raw.minScore, "minScore");
    if (s > 100) err("minScore", "must be between 0 and 100");
    out.minScore = s;
  }
  if (raw.strict !== undefined) out.strict = bool(raw.strict, "strict");
  if (raw.allowLongWaivers !== undefined) out.allowLongWaivers = bool(raw.allowLongWaivers, "allowLongWaivers");
  const allowLong = out.allowLongWaivers ?? false;
  if (raw.ignore !== undefined && raw.ignore !== null) {
    if (!Array.isArray(raw.ignore)) err("ignore", "must be a list");
    out.ignore = (raw.ignore as unknown[]).map((e, i) => suppressionEntry(e, `ignore[${i}]`, false, now, allowLong));
  }
  if (raw.waivers !== undefined && raw.waivers !== null) {
    if (!Array.isArray(raw.waivers)) err("waivers", "must be a list");
    out.waivers = (raw.waivers as unknown[]).map((e, i) => suppressionEntry(e, `waivers[${i}]`, true, now, allowLong) as WaiverEntry);
  }
  if (raw.limits !== undefined) {
    if (!isObj(raw.limits)) err("limits", "must be a mapping");
    const l = raw.limits as Record<string, unknown>;
    onlyKeys(l, Object.keys(LIMIT_RANGES), "limits");
    out.limits = {};
    for (const [k, [min, max]] of Object.entries(LIMIT_RANGES)) {
      if (l[k] === undefined) continue;
      const n = nonNegInt(l[k], `limits.${k}`);
      if (n < min || n > max) err(`limits.${k}`, `must be between ${min} and ${max}`);
      (out.limits as Record<string, number>)[k] = n;
    }
  }
  return out;
}
