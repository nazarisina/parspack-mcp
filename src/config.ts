import { PRODUCTS, type Product } from "./types.js";

export type ToolMode = "full" | "compact";
export type Env = Record<string, string | undefined>;

export interface Config {
  allowDestructive: boolean;
  allowBilling: boolean;
  readOnly: boolean;
  products: Product[];
  toolMode: ToolMode;
  timeoutMs: number;
  lang: string;
  maxResponseChars: number;
  /** Environment used to resolve tokens and base URLs at call time. */
  env: Env;
}

export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_MAX_RESPONSE_CHARS = 200_000;

export class ConfigError extends Error {}

function flag(env: Env, name: string): boolean {
  const value = env[name]?.trim().toLowerCase();
  if (value === undefined || value === "" || ["false", "0", "no", "off"].includes(value)) return false;
  if (["true", "1", "yes", "on"].includes(value)) return true;
  throw new ConfigError(`${name} must be "true" or "false", got "${env[name]}"`);
}

function positiveInt(env: Env, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new ConfigError(`${name} must be a positive integer, got "${raw}"`);
  }
  return value;
}

export function loadConfig(env: Env = process.env): Config {
  const rawProducts = env.PARSPACK_PRODUCTS?.trim();
  let products: Product[] = [...PRODUCTS];
  if (rawProducts) {
    const wanted = rawProducts
      .split(",")
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean);
    const unknown = wanted.filter((p) => !(PRODUCTS as readonly string[]).includes(p));
    if (unknown.length > 0) {
      throw new ConfigError(
        `PARSPACK_PRODUCTS has unknown product(s): ${unknown.join(", ")}. Valid: ${PRODUCTS.join(", ")}`,
      );
    }
    products = PRODUCTS.filter((p) => wanted.includes(p));
  }

  const rawMode = env.PARSPACK_TOOL_MODE?.trim().toLowerCase() || "full";
  if (rawMode !== "full" && rawMode !== "compact") {
    throw new ConfigError(`PARSPACK_TOOL_MODE must be "full" or "compact", got "${env.PARSPACK_TOOL_MODE}"`);
  }

  return {
    allowDestructive: flag(env, "PARSPACK_ALLOW_DESTRUCTIVE"),
    allowBilling: flag(env, "PARSPACK_ALLOW_BILLING"),
    readOnly: flag(env, "PARSPACK_READ_ONLY"),
    products,
    toolMode: rawMode,
    timeoutMs: positiveInt(env, "PARSPACK_TIMEOUT_MS", DEFAULT_TIMEOUT_MS),
    lang: env.PARSPACK_LANG?.trim() || "en",
    maxResponseChars: positiveInt(env, "PARSPACK_MAX_RESPONSE_CHARS", DEFAULT_MAX_RESPONSE_CHARS),
    env,
  };
}
