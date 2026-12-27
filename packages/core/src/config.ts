import { PRODUCTS, type Product } from "./types.js";

/** Requested tool mode. `auto` is resolved to `full` or `compact` when the tool set is built. */
export type ToolMode = "full" | "compact" | "auto";
export type ResolvedToolMode = "full" | "compact";
export type Transport = "stdio" | "http";
/** `all`: nothing is sent. `writes`: side-effect-free GETs are sent, everything else is simulated. */
export type DryRunMode = "off" | "all" | "writes";
export type Env = Record<string, string | undefined>;

export interface Config {
  allowDestructive: boolean;
  allowBilling: boolean;
  readOnly: boolean;
  products: Product[];
  toolMode: ToolMode;
  /** `auto` mode: full mode when at most this many tools would be registered, compact otherwise. */
  autoMaxTools: number;
  timeoutMs: number;
  /**
   * True when PARSPACK_TIMEOUT_MS was set: timeoutMs then applies to every
   * operation, also to the slow orders that otherwise get a longer default
   * (OPERATION_TIMEOUT_MS).
   */
  timeoutExplicit?: boolean;
  lang: string;
  maxResponseChars: number;
  /**
   * Largest response body read from the API, in bytes (PARSPACK_MAX_RESPONSE_BYTES).
   * Bigger bodies are abandoned with an error instead of being buffered in memory.
   * Optional for configs built by hand; DEFAULT_MAX_RESPONSE_BYTES applies.
   */
  maxResponseBytes?: number;
  dryRun: DryRunMode;
  debug: boolean;
  /**
   * PARSPACK_SHOW_SECRETS: return secrets found in API responses (private
   * keys, passwords) instead of "[REDACTED]". Off by default; optional for
   * configs built by hand (treated as off).
   */
  showSecrets?: boolean;
  /** Retries for idempotent requests on 429/502/503/504. */
  maxRetries: number;
  /** Base delay of the exponential backoff, in milliseconds. */
  retryBaseMs: number;
  /** Longest wait between two attempts (also the largest Retry-After honoured), in milliseconds. */
  retryMaxDelayMs: number;
  transport: Transport;
  httpHost: string;
  httpPort: number;
  httpAuthToken?: string;
  /**
   * PARSPACK_DENY_OPERATIONS: operation names or glob patterns (`*`, `?`) that
   * are blocked whatever the other settings say.
   */
  denyOperations: string[];
  /** User-Agent sent with every request, e.g. "parspack-mcp/0.1.4". */
  userAgent: string;
  /** Environment used to resolve tokens and base URLs at call time. */
  env: Env;
}

export interface LoadConfigOptions {
  /** User-Agent of the calling package (default "parspack"). */
  userAgent?: string;
}

export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_MAX_RESPONSE_CHARS = 200_000;
export const DEFAULT_MAX_RESPONSE_BYTES = 16 * 1024 * 1024;
export const DEFAULT_AUTO_MAX_TOOLS = 100;
export const DEFAULT_MAX_RETRIES = 3;
export const DEFAULT_RETRY_BASE_MS = 500;
export const DEFAULT_RETRY_MAX_DELAY_MS = 30_000;
export const DEFAULT_HTTP_HOST = "127.0.0.1";
export const DEFAULT_HTTP_PORT = 3000;

export class ConfigError extends Error {}

const TRUE = ["true", "1", "yes", "on"];
const FALSE = ["false", "0", "no", "off"];

function flag(env: Env, name: string): boolean {
  const value = env[name]?.trim().toLowerCase();
  if (value === undefined || value === "" || FALSE.includes(value)) return false;
  if (TRUE.includes(value)) return true;
  throw new ConfigError(`${name} must be "true" or "false", got "${env[name]}"`);
}

function integer(env: Env, name: string, fallback: number, min: number, max = Number.MAX_SAFE_INTEGER): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    const range = max === Number.MAX_SAFE_INTEGER ? `>= ${min}` : `between ${min} and ${max}`;
    throw new ConfigError(`${name} must be an integer ${range}, got "${raw}"`);
  }
  return value;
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

function choice<T extends string>(env: Env, name: string, allowed: readonly T[], fallback: T): T {
  const raw = env[name]?.trim().toLowerCase();
  if (!raw) return fallback;
  if (!(allowed as readonly string[]).includes(raw)) {
    throw new ConfigError(`${name} must be one of ${allowed.map((a) => `"${a}"`).join(", ")}, got "${env[name]}"`);
  }
  return raw as T;
}

