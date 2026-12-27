/** Argument synthesis from operation input schemas (shared by the contract and fuzz tests). */
import type { JsonSchema, OperationDef } from "../src/index.js";

/** A value of the schema's type: enums give their first value; strings carry characters that must be URL-encoded in paths. */
export function dummy(schema: JsonSchema | undefined, name: string): unknown {
  if (schema?.enum && schema.enum.length > 0) return schema.enum[0];
  const type = Array.isArray(schema?.type) ? schema!.type[0] : schema?.type;
  switch (type) {
    case "integer":
      return 7;
    case "number":
      return 1.5;
    case "boolean":
      return true;
    case "array":
      return [dummy(schema?.items, name)];
    case "object": {
      const out: Record<string, unknown> = {};
      for (const key of schema?.required ?? []) out[key] = dummy(schema?.properties?.[key], key);
      return out;
    }
    default:
      return `v ${name}/ä`;
  }
}

/** Required arguments only, from the input schema. */
export function minimalArgs(op: OperationDef): Record<string, unknown> {
  const args: Record<string, unknown> = {};
  for (const name of op.inputSchema.required ?? []) args[name] = dummy(op.inputSchema.properties[name], name);
  return args;
}
