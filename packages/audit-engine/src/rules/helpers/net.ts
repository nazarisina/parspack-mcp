/** Firewall port parsing, "world" addresses, IP and CIDR helpers (section 5.2). */
import type { FirewallRule } from "../../types.js";

const ALL_PORTS = new Set(["", "0", "all", "any", "*", "1-65535", "0-65535"]);

/** "all", a list of inclusive ranges, or [] (covers nothing) for anything unparsable. */
export function parsePorts(value: unknown): "all" | Array<[number, number]> {
  if (value === null || value === undefined) return "all";
  const text = String(value).trim().toLowerCase();
  if (ALL_PORTS.has(text)) return "all";
  const out: Array<[number, number]> = [];
  for (const part of text.split(",").map((p) => p.trim()).filter(Boolean)) {
    if (ALL_PORTS.has(part) && part !== "") return "all";
    const m = /^(\d{1,5})(?:\s*-\s*(\d{1,5}))?$/.exec(part);
    if (!m) return [];
    const from = Number(m[1]);
    const to = m[2] !== undefined ? Number(m[2]) : from;
    if (from > 65535 || to > 65535 || from > to) return [];
    if (from <= 1 && to === 65535) return "all";
    out.push([from, to]);
  }
  return out;
}

/** Normalized protocol: "" / any / * -> "all". */
export function normProtocol(value: unknown): string {
  const p = String(value ?? "").trim().toLowerCase();
  return p === "" || p === "any" || p === "*" ? "all" : p;
}

export const WORLD = new Set(["0.0.0.0/0", "::/0", "0.0.0.0", "::"]);
export const isWorld = (addresses: readonly string[]): boolean => addresses.some((a) => WORLD.has(a.trim().toLowerCase()));

/** True when the rule applies to the protocol ("all" covers tcp and udp, never icmp). */
export function coversProtocol(rule: FirewallRule, protocol: "tcp" | "udp"): boolean {
  return rule.protocol === protocol || rule.protocol === "all";
}

export function coversPort(rule: FirewallRule, port: number): boolean {
  if (rule.protocol === "icmp") return false;
  if (rule.ports === "all") return true;
  return rule.ports.some(([a, b]) => port >= a && port <= b);
}

// ------------------------------------------------------------------ IP

export function parseIpv4(ip: string): number | undefined {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip.trim());
  if (!m) return undefined;
  const parts = m.slice(1).map(Number);
  if (parts.some((p) => p > 255)) return undefined;
  return ((parts[0]! << 24) >>> 0) + (parts[1]! << 16) + (parts[2]! << 8) + parts[3]!;
}

/** IPv6 as a BigInt, or undefined. */
export function parseIpv6(ip: string): bigint | undefined {
  let text = ip.trim().toLowerCase();
  if (!text.includes(":")) return undefined;
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (v4) {
    const n = parseIpv4(v4[1]!);
    if (n === undefined) return undefined;
    text = text.slice(0, -v4[1]!.length) + ((n >>> 16) & 0xffff).toString(16) + ":" + (n & 0xffff).toString(16);
  }
  const halves = text.split("::");
  if (halves.length > 2) return undefined;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return undefined;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  let out = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return undefined;
    out = (out << 16n) + BigInt(parseInt(g, 16));
  }
  return out;
}

export const isIp = (value: string): boolean => parseIpv4(value) !== undefined || parseIpv6(value) !== undefined;

/** Canonical text of an IP (lowercase, IPv6 compressed form not required: used only for equality). */
export function canonicalIp(value: string): string {
  const v6 = parseIpv6(value);
  if (v6 !== undefined) return `v6:${v6.toString(16)}`;
  const v4 = parseIpv4(value);
  return v4 !== undefined ? `v4:${v4}` : value.trim().toLowerCase();
}

/** True when the IP is inside the CIDR (same family). */
export function inCidr(ip: string, cidr: string): boolean {
  const [base, lenText] = cidr.split("/");
  if (!base) return false;
  const a4 = parseIpv4(ip);
  const b4 = parseIpv4(base);
  if (a4 !== undefined && b4 !== undefined) {
    const len = lenText === undefined ? 32 : Number(lenText);
    if (!Number.isInteger(len) || len < 0 || len > 32) return false;
    if (len === 0) return true;
    const mask = (0xffffffff << (32 - len)) >>> 0;
    return (a4 & mask) >>> 0 === (b4 & mask) >>> 0;
  }
  const a6 = parseIpv6(ip);
  const b6 = parseIpv6(base);
  if (a6 !== undefined && b6 !== undefined) {
    const len = lenText === undefined ? 128 : Number(lenText);
    if (!Number.isInteger(len) || len < 0 || len > 128) return false;
    if (len === 0) return true;
    const shift = BigInt(128 - len);
    return a6 >> shift === b6 >> shift;
  }
  return false;
}

export const PRIVATE_RANGES = [
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "100.64.0.0/10",
  "0.0.0.0/32",
  "fc00::/7",
  "fe80::/10",
  "::1/128",
];

export const isPrivateIp = (ip: string): boolean => PRIVATE_RANGES.some((r) => inCidr(ip, r));
