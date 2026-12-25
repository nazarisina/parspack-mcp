import { readFileSync } from "node:fs";
import type { GeneratedCatalog, OperationDef } from "./types.js";

/** Written by `npm run generate` from specs/all-api.openapi.yaml; shipped with the package. */
const CATALOG_URL = new URL("../generated/operations.json", import.meta.url);

let cached: GeneratedCatalog | undefined;

export function loadCatalog(): GeneratedCatalog {
  if (!cached) {
    let raw: string;
    try {
      raw = readFileSync(CATALOG_URL, "utf8");
    } catch {
      throw new Error("generated/operations.json is missing. Run `npm run build` (or `npm run generate`) first.");
    }
    cached = JSON.parse(raw) as GeneratedCatalog;
  }
  return cached;
}

export function loadOperations(): OperationDef[] {
  return loadCatalog().operations;
}
