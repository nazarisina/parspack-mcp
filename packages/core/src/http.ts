import { DEFAULT_MAX_RESPONSE_BYTES, type Config, type Env } from "./config.js";
import { debug, redact, redactSecretFields } from "./log.js";
import { OPERATION_TIMEOUT_MS } from "./classify.js";
import { redactResponse } from "./secrets.js";
import type { OperationDef, Product } from "./types.js";

export { redact };

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;
export type SleepLike = (ms: number) => Promise<void>;

export interface BuiltRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  /** Secret values used for this request; scrubbed from anything returned to the client. */
  secrets: string[];
  /** Header names that carry credentials (redacted in dry-run output and logs). */
  authHeaderNames: string[];
  /** Set when no credentials were configured (only allowed in dry-run mode). */
  missingCredentials?: string;
}

/** What dry-run mode returns instead of sending a request. */
export interface DryRunRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: unknown;
}

export interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

/** Outcome of one API operation, used by the generated tools and the curated tools. */
export interface ApiCallResult {
  ok: boolean;
  /** HTTP status of the final attempt, 0 when no response was received. */
  status: number;
  /** Parsed JSON body, the raw text when it is not JSON, or null when empty. Secrets are already scrubbed. */
  data: unknown;
  /** Human-readable, redacted error message with an actionable hint (only when !ok). */
  error?: string;
  /** Set in dry-run mode: the request that would have been sent. Nothing was sent. */
  dryRun?: DryRunRequest;
  /** Number of HTTP attempts made. */
  attempts: number;
}

export interface ExecuteOptions {
  fetch?: FetchLike;
  sleep?: SleepLike;
}

/** A problem with the call itself (bad arguments, missing token); reported as a tool error. */
export class RequestError extends Error {}

const envKey = (product: Product): string => product.toUpperCase();

export const defaultSleep: SleepLike = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function baseUrlFor(op: OperationDef, env: Env): string {
  const name = `PARSPACK_BASE_URL_${envKey(op.product)}`;
  const override = env[name]?.trim();
  if (!override) return op.server;
  if (!/^https?:\/\//i.test(override)) throw new RequestError(`${name} must be an http(s) URL`);
  return override.replace(/\/+$/, "");
}

function cleanToken(value: string | undefined): string | undefined {
  const token = value?.trim().replace(/^Bearer\s+/i, "");
  return token || undefined;
}

/** True when a value can be sent as an HTTP header value (visible Latin-1, spaces and tabs; no CR, LF or NUL). */
function headerSafe(value: string): boolean {
  return /^[\t\x20-\x7e\x80-\xff]*$/.test(value);
}

/** A credential from the environment, checked so a pasted line break or invisible character fails clearly (never echoing it). */
function credential(value: string, variable: string): string {
  if (!headerSafe(value)) {
    throw new RequestError(
      `${variable} contains characters that cannot be sent in an HTTP header (a line break or an invisible / non-Latin character, often from copy-paste). Copy the token again.`,
    );
  }
  return value;
}

/**
 * Auth headers for an operation, from the schemes its spec entry declares.
 * Order: product-specific token, product-specific API key, shared token.
 */
export function authHeaders(
  op: OperationDef,
  env: Env,
  credentialHint?: string,
): { headers: Record<string, string>; secrets: string[] } {
  const P = envKey(op.product);
  const bearer = op.security.some((s) => s.type === "bearer");
  const apiKey = op.security.find((s) => s.type === "apiKey");
  if (op.security.length === 0) return { headers: {}, secrets: [] };

  const productToken = cleanToken(env[`PARSPACK_${P}_TOKEN`]);
  if (bearer && productToken) {
    return { headers: { Authorization: `Bearer ${credential(productToken, `PARSPACK_${P}_TOKEN`)}` }, secrets: [productToken] };
  }
  const key = env[`PARSPACK_${P}_API_KEY`]?.trim();
  if (apiKey && key) return { headers: { [apiKey.name]: credential(key, `PARSPACK_${P}_API_KEY`) }, secrets: [key] };
  const sharedToken = cleanToken(env.PARSPACK_API_TOKEN);
  if (bearer && sharedToken) {
    return { headers: { Authorization: `Bearer ${credential(sharedToken, "PARSPACK_API_TOKEN")}` }, secrets: [sharedToken] };
  }

  // Multi-tenant mode: the variable names mean nothing to a tenant; the operator's hint says where tokens go.
  if (credentialHint) throw new RequestError(credentialHint.split("<product>").join(op.product));
  const options = [
    ...(bearer ? ["PARSPACK_API_TOKEN", `PARSPACK_${P}_TOKEN`] : []),
    ...(apiKey ? [`PARSPACK_${P}_API_KEY`] : []),
  ];
  throw new RequestError(`No credentials for the ${op.product} API. Set ${options.join(" or ")}.`);
}

function appendQuery(search: URLSearchParams, key: string, value: unknown): void {
  if (value === undefined || value === null) return;
  if (Array.isArray(value)) {
    for (const item of value) appendQuery(search, `${key}[]`, item);
  } else if (typeof value === "object") {
    for (const [k, v] of Object.entries(value)) appendQuery(search, `${key}[${k}]`, v);
  } else if (typeof value === "boolean") {
    search.append(key, value ? "1" : "0"); // the APIs are Laravel: "true" fails boolean validation
  } else {
    search.append(key, String(value));
  }
}

function pathSegment(name: string, value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new RequestError(`Path parameter "${name}" must be a string or number`);
  }
  const text = String(value).trim();
  // "." and ".." survive percent-encoding and would be collapsed by URL parsing.
  if (text === "" || text === "." || text === "..") {
    throw new RequestError(`Invalid value for path parameter "${name}"`);
  }
  return encodeURIComponent(text);
}

