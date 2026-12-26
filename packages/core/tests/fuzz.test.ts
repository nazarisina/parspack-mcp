/**
 * Schema fuzzing (fast-check) on complex operations: CDN origin / page rules,
 * load balancers, VM create and hosting orders, plus the whole catalog with
 * arbitrary JSON arguments.
 *
 * Invariants:
 * - callApi never throws; a bad call is a clean, one-line error (no stack trace);
 * - a rejected call sends nothing (no partial request);
 * - a sent request is complete: no unfilled `{placeholder}`, no "undefined" /
 *   "[object Object]" in the URL or headers, valid header values, a JSON object body
 *   carrying every body argument;
 * - schema-valid arguments always produce exactly one request.
 */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { callApi, loadConfig, loadOperations, OperationIndex, operationsByName, type FetchLike, type JsonSchema, type OperationDef } from "../src/index.js";
import { minimalArgs } from "./schema.js";

const TOKEN = "fuzz_token_abcdef0123456789";
const config = loadConfig({ PARSPACK_API_TOKEN: TOKEN, PARSPACK_MAX_RETRIES: "0", PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_ALLOW_BILLING: "true" });
const COMPLEX = [
  "cdn_store_origin_rule",
  "cdn_update_origin_rule",
  "cdn_store_page_rule",
  "cdn_update_page_rule",
  "cdn_store_load_balance",
  "cdn_update_load_balance",
  "cdn_store_load_balance_server",
  "server_create_a_new_vm",
  "hosting_create_host_order",
  "hosting_get_host_order_price",
].map((name) => {
  const op = operationsByName().get(name);
  if (!op) throw new Error(`missing ${name}`);
  return op;
});
const RUNS = Number(process.env.FUZZ_RUNS ?? 150);

interface Sent {
  url: string;
  init: RequestInit;
}

function recorder(): { fetch: FetchLike; sent: Sent[] } {
  const sent: Sent[] = [];
  return {
    sent,
    fetch: async (url, init) => {
      sent.push({ url, init });
      return Response.json({ ok: true });
    },
  };
}

/** A JSON-schema value generator (valid values). */
function arbitraryFor(schema: JsonSchema | undefined, depth = 0): fc.Arbitrary<unknown> {
  if (schema?.enum && schema.enum.length > 0) return fc.constantFrom(...schema.enum);
  const types = Array.isArray(schema?.type) ? schema!.type : [schema?.type ?? "string"];
  const one = (type: string | undefined): fc.Arbitrary<unknown> => {
    switch (type) {
      case "integer":
        return fc.integer({ min: Number(schema?.minimum ?? -1e6), max: Number(schema?.maximum ?? 1e9) });
      case "number":
        return fc.double({ noNaN: true, noDefaultInfinity: true, min: -1e9, max: 1e9 });
      case "boolean":
        return fc.boolean();
      case "array":
        return depth > 3 ? fc.constant([]) : fc.array(arbitraryFor(schema?.items, depth + 1), { minLength: Number(schema?.minItems ?? 0), maxLength: 4 });
      case "object": {
        if (depth > 3) return fc.constant({});
        const props = schema?.properties ?? {};
        const required = new Set(schema?.required ?? []);
        const entries = Object.fromEntries(Object.entries(props).map(([k, s]) => [k, arbitraryFor(s, depth + 1)]));
        return fc.record(entries, { requiredKeys: [...required].filter((k) => k in entries) });
      }
      default:
        // Path-safe non-blank strings (blank, "." and ".." are rejected by design).
        return fc.string({ minLength: 1, maxLength: 24, unit: "grapheme" }).filter((s) => s.trim() !== "" && s.trim() !== "." && s.trim() !== "..");
    }
  };
  return fc.oneof(...types.map(one));
}

