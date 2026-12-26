/** Suppressions (section 10.1): ignores (a whole rule) and waivers (a rule on matching resources), with expiry. */
import { globToRegExp } from "@parspack/core";
import type { CheckRecord, Finding, IgnoreEntry, Notice, SuppressedFinding, Suppression, WaiverEntry } from "../types.js";

/** End of the expiry day, UTC, in milliseconds. */
export function expiryEnd(expires: string): number {
  const [y, m, d] = expires.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d, 23, 59, 59, 999);
}

export const isExpired = (entry: IgnoreEntry, now: number): boolean => now > expiryEnd(entry.expires);

/** Waiver resource glob, matched case-insensitively against the key and against `${kind}:${name}`. */
export function waiverMatches(pattern: string, finding: Pick<Finding, "resource">): boolean {
  const re = globToRegExp(pattern.trim());
  return re.test(finding.resource.key) || re.test(`${finding.resource.kind}:${finding.resource.name}`);
}

export interface SuppressInput {
  findings: readonly Finding[];
  checks: readonly CheckRecord[];
  ignore: readonly IgnoreEntry[];
  waivers: readonly WaiverEntry[];
  enabled: boolean;
  now: number;
}

export interface SuppressOutput {
  open: Finding[];
  suppressed: SuppressedFinding[];
  checks: CheckRecord[];
  notices: Notice[];
}

type Entry = { kind: "ignore"; entry: IgnoreEntry } | { kind: "waiver"; entry: WaiverEntry };

const describe = (e: Entry): string => (e.kind === "ignore" ? `ignore ${e.entry.rule}` : `waiver ${e.entry.rule} ${e.entry.resource}`);

export function applySuppressions(input: SuppressInput): SuppressOutput {
  const checks = input.checks.map((c) => ({ ...c }));
  if (!input.enabled) return { open: [...input.findings], suppressed: [], checks, notices: [] };
  const entries: Entry[] = [
    ...input.ignore.map((entry) => ({ kind: "ignore" as const, entry })),
    ...input.waivers.map((entry) => ({ kind: "waiver" as const, entry })),
  ];
  const active = entries.filter((e) => !isExpired(e.entry, input.now));
  const used = new Set<Entry>();
  const notices: Notice[] = [];
  for (const e of entries) {
    if (isExpired(e.entry, input.now)) {
      notices.push({
        code: "expired_suppression",
        message: `${describe(e)} expired on ${e.entry.expires}; it no longer suppresses anything`,
        data: { rule: e.entry.rule, expires: e.entry.expires, ...(e.kind === "waiver" ? { resource: e.entry.resource } : {}) },
      });
    }
  }

  const open: Finding[] = [];
  const suppressed: SuppressedFinding[] = [];
  for (const f of input.findings) {
    const matching = active.filter(
      (e) => e.entry.rule.toUpperCase() === f.ruleId && (e.kind === "ignore" || waiverMatches(e.entry.resource, f)),
    );
    if (matching.length === 0) {
      open.push(f);
      continue;
    }
    matching.forEach((m) => used.add(m));
    const chosen = matching.reduce((a, b) => (expiryEnd(b.entry.expires) > expiryEnd(a.entry.expires) ? b : a));
    const suppression: Suppression = {
      type: chosen.kind,
      reason: chosen.entry.reason,
      expires: chosen.entry.expires,
      ...(chosen.entry.approvedBy ? { approvedBy: chosen.entry.approvedBy } : {}),
    };
    suppressed.push({ ...f, suppression });
    const check = checks.find((c) => c.ruleId === f.ruleId && c.resourceKey === f.resource.key && c.outcome === "fail");
    if (check) check.outcome = "suppressed";
  }
  for (const e of active) {
    if (!used.has(e)) {
      notices.push({
        code: "unused_suppression",
        message: `${describe(e)} matches no failing check`,
        data: { rule: e.entry.rule, ...(e.kind === "waiver" ? { resource: e.entry.resource } : {}) },
      });
    }
  }
  return { open, suppressed, checks, notices };
}