function coerce(value: unknown, type: string | undefined): unknown {
  if ((type === "integer" || type === "number") && typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim())) {
    return Number(value);
  }
  if (type === "string" && typeof value === "number") return String(value);
  return value;
}

export function buildRequest(
  op: OperationDef,
  args: Record<string, unknown>,
  config: Config,
  options: { allowMissingCredentials?: boolean } = {},
): BuiltRequest {
  const missing = op.params
    .filter((p) => p.required && (args[p.name] === undefined || args[p.name] === null || args[p.name] === ""))
    .map((p) => p.name);

  const P = envKey(op.product);
  const headerDefault = (wire: string): string | undefined =>
    config.env[`PARSPACK_${P}_${wire.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`]?.trim() || undefined;

  // A required header (none today) may still come from its env default.
  const stillMissing = missing.filter((name) => {
    const p = op.params.find((x) => x.name === name)!;
    return !(p.in === "header" && headerDefault(p.wire));
  });
  if (stillMissing.length > 0) {
    throw new RequestError(`Missing required argument(s): ${stillMissing.join(", ")}`);
  }

  let path = op.path;
  const search = new URLSearchParams();
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Language": config.lang,
    "User-Agent": config.userAgent || "parspack",
  };
  // No prototype: an argument named "__proto__" becomes a plain JSON key
  // instead of silently replacing the object's prototype (and vanishing).
  const body: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  const byName = new Map(op.params.map((p) => [p.name, p]));

  for (const [name, value] of Object.entries(args)) {
    if (value === undefined) continue;
    const param = byName.get(name);
    if (!param) {
      // Arguments the spec does not list are passed through so an incomplete
      // spec never blocks a call: query string for GET, JSON body otherwise.
      if (op.method === "GET") appendQuery(search, name, value);
      else body[name] = value;
      continue;
    }
    switch (param.in) {
      case "path":
        path = path.split(`{${param.wire}}`).join(pathSegment(name, value));
        break;
      case "query":
        appendQuery(search, param.wire, value);
        break;
      case "header": {
        if (value === null || value === "") break;
        if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
          throw new RequestError(`Header parameter "${name}" must be a string`);
        }
        const text = String(value);
        if (!headerSafe(text)) throw new RequestError(`Invalid value for header parameter "${name}": line breaks and non-Latin characters are not allowed`);
        headers[param.wire] = text;
        break;
      }
      case "body":
        body[param.wire] = value;
        break;
    }
  }

  for (const p of op.params) {
    if (p.in === "header" && headers[p.wire] === undefined) {
      const fallback = headerDefault(p.wire);
      if (fallback) headers[p.wire] = credential(fallback, `PARSPACK_${P}_${p.wire.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`);
    }
  }

  if (op.method !== "GET") {
    for (const mirror of op.mirrors) {
      const value = args[mirror.path];
      if (value !== undefined && !(mirror.body in body)) body[mirror.body] = coerce(value, mirror.type);
    }
  }

  let auth: { headers: Record<string, string>; secrets: string[] };
  let missingCredentials: string | undefined;
  try {
    auth = authHeaders(op, config.env, config.credentialHint);
  } catch (error) {
    if (!(error instanceof RequestError) || !options.allowMissingCredentials) throw error;
    auth = { headers: {}, secrets: [] };
    missingCredentials = error.message;
  }
  Object.assign(headers, auth.headers);

  const query = search.toString();
  const request: BuiltRequest = {
    url: `${baseUrlFor(op, config.env)}${path}${query ? `?${query}` : ""}`,
    method: op.method,
    headers,
    secrets: auth.secrets,
    authHeaderNames: Object.keys(auth.headers),
    ...(missingCredentials ? { missingCredentials } : {}),
  };
  // POST/PUT/PATCH always carry a JSON object: several endpoints are documented
  // as "send an empty JSON body" without declaring one. DELETE only when it has fields.
  if (op.method !== "GET" && (op.method !== "DELETE" || Object.keys(body).length > 0)) {
    headers["Content-Type"] = "application/json";
    request.body = JSON.stringify(body);
  }
  return request;
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n… [truncated ${text.length - max} characters; raise PARSPACK_MAX_RESPONSE_CHARS or narrow the request]`;
}

export function errorResult(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

export function jsonResult(value: unknown, maxChars?: number): ToolResult {
  const text = JSON.stringify(value, null, 2);
  return { content: [{ type: "text", text: maxChars ? clip(text, maxChars) : text }] };
}

// -------------------------------------------------------------------- retries

const RETRY_STATUSES = new Set([429, 502, 503, 504]);

/**
 * Whether a failed attempt may be repeated. Only idempotent requests are
 * retried, and never billable ones:
 * - side-effect-free GETs on 429, 502, 503 and 504;
 * - PUT and DELETE only on 429 and 503, where the server signals that it did
 *   not process the request (a 502/504 gateway error may hide a request that
 *   was applied, and several PUT endpoints here are actions such as restarts);
 * - POST (and mutating GETs) never.
 */
export function isRetryable(op: OperationDef, status: number): boolean {
  if (!RETRY_STATUSES.has(status) || op.billable) return false;
  if (op.method === "GET") return op.readOnly;
  if (op.method === "PUT" || op.method === "DELETE") return status === 429 || status === 503;
  return false;
}

/** Transient connection failures (the request most likely never reached the application). */
const TRANSIENT_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "EPIPE",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "UND_ERR_SOCKET",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_CLOSED",
]);

/** Error code of a failed fetch: Node puts it on the error or on its cause. */
export function networkErrorCode(error: unknown): string | undefined {
  const err = error as { code?: unknown; cause?: { code?: unknown } } | undefined;
  const code = err?.cause?.code ?? err?.code;
  return typeof code === "string" ? code : undefined;
}

/**
 * Whether a request that failed without a response may be repeated: only
 * side-effect-free, non-billable GETs, and only for transient connection
 * errors (not timeouts: the server may still be working on the request).
 */
export function isRetryableNetworkError(op: OperationDef, error: unknown): boolean {
  if (op.method !== "GET" || !op.readOnly || op.billable) return false;
  const code = networkErrorCode(error);
  return code !== undefined && TRANSIENT_NETWORK_CODES.has(code);
}

/** An actionable hint for a request that got no HTTP response. */
export function networkHint(op: OperationDef, error: unknown, timedOut: boolean): string {
  const base = `PARSPACK_BASE_URL_${envKey(op.product)}`;
  const mayHaveRun =
    op.method === "GET" && op.readOnly
      ? ""
      : ` The request may have been applied; check before retrying${op.billable ? " (look for the new service or invoice in the Parspack panel so nothing is ordered twice)" : " (look the resource up first)"}.`;
  if (timedOut) {
    return `The API did not answer in time. Retry later, or raise PARSPACK_TIMEOUT_MS (CLI: --timeout).${mayHaveRun}`;
  }
  const code = networkErrorCode(error) ?? "";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return `DNS lookup failed: check the network connection and DNS, and ${base} if you set it.`;
  }
  if (code === "ECONNREFUSED") return `Connection refused: check the network, proxy and firewall, and ${base} if you set it.`;
  if (/CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code)) {
    return "TLS certificate problem: a proxy or antivirus may be intercepting HTTPS. Set NODE_EXTRA_CA_CERTS to its CA certificate, or check the system clock.";
  }
  return `Network error: the connection to the Parspack API failed (proxy, firewall or an unstable connection). Retry later.${mayHaveRun}`;
}

/** Retry-After in milliseconds (delta-seconds or HTTP date), or undefined. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed) * 1000);
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, date - now);
}

/** Exponential backoff with jitter: a random delay in [d/2, d], d = base * 2^attempt, capped. */
export function backoffDelay(attempt: number, config: Pick<Config, "retryBaseMs" | "retryMaxDelayMs">, random = Math.random): number {
  const ceiling = Math.min(config.retryMaxDelayMs, config.retryBaseMs * 2 ** attempt);
  return Math.round(ceiling / 2 + random() * (ceiling / 2));
}

// --------------------------------------------------------------------- errors

function validationErrors(body: unknown): string[] {
  if (!body || typeof body !== "object") return [];
  const errors = (body as Record<string, unknown>).errors;
  const lines: string[] = [];
  if (errors && typeof errors === "object" && !Array.isArray(errors)) {
    for (const [field, messages] of Object.entries(errors)) {
      const list = Array.isArray(messages) ? messages : [messages];
      lines.push(`- ${field}: ${list.map((m) => (typeof m === "string" ? m : JSON.stringify(m))).join(" ")}`);
    }
  } else if (Array.isArray(errors)) {
    for (const e of errors) lines.push(`- ${typeof e === "string" ? e : JSON.stringify(e)}`);
  }
  return lines.slice(0, 30);
}

/** The API's own error text: `message` (or `error`), or the body when it is a string. */
function apiMessage(body: unknown): string {
  if (typeof body === "string") return body;
  if (!body || typeof body !== "object") return "";
  const b = body as Record<string, unknown>;
  return [b.message, b.error].filter((m): m is string => typeof m === "string").join(" ");
}

/** Hints for specific API messages, found against the live API; checked before the generic status hints. */
function knownErrorHint(op: OperationDef, status: number, body: unknown): string | undefined {
  const msg = apiMessage(body);
  const all = `${msg} ${validationErrors(body).join(" ")}`;
  // Hosting orders: a 403 that is a pricing rule, not a permission problem.
  if (op.product === "hosting" && status === 403 && /at least quarterly|under 150,?000/i.test(all)) {
    return "Orders under 150,000 T must use a quarterly or longer billing cycle; choose a bigger config or a longer period. This is a validation rule, not a token permission problem.";
  }
  // PaaS: non-standard 464 for a missing project (namespace).
  if (op.product === "paas" && (status === 464 || /project not found/i.test(msg)) && status !== 401 && status !== 403) {
    return "Create a PaaS project (namespace) first. The API needs the owner user_id; create it in the Parspack panel if you don't know it.";
  }
  if (op.product === "cdn" && status === 422 && /one apex A or CNAME record/i.test(all)) {
    return 'The zone order needs exactly one apex record: include an A or CNAME record with host "@" in `records`, for example {"host": "@", "type": "A", "ttl": 120, "proxy": "direct", "records": [{"content": "203.0.113.10"}]}.';
  }
  if (op.product === "cdn" && status === 400 && /^\s*operation failed!?\s*$/i.test(msg)) {
    return "Parspack returned no details; this may be a plan limit (rate limiting may need a paid plan) or an API bug.";
  }
  return undefined;
}

/** An actionable hint for common HTTP statuses. */
export function statusHint(op: OperationDef, status: number, body: unknown, retryAfterMs?: number): string | undefined {
  const P = envKey(op.product);
  const known = knownErrorHint(op, status, body);
  if (known) {
    // Keep the field-by-field list of a validation error under the specific hint.
    const lines = status === 422 ? validationErrors(body) : [];
    return lines.length > 0 ? `${known}\n${lines.join("\n")}` : known;
  }
  switch (status) {
    case 301:
    case 302:
    case 303:
    case 307:
    case 308:
      return `The API answered with a redirect, which is never followed (the token must not be sent to another address). Check PARSPACK_BASE_URL_${P} if you set it (https, no extra path).`;
    case 400:
      return "Bad request: check the argument names and types against the tool's input schema.";
    case 401:
      return `Authentication failed: the token is missing, invalid or expired, or the request came from an IP outside the token's allowed IPs (Parspack answers 401, not 403, in that case). Check PARSPACK_API_TOKEN (or PARSPACK_${P}_TOKEN) and create a new token in the Parspack panel if needed; if your token has allowed IPs, add this assistant's IP.`;
    case 403: {
      const msg = body && typeof body === "object" ? String((body as Record<string, unknown>).message ?? "") : "";
      if (op.product === "cdn" && /hasn'?t access to this action/i.test(msg)) {
        return "Not available on this zone's CDN plan: Parspack reports the service has no access to this feature (common on the free plan for logs, ModSecurity and antivirus). Upgrade the zone's plan in the Parspack panel to use it; this is not a token problem.";
      }
      return `Permission denied: the token lacks the permission for this endpoint, or the ${op.product} product is not active on this account (an IP outside the token's allowed IPs gets 401, not 403). Enable the permission for this route in the Parspack panel.`;
    }
    case 404:
      return "Not found: an id or name in the path does not exist or belongs to another account. List the resources first (for example with a list operation or parspack_find_vm / parspack_find_zone) and use an id from the result.";
    case 405:
      return "Method not allowed: the API does not accept this method on this path; the spec may be out of date.";
    case 409:
      return "Conflict: the resource is in a state that does not allow this change (for example an action is still running). Wait and retry, or check the resource status.";
    case 422: {
      const lines = validationErrors(body);
      return lines.length > 0
        ? `Validation failed. Fix these fields and retry:\n${lines.join("\n")}`
        : "Validation failed: check required fields, enum values and formats in the input schema.";
    }
    case 429:
      return `Rate limited by the Parspack API.${retryAfterMs !== undefined ? ` Retry-After: ${Math.ceil(retryAfterMs / 1000)} s.` : ""} Wait before calling again and avoid tight loops.`;
    case 500:
      return "Parspack server error. The request may be invalid in a way the API does not report; check the arguments, then retry later.";
    case 502:
    case 503:
    case 504:
      return "The Parspack API is temporarily unavailable. Retry later.";
    default:
      return undefined;
  }
}