/** Valid arguments: every required property, plus a random subset of the optional ones. */
function validArgs(op: OperationDef): fc.Arbitrary<Record<string, unknown>> {
  const props = op.inputSchema.properties;
  const entries = Object.fromEntries(Object.entries(props).map(([k, s]) => [k, arbitraryFor(s)]));
  return fc.record(entries, { requiredKeys: op.inputSchema.required ?? [] }) as fc.Arbitrary<Record<string, unknown>>;
}

/** Arbitrary JSON arguments: known keys with values of any type, and unknown keys (including prototype names). */
function anyArgs(op: OperationDef): fc.Arbitrary<Record<string, unknown>> {
  const keys = [...Object.keys(op.inputSchema.properties), "__proto__", "constructor", "toString", "extra"];
  return fc.dictionary(fc.constantFrom(...keys), fc.jsonValue({ maxDepth: 3 }), { maxKeys: 8 }) as fc.Arbitrary<Record<string, unknown>>;
}

function checkSent(op: OperationDef, args: Record<string, unknown>, sent: Sent[]): void {
  expect(sent).toHaveLength(1);
  const { url, init } = sent[0]!;
  expect(url).not.toMatch(/[{}]|undefined|\[object Object\]/);
  expect(() => new URL(url)).not.toThrow();
  expect(init.method).toBe(op.method);
  // Headers must be valid ByteStrings: constructing Headers throws otherwise.
  const headers = new Headers(init.headers as Record<string, string>);
  for (const [, v] of headers) expect(v).not.toMatch(/undefined|\[object Object\]/);
  if (init.body !== undefined) {
    const body = JSON.parse(String(init.body));
    expect(body && typeof body === "object" && !Array.isArray(body)).toBe(true);
    for (const p of op.params.filter((x) => x.in === "body")) {
      // Compared through JSON: the wire format cannot carry -0.
      if (args[p.name] !== undefined) expect(body[p.wire], p.name).toEqual(JSON.parse(JSON.stringify(args[p.name])));
    }
  }
  for (const name of op.inputSchema.required ?? []) {
    expect(args[name], `required ${name}`).not.toBeUndefined();
  }
}

