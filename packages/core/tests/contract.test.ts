/**
 * Whole-catalog contract tests: every one of the 490 operations is called
 * with a minimal valid argument set synthesized from its input schema, and the
 * request that reaches fetch (and the dry-run preview) is checked field by
 * field against the operation definition. The classification gates are
 * checked for every operation too.
 */
import { describe, expect, it } from "vitest";
import {
  callApi,
  executeOperation,
  gateReason,
  loadConfig,
  loadOperations,
  PRODUCTS,
  redactSecretFields,
  type Env,
  type FetchLike,
  type OperationDef,
} from "../src/index.js";
import { minimalArgs } from "./schema.js";

const TOKEN = "contract_token_abcdef123456";
const operations = loadOperations();

interface Sent {
  url: URL;
  rawUrl: string;
  init: RequestInit;
  headers: Record<string, string>;
}

function recorder(): { fetch: FetchLike; sent: Sent[] } {
  const sent: Sent[] = [];
  const fetch: FetchLike = async (url, init) => {
    sent.push({ url: new URL(url), rawUrl: url, init, headers: { ...(init.headers as Record<string, string>) } });
    return Response.json({ ok: true });
  };
  return { fetch, sent };
}

/** Query string expected for one argument (Laravel style: booleans as 1/0, arrays as key[]). */
function expectedQuery(search: URLSearchParams, key: string, value: unknown): void {
  if (value === undefined || value === null) return;
  if (Array.isArray(value)) for (const item of value) expectedQuery(search, `${key}[]`, item);
  else if (typeof value === "object") for (const [k, v] of Object.entries(value)) expectedQuery(search, `${key}[${k}]`, v);
  else if (typeof value === "boolean") search.append(key, value ? "1" : "0");
  else search.append(key, String(value));
}

/** The request the definition says this call must produce, computed independently of http.ts. */
function expected(op: OperationDef, args: Record<string, unknown>, base: string) {
  let path = op.path;
  const search = new URLSearchParams();
  const body: Record<string, unknown> = {};
  const headers: Record<string, string> = {};
  for (const p of op.params) {
    const value = args[p.name];
    if (value === undefined) continue;
    if (p.in === "path") path = path.replaceAll(`{${p.wire}}`, encodeURIComponent(String(value)));
    if (p.in === "query") expectedQuery(search, p.wire, value);
    if (p.in === "body") body[p.wire] = value;
    if (p.in === "header") headers[p.wire] = String(value);
  }
  if (op.method !== "GET") {
    for (const m of op.mirrors) {
      const value = args[m.path];
      if (value === undefined || m.body in body) continue;
      // The body field keeps its own declared type (the path value may be typed differently).
      body[m.body] =
        (m.type === "integer" || m.type === "number") && typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)
          ? Number(value)
          : m.type === "string" && typeof value === "number"
            ? String(value)
            : value;
    }
  }
  const hasBody = op.method !== "GET" && (op.method !== "DELETE" || Object.keys(body).length > 0);
  return { url: `${base}${path}`, search, body: hasBody ? body : undefined, headers };
}

const env = (extra: Env = {}): Env => ({ PARSPACK_API_TOKEN: TOKEN, PARSPACK_LANG: "fa", PARSPACK_MAX_RETRIES: "0", ...extra });
const cases = operations.map((op) => [op.name, op] as const);

describe("catalog", () => {
  it("has 490 operations over the six products, with unique names", () => {
    expect(operations).toHaveLength(490);
    expect(new Set(operations.map((o) => o.name)).size).toBe(490);
    expect(new Set(operations.map((o) => o.product))).toEqual(new Set(PRODUCTS));
  });
});