function redactDeep(value: unknown, secrets: readonly string[]): unknown {
  if (typeof value === "string") return redact(value, secrets);
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, secrets));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[redact(k, secrets)] = redactDeep(v, secrets);
    return out;
  }
  return value;
}

/** Thrown by readBody when the body exceeds the byte cap. */
class BodyTooLarge extends Error {
  constructor(readonly limit: number) {
    super(`response body larger than ${limit} bytes`);
  }
}

/**
 * Read a response body as text, refusing more than `limit` bytes (checked
 * against Content-Length up front, then while streaming), so a runaway
 * response cannot exhaust memory.
 */
async function readBody(response: Response, limit: number): Promise<string> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) {
    await response.body?.cancel().catch(() => {});
    throw new BodyTooLarge(limit);
  }
  if (!response.body) return response.text();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      throw new BodyTooLarge(limit);
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

/** True when a body is an HTML page (a proxy, gateway or login page instead of the JSON API). */
export function looksLikeHtml(text: string, contentType: string | null): boolean {
  if (contentType && /text\/html/i.test(contentType)) return true;
  return /^\s*(<!doctype html|<html[\s>])/i.test(text);
}

/** One-line summary of an HTML page: its title and the start of its text. */
export function summarizeHtml(html: string): string {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.replace(/\s+/g, " ").trim();
  const text = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  const parts = [title ? `title "${title}"` : "", text && text !== title ? `text "${text}${text.length === 200 ? "…" : ""}"` : ""].filter(Boolean);
  return `(HTML page, ${html.length} characters${parts.length > 0 ? `: ${parts.join("; ")}` : ""}; not a JSON API response)`;
}

