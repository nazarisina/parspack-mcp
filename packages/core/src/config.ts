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

  // ---- parspack-mcp 0.2.0: multi-tenant HTTP and the confirmation protocol.
  // Optional so configs built by hand keep compiling; see the *_DEFAULTS helpers.

  /** PARSPACK_MULTI_TENANT / --multi-tenant: tokens come from request headers only. */
  multiTenant?: boolean;
  /** PARSPACK_HTTP_ALLOW_OPEN: multi-tenant on a non-loopback address without a gateway secret. */
  httpAllowOpen?: boolean;
  /** PARSPACK_CREDENTIAL_HINT: text of the "no token" error (`<product>` is replaced). */
  credentialHint?: string;
  /** PARSPACK_MAX_WAIT_SECONDS: upper bound for parspack_wait_for_action.timeout_seconds. */
  maxWaitSeconds?: number;
  /** PARSPACK_RATE_CALLS_PER_MIN: tool calls per tenant per minute (0 = off). */
  rateCallsPerMin?: number;
  /** PARSPACK_RATE_WRITES_PER_MIN: non-read-only executions per tenant per minute (0 = off). */
  rateWritesPerMin?: number;
  /** PARSPACK_RATE_ANON_PER_MIN: requests per client IP per minute without a token (0 = off). */
  rateAnonPerMin?: number;
  /** PARSPACK_MAX_CONCURRENT: in-flight HTTP requests for the whole process (0 = off). */
  maxConcurrent?: number;
  /** PARSPACK_MAX_CONCURRENT_PER_TENANT: in-flight tool calls per tenant (0 = off). */
  maxConcurrentPerTenant?: number;
  /** PARSPACK_TRUST_PROXY: client IP from X-Real-IP / the last X-Forwarded-For hop. */
  trustProxy?: boolean;
  /** PARSPACK_CONFIRM_MODE (default risky). */
  confirmMode?: ConfirmMode;
  /** PARSPACK_CONFIRM_TTL_SECONDS: lifetime of a confirmation token (30 to 900). */
  confirmTtlSeconds?: number;
  /** PARSPACK_CONFIRM_MIN_AGE_MS: earliest confirmation after the preview (0 to 30000). */
  confirmMinAgeMs?: number;
  /** PARSPACK_CONFIRM_MAX_PENDING: live tokens per tenant. */
  confirmMaxPending?: number;
  /** PARSPACK_CONFIRM_SECRET: hex key (32+ bytes) for fingerprints, shared by replicas. */
  confirmSecret?: string;
  /** Set per request in multi-tenant mode: the tenant key, for debug lines. */
  tenantKey?: string;
}

/**
 * `off`: 0.1.x behaviour. `risky`: billable, destructive and CONFIRM_INCLUDE
 * calls need confirmation. `writes`: every call that is not read-only does.
 */
export type ConfirmMode = "off" | "risky" | "writes";

export const DEFAULT_CONFIRM_TTL_SECONDS = 300;
export const DEFAULT_CONFIRM_MIN_AGE_MS = 3_000;
export const DEFAULT_CONFIRM_MAX_PENDING = 20;
export const DEFAULT_CREDENTIAL_HINT =
  "No Parspack token for the <product> API in this session. Add your token in the assistant's settings; if your tokens are split per product, fill the <product> field.";

/** Defaults that differ between single-tenant and multi-tenant mode. */
export function modeDefaults(multiTenant: boolean): {
  maxWaitSeconds: number;
  rateCallsPerMin: number;
  rateWritesPerMin: number;
  rateAnonPerMin: number;
  maxConcurrent: number;
  maxConcurrentPerTenant: number;
} {
  return multiTenant
    ? { maxWaitSeconds: 120, rateCallsPerMin: 60, rateWritesPerMin: 20, rateAnonPerMin: 30, maxConcurrent: 64, maxConcurrentPerTenant: 4 }
    : { maxWaitSeconds: 3600, rateCallsPerMin: 0, rateWritesPerMin: 0, rateAnonPerMin: 0, maxConcurrent: 0, maxConcurrentPerTenant: 0 };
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

  const multiTenant = flag(env, "PARSPACK_MULTI_TENANT");
  const defaults = modeDefaults(multiTenant);
  const confirmSecret = env.PARSPACK_CONFIRM_SECRET?.trim() || undefined;
  if (confirmSecret !== undefined && !/^(?:[0-9a-f]{2}){32,}$/i.test(confirmSecret)) {
    throw new ConfigError("PARSPACK_CONFIRM_SECRET must be at least 32 bytes in hex (64+ hex characters), e.g. from `openssl rand -hex 32`");
  }
  const credentialHint = env.PARSPACK_CREDENTIAL_HINT?.trim() || (multiTenant ? DEFAULT_CREDENTIAL_HINT : undefined);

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
    multiTenant,
    httpAllowOpen: flag(env, "PARSPACK_HTTP_ALLOW_OPEN"),
    ...(credentialHint ? { credentialHint } : {}),
    maxWaitSeconds: integer(env, "PARSPACK_MAX_WAIT_SECONDS", defaults.maxWaitSeconds, 1, 3600),
    rateCallsPerMin: integer(env, "PARSPACK_RATE_CALLS_PER_MIN", defaults.rateCallsPerMin, 0),
    rateWritesPerMin: integer(env, "PARSPACK_RATE_WRITES_PER_MIN", defaults.rateWritesPerMin, 0),
    rateAnonPerMin: integer(env, "PARSPACK_RATE_ANON_PER_MIN", defaults.rateAnonPerMin, 0),
    maxConcurrent: integer(env, "PARSPACK_MAX_CONCURRENT", defaults.maxConcurrent, 0),
    maxConcurrentPerTenant: integer(env, "PARSPACK_MAX_CONCURRENT_PER_TENANT", defaults.maxConcurrentPerTenant, 0),
    trustProxy: flag(env, "PARSPACK_TRUST_PROXY"),
    confirmMode: choice(env, "PARSPACK_CONFIRM_MODE", ["off", "risky", "writes"] as const, "risky"),
    confirmTtlSeconds: integer(env, "PARSPACK_CONFIRM_TTL_SECONDS", DEFAULT_CONFIRM_TTL_SECONDS, 30, 900),
    confirmMinAgeMs: integer(env, "PARSPACK_CONFIRM_MIN_AGE_MS", DEFAULT_CONFIRM_MIN_AGE_MS, 0, 30_000),
    confirmMaxPending: integer(env, "PARSPACK_CONFIRM_MAX_PENDING", DEFAULT_CONFIRM_MAX_PENDING, 1, 1000),
    ...(confirmSecret ? { confirmSecret } : {}),
  };
}

/** Environment keys whose values secretsFromEnv treats as secrets. */
export function isSecretEnvKey(key: string): boolean {
  return key.startsWith("PARSPACK_") && key !== "PARSPACK_SHOW_SECRETS" && /(TOKEN|API_KEY|SECRET|PASSWORD)/.test(key);
}

/** Every secret value present in the environment, for scrubbing logs and output. */
export function secretsFromEnv(env: Env): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(env)) {
    if (!value || !isSecretEnvKey(key)) continue;
    const v = value.trim().replace(/^Bearer\s+/i, "");
    if (v.length >= 4) out.push(v);
  }
  return out;
}
