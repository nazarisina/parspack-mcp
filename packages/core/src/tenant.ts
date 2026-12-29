/**
 * Multi-tenant mode: a tenant is a Config whose `env` holds that tenant's
 * tokens. Tokens arrive in HTTP headers on every request; nothing else about
 * the configuration can be set by a tenant, except narrowing it to read-only
 * and choosing the language of API messages.
 */
import { createHmac } from "node:crypto";
import { ConfigError, isSecretEnvKey, type Config, type Env } from "./config.js";
import { authHeaders, RequestError } from "./http.js";
import { PRODUCTS, type OperationDef } from "./types.js";

/** Token header (lower case, as Node delivers it) -> the env slot it fills. */
export const TOKEN_HEADERS: Readonly<Record<string, string>> = {
  "x-parspack-token": "PARSPACK_API_TOKEN",
  ...Object.fromEntries(PRODUCTS.map((p) => [`x-parspack-token-${p}`, `PARSPACK_${p.toUpperCase()}_TOKEN`])),
};

/** Env names that hold credentials authHeaders may use (the slots of a tenant key). */
export const CREDENTIAL_SLOTS: readonly string[] = [
  "PARSPACK_API_TOKEN",
  ...PRODUCTS.flatMap((p) => [`PARSPACK_${p.toUpperCase()}_TOKEN`, `PARSPACK_${p.toUpperCase()}_API_KEY`]),
];

export const MAX_TOKEN_LENGTH = 4096;

/** Secret-looking variables that belong to the operator and are allowed in multi-tenant mode. */
const OPERATOR_SECRETS = ["PARSPACK_HTTP_AUTH_TOKEN", "PARSPACK_CONFIRM_SECRET"];

/** Tokens of one tenant, keyed by env slot (PARSPACK_API_TOKEN, PARSPACK_CDN_TOKEN, …). */
export type TenantCredentials = Record<string, string>;

export interface TenantRequest {
  credentials: TenantCredentials;
  /** X-Parspack-Read-Only: true (narrows only). */
  readOnly: boolean;
  /** X-Parspack-Lang: fa or en. */
  lang?: "fa" | "en";
  /** X-Parspack-User: opaque id for rate limits and logs; never used for authorization. */
  user?: string;
}

/** A header that cannot be accepted; the message names the header, never its value. */
export class TenantHeaderError extends Error {}

type Headers = Record<string, string | string[] | undefined>;

function single(headers: Headers, name: string): string | undefined {
  const value = headers[name];
  return Array.isArray(value) ? value[0] : value;
}

const PLACEHOLDER = [/^\{\{.*\}\}$/s, /^\$\{.*\}$/s, /^<.*>$/s];

/**
 * Values that mean "no token" (compared trimmed and case-insensitively). Front
 * ends without optional per-user fields (LibreChat v0.8.9 customUserVars: an
 * empty value counts as missing and the server is not initialised) need a
 * placeholder the user can type into a field they do not use.
 */
export const ABSENT_VALUES: readonly string[] = ["-", "none", "ندارم", "نیست"];

/**
 * True when a trimmed value is one of ABSENT_VALUES. Node decodes header bytes
 * as Latin-1, so a Persian word sent as raw UTF-8 arrives mis-decoded; both
 * forms are checked.
 */
function isAbsentWord(value: string): boolean {
  const forms = [value];
  if (/^[\x00-\xff]*$/.test(value)) forms.push(Buffer.from(value, "latin1").toString("utf8"));
  return forms.some((form) => ABSENT_VALUES.includes(form.trim().normalize("NFC").toLowerCase()));
}

/**
 * Normalize one token header value: trim, strip "Bearer ", treat empty values,
 * the "no token" words of ABSENT_VALUES and unresolved templates ({{X}}, ${X},
 * <X>) as absent, reject oversize or non-header-safe values (HTTP 400 naming
 * the header).
 */
export function normalizeTokenValue(raw: string | undefined, header: string): string | undefined {
  if (raw === undefined) return undefined;
  const value = raw.trim().replace(/^Bearer(\s+|$)/i, "").trim();
  if (value === "" || PLACEHOLDER.some((p) => p.test(value))) return undefined;
  if (isAbsentWord(value)) return undefined;
  if (value.length > MAX_TOKEN_LENGTH) throw new TenantHeaderError(`${header} is longer than ${MAX_TOKEN_LENGTH} characters`);
  if (!/^[\t\x20-\x7e\x80-\xff]*$/.test(value)) {
    throw new TenantHeaderError(`${header} contains characters that cannot be a token (a line break or a non-Latin character)`);
  }
  return value;
}

/**
 * Parse the tenant headers of one request. `authorizationIsToken` is true only
 * in an open deployment (no gateway secret), where `Authorization: Bearer <t>`
 * is an alias of X-Parspack-Token.
 */