/**
 * Parse a response body and scrub the request's credentials (also inside JSON
 * strings, where they may arrive escaped), then, unless `showSecrets`, the
 * secrets the API itself returned (private keys, passwords; see secrets.ts).
 */
export function describeResponseBody(text: string, secrets: readonly string[], showSecrets = false): unknown {
  const scrubbed = redact(text, secrets);
  if (scrubbed.trim() === "") return null;
  let data: unknown;
  try {
    data = redactDeep(JSON.parse(scrubbed), secrets);
  } catch {
    data = scrubbed;
  }
  return showSecrets ? data : redactResponse(data);
}

/**
 * What a request looks like without its secrets: credential headers as
 * "[REDACTED]", secret-looking body fields masked. Used for dry-run output and
 * confirmation previews.
 */
export function previewRequest(request: BuiltRequest): DryRunRequest {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(request.headers)) {
    headers[name] = request.authHeaderNames.includes(name)
      ? name.toLowerCase() === "authorization"
        ? "Bearer [REDACTED]"
        : "[REDACTED]"
      : value;
  }
  if (request.missingCredentials) headers["X-Dry-Run-Warning"] = request.missingCredentials;
  return {
    method: request.method,
    url: request.url,
    headers,
    // Passwords, secrets and keys in the body are masked like the auth header.
    ...(request.body !== undefined ? { body: redactSecretFields(JSON.parse(request.body)) } : {}),
  };
}

