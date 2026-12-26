/** DNS helpers: SPF and DMARC parsing, MX targets, record lookups within a zone. */
import type { DnsRecordData, Resource } from "../../types.js";

export const enabledValues = (r: DnsRecordData): string[] => r.values.filter((v) => !v.disabled).map((v) => v.content);

export const unquote = (text: string): string => {
  const t = text.trim();
  // TXT values may arrive as one quoted string or several quoted chunks: "a" "b" -> ab
  if (/^".*"$/s.test(t)) return t.replace(/"\s*"/g, "").replace(/^"|"$/g, "");
  return t;
};

export interface SpfVerdict {
  /** The worst problem, or undefined when the record is fine. */
  problem?: "plus_all" | "soft_question" | "no_all";
  all?: string;
}

/** Evaluates one SPF record: "+all" (high), "?all" or neither all nor redirect= (low). */
export function checkSpf(record: string): SpfVerdict {
  const terms = record.trim().toLowerCase().split(/\s+/).slice(1);
  const allTerm = terms.find((t) => /^[+?~-]?all$/.test(t));
  const redirect = terms.some((t) => t.startsWith("redirect="));
  if (allTerm === "+all" || allTerm === "all") return { problem: "plus_all", all: allTerm };
  if (allTerm === "?all") return { problem: "soft_question", all: allTerm };
  if (!allTerm && !redirect) return { problem: "no_all" };
  return allTerm ? { all: allTerm } : {};
}

/** DMARC tag p= (lowercase), or undefined. */
export function dmarcPolicy(record: string): string | undefined {
  const m = /(?:^|;)\s*p\s*=\s*([a-z]+)/i.exec(record);
  return m?.[1]?.toLowerCase();
}

/** MX target as a host name: trailing dot removed, the zone appended when it has no dot. */
export function mxTarget(content: string, zone: string): string {
  // MX content may carry the priority ("10 mail.example.com").
  const parts = content.trim().split(/\s+/);
  const host = (parts.length > 1 && /^\d+$/.test(parts[0]!) ? parts[1]! : parts[0]!).toLowerCase().replace(/\.$/, "");
  if (host === "" || host === "@") return zone;
  return host.includes(".") ? host : `${host}.${zone}`;
}

/** Host label of an fqdn inside the zone ("@" for the apex), or undefined when outside. */
export function hostInZone(fqdn: string, zone: string): string | undefined {
  if (fqdn === zone) return "@";
  if (fqdn.endsWith(`.${zone}`)) return fqdn.slice(0, -zone.length - 1);
  return undefined;
}

export const isProxiedAddress = (r: Resource<"cdn.dns_record">): boolean =>
  (r.data.type === "A" || r.data.type === "AAAA") && r.data.proxied;
