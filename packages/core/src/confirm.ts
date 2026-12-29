/**
 * Confirmation protocol (prepare -> confirm). A risky call returns a preview
 * and a single-use token and sends nothing; only parspack_confirm executes the
 * stored request, bound to the tenant's credential, after a minimum age and
 * before the token expires. The store keeps arguments, never credentials.
 */
import { createHash, randomBytes } from "node:crypto";
import { CONFIRM_INCLUDE } from "./classify.js";
import type { Config } from "./config.js";
import { callRisk } from "./gating.js";
import { isSimulated } from "./http.js";
import type { OperationDef } from "./types.js";

export type Risk = "billable" | "destructive" | "disruptive" | "write";

/** The risks that make this call need confirmation under the config, or null when it runs directly. */
export function needsConfirmation(op: OperationDef, args: Record<string, unknown>, config: Config): Risk[] | null {
  const mode = config.confirmMode ?? "off";
  if (mode === "off") return null;
  // Dry-run output is already a preview and sends nothing.
  if (isSimulated(op, config)) return null;
  const r = callRisk(op, args);
  const risk: Risk[] = [];
  if (r.billable) risk.push("billable");
  if (r.destructive) risk.push("destructive");
  if (CONFIRM_INCLUDE.includes(op.name)) risk.push("disruptive");
  if (mode === "writes" && !op.readOnly && risk.length === 0) risk.push("write");
  return risk.length > 0 ? risk : null;
}

/** JSON with object keys sorted recursively, arrays in order, no whitespace, undefined dropped. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return value === undefined ? "null" : JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? "null" : canonicalJson(v))).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

export const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

/** Hash of a request as it would be sent: method, URL and parsed body. */
export function requestHash(request: { method: string; url: string; body?: string }): string {
  return sha256(canonicalJson({ method: request.method, url: request.url, body: request.body === undefined ? null : JSON.parse(request.body) }));
}

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const CONFIRM_TOKEN_PATTERN = /^cfm_[0-9A-HJKMNP-TV-Z]{20}$/;

