/** Inventory file v1 (section 5.7): pretty-printed JSON with sorted keys; contains no secrets by construction. */
import { PRODUCTS } from "@parspack/core";
import { ENGINE_VERSION } from "../version.js";
import { RESOURCE_KINDS, UsageError, type Inventory } from "../types.js";

export const INVENTORY_VERSION = 1;

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value).sort()) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = sortKeys(v);
    }
    return out;
  }
  return value;
}

export function serializeInventory(inv: Inventory): string {
  const file = {
    inventoryVersion: INVENTORY_VERSION,
    engineVersion: ENGINE_VERSION,
    collectedAt: inv.collectedAt,
    coverage: inv.coverage,
    resources: inv.resources,
  };
  return `${JSON.stringify(sortKeys(file), null, 2)}\n`;
}

const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** Parses an inventory file; any other version or shape is a UsageError (exit 2). */
export function parseInventory(text: string, source = "inventory file"): Inventory {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new UsageError(`Cannot parse ${source}: ${(error as Error).message}`);
  }
  if (!isObj(raw)) throw new UsageError(`${source} is not a JSON object`);
  if (raw.inventoryVersion !== INVENTORY_VERSION) {
    throw new UsageError(`${source} has inventoryVersion ${JSON.stringify(raw.inventoryVersion)}; this version reads ${INVENTORY_VERSION}`);
  }
  if (typeof raw.collectedAt !== "string" || !Array.isArray(raw.resources) || !Array.isArray(raw.coverage)) {
    throw new UsageError(`${source} is missing collectedAt, resources or coverage`);
  }
  for (const [i, r] of raw.resources.entries()) {
    if (!isObj(r) || typeof r.key !== "string" || typeof r.id !== "string" || typeof r.name !== "string" || !isObj(r.data)) {
      throw new UsageError(`${source}: resources[${i}] is not a valid resource`);
    }
    if (!(RESOURCE_KINDS as readonly unknown[]).includes(r.kind)) throw new UsageError(`${source}: resources[${i}] has unknown kind ${JSON.stringify(r.kind)}`);
  }
  for (const [i, c] of raw.coverage.entries()) {
    if (!isObj(c) || !(PRODUCTS as readonly unknown[]).includes(c.product) || typeof c.status !== "string" || !Array.isArray(c.gaps)) {
      throw new UsageError(`${source}: coverage[${i}] is not valid`);
    }
  }
  return { collectedAt: raw.collectedAt, resources: raw.resources as Inventory["resources"], coverage: raw.coverage as Inventory["coverage"] };
}
