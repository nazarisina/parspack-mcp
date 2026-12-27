/**
 * AuditClient (section 4.3): the only way the engine talks to the API.
 * Every call: allowlist check -> core callOp / listAll (read-only config, full
 * gating) -> guarded fetch -> envelope check -> sanitizer -> Fetched<T>.
 * API failures become gaps; only safety violations throw.
 */
import {
  briefError,
  denyReason,
  isObj,
  listAll,
  callOp,
  type Config,
  type CuratedContext,
  type OperationDef,
  type SleepLike,
} from "@parspack/core";
import { AuditAbort, type Fetched, type Gap, type GapReason } from "../types.js";
import { isAuditOperation, type AuditOperation } from "./allowlist.js";
import { BUDGET_MARKER, type Guard } from "./guard.js";
import { sanitize } from "./sanitize.js";

export type ListFetched = Fetched<unknown[]> & { partial?: Gap };

export interface AuditClient {
  get(operation: AuditOperation, args?: Record<string, unknown>, resource?: string): Promise<Fetched<unknown>>;
  /** Every page; a partially fetched list is ok with `partial` set to the gap. */
  list(operation: AuditOperation, args?: Record<string, unknown>, resource?: string): Promise<ListFetched>;
  readonly stats: { requests: number; failed: number; retried: number };
}

export interface ClientOptions {
  config: Config;
  byName: ReadonlyMap<string, OperationDef>;
  guard: Guard;
  sleep?: SleepLike;
  /** Pages per list (default 50). */
  maxPages?: number;
}

const ENVELOPE_KEYS = new Set(["success", "status", "message", "code", "links", "meta", "errors"]);
const MAX_MESSAGE = 300;

/** HTTP 200 with an error envelope: success false, status false or "error". */
export function envelopeError(body: unknown): string | undefined {
  if (!isObj(body)) return undefined;
  if (body.success === false || body.status === false || body.status === "error") {
    const msg = typeof body.message === "string" ? body.message : "the API reported a failure";
    return `API error: ${msg}`;
  }
  return undefined;
}

/** The payload: body.data, or the single non-envelope key, or the body itself. */
export function unwrap(body: unknown): unknown {
  if (!isObj(body)) return body;
  if ("data" in body) return body.data;
  const keys = Object.keys(body).filter((k) => !ENVELOPE_KEYS.has(k));
  if (keys.length === 1) return body[keys[0]!];
  return body;
}

export function classifyStatus(op: Pick<OperationDef, "product">, status: number, body: unknown): GapReason {
  if (status === 401) return "unauthorized";
  if (status === 403) {
    const msg = isObj(body) ? String(body.message ?? "") : typeof body === "string" ? body : "";
    return op.product === "cdn" && /hasn'?t access to this action/i.test(msg) ? "plan_limit" : "forbidden";
  }
  if (status === 404) return "not_found";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "server_error";
  if (status === 0) return "network";
  return "api_error";
}

const cut = (text: string): string => (text.length > MAX_MESSAGE ? `${text.slice(0, MAX_MESSAGE - 1)}…` : text);

export function createAuditClient(o: ClientOptions): AuditClient {
  const stats = { requests: 0, failed: 0, retried: 0 };
  const ctx: CuratedContext = {
    config: o.config,
    byName: o.byName,
    deps: { fetch: o.guard.fetch, ...(o.sleep ? { sleep: o.sleep } : {}) },
  };
  const maxPages = o.maxPages ?? 50;

  const opFor = (name: string): OperationDef => {
    if (!isAuditOperation(name)) throw new AuditAbort("safety", `Operation ${name} is not on the auditor's allowlist`);
    const op = o.byName.get(name);
    if (!op) throw new AuditAbort("safety", `Operation ${name} is not in the catalog`);
    return op;
  };

  const checkGuard = (): void => {
    stats.requests = o.guard.requests();
    if (o.guard.violations.length > 0) {
      throw new AuditAbort("safety", `Fetch guard violation: ${o.guard.violations[0]}`);
    }
  };

  const gap = (op: OperationDef, reason: GapReason, message: string, resource?: string, httpStatus?: number): Gap => {
    stats.failed++;
    return {
      operation: op.name,
      reason,
      ...(httpStatus ? { httpStatus } : {}),
      message: cut(briefError(message)),
      ...(resource ? { resource } : {}),
    };
  };

  /** Classify a failed call (blocked, status 0, HTTP error). */
  const failure = (
    op: OperationDef,
    res: { status?: number; error?: string; blocked?: boolean; data?: unknown; attempts?: number },
    resource?: string,
  ): Gap => {
    const message = res.error ?? `${op.name} failed`;
    // Blocked by core gating: in practice PARSPACK_DENY_OPERATIONS (the allowlist rules out the other gates).
    if (res.blocked) return gap(op, "denied", denyReason(op, o.config) ? message : `${op.name} is blocked by the safety settings`, resource);
    const status = res.status ?? 0;
    if (status === 0) {
      if (message.includes(BUDGET_MARKER) || o.guard.budgetExhausted()) return gap(op, "budget", `${op.name}: not sent, the request budget or deadline was reached`, resource);
      if (res.attempts === 0 && /No credentials/i.test(message)) return gap(op, "no_credentials", message, resource);
      return gap(op, "network", message, resource);
    }
    return gap(op, classifyStatus(op, status, res.data), message, resource, status);
  };

  return {
    stats,
    async get(name, args = {}, resource) {
      const op = opFor(name);
      if (o.guard.budgetExhausted()) return { ok: false, gap: failure(op, { status: 0, error: BUDGET_MARKER }, resource) };
      const res = await callOp(ctx, op.name, args);
      if (res.attempts > 1) stats.retried += res.attempts - 1;
      checkGuard();
      if (!res.ok) return { ok: false, gap: failure(op, res, resource) };
      if (typeof res.data === "string") return { ok: false, gap: gap(op, "api_error", `${op.name}: the response is not JSON`, resource, res.status) };
      const env = envelopeError(res.data);
      if (env) return { ok: false, gap: gap(op, "api_error", `${op.name}: ${env}`, resource, res.status) };
      return { ok: true, value: sanitize(op.name, unwrap(res.data)) };
    },
    async list(name, args = {}, resource) {
      const op = opFor(name);
      if (o.guard.budgetExhausted()) return { ok: false, gap: failure(op, { status: 0, error: BUDGET_MARKER }, resource) };
      const callArgs = { ...args };
      const perPage = op.pagination?.perPage;
      if (perPage && callArgs[perPage] === undefined) callArgs[perPage] = 100;
      const out = await listAll(ctx, op, callArgs, maxPages);
      checkGuard();
      if (!out.ok) return { ok: false, gap: failure(op, out, resource) };
      if (out.raw !== undefined) {
        const env = typeof out.raw === "string" ? "the response is not JSON" : envelopeError(out.raw);
        if (env) return { ok: false, gap: gap(op, "api_error", `${op.name}: ${env}`, resource) };
      }
      const items = sanitize(op.name, out.items) as unknown[];
      if (!out.complete && out.error) {
        const m = /HTTP (\d{3})/.exec(out.error);
        const status = m ? Number(m[1]) : 0;
        const partial = failure(op, { status, error: out.error }, resource);
        return { ok: true, value: items, partial };
      }
      if (!out.complete && out.nextPage !== undefined) {
        const partial = gap(op, "budget", `${op.name}: stopped after ${maxPages} pages`, resource);
        return { ok: true, value: items, partial };
      }
      return { ok: true, value: items };
    },
  };
}
