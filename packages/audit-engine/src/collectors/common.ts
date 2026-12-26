/** Shared collector plumbing (section 4.6). */
import type { Product } from "@parspack/core";
import type { AuditClient } from "../client/client.js";
import type { AuditOperation } from "../client/allowlist.js";
import type { InventoryBuilder } from "../inventory/builder.js";
import type { CoverageStatus, Fact, Fetched, Gap, ResolvedOptions } from "../types.js";

export interface CollectContext {
  now: number;
}

export interface Collector {
  product: Product;
  /** The operation whose failure decides the product's coverage status. */
  probe: AuditOperation;
  /** Operations called, with the per-resource multiplicity shown by --plan. */
  plan: ReadonlyArray<{ operation: AuditOperation; per: string }>;
  collect(client: AuditClient, inv: InventoryBuilder, opts: ResolvedOptions, ctx: CollectContext): Promise<void>;
}

/** Coverage status when the probe fails. */
export function probeStatus(gap: Gap): CoverageStatus {
  switch (gap.reason) {
    case "unauthorized":
      return "auth_failed";
    case "forbidden":
    case "not_found":
    case "plan_limit":
    case "denied":
      return "no_access";
    case "no_credentials":
      return "skipped";
    default:
      return "error";
  }
}

/** Records a failed probe on the builder; returns true when the product cannot be collected. */
export function probeFailed(inv: InventoryBuilder, product: Product, res: Fetched<unknown>): res is { ok: false; gap: Gap } {
  if (res.ok) return false;
  inv.gap(product, res.gap);
  inv.setStatus(product, probeStatus(res.gap), res.gap.httpStatus ? `HTTP ${res.gap.httpStatus}` : res.gap.reason);
  return true;
}

/** Turns a fetch into a fact, recording the gap on the product. */
export function toFact<T>(inv: InventoryBuilder, product: Product, res: Fetched<unknown>, map: (value: unknown) => T): Fact<T> {
  if (!res.ok) {
    inv.gap(product, res.gap);
    return { ok: false, gap: res.gap };
  }
  return { ok: true, value: map(res.value) };
}

/** Records the partial-list gap of a list() result, if any. */
export function notePartial(inv: InventoryBuilder, product: Product, res: { partial?: Gap }): void {
  if (res.partial) inv.gap(product, res.partial);
}
