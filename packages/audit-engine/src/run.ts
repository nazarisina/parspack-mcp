/** runAudit(): collect -> evaluate -> suppress -> score -> Report (section 4). */
import { randomUUID } from "node:crypto";
import {
  ConfigError,
  PRODUCT_NAMES,
  PRODUCTS,
  RequestError,
  authHeaders,
  baseUrlFor,
  defaultSleep,
  loadConfig,
  operationsByName,
  parseDenyList,
  type Env,
  type FetchLike,
  type Product,
  type SleepLike,
} from "@parspack/core";
import { AUDIT_OPERATIONS, NEVER_CALL, assertAllowlistOnce } from "./client/allowlist.js";
import { createAuditClient } from "./client/client.js";
import { createGuard } from "./client/guard.js";
import { createLimiter } from "./client/limiter.js";
import { COLLECTORS } from "./collectors/index.js";
import { demoInventory } from "./demo/inventory.js";
import { evaluate } from "./engine/evaluate.js";
import { selectRules } from "./engine/select.js";
import { applySuppressions } from "./engine/suppress.js";
import { InventoryBuilder } from "./inventory/builder.js";
import { buildView } from "./inventory/indexes.js";
import { buildReport } from "./report/build.js";
import { RULES } from "./rules/registry.js";
import { ENGINE_VERSION } from "./version.js";
import { AuditAbort, UsageError, type CoverageStatus, type Inventory, type Notice, type Report, type ResolvedOptions } from "./types.js";

export interface AuditDeps {
  fetch?: FetchLike;
  sleep?: SleepLike;
  now?: () => number;
  runId?: () => string;
  onProgress?: (e: ProgressEvent) => void;
  /** Receives the evaluated inventory (for --inventory-out). */
  onInventory?: (inventory: Inventory) => void;
}
export type ProgressEvent =
  | { type: "product"; product: Product; status: CoverageStatus; resources: number }
  | { type: "request"; total: number };

export const USER_AGENT = `parspack-auditor/${ENGINE_VERSION}`;