/** The request body for debug logs: secret-looking fields masked. */
function loggedBody(body: string): string {
  try {
    return JSON.stringify(redactSecretFields(JSON.parse(body)));
  } catch {
    return body;
  }
}

/**
 * Timeout for one operation: PARSPACK_TIMEOUT_MS when set; otherwise the
 * longer default of slow orders (OPERATION_TIMEOUT_MS), or the usual default.
 */
export function requestTimeoutMs(op: Pick<OperationDef, "name">, config: Pick<Config, "timeoutMs" | "timeoutExplicit">): number {
  const long = OPERATION_TIMEOUT_MS[op.name];
  return long !== undefined && !config.timeoutExplicit ? Math.max(config.timeoutMs, long) : config.timeoutMs;
}

/** True when the current dry-run setting simulates this operation instead of sending it. */
export function isSimulated(op: OperationDef, config: Config): boolean {
  if (config.dryRun === "all") return true;
  return config.dryRun === "writes" && !op.readOnly;
}

// ------------------------------------------------------------------ execution

/** Run one operation against the API (with retries) and return the parsed outcome. */
export async function callApi(
  op: OperationDef,
  args: Record<string, unknown>,
  config: Config,
  options: ExecuteOptions = {},
): Promise<ApiCallResult> {
  const fetchImpl = options.fetch ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const simulated = isSimulated(op, config);

  let request: BuiltRequest;
  try {
    request = buildRequest(op, args, config, { allowMissingCredentials: simulated });
  } catch (error) {
    if (error instanceof RequestError) {
      return { ok: false, status: 0, data: null, error: `${op.name}: ${error.message}`, attempts: 0 };
    }
    throw error;
  }

  // Multi-tenant mode: debug lines carry method, path, status, duration and the tenant key only.
  const multiTenant = config.multiTenant === true;
  const tenantTag = multiTenant ? ` [tenant ${config.tenantKey ?? "-"}]` : "";
  const pathOnly = request.url.split("?")[0]!;

  if (simulated) {
    const dry = previewRequest(request);
    debug(config, `dry-run ${dry.method} ${multiTenant ? pathOnly : dry.url}${tenantTag}`, request.secrets);
    return { ok: true, status: 0, data: null, dryRun: dry, attempts: 0 };
  }

  const where = `${op.method} ${pathOnly}`;
  const maxBytes = config.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  const timeoutMs = requestTimeoutMs(op, config);
  for (let attempt = 0; ; attempt++) {
    const started = Date.now();
    let response: Response;
    let text: string;
    try {
      debug(
        config,
        multiTenant
          ? `→ ${op.name} ${op.method} ${pathOnly}${tenantTag}`
          : `→ ${op.name} ${op.method} ${request.url}${request.body ? ` body=${loggedBody(request.body)}` : ""}`,
        request.secrets,
      );
      response = await fetchImpl(request.url, {
        method: request.method,
        // A fresh copy per attempt: nothing downstream can alter the shared request.
        headers: { ...request.headers },
        ...(request.body !== undefined ? { body: request.body } : {}),
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "manual", // never follow a redirect with the token attached
      });
      text = await readBody(response, maxBytes);
    } catch (error) {
      if (error instanceof BodyTooLarge) {
        const message = redact(
          `${op.name}: the response from ${where} is larger than ${error.limit} bytes and was not read.\n` +
            "Hint: narrow the request (filters, a smaller per_page, one page at a time) or raise PARSPACK_MAX_RESPONSE_BYTES.",
          request.secrets,
        );
        debug(config, message, request.secrets);
        return { ok: false, status: response!.status, data: null, error: message, attempts: attempt + 1 };
      }
      const err = error as Error & { cause?: { message?: string; code?: string } };
      const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
      if (!timedOut && attempt < config.maxRetries && isRetryableNetworkError(op, error)) {
        const delay = backoffDelay(attempt, config);
        debug(config, `retrying ${op.name} after ${networkErrorCode(error)} in ${delay} ms (attempt ${attempt + 2}/${config.maxRetries + 1})`);
        await sleep(delay);
        continue;
      }
      const detail = timedOut
        ? `timed out after ${timeoutMs} ms (PARSPACK_TIMEOUT_MS)`
        : [err?.message, err?.cause?.code ?? err?.cause?.message].filter(Boolean).join(": ");
      const retried = attempt > 0 ? ` after ${attempt + 1} attempts` : "";
      const message = redact(`${op.name}: request failed: ${where}: ${detail}${retried}\nHint: ${networkHint(op, error, timedOut)}`, request.secrets);
      debug(config, message, request.secrets);
      return { ok: false, status: 0, data: null, error: message, attempts: attempt + 1 };
    }
    debug(config, `← ${op.name} HTTP ${response.status} in ${Date.now() - started} ms (${text.length} bytes)${tenantTag}`, request.secrets);

    const retryAfterMs = parseRetryAfter(response.headers.get("retry-after"));
    if (!response.ok && attempt < config.maxRetries && isRetryable(op, response.status)) {
      const delay = retryAfterMs ?? backoffDelay(attempt, config);
      if (delay <= config.retryMaxDelayMs) {
        debug(config, `retrying ${op.name} after HTTP ${response.status} in ${delay} ms (attempt ${attempt + 2}/${config.maxRetries + 1})`);
        await sleep(delay);
        continue;
      }
      debug(config, `not retrying ${op.name}: Retry-After ${delay} ms exceeds PARSPACK_RETRY_MAX_DELAY_MS`);
    }

    const data = describeResponseBody(text, request.secrets, config.showSecrets === true);
    if (response.ok) return { ok: true, status: response.status, data, attempts: attempt + 1 };

    const statusLine = `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`;
    const location = response.headers.get("location");
    const redirect = location ? ` (redirect to ${location} not followed)` : "";
    const retried = attempt > 0 ? ` after ${attempt + 1} attempts` : "";
    const hint = statusHint(op, response.status, data, retryAfterMs);
    const payload =
      data === null
        ? "(empty body)"
        : typeof data === "string"
          ? data.length > 500 && looksLikeHtml(data, response.headers.get("content-type"))
            ? summarizeHtml(data)
            : data
          : JSON.stringify(data, null, 2);
    const message = [
      redact(`${op.name}: ${statusLine} from ${where}${redirect}${retried}`, request.secrets),
      ...(hint ? [`Hint: ${hint}`] : []),
      clip(payload, config.maxResponseChars),
    ].join("\n");
    return { ok: false, status: response.status, data, error: message, attempts: attempt + 1 };
  }
}

/** Run one operation and turn the outcome into an MCP tool result. */
export async function executeOperation(
  op: OperationDef,
  args: Record<string, unknown>,
  config: Config,
  fetchOrOptions: FetchLike | ExecuteOptions = {},
): Promise<ToolResult> {
  const options = typeof fetchOrOptions === "function" ? { fetch: fetchOrOptions } : fetchOrOptions;
  const result = await callApi(op, args, config, options);
  if (result.dryRun) {
    return jsonResult({
      dry_run: true,
      note: "PARSPACK_DRY_RUN is on: this request was NOT sent. Credentials are redacted.",
      operation: op.name,
      request: result.dryRun,
    });
  }
  if (!result.ok) return errorResult(result.error ?? `${op.name}: request failed`);
  const payload =
    result.data === null
      ? JSON.stringify({ status: result.status, ok: true, body: null })
      : typeof result.data === "string"
        ? result.data
        : JSON.stringify(result.data, null, 2);
  return { content: [{ type: "text", text: clip(payload, config.maxResponseChars) }] };
}