/** `cfm_` + 20 Crockford base32 characters (100 random bits). */
export function generateConfirmToken(random: (n: number) => Buffer = randomBytes): string {
  const bytes = random(13); // 104 bits, 100 used
  let bits = 0n;
  for (const b of bytes) bits = (bits << 8n) | BigInt(b);
  let out = "";
  for (let i = 0; i < 20; i++) {
    out = CROCKFORD[Number(bits & 31n)]! + out;
    bits >>= 5n;
  }
  return `cfm_${out}`;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

export interface Pending {
  tokenHash: string;
  kind: "operation" | "curated";
  /** Operation id or curated tool name. */
  name: string;
  /** Deep-frozen structured clone of the arguments. */
  args: Readonly<Record<string, unknown>>;
  /** sha256(canonicalJson({method, url, body})) or the curated plan hash. */
  requestHash: string;
  /** Operation whose credential binds the token (the operation itself, or the curated tool's first write). */
  fpOperation: string;
  credentialFp: string;
  tenantKey: string;
  risk: Risk[];
  createdAt: number;
  validAfter: number;
  expiresAt: number;
}

export type PendingInput = Omit<Pending, "tokenHash" | "createdAt" | "validAfter" | "expiresAt" | "args"> & { args: Record<string, unknown> };

export interface ConfirmStoreOptions {
  /** Key for tenant keys and credential fingerprints (32+ bytes). Random per process by default. */
  secret?: Buffer;
  now?: () => number;
  random?: (n: number) => Buffer;
  /** Failed lookups allowed per tenant per minute before lookups are refused. */
  maxFailuresPerMinute?: number;
}

/** Outcome of looking a token up for a tenant. */
export type Lookup =
  | { status: "ok"; pending: Pending }
  | { status: "unknown" }
  | { status: "too_early"; pending: Pending; waitSeconds: number }
  | { status: "rate_limited"; waitSeconds: number };

/** Process-level store of pending confirmations. Keyed by sha256(token); never holds a credential. */
export class ConfirmStore {
  readonly secret: Buffer;
  private readonly now: () => number;
  private readonly random: (n: number) => Buffer;
  private readonly maxFailures: number;
  private readonly entries = new Map<string, Pending>();
  private readonly failures = new Map<string, number[]>();

  constructor(options: ConfirmStoreOptions = {}) {
    this.secret = options.secret ?? randomBytes(32);
    this.now = options.now ?? Date.now;
    this.random = options.random ?? randomBytes;
    this.maxFailures = options.maxFailuresPerMinute ?? 5;
  }

  /** Clock used by the store (shared with callers that need the same time base). */
  time(): number {
    return this.now();
  }

  /**
   * Store a pending call and return its token. Replaces an earlier entry for
   * the same (tenant, request) so a stale token cannot stay executable, and
   * drops the tenant's oldest entries beyond `maxPending`.
   */
  issue(input: PendingInput, limits: { ttlSeconds: number; minAgeMs: number; maxPending: number }): { token: string; pending: Pending } {
    const now = this.now();
    this.expire(now);
    for (const [hash, p] of this.entries) {
      if (p.tenantKey === input.tenantKey && p.requestHash === input.requestHash) this.entries.delete(hash);
    }
    const token = generateConfirmToken(this.random);
    const pending: Pending = {
      ...input,
      args: deepFreeze(structuredClone(input.args)),
      risk: [...input.risk],
      tokenHash: sha256(token),
      createdAt: now,
      validAfter: now + limits.minAgeMs,
      expiresAt: now + limits.ttlSeconds * 1000,
    };
    this.entries.set(pending.tokenHash, pending);
    const own = [...this.entries.values()].filter((p) => p.tenantKey === input.tenantKey).sort((a, b) => a.createdAt - b.createdAt);
    for (const p of own.slice(0, Math.max(0, own.length - limits.maxPending))) this.entries.delete(p.tokenHash);
    return { token, pending };
  }

  /**
   * Find a token for a tenant whose credential fingerprint for the stored
   * operation is `fingerprint(pending)`. Unknown, expired and wrong-credential
   * tokens give the same answer and count as failures; a wrong-credential
   * attempt does not consume the entry.
   */
  lookup(token: unknown, tenantKey: string, fingerprint: (pending: Pending) => string): Lookup {
    const now = this.now();
    this.expire(now);
    const recent = (this.failures.get(tenantKey) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= this.maxFailures) {
      this.failures.set(tenantKey, recent);
      return { status: "rate_limited", waitSeconds: Math.max(1, Math.ceil((recent[0]! + 60_000 - now) / 1000)) };
    }
    const pending = typeof token === "string" ? this.entries.get(sha256(token.trim())) : undefined;
    if (!pending || pending.expiresAt <= now || fingerprint(pending) !== pending.credentialFp) {
      recent.push(now);
      this.failures.set(tenantKey, recent);
      return { status: "unknown" };
    }
    if (now < pending.validAfter) return { status: "too_early", pending, waitSeconds: Math.max(1, Math.ceil((pending.validAfter - now) / 1000)) };
    return { status: "ok", pending };
  }

  /** Discard a token when the fingerprint matches. Says nothing about whether it existed and counts no failure. */
  cancel(token: unknown, fingerprint: (pending: Pending) => string): void {
    const pending = typeof token === "string" ? this.entries.get(sha256(token.trim())) : undefined;
    if (pending && fingerprint(pending) === pending.credentialFp) this.entries.delete(pending.tokenHash);
  }

  /** Remove an entry; true when it was still there (single use: only one caller gets true). */
  take(pending: Pending): boolean {
    const current = this.entries.get(pending.tokenHash);
    if (current !== pending) return false;
    this.entries.delete(pending.tokenHash);
    return true;
  }

  /** Live entries (for tests and diagnostics). */
  size(tenantKey?: string): number {
    this.expire(this.now());
    return tenantKey === undefined ? this.entries.size : [...this.entries.values()].filter((p) => p.tenantKey === tenantKey).length;
  }

  private expire(now: number): void {
    for (const [hash, p] of this.entries) if (p.expiresAt <= now) this.entries.delete(hash);
    for (const [key, times] of this.failures) if (times.every((t) => now - t >= 60_000)) this.failures.delete(key);
  }
}
