import type { Config } from "./config.js";
import type { JsonSchema, OperationDef } from "./types.js";

/** Why an operation is unavailable under the current config, or null when it is enabled. */
export function gateReason(op: OperationDef, config: Config): string | null {
  if (!config.products.includes(op.product)) {
    return `product "${op.product}" is not enabled (PARSPACK_PRODUCTS)`;
  }
  if (config.readOnly && !op.readOnly) {
    return "PARSPACK_READ_ONLY=true allows only side-effect-free GET operations";
  }
  if (op.destructive && !config.allowDestructive) {
    return "destructive operation; set PARSPACK_ALLOW_DESTRUCTIVE=true to enable it";
  }
  if (op.billable && !config.allowBilling) {
    return "billable operation (spends money); set PARSPACK_ALLOW_BILLING=true to enable it";
  }
  return null;
}

/** Values of the gated argument that the current config does not allow. */
export function blockedArgValues(op: OperationDef, config: Config): Map<string, string> {
  const blocked = new Map<string, string>();
  if (!op.argGate) return blocked;
  if (!config.allowDestructive) {
    for (const v of op.argGate.destructive) blocked.set(v, "destructive; set PARSPACK_ALLOW_DESTRUCTIVE=true");
  }
  if (!config.allowBilling) {
    for (const v of op.argGate.billable) blocked.set(v, "billable; set PARSPACK_ALLOW_BILLING=true");
  }
  return blocked;
}

/** Call-time check for operations whose risk depends on an argument value. */
export function argGateReason(op: OperationDef, args: Record<string, unknown>, config: Config): string | null {
  if (!op.argGate) return null;
  const value = args[op.argGate.arg];
  if (typeof value !== "string") return null;
  const reason = blockedArgValues(op, config).get(value.trim().toLowerCase());
  return reason ? `${op.argGate.arg}="${value}" is ${reason} to enable it` : null;
}

/** Input schema as advertised to clients: gated enum values are removed. */
export function effectiveInputSchema(op: OperationDef, config: Config): OperationDef["inputSchema"] {
  const blocked = blockedArgValues(op, config);
  if (!op.argGate || blocked.size === 0) return op.inputSchema;
  const arg = op.argGate.arg;
  const property: JsonSchema | undefined = op.inputSchema.properties[arg];
  if (!property?.enum) return op.inputSchema;
  return {
    ...op.inputSchema,
    properties: {
      ...op.inputSchema.properties,
      [arg]: { ...property, enum: property.enum.filter((v) => !blocked.has(String(v))) },
    },
  };
}

/** True when the operation can currently do something destructive. */
export function effectiveDestructive(op: OperationDef, config: Config): boolean {
  if (op.destructive) return true;
  return Boolean(op.argGate && op.argGate.destructive.length > 0 && config.allowDestructive);
}