function dryRun(env: Env): DryRunMode {
  const value = env.PARSPACK_DRY_RUN?.trim().toLowerCase();
  if (value === undefined || value === "" || FALSE.includes(value)) return "off";
  if (TRUE.includes(value) || value === "all") return "all";
  if (value === "writes") return "writes";
  throw new ConfigError(`PARSPACK_DRY_RUN must be "true", "false" or "writes", got "${env.PARSPACK_DRY_RUN}"`);
}

/**
 * PARSPACK_DENY_OPERATIONS: comma-separated operation names or glob patterns
 * (`*` = any run of characters, `?` = one character), case-insensitive.
 */
export function parseDenyList(raw: string | undefined): string[] {
  const patterns = (raw ?? "")
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  const invalid = patterns.filter((p) => !/^[a-z0-9_*?]+$/.test(p));
  if (invalid.length > 0) {
    throw new ConfigError(
      `PARSPACK_DENY_OPERATIONS has invalid pattern(s): ${invalid.join(", ")}. Use operation names or globs such as domain_register_* (letters, digits, _, * and ?).`,
    );
  }
  return [...new Set(patterns)];
}

export function loadConfig(env: Env = process.env, options: LoadConfigOptions = {}): Config {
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

  const httpAuthToken = env.PARSPACK_HTTP_AUTH_TOKEN?.trim() || undefined;
  if (httpAuthToken !== undefined && httpAuthToken.length < 16) {
    throw new ConfigError("PARSPACK_HTTP_AUTH_TOKEN must be at least 16 characters long");
  }

  return {
    allowDestructive: flag(env, "PARSPACK_ALLOW_DESTRUCTIVE"),
    allowBilling: flag(env, "PARSPACK_ALLOW_BILLING"),
    readOnly: flag(env, "PARSPACK_READ_ONLY"),
    products,
    toolMode: choice(env, "PARSPACK_TOOL_MODE", ["full", "compact", "auto"] as const, "auto"),
    autoMaxTools: integer(env, "PARSPACK_AUTO_MAX_TOOLS", DEFAULT_AUTO_MAX_TOOLS, 0),
    timeoutMs: positiveInt(env, "PARSPACK_TIMEOUT_MS", DEFAULT_TIMEOUT_MS),
    timeoutExplicit: Boolean(env.PARSPACK_TIMEOUT_MS?.trim()),
    lang: env.PARSPACK_LANG?.trim() || "en",
    maxResponseChars: positiveInt(env, "PARSPACK_MAX_RESPONSE_CHARS", DEFAULT_MAX_RESPONSE_CHARS),
    maxResponseBytes: positiveInt(env, "PARSPACK_MAX_RESPONSE_BYTES", DEFAULT_MAX_RESPONSE_BYTES),
    dryRun: dryRun(env),
    debug: flag(env, "PARSPACK_DEBUG"),
    showSecrets: flag(env, "PARSPACK_SHOW_SECRETS"),
    maxRetries: integer(env, "PARSPACK_MAX_RETRIES", DEFAULT_MAX_RETRIES, 0, 10),
    retryBaseMs: integer(env, "PARSPACK_RETRY_BASE_MS", DEFAULT_RETRY_BASE_MS, 0, 60_000),
    retryMaxDelayMs: integer(env, "PARSPACK_RETRY_MAX_DELAY_MS", DEFAULT_RETRY_MAX_DELAY_MS, 0, 600_000),
    transport: choice(env, "PARSPACK_TRANSPORT", ["stdio", "http"] as const, "stdio"),
    httpHost: env.PARSPACK_HTTP_HOST?.trim() || DEFAULT_HTTP_HOST,
    httpPort: integer(env, "PARSPACK_HTTP_PORT", DEFAULT_HTTP_PORT, 0, 65_535),
    ...(httpAuthToken ? { httpAuthToken } : {}),
    denyOperations: parseDenyList(env.PARSPACK_DENY_OPERATIONS),
    userAgent: options.userAgent ?? "parspack",
    env,
  };
}

/** Every secret value present in the environment, for scrubbing logs and output. */
export function secretsFromEnv(env: Env): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(env)) {
    if (!key.startsWith("PARSPACK_") || !value || key === "PARSPACK_SHOW_SECRETS") continue;
    if (!/(TOKEN|API_KEY|SECRET|PASSWORD)/.test(key)) continue;
    const v = value.trim().replace(/^Bearer\s+/i, "");
    if (v.length >= 4) out.push(v);
  }
  return out;
}