export function parseTenantHeaders(headers: Headers, options: { authorizationIsToken: boolean }): TenantRequest {
  const credentials: TenantCredentials = {};
  for (const [header, slot] of Object.entries(TOKEN_HEADERS)) {
    const value = normalizeTokenValue(single(headers, header), header);
    if (value !== undefined) credentials[slot] = value;
  }
  if (options.authorizationIsToken && credentials.PARSPACK_API_TOKEN === undefined) {
    const value = normalizeTokenValue(single(headers, "authorization"), "authorization");
    if (value !== undefined) credentials.PARSPACK_API_TOKEN = value;
  }
  const lang = single(headers, "x-parspack-lang")?.trim().toLowerCase();
  const user = single(headers, "x-parspack-user")?.trim();
  return {
    credentials,
    readOnly: single(headers, "x-parspack-read-only")?.trim().toLowerCase() === "true",
    ...(lang === "fa" || lang === "en" ? { lang } : {}),
    ...(user ? { user: user.slice(0, 200) } : {}),
  };
}

/** The process env minus every value secretsFromEnv would treat as a secret. */
export function sanitizedEnv(env: Env): Env {
  const out: Env = {};
  for (const [key, value] of Object.entries(env)) if (!isSecretEnvKey(key)) out[key] = value;
  return out;
}

/**
 * A shallow copy of the base config for one tenant: the sanitized base env
 * plus the tenant's tokens, read-only when either side asks for it, and the
 * tenant's language. Nothing else can be changed by a tenant.
 */
export function withTenant(config: Config, tenant: TenantRequest, tenantKey?: string): Config {
  return {
    ...config,
    env: { ...sanitizedEnv(config.env), ...tenant.credentials },
    readOnly: config.readOnly || tenant.readOnly,
    lang: tenant.lang ?? config.lang,
    ...(tenantKey ? { tenantKey } : {}),
  };
}

/** The credentials present in an env, as canonical (slot, token) pairs. */
export function credentialsFromEnv(env: Env): TenantCredentials {
  const out: TenantCredentials = {};
  for (const slot of CREDENTIAL_SLOTS) {
    const value = env[slot]?.trim().replace(/^Bearer(\s+|$)/i, "");
    if (value) out[slot] = value;
  }
  return out;
}

const hmac = (secret: Buffer, data: string): string => createHmac("sha256", secret).update(data).digest("hex");

/**
 * Identity of a set of credentials: HMAC-SHA256(processSecret, canonical
 * (slot, token) list), first 16 hex characters. Used for rate limits,
 * concurrency, logs and confirmation ownership; reveals nothing about the tokens.
 */
export function tenantKey(credentials: TenantCredentials, secret: Buffer): string {
  const pairs = Object.keys(credentials)
    .sort()
    .map((slot) => `${slot}=${credentials[slot]}`)
    .join("\n");
  return hmac(secret, pairs).slice(0, 16);
}

/** Bucket key for rate limits: the tenant key, plus X-Parspack-User when present. */
export function bucketKey(key: string, user?: string): string {
  return user ? `${key}|${user}` : key;
}

/**
 * HMAC-SHA256(processSecret, product + "\0" + the credential authHeaders would
 * use for this operation). Binds a confirmation to the credential that will
 * execute it; an empty credential when none is configured.
 */
export function credentialFingerprint(op: OperationDef, env: Env, secret: Buffer): string {
  let credential = "";
  try {
    credential = Object.values(authHeaders(op, env).headers).join("\n");
  } catch (error) {
    if (!(error instanceof RequestError)) throw error;
  }
  return hmac(secret, `${op.product}\0${credential}`);
}

/**
 * Startup refusals of multi-tenant mode (§4.1.4). `processEnv` is the
 * environment the config was loaded from. Returns nothing when the config is
 * acceptable or multi-tenant mode is off.
 */
export function assertMultiTenantConfig(config: Config, processEnv: Env = config.env): void {
  if (!config.multiTenant) return;
  // The gateway secret and the fingerprint key are the operator's own; any other credential would be shared by every tenant.
  // Any non-empty value counts (secretsFromEnv skips values under 4 characters, a refusal must not).
  const serverSide = Object.entries(processEnv)
    .filter(([key, value]) => isSecretEnvKey(key) && value?.trim() && !OPERATOR_SECRETS.includes(key))
    .map(([key]) => key)
    .sort();
  if (serverSide.length > 0) {
    throw new ConfigError(
      `multi-tenant mode has no server-side token: remove ${serverSide.join(", ")} from the environment (tenants send their tokens in request headers).`,
    );
  }
  if (config.showSecrets) {
    throw new ConfigError("multi-tenant mode refuses PARSPACK_SHOW_SECRETS=true: redaction cannot be turned off for other people's accounts.");
  }
  if (config.transport !== "http") {
    throw new ConfigError("multi-tenant mode needs the HTTP transport: add --http (or PARSPACK_TRANSPORT=http).");
  }
  if ((config.confirmMode ?? "risky") === "off") {
    throw new ConfigError("multi-tenant mode refuses PARSPACK_CONFIRM_MODE=off: risky calls must go through prepare -> confirm.");
  }
  if (!isLoopback(config.httpHost) && !config.httpAuthToken && !config.httpAllowOpen) {
    throw new ConfigError(
      `multi-tenant mode refuses to listen on ${config.httpHost} without PARSPACK_HTTP_AUTH_TOKEN (gateway deployment) or PARSPACK_HTTP_ALLOW_OPEN=true (open deployment).`,
    );
  }
}

/** Loopback address or name (127.0.0.0/8, ::1, localhost). */
export function isLoopback(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  return h === "localhost" || h === "::1" || h === "0:0:0:0:0:0:0:1" || /^127\.\d+\.\d+\.\d+$/.test(h);
}