describe.each(cases)("%s", (_name, op) => {
  const args = minimalArgs(op);

  it("sends the request its definition describes (method, URL, query, body, headers)", async () => {
    const { fetch, sent } = recorder();
    const result = await callApi(op, args, loadConfig(env(), { userAgent: "contract-test/1.0" }), { fetch });
    expect(result.ok, result.error).toBe(true);
    expect(sent).toHaveLength(1);
    const req = sent[0]!;
    const want = expected(op, args, op.server);

    expect(req.init.method).toBe(op.method);
    expect(req.init.redirect).toBe("manual");
    expect(`${req.url.origin}${req.url.pathname}`).toBe(want.url);
    expect(req.rawUrl).not.toMatch(/[{}]|undefined|\[object Object\]/);
    // Every path parameter value is a single, encoded segment.
    for (const p of op.params.filter((x) => x.in === "path")) {
      expect(req.url.pathname, p.name).toContain(encodeURIComponent(String(args[p.name])));
    }
    expect([...req.url.searchParams.entries()].sort()).toEqual([...want.search.entries()].sort());

    if (want.body === undefined) {
      expect(req.init.body).toBeUndefined();
      expect(req.headers["Content-Type"]).toBeUndefined();
    } else {
      expect(JSON.parse(String(req.init.body))).toEqual(want.body);
      expect(req.headers["Content-Type"]).toBe("application/json");
    }

    expect(req.headers.Accept).toBe("application/json");
    expect(req.headers["Accept-Language"]).toBe("fa");
    expect(req.headers["User-Agent"]).toBe("contract-test/1.0");
    expect(req.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    for (const [k, v] of Object.entries(want.headers)) expect(req.headers[k], k).toBe(v);
    const allowed = new Set(["Accept", "Accept-Language", "User-Agent", "Authorization", "Content-Type", ...op.params.filter((p) => p.in === "header").map((p) => p.wire)]);
    for (const k of Object.keys(req.headers)) expect(allowed.has(k), `unexpected header ${k}`).toBe(true);
  });

  it("uses the per-product base URL override", async () => {
    const { fetch, sent } = recorder();
    const name = `PARSPACK_BASE_URL_${op.product.toUpperCase()}`;
    await callApi(op, args, loadConfig(env({ [name]: "http://127.0.0.1:9/mock/// " })), { fetch });
    expect(`${sent[0]!.url.origin}${sent[0]!.url.pathname}`).toBe(expected(op, args, "http://127.0.0.1:9/mock").url);
  });

  it("previews the same request in dry-run mode, sends nothing and redacts credentials", async () => {
    const { fetch, sent } = recorder();
    const result = await executeOperation(op, args, loadConfig(env({ PARSPACK_DRY_RUN: "true" })), { fetch });
    expect(sent).toHaveLength(0);
    const text = result.content[0]!.text;
    expect(text).not.toContain(TOKEN);
    const out = JSON.parse(text);
    expect(out).toMatchObject({ dry_run: true, operation: op.name });
    const want = expected(op, args, op.server);
    const url = new URL(out.request.url);
    expect(out.request.method).toBe(op.method);
    expect(`${url.origin}${url.pathname}`).toBe(want.url);
    expect([...url.searchParams.entries()].sort()).toEqual([...want.search.entries()].sort());
    expect(out.request.headers.Authorization).toBe("Bearer [REDACTED]");
    expect(out.request.body).toEqual(want.body === undefined ? undefined : redactSecretFields(want.body));
  });

  it("fails cleanly, without a request, when a required argument is missing", async () => {
    const required = op.inputSchema.required ?? [];
    if (required.length === 0) return;
    const { fetch, sent } = recorder();
    const { [required[0]!]: _dropped, ...rest } = args;
    const result = await callApi(op, rest, loadConfig(env()), { fetch });
    expect(sent).toHaveLength(0);
    expect(result).toMatchObject({ ok: false, status: 0, attempts: 0 });
    expect(result.error).toContain(`Missing required argument(s): ${required[0]}`);
  });

  it("is gated according to its classification", () => {
    const defaults = loadConfig({});
    const reason = gateReason(op, defaults);
    if (op.destructive) expect(reason).toMatch(/PARSPACK_ALLOW_DESTRUCTIVE/);
    else if (op.billable) expect(reason).toMatch(/PARSPACK_ALLOW_BILLING/);
    else expect(reason).toBeNull();

    expect(gateReason(op, loadConfig({ PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_ALLOW_BILLING: "true" }))).toBeNull();

    const readOnly = gateReason(op, loadConfig({ PARSPACK_READ_ONLY: "true", PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_ALLOW_BILLING: "true" }));
    if (op.readOnly) expect(readOnly).toBeNull();
    else expect(readOnly).toMatch(/PARSPACK_READ_ONLY/);

    // The deny list wins over every allowance, by exact name and by glob.
    const all = { PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_ALLOW_BILLING: "true" };
    expect(gateReason(op, loadConfig({ ...all, PARSPACK_DENY_OPERATIONS: op.name.toUpperCase() }))).toMatch(/PARSPACK_DENY_OPERATIONS/);
    expect(gateReason(op, loadConfig({ ...all, PARSPACK_DENY_OPERATIONS: `${op.product}_*` }))).toMatch(/PARSPACK_DENY_OPERATIONS/);

    const other = PRODUCTS.find((p) => p !== op.product)!;
    expect(gateReason(op, loadConfig({ ...all, PARSPACK_PRODUCTS: other }))).toMatch(/PARSPACK_PRODUCTS/);

    // Consistency of the flags themselves.
    if (op.readOnly) {
      expect(op.method).toBe("GET");
      expect(op.destructive || op.billable).toBe(false);
    }
    if (op.method === "DELETE") expect(op.destructive).toBe(true);
  });
});

describe("authentication schemes", () => {
  const paas = operations.filter((o) => o.product === "paas");

  it.each(paas.map((o) => [o.name, o] as const))("%s uses x-api-key when PARSPACK_PAAS_API_KEY is set, and only that", async (_n, op) => {
    const { fetch, sent } = recorder();
    await callApi(op, minimalArgs(op), loadConfig(env({ PARSPACK_PAAS_API_KEY: "paas_key_987654" })), { fetch });
    expect(sent[0]!.headers["x-api-key"]).toBe("paas_key_987654");
    expect(sent[0]!.headers.Authorization).toBeUndefined();
  });

  it.each(PRODUCTS.map((p) => [p] as const))("%s: the product token wins over the shared token", async (product) => {
    const op = operations.find((o) => o.product === product && o.readOnly && (o.inputSchema.required ?? []).length === 0)!;
    const { fetch, sent } = recorder();
    await callApi(op, {}, loadConfig(env({ [`PARSPACK_${product.toUpperCase()}_TOKEN`]: "Bearer product_tok_1234" })), { fetch });
    expect(sent[0]!.headers.Authorization).toBe("Bearer product_tok_1234");
  });
});
