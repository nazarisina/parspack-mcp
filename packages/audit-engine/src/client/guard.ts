/**
 * Layer 5 of the read-only guarantee: the fetch every request goes through.
 * Independent of the catalog: anything but a body-less GET to a pinned base
 * URL is recorded as a violation and refused. Also enforces the request budget,
 * the deadline, the global limiter and the per-request timeout.
 */
import type { FetchLike } from "@parspack/core";
import type { Limiter } from "./limiter.js";

/** Marker in the error thrown when the budget is spent; the client turns it into a `budget` gap. */
export const BUDGET_MARKER = "parspack-audit request budget reached";

export interface Guard {
  fetch: FetchLike;
  violations: string[];
  budgetExhausted(): boolean;
  requests(): number;
  saw429(): boolean;
}

export interface GuardOptions {
  inner: FetchLike;
  /** baseUrlFor(op, env) for every allowlisted operation, deduplicated, without trailing slash. */
  allowedPrefixes: string[];
  limiter: Limiter;
  maxRequests: number;
  deadlineAt: number;
  now: () => number;
  /** Per-request timeout, started when the request is actually sent (not while it waits in the queue). */
  timeoutMs?: number;
}

export function createGuard(o: GuardOptions): Guard {
  const violations: string[] = [];
  /** Requests actually sent (reported). */
  let count = 0;
  /** Requests admitted to the queue (the budget). */
  let reserved = 0;
  let exhausted = false;
  let rateLimited = false;
  const prefixes = o.allowedPrefixes.map((p) => p.replace(/\/+$/, ""));

  const refuse = (message: string): never => {
    violations.push(message);
    throw new Error(`parspack-audit safety guard: ${message}`);
  };

  const fetch: FetchLike = async (url, init) => {
    const method = String(init?.method ?? "GET").toUpperCase();
    if (method !== "GET") refuse(`refused ${method} ${url.split("?")[0]}: only GET is allowed`);
    if (init?.body !== undefined && init?.body !== null) refuse(`refused a request body to ${url.split("?")[0]}`);
    if (!prefixes.some((p) => url.startsWith(`${p}/`))) refuse(`refused ${url.split("?")[0]}: not under a known Parspack base URL`);

    if (exhausted || reserved >= o.maxRequests || o.now() >= o.deadlineAt) {
      exhausted = true;
      throw new Error(BUDGET_MARKER);
    }
    reserved++;
    return o.limiter.run(async () => {
      if (o.now() >= o.deadlineAt) {
        exhausted = true;
        throw new Error(BUDGET_MARKER);
      }
      count++;
      const { signal: _queued, ...rest } = init ?? {};
      const response = await o.inner(url, {
        ...rest,
        method: "GET",
        redirect: "manual",
        ...(o.timeoutMs ? { signal: AbortSignal.timeout(o.timeoutMs) } : {}),
      });
      if (response.status === 429) {
        rateLimited = true;
        o.limiter.halveRate();
      }
      return response;
    });
  };

  return {
    fetch,
    violations,
    budgetExhausted: () => exhausted,
    requests: () => count,
    saw429: () => rateLimited,
  };
}
