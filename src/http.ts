import type { Config, Env } from "./config.js";
import type { OperationDef, Product } from "./types.js";
import { VERSION } from "./version.js";

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface BuiltRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  /** Secret values used for this request; scrubbed from anything returned to the client. */
  secrets: string[];
}

export interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

/** A problem with the call itself (bad arguments, missing token); reported as a tool error. */
export class RequestError extends Error {}

const envKey = (product: Product): string => product.toUpperCase();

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

/**
 * Auth headers for an operation, from the schemes its spec entry declares.
 * Order: product-specific token, product-specific API key, shared token.
 */
export function authHeaders(op: OperationDef, env: Env): { headers: Record<string, string>; secrets: string[] } {
  const P = envKey(op.product);
  const bearer = op.security.some((s) => s.type === "bearer");
  const apiKey = op.security.find((s) => s.type === "apiKey");
  if (op.security.length === 0) return { headers: {}, secrets: [] };

  const productToken = cleanToken(env[`PARSPACK_${P}_TOKEN`]);
  if (bearer && productToken) {
    return { headers: { Authorization: `Bearer ${productToken}` }, secrets: [productToken] };
  }
  const key = env[`PARSPACK_${P}_API_KEY`]?.trim();
  if (apiKey && key) return { headers: { [apiKey.name]: key }, secrets: [key] };
  const sharedToken = cleanToken(env.PARSPACK_API_TOKEN);
  if (bearer && sharedToken) {
    return { headers: { Authorization: `Bearer ${sharedToken}` }, secrets: [sharedToken] };
  }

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

export function buildRequest(op: OperationDef, args: Record<string, unknown>, config: Config): BuiltRequest {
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
    "User-Agent": `parspack-mcp/${VERSION}`,
  };
  const body: Record<string, unknown> = {};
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
      case "header":
        if (value !== null && value !== "") headers[param.wire] = String(value);
        break;
      case "body":
        body[param.wire] = value;
        break;
    }
  }

  for (const p of op.params) {
    if (p.in === "header" && headers[p.wire] === undefined) {
      const fallback = headerDefault(p.wire);
      if (fallback) headers[p.wire] = fallback;
    }
  }

  if (op.method !== "GET") {
    for (const mirror of op.mirrors) {
      const value = args[mirror.path];
      if (value !== undefined && !(mirror.body in body)) body[mirror.body] = coerce(value, mirror.type);
    }
  }

  const auth = authHeaders(op, config.env);
  Object.assign(headers, auth.headers);

  const query = search.toString();
  const request: BuiltRequest = {
    url: `${baseUrlFor(op, config.env)}${path}${query ? `?${query}` : ""}`,
    method: op.method,
    headers,
    secrets: auth.secrets,
  };
  // POST/PUT/PATCH always carry a JSON object: several endpoints are documented
  // as "send an empty JSON body" without declaring one. DELETE only when it has fields.
  if (op.method !== "GET" && (op.method !== "DELETE" || Object.keys(body).length > 0)) {
    headers["Content-Type"] = "application/json";
    request.body = JSON.stringify(body);
  }
  return request;
}

export function redact(text: string, secrets: string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (secret.length >= 4) out = out.split(secret).join("[REDACTED]");
  }
  return out;
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n… [truncated ${text.length - max} characters; raise PARSPACK_MAX_RESPONSE_CHARS or narrow the request]`;
}

export function errorResult(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

/** Run one operation against the API and turn the response into a tool result. */
export async function executeOperation(
  op: OperationDef,
  args: Record<string, unknown>,
  config: Config,
  fetchImpl: FetchLike = fetch,
): Promise<ToolResult> {
  let request: BuiltRequest;
  try {
    request = buildRequest(op, args, config);
  } catch (error) {
    if (error instanceof RequestError) return errorResult(`${op.name}: ${error.message}`);
    throw error;
  }

  const where = `${op.method} ${request.url.split("?")[0]}`;
  let response: Response;
  let text: string;
  try {
    response = await fetchImpl(request.url, {
      method: request.method,
      headers: request.headers,
      ...(request.body !== undefined ? { body: request.body } : {}),
      signal: AbortSignal.timeout(config.timeoutMs),
      redirect: "manual", // never follow a redirect with the token attached
    });
    text = await response.text();
  } catch (error) {
    const err = error as Error & { cause?: { message?: string; code?: string } };
    const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
    const detail = timedOut
      ? `timed out after ${config.timeoutMs} ms (PARSPACK_TIMEOUT_MS)`
      : [err?.message, err?.cause?.code ?? err?.cause?.message].filter(Boolean).join(": ");
    return errorResult(redact(`${op.name}: request failed: ${where}: ${detail}`, request.secrets));
  }

  let payload = text;
  if (text.trim() === "") {
    payload = JSON.stringify({ status: response.status, ok: response.ok, body: null });
  } else {
    try {
      payload = JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      // Not JSON (HTML error page, plain text, download): returned as-is.
    }
  }
  payload = clip(redact(payload, request.secrets), config.maxResponseChars);

  if (!response.ok) {
    const status = `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`;
    const location = response.headers.get("location");
    const redirect = location ? ` (redirect to ${location} not followed)` : "";
    return errorResult(`${redact(`${op.name}: ${status} from ${where}${redirect}`, request.secrets)}\n${payload}`);
  }
  return { content: [{ type: "text", text: payload }] };
}
