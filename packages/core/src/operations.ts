import type { GeneratedCatalog, OperationDef } from "./types.js";
// Written by `npm run generate -w @parspack/core` from specs/all-api.openapi.yaml.
// Imported statically so the bundlers (esbuild, `bun build --compile`) inline
// it: the published packages and the binaries carry the catalog, no file lookup.
import raw from "../generated/operations.json" with { type: "json" };

const catalog = raw as unknown as GeneratedCatalog;

export function loadCatalog(): GeneratedCatalog {
  return catalog;
}

export function loadOperations(): OperationDef[] {
  return catalog.operations;
}

let index: Map<string, OperationDef> | undefined;

/** Operations by name. */
export function operationsByName(): ReadonlyMap<string, OperationDef> {
  index ??= new Map(catalog.operations.map((op) => [op.name, op]));
  return index;
}