describe.each(COMPLEX.map((op) => [op.name, op] as const))("fuzz %s", (_name, op) => {
  it("schema-valid arguments always produce exactly one complete request", async () => {
    await fc.assert(
      fc.asyncProperty(validArgs(op), async (args) => {
        const { fetch, sent } = recorder();
        const result = await callApi(op, args, config, { fetch });
        expect(result.error).toBeUndefined();
        expect(result.ok).toBe(true);
        checkSent(op, args, sent);
      }),
      { numRuns: RUNS },
    );
  });

  it("arbitrary arguments never crash, and a rejected call sends nothing", async () => {
    await fc.assert(
      fc.asyncProperty(anyArgs(op), async (args) => {
        const { fetch, sent } = recorder();
        const result = await callApi(op, args, config, { fetch });
        if (result.ok) {
          checkSent(op, args, sent);
        } else {
          expect(sent).toHaveLength(0);
          expect(result.attempts).toBe(0);
          expect(result.error).toMatch(new RegExp(`^${op.name}: `));
          expect(result.error).not.toMatch(/\n\s+at |TypeError|undefined is not/);
          expect(result.error).not.toContain(TOKEN);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it("drops a required argument -> clean 'Missing required argument' error, nothing sent", async () => {
    const required = op.inputSchema.required ?? [];
    if (required.length === 0) return;
    await fc.assert(
      fc.asyncProperty(validArgs(op), fc.constantFrom(...required), fc.constantFrom(undefined, null, ""), async (args, drop, empty) => {
        const { fetch, sent } = recorder();
        const result = await callApi(op, { ...args, [drop]: empty }, config, { fetch });
        expect(sent).toHaveLength(0);
        expect(result.ok).toBe(false);
        expect(result.error).toContain("Missing required argument(s)");
        expect(result.error).toContain(drop);
      }),
      { numRuns: Math.ceil(RUNS / 3) },
    );
  });
});

describe("whole catalog with arbitrary JSON arguments", () => {
  const all = loadOperations();
  it("never throws and never sends a partial request", async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...all), fc.dictionary(fc.string({ maxLength: 12 }), fc.jsonValue({ maxDepth: 2 }), { maxKeys: 6 }), async (op, extra) => {
        const args = { ...extra };
        const { fetch, sent } = recorder();
        const result = await callApi(op, args, config, { fetch });
        if (!result.ok) {
          expect(sent).toHaveLength(0);
          expect(result.error).not.toMatch(/\n\s+at /);
        } else checkSent(op, args, sent);
      }),
      { numRuns: RUNS * 4 },
    );
  });

  it("path and header parameters of the wrong type are rejected cleanly", async () => {
    const withPath = all.filter((o) => o.params.some((p) => p.in === "path"));
    const bad = fc.oneof(fc.constant(null), fc.boolean(), fc.array(fc.string()), fc.object(), fc.constantFrom("", "  ", ".", ".."));
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...withPath), bad, async (op, value) => {
        const p = op.params.find((x) => x.in === "path")!;
        const { fetch, sent } = recorder();
        const args = { ...Object.fromEntries(op.params.filter((x) => x.required).map((x) => [x.name, "ok"])), [p.name]: value };
        const result = await callApi(op, args, config, { fetch });
        expect(sent).toHaveLength(0);
        expect(result.ok).toBe(false);
        expect(result.error).toMatch(/Missing required argument|Path parameter|Invalid value for path parameter/);
      }),
      { numRuns: RUNS },
    );
  });

  it("rejects header values that cannot be sent (objects, line breaks, non-Latin text)", async () => {
    const op = all.find((o) => o.params.some((p) => p.in === "header"))!;
    const args = Object.fromEntries(op.params.filter((x) => x.required).map((x) => [x.name, "ok"]));
    for (const value of [{ a: 1 }, ["x"], "a\r\nX-Injected: 1", "ns\u0000", "فضای-نام"]) {
      const { fetch, sent } = recorder();
      const result = await callApi(op, { ...args, namespace: value }, config, { fetch });
      expect(sent, JSON.stringify(value)).toHaveLength(0);
      expect(result.error).toMatch(/header parameter "namespace"/i);
    }
  });

  it("rejects a token that cannot be sent in a header, without echoing it", async () => {
    const op = operationsByName().get("server_list_all_vms")!;
    for (const token of ["abc\ndef-secret-1", "tok​zero-width-1", "توکن-فارسی-123"]) {
      const { fetch, sent } = recorder();
      const result = await callApi(op, {}, loadConfig({ PARSPACK_API_TOKEN: token }), { fetch });
      expect(sent).toHaveLength(0);
      expect(result.error).toContain("PARSPACK_API_TOKEN contains characters that cannot be sent");
      expect(result.error).not.toContain(token.trim());
    }
  });

  it("an argument named __proto__ is sent as a plain key, not swallowed", async () => {
    const op = COMPLEX[0]!;
    const { fetch, sent } = recorder();
    const args = JSON.parse('{"__proto__": {"polluted": true}}') as Record<string, unknown>;
    const result = await callApi(op, { ...minimal(op), ...args }, config, { fetch });
    expect(result.error).toBeUndefined();
    expect(JSON.parse(String(sent[0]!.init.body)).__proto__).toEqual({ polluted: true });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("search never crashes on arbitrary queries", () => {
  const index = new OperationIndex(loadOperations());
  it("including words that are Object.prototype keys", () => {
    for (const q of ["constructor", "__proto__", "toString", "hasOwnProperty valueOf", "prototype", "__defineGetter__"]) {
      expect(() => index.search(q), q).not.toThrow();
    }
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), fc.constantFrom(undefined, "server", "CDN", "nope"), fc.constantFrom(undefined, "GET", "post"), (q, product, method) => {
        const out = index.search(q, { ...(product ? { product } : {}), ...(method ? { method } : {}) });
        expect(Array.isArray(out.hits)).toBe(true);
      }),
      { numRuns: RUNS * 2 },
    );
  });
});

const minimal = minimalArgs;
