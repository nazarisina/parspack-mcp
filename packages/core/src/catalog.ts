import type { Config } from "./config.js";
import { effectiveInputSchema, gateReason } from "./gating.js";
import { PRODUCT_NAMES, PRODUCTS, type OperationDef, type Product } from "./types.js";

export interface TagSummary {
  tag: string;
  operations: number;
  enabled: number;
}

export interface ProductSummary {
  product: Product;
  name: string;
  prefix: string;
  base_url: string;
  enabled: boolean;
  operations: number;
  enabled_operations: number;
  read_only: number;
  destructive: number;
  billable: number;
  tags: TagSummary[];
}

/** Per-product and per-tag counts under the current configuration. */
export function productSummaries(operations: readonly OperationDef[], config: Config): ProductSummary[] {
  return PRODUCTS.map((product) => {
    const ops = operations.filter((o) => o.product === product);
    const tags = new Map<string, TagSummary>();
    for (const op of ops) {
      const entry = tags.get(op.tag) ?? { tag: op.tag, operations: 0, enabled: 0 };
      entry.operations++;
      if (gateReason(op, config) === null) entry.enabled++;
      tags.set(op.tag, entry);
    }
    return {
      product,
      name: PRODUCT_NAMES[product],
      prefix: `${product}_`,
      base_url: ops[0]?.server ?? "",
      enabled: config.products.includes(product),
      operations: ops.length,
      enabled_operations: ops.filter((o) => gateReason(o, config) === null).length,
      read_only: ops.filter((o) => o.readOnly).length,
      destructive: ops.filter((o) => o.destructive).length,
      billable: ops.filter((o) => o.billable).length,
      tags: [...tags.values()],
    };
  });
}

/** Compact one-line-per-operation listing used by resources. */
export function operationBrief(op: OperationDef, config: Config): Record<string, unknown> {
  const reason = gateReason(op, config);
  return {
    operation: op.name,
    method: op.method,
    path: op.path,
    summary: op.summary,
    tag: op.tag,
    params: op.params.map((p) => `${p.name}${p.required ? "*" : ""}`),
    ...(op.readOnly ? { read_only: true } : {}),
    ...(op.destructive ? { destructive: true } : {}),
    ...(op.billable ? { billable: true } : {}),
    ...(reason ? { enabled: false, disabled_reason: reason } : {}),
  };
}

/** Full details of one operation (compact-mode describe and the operation resource). */
export function operationDetails(op: OperationDef, config: Config, blockedValues?: Record<string, unknown>): Record<string, unknown> {
  const reason = gateReason(op, config);
  return {
    operation: op.name,
    product: op.product,
    tag: `${op.group} / ${op.tag}`,
    method: op.method,
    path: op.path,
    server: op.server,
    summary: op.summary,
    description: op.description,
    ...(op.returns ? { returns: op.returns } : {}),
    ...(op.pagination ? { pagination: op.pagination } : {}),
    read_only: op.readOnly,
    destructive: op.destructive,
    billable: op.billable,
    deprecated: op.deprecated,
    enabled: reason === null,
    ...(reason ? { disabled_reason: reason } : {}),
    ...(blockedValues ? { blocked_values: blockedValues } : {}),
    parameters: op.params.map((p) => ({ name: p.name, in: p.in, required: p.required })),
    inputSchema: effectiveInputSchema(op, config),
  };
}