/** The core configuration used for every call (section 4.2). */
export function auditCoreEnv(env: Env, options: Pick<ResolvedOptions, "products" | "limits">): Env {
  let userDeny: string[];
  try {
    userDeny = parseDenyList(env.PARSPACK_DENY_OPERATIONS);
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  return {
    ...env,
    PARSPACK_READ_ONLY: "true",
    PARSPACK_ALLOW_DESTRUCTIVE: "false",
    PARSPACK_ALLOW_BILLING: "false",
    PARSPACK_DRY_RUN: "false",
    PARSPACK_PRODUCTS: options.products.join(","),
    PARSPACK_DENY_OPERATIONS: [...userDeny, ...NEVER_CALL].join(","),
    PARSPACK_TIMEOUT_MS: String(options.limits.timeoutMs),
    // Reports and inventories are shared and archived: secrets in API responses are always redacted.
    PARSPACK_SHOW_SECRETS: "false",
  };
}

/** Operations --plan prints, per selected product (from the allowlist and the catalog; no network). */
export function auditPlan(products: readonly Product[]): Array<{ product: Product; operations: Array<{ operation: string; method: string; path: string; per: string }> }> {
  const byName = operationsByName();
  return PRODUCTS.filter((p) => products.includes(p) && COLLECTORS[p]).map((product) => ({
    product,
    operations: COLLECTORS[product]!.plan.map(({ operation, per }) => {
      const op = byName.get(operation)!;
      return { operation, method: op.method, path: `${op.server}${op.path}`, per };
    }),
  }));
}

/** True when some credential would be sent for the product's probe operation. */
function hasCredentials(product: Product, env: Env): boolean {
  const probe = COLLECTORS[product]?.probe;
  const op = probe ? operationsByName().get(probe) : undefined;
  if (!op) return false;
  try {
    authHeaders(op, env);
    return true;
  } catch (error) {
    if (error instanceof RequestError) return false;
    throw error;
  }
}

interface Collected {
  inventory: Inventory;
  requests: { total: number; failed: number; retried: number };
  notices: Notice[];
}

async function collect(env: Env, options: ResolvedOptions, deps: AuditDeps, now: () => number): Promise<Collected> {
  assertAllowlistOnce();
  const coreEnv = auditCoreEnv(env, options);
  let config;
  try {
    config = loadConfig(coreEnv, { userAgent: USER_AGENT });
  } catch (error) {
    if (error instanceof ConfigError) throw new UsageError(error.message);
    throw error;
  }
  const byName = operationsByName();
  const sleep = deps.sleep ?? defaultSleep;
  const prefixes = new Set<string>();
  for (const name of AUDIT_OPERATIONS) {
    try {
      prefixes.add(baseUrlFor(byName.get(name)!, coreEnv));
    } catch (error) {
      throw new UsageError((error as Error).message);
    }
  }
  const limiter = createLimiter({ concurrency: options.limits.concurrency, rps: options.limits.rps, now, sleep });
  const guard = createGuard({
    inner: deps.fetch ?? globalThis.fetch,
    allowedPrefixes: [...prefixes],
    limiter,
    maxRequests: options.limits.maxRequests,
    deadlineAt: now() + options.limits.deadlineMs,
    now,
    timeoutMs: options.limits.timeoutMs,
  });
  const client = createAuditClient({ config, byName, guard, sleep });
  const builder = new InventoryBuilder();
  const collectedAt = new Date(now()).toISOString();

  const withCreds = options.products.filter((p) => hasCredentials(p, coreEnv));
  if (withCreds.length === 0) {
    throw new AuditAbort("auth", "No credentials for any selected product. Run `parspack login` or set PARSPACK_API_TOKEN.");
  }
  for (const p of options.products) {
    if (!withCreds.includes(p)) {
      builder.setStatus(p, "skipped", "no_credentials");
      builder.gap(p, { operation: COLLECTORS[p]!.probe, reason: "no_credentials", message: `No credentials for the ${p} API` });
    }
  }
  await Promise.all(
    withCreds.map(async (product) => {
      await COLLECTORS[product]!.collect(client, builder, options, { now: now() });
      deps.onProgress?.({ type: "request", total: guard.requests() });
    }),
  );
  const inventory = builder.build(options.products, collectedAt);
  for (const c of inventory.coverage) deps.onProgress?.({ type: "product", product: c.product, status: c.status, resources: c.resources });

  const notices: Notice[] = [];
  if (guard.budgetExhausted()) {
    notices.push({
      code: "budget_reached",
      message: `Collection stopped at the request budget or deadline (${guard.requests()} requests); the audit is partial`,
      data: { requests: guard.requests(), maxRequests: options.limits.maxRequests },
    });
  }
  if (guard.saw429()) {
    notices.push({ code: "rate_limited", message: "The API answered 429 (rate limited); the request rate was halved for the rest of the run", data: { rate: limiter.rate } });
  }
  client.stats.requests = guard.requests();

  const attempted = inventory.coverage.filter((c) => withCreds.includes(c.product));
  if (attempted.length > 0 && attempted.every((c) => c.status === "auth_failed")) {
    throw new AuditAbort("auth", "Every selected product answered 401: the token is missing, invalid or expired.");
  }
  if (!inventory.coverage.some((c) => c.status === "audited" || c.status === "partial")) {
    const reasons = inventory.coverage.map((c) => `${PRODUCT_NAMES[c.product]}: ${c.status}${c.reason ? ` (${c.reason})` : ""}`).join("; ");
    throw new AuditAbort("runtime", `No selected product could be audited. ${reasons}`);
  }
  return { inventory, requests: { total: guard.requests(), failed: client.stats.failed, retried: client.stats.retried }, notices };
}

/** Restricts an inventory to the selected products (inventory files may hold more). */
export function restrictInventory(inv: Inventory, products: readonly Product[]): Inventory {
  const coverage = PRODUCTS.filter((p) => products.includes(p)).map(
    (p) => inv.coverage.find((c) => c.product === p) ?? { product: p, status: "skipped" as const, resources: 0, gaps: [], reason: "not in the inventory" },
  );
  return { collectedAt: inv.collectedAt, resources: inv.resources.filter((r) => products.includes(r.product)), coverage };
}

export async function runAudit(env: Env, options: ResolvedOptions, deps: AuditDeps = {}): Promise<Report> {
  const now = deps.now ?? Date.now;
  const startedAt = now();
  const runId = (deps.runId ?? randomUUID)();

  // Selection first: an unknown selector is a usage error before any request.
  const rules = selectRules(RULES, options.rules.include, options.rules.exclude, options.products);

  let collected: Collected;
  if (options.source.kind === "api") {
    collected = await collect(env, options, deps, now);
  } else {
    const inv = options.source.kind === "demo" ? demoInventory(startedAt) : options.source.inventory;
    collected = { inventory: restrictInventory(inv, options.products), requests: { total: 0, failed: 0, retried: 0 }, notices: [] };
  }
  const { inventory } = collected;
  deps.onInventory?.(inventory);

  const notices: Notice[] = [...collected.notices];
  const planLimited = inventory.coverage.flatMap((c) => c.gaps.filter((g) => g.reason === "plan_limit").map((g) => ({ c, g })));
  if (planLimited.length > 0) {
    const products = [...new Set(planLimited.map((x) => x.c.product))];
    for (const p of products) {
      const n = planLimited.filter((x) => x.c.product === p).length;
      notices.push({ code: "plan_limited", message: `${PRODUCT_NAMES[p]}: ${n} check(s) not available on the current plan`, data: { product: p, gaps: n } });
    }
  }
  const unknown = [...new Set(inventory.resources.filter((r) => r.kind === "ssl.order" && !(r.data as { statusKnown: boolean }).statusKnown).map((r) => (r.data as { rawStatus: string }).rawStatus))].sort();
  for (const status of unknown) {
    notices.push({ code: "unknown_status", message: `Unknown SSL order status "${status}" was treated as pending`, data: { product: "ssl", status } });
  }

  const view = buildView(inventory);
  const evaluation = evaluate(rules, { inv: view, thresholds: options.thresholds, now: startedAt }, { severity: options.rules.severity });
  const suppression = applySuppressions({
    findings: evaluation.findings,
    checks: evaluation.checks,
    ignore: options.suppressions.ignore,
    waivers: options.suppressions.waivers,
    enabled: options.suppressions.enabled,
    now: startedAt,
  });

  return buildReport({
    runId,
    startedAt,
    finishedAt: now(),
    source: options.source.kind,
    options,
    rules,
    inventory,
    checks: suppression.checks,
    findings: suppression.open,
    suppressed: suppression.suppressed,
    notEvaluated: evaluation.notEvaluated,
    notices: [...notices, ...evaluation.notices, ...suppression.notices],
    requests: collected.requests,
  });
}
