/**
 * HTTP resilience: failure modes against a mocked fetch (status codes, bodies,
 * thrown network errors) and against a real local HTTP server (connection
 * resets, timeouts, redirects, oversized bodies), with the retry policy,
 * backoff ceiling, hints and redaction checked for each.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  backoffDelay,
  callApi,
  executeOperation,
  isRetryable,
  isRetryableNetworkError,
  loadConfig,
  looksLikeHtml,
  networkErrorCode,
  operationsByName,
  parseRetryAfter,
  statusHint,
  summarizeHtml,
  type Env,
  type FetchLike,
  type OperationDef,
} from "../src/index.js";
import { minimalArgs } from "./schema.js";

const TOKEN = "resilience_token_0123456789";
const ops = [...operationsByName().values()];
const byName = (name: string): OperationDef => operationsByName().get(name)!;

const pick = (pred: (o: OperationDef) => boolean): OperationDef => {
  const found = ops.find((o) => pred(o) && (o.inputSchema.required ?? []).length <= 2);
  if (!found) throw new Error("no operation for predicate");
  return found;
};
const GET_RO = byName("server_list_all_vms");
const GET_MUTATING = byName("hosting_find_user_cms");
const POST = pick((o) => o.method === "POST" && !o.billable);
const PUT = pick((o) => o.method === "PUT" && !o.billable);
const DELETE = pick((o) => o.method === "DELETE" && !o.billable);
const BILLABLE = pick((o) => o.method !== "GET" && o.billable);

const config = (env: Env = {}) => loadConfig({ PARSPACK_API_TOKEN: TOKEN, PARSPACK_RETRY_BASE_MS: "100", ...env });

/** A fetch that answers from a queue (the last entry repeats); records calls and sleeps. */
function scripted(...answers: (() => Response | Promise<Response>)[]) {
  const calls: RequestInit[] = [];
  const sleeps: number[] = [];
  const fetch: FetchLike = async (_url, init) => {
    calls.push(init);
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)]!;
    return answer();
  };
  return { fetch, calls, sleeps, sleep: async (ms: number) => void sleeps.push(ms) };
}

const status = (code: number, body: BodyInit | null = JSON.stringify({ message: `status ${code}` }), headers: Record<string, string> = {}) => () =>
  new Response(body, { status: code, headers: { "Content-Type": "application/json", ...headers } });

const networkError = (code: string) => () => {
  throw Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error(`connect ${code}`), { code }) });
};

describe("retry policy (status codes x methods)", () => {
  const table: [string, OperationDef, number, number][] = [
    // [label, operation, status, expected attempts with PARSPACK_MAX_RETRIES=3]
    ["GET read-only 429", GET_RO, 429, 4],
    ["GET read-only 502", GET_RO, 502, 4],
    ["GET read-only 503", GET_RO, 503, 4],
    ["GET read-only 504", GET_RO, 504, 4],
    ["GET read-only 500", GET_RO, 500, 1],
    ["GET read-only 404", GET_RO, 404, 1],
    ["GET with side effects 503", GET_MUTATING, 503, 1],
    ["PUT 429", PUT, 429, 4],
    ["PUT 503", PUT, 503, 4],
    ["PUT 502", PUT, 502, 1],
    ["PUT 504", PUT, 504, 1],
    ["DELETE 429", DELETE, 429, 4],
    ["DELETE 504", DELETE, 504, 1],
    ["POST 429", POST, 429, 1],
    ["POST 503", POST, 503, 1],
    ["billable 429", BILLABLE, 429, 1],
  ];

  it.each(table)("%s", async (_label, op, code, attempts) => {
    const s = scripted(status(code));
    const result = await callApi(op, minimalArgs(op), config(), s);
    expect(result.ok).toBe(false);
    expect(result.status).toBe(code);
    expect(result.attempts).toBe(attempts);
    expect(s.calls).toHaveLength(attempts);
    expect(s.sleeps).toHaveLength(attempts - 1);
    expect(isRetryable(op, code)).toBe(attempts > 1);
    if (attempts > 1) expect(result.error).toContain(`after ${attempts} attempts`);
  });

  it("recovers when a retry succeeds and reports the attempts", async () => {
    const s = scripted(status(503), status(502), () => Response.json({ vms: [] }));
    const result = await callApi(GET_RO, {}, config(), s);
    expect(result).toMatchObject({ ok: true, status: 200, attempts: 3, data: { vms: [] } });
  });

  it("honours PARSPACK_MAX_RETRIES=0", async () => {
    const s = scripted(status(503));
    expect((await callApi(GET_RO, {}, config({ PARSPACK_MAX_RETRIES: "0" }), s)).attempts).toBe(1);
  });
});

describe("Retry-After and the backoff ceiling", () => {
  it("waits exactly Retry-After (seconds) when it is under the ceiling", async () => {
    const s = scripted(status(429, null, { "Retry-After": "2" }), () => Response.json({}));
    await callApi(GET_RO, {}, config(), s);
    expect(s.sleeps).toEqual([2000]);
  });

  it("accepts an HTTP-date Retry-After", () => {
    const now = Date.parse("2026-01-01T00:00:00Z");
    expect(parseRetryAfter("Thu, 01 Jan 2026 00:00:05 GMT", now)).toBe(5000);
    expect(parseRetryAfter("Wed, 31 Dec 2025 23:00:00 GMT", now)).toBe(0);
    expect(parseRetryAfter("soon", now)).toBeUndefined();
    expect(parseRetryAfter(null)).toBeUndefined();
    expect(parseRetryAfter(" 1.5 ")).toBe(1500);
  });

  it("does not wait for a Retry-After above PARSPACK_RETRY_MAX_DELAY_MS, and says how long to wait", async () => {
    const s = scripted(status(429, null, { "Retry-After": "120" }));
    const result = await callApi(GET_RO, {}, config(), s);
    expect(s.calls).toHaveLength(1);
    expect(s.sleeps).toEqual([]);
    expect(result.error).toContain("Rate limited");
    expect(result.error).toContain("Retry-After: 120 s");
  });

  it("uses exponential backoff with jitter when there is no Retry-After, never above the ceiling", async () => {
    const s = scripted(status(503));
    await callApi(GET_RO, {}, config({ PARSPACK_RETRY_BASE_MS: "1000", PARSPACK_RETRY_MAX_DELAY_MS: "3000", PARSPACK_MAX_RETRIES: "5" }), s);
    expect(s.sleeps).toHaveLength(5);
    s.sleeps.forEach((ms, attempt) => {
      const ceiling = Math.min(3000, 1000 * 2 ** attempt);
      expect(ms).toBeGreaterThanOrEqual(ceiling / 2);
      expect(ms).toBeLessThanOrEqual(ceiling);
    });
    expect(Math.max(...s.sleeps)).toBeLessThanOrEqual(3000);
  });

  it("backoffDelay stays in [d/2, d] with d capped", () => {
    const cfg = { retryBaseMs: 500, retryMaxDelayMs: 30_000 };
    expect(backoffDelay(0, cfg, () => 0)).toBe(250);
    expect(backoffDelay(0, cfg, () => 1)).toBe(500);
    expect(backoffDelay(3, cfg, () => 1)).toBe(4000);
    expect(backoffDelay(20, cfg, () => 1)).toBe(30_000);
    expect(backoffDelay(20, cfg, () => 0)).toBe(15_000);
  });
});

describe("network failures (mocked fetch)", () => {
  it.each(["ECONNRESET", "ECONNREFUSED", "EPIPE", "ETIMEDOUT", "EAI_AGAIN", "UND_ERR_SOCKET"])("retries a read-only GET after %s", async (code) => {
    const s = scripted(networkError(code), () => Response.json({ vms: [] }));
    const result = await callApi(GET_RO, {}, config(), s);
    expect(result).toMatchObject({ ok: true, attempts: 2 });
    expect(s.sleeps).toHaveLength(1);
  });

  it.each([
    ["POST", POST],
    ["PUT", PUT],
    ["DELETE", DELETE],
    ["GET with side effects", GET_MUTATING],
    ["billable", BILLABLE],
  ] as const)("never retries a %s after a connection reset", async (_label, op) => {
    const s = scripted(networkError("ECONNRESET"));
    const result = await callApi(op, minimalArgs(op), config(), s);
    expect(result).toMatchObject({ ok: false, status: 0, attempts: 1 });
    expect(s.calls).toHaveLength(1);
    expect(result.error).toContain("ECONNRESET");
    expect(result.error).toContain("Hint:");
    expect(result.error).toMatch(/the request may have been applied; check before retrying/i);
    if (op.billable) expect(result.error).toContain("so nothing is ordered twice");
  });

  it("gives up after PARSPACK_MAX_RETRIES and says so", async () => {
    const s = scripted(networkError("ECONNRESET"));
    const result = await callApi(GET_RO, {}, config({ PARSPACK_MAX_RETRIES: "2" }), s);
    expect(result).toMatchObject({ ok: false, status: 0, attempts: 3 });
    expect(result.error).toContain("after 3 attempts");
    expect(result.error).toMatch(/Hint: Network error/);
  });

  it("does not retry DNS failures (ENOTFOUND) and hints at DNS / the base URL", async () => {
    const s = scripted(networkError("ENOTFOUND"));
    const result = await callApi(GET_RO, {}, config(), s);
    expect(result.attempts).toBe(1);
    expect(result.error).toMatch(/DNS lookup failed.*PARSPACK_BASE_URL_SERVER/);
  });

  it("hints at TLS interception for certificate errors", async () => {
    const s = scripted(networkError("UNABLE_TO_VERIFY_LEAF_SIGNATURE"));
    expect((await callApi(GET_RO, {}, config(), s)).error).toMatch(/TLS certificate problem.*NODE_EXTRA_CA_CERTS/);
  });

  it("does not retry a timeout and hints at PARSPACK_TIMEOUT_MS", async () => {
    const s = scripted(() => {
      throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    });
    const result = await callApi(GET_RO, {}, config({ PARSPACK_TIMEOUT_MS: "1234" }), s);
    expect(result).toMatchObject({ ok: false, status: 0, attempts: 1 });
    expect(result.error).toContain("timed out after 1234 ms");
    expect(result.error).toMatch(/Hint: The API did not answer in time.*PARSPACK_TIMEOUT_MS/);
  });

  it("classifies error codes from the error or its cause", () => {
    expect(networkErrorCode(Object.assign(new Error("x"), { code: "EPIPE" }))).toBe("EPIPE");
    expect(networkErrorCode({ cause: { code: "ECONNRESET" } })).toBe("ECONNRESET");
    expect(networkErrorCode(new Error("plain"))).toBeUndefined();
    expect(isRetryableNetworkError(GET_RO, { cause: { code: "ENOTFOUND" } })).toBe(false);
    expect(isRetryableNetworkError(GET_RO, { cause: { code: "ECONNRESET" } })).toBe(true);
    expect(isRetryableNetworkError(POST, { cause: { code: "ECONNRESET" } })).toBe(false);
  });
});

describe("response bodies", () => {
  it("returns malformed JSON as text on success", async () => {
    const result = await callApi(GET_RO, {}, config(), scripted(() => new Response('{"vms": [1, 2', { status: 200 })));
    expect(result).toMatchObject({ ok: true, data: '{"vms": [1, 2' });
  });

  it("reports an empty body", async () => {
    const ok = await executeOperation(GET_RO, {}, config(), scripted(() => new Response(null, { status: 204 })));
    expect(JSON.parse(ok.content[0]!.text)).toEqual({ status: 204, ok: true, body: null });
    const failed = await callApi(GET_RO, {}, config(), scripted(() => new Response("", { status: 500 })));
    expect(failed.error).toContain("(empty body)");
  });

  it("summarizes a large HTML error page (proxy, gateway) instead of dumping markup", async () => {
    const html = `<!DOCTYPE html><html><head><title>502 Bad Gateway</title><style>body{color:red}</style><script>var x=1;</script></head><body><h1>Bad Gateway</h1><p>${"padding ".repeat(200)}</p></body></html>`;
    const s = scripted(() => new Response(html, { status: 502, headers: { "Content-Type": "text/html; charset=utf-8" } }));
    const result = await callApi(GET_RO, {}, config({ PARSPACK_MAX_RETRIES: "0" }), s);
    expect(result.error).toContain('title "502 Bad Gateway"');
    expect(result.error).toContain("not a JSON API response");
    expect(result.error).not.toContain("<script>");
    expect(result.error).not.toContain("color:red");
    expect(result.error).toContain("temporarily unavailable");
  });

  it("detects HTML by content type or doctype", () => {
    expect(looksLikeHtml("<!doctype html><p>", null)).toBe(true);
    expect(looksLikeHtml("  <html lang=en>", null)).toBe(true);
    expect(looksLikeHtml("x", "text/html")).toBe(true);
    expect(looksLikeHtml('{"a":"<html>"}', "application/json")).toBe(false);
    expect(summarizeHtml("<html></html>")).toBe("(HTML page, 13 characters; not a JSON API response)");
  });

  it("truncates a huge successful body above PARSPACK_MAX_RESPONSE_CHARS with a note", async () => {
    const big = { vms: Array.from({ length: 500 }, (_, i) => ({ id: i, name: `vm-${i}` })) };
    const result = await executeOperation(GET_RO, {}, config({ PARSPACK_MAX_RESPONSE_CHARS: "1000" }), scripted(() => Response.json(big)));
    const text = result.content[0]!.text;
    expect(text.length).toBeLessThan(1200);
    expect(text).toMatch(/truncated \d+ characters; raise PARSPACK_MAX_RESPONSE_CHARS/);
  });

  it("refuses a body above PARSPACK_MAX_RESPONSE_BYTES (declared length) without reading it", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(1024));
      },
    });
    const s = scripted(() => new Response(stream, { status: 200, headers: { "Content-Length": String(10 * 1024 * 1024) } }));
    const result = await callApi(GET_RO, {}, config({ PARSPACK_MAX_RESPONSE_BYTES: "4096" }), s);
    expect(result.ok).toBe(false);
    expect(result.status).toBe(200);
    expect(result.error).toMatch(/larger than 4096 bytes.*PARSPACK_MAX_RESPONSE_BYTES/s);
    expect(pulled).toBeLessThan(3);
  });

  it("stops streaming a body without Content-Length once it passes the cap", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        if (pulled > 1000) controller.close();
        else controller.enqueue(new TextEncoder().encode("x".repeat(1024)));
      },
    });
    const result = await callApi(GET_RO, {}, config({ PARSPACK_MAX_RESPONSE_BYTES: "8192" }), scripted(() => new Response(stream, { status: 200 })));
    expect(result.ok).toBe(false);
    expect(result.error).toContain("larger than 8192 bytes");
    expect(pulled).toBeLessThan(20);
  });

  it("decodes multi-byte characters split across chunks", async () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ name: "سرور-ابری" }));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const b of bytes) controller.enqueue(new Uint8Array([b]));
        controller.close();
      },
    });
    const result = await callApi(GET_RO, {}, config(), scripted(() => new Response(stream)));
    expect(result.data).toEqual({ name: "سرور-ابری" });
  });
});

describe("redirects and error messages", () => {
  it("never follows a redirect, says so, and hints at the base URL", async () => {
    const s = scripted(() => new Response(null, { status: 302, headers: { Location: "https://evil.example/steal" } }));
    const result = await callApi(GET_RO, {}, config(), s);
    expect(s.calls[0]!.redirect).toBe("manual");
    expect(s.calls).toHaveLength(1);
    expect(result.error).toContain("redirect to https://evil.example/steal not followed");
    expect(result.error).toMatch(/Hint: .*never followed.*PARSPACK_BASE_URL_SERVER/);
  });

  it.each([400, 401, 403, 404, 405, 409, 422, 429, 500, 502, 503, 504])("HTTP %i carries a hint", (code) => {
    expect(statusHint(GET_RO, code, null)).toBeTruthy();
  });

  it("lists 422 validation errors field by field", () => {
    const hint = statusHint(POST, 422, { errors: { name: ["The name field is required."], size: "invalid" } });
    expect(hint).toContain("- name: The name field is required.");
    expect(hint).toContain("- size: invalid");
    expect(statusHint(POST, 422, { errors: ["bad", { a: 1 }] })).toContain('- {"a":1}');
  });

  it("explains a CDN plan restriction on 403 instead of blaming the token", () => {
    const cdn = byName("cdn_get_service_list");
    expect(statusHint(cdn, 403, { message: "This service hasn't access to this action" })).toMatch(/plan/);
    expect(statusHint(cdn, 403, { message: "Forbidden" })).toMatch(/Permission denied/);
  });

  it("never leaks the token: in echoed bodies, headers, JSON keys, escaped strings, redirects or network errors", async () => {
    const echo = scripted(
      () =>
        new Response(JSON.stringify({ message: `bad token ${TOKEN}`, [TOKEN]: "key", nested: [{ auth: `Bearer ${TOKEN}` }] }), {
          status: 401,
          headers: { Location: `https://x.example/?t=${TOKEN}` },
        }),
    );
    const failed = await callApi(GET_RO, {}, config(), echo);
    expect(JSON.stringify(failed)).not.toContain(TOKEN);
    expect(failed.error).toContain("[REDACTED]");
    expect(failed.error).toMatch(/Authentication failed/);

    const ok = await executeOperation(GET_RO, {}, config(), scripted(() => Response.json({ token: TOKEN })));
    expect(ok.content[0]!.text).not.toContain(TOKEN);

    const net = await callApi(
      GET_RO,
      {},
      config({ PARSPACK_MAX_RETRIES: "0" }),
      scripted(() => {
        throw Object.assign(new TypeError(`Headers.append: "Bearer ${TOKEN}" is an invalid header value.`), {});
      }),
    );
    expect(net.error).not.toContain(TOKEN);
  });
});

// ------------------------------------------------------------ real server

describe("against a real local HTTP server", () => {
  let server: Server;
  let base = "";
  let hits = 0;

  beforeAll(async () => {
    server = createServer((req, res) => {
      hits++;
      const path = req.url ?? "";
      if (path.includes("reset")) {
        req.socket.destroy();
        return;
      }
      if (path.includes("hang")) return; // never answers
      if (path.includes("redirect")) {
        res.writeHead(301, { Location: "http://127.0.0.1:1/elsewhere" });
        res.end();
        return;
      }
      if (path.includes("huge")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        const chunk = "x".repeat(64 * 1024);
        let sent = 0;
        const pump = (): void => {
          while (sent < 512 && res.write(chunk)) sent++;
          if (sent < 512) res.once("drain", pump);
          else res.end();
        };
        res.on("close", () => (sent = 512));
        pump();
        return;
      }
      if (path.includes("html")) {
        res.writeHead(503, { "Content-Type": "text/html" });
        res.end(`<html><head><title>Maintenance</title></head><body>${"down ".repeat(200)}</body></html>`);
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ path, auth: req.headers.authorization === `Bearer ${TOKEN}` }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const at = (prefix: string, env: Env = {}) => config({ PARSPACK_BASE_URL_SERVER: `${base}/${prefix}`, PARSPACK_RETRY_BASE_MS: "1", ...env });
  const noSleep = { sleep: async () => {} };

  it("succeeds with the token over a real socket", async () => {
    const result = await callApi(GET_RO, {}, at("ok"), noSleep);
    expect(result).toMatchObject({ ok: true, data: { path: "/ok/api/public/v1/vms", auth: true } });
  });

  it("retries a GET after a real connection reset, then reports it with a hint", async () => {
    hits = 0;
    const result = await callApi(GET_RO, {}, at("reset", { PARSPACK_MAX_RETRIES: "2" }), noSleep);
    expect(hits).toBe(3);
    expect(result).toMatchObject({ ok: false, status: 0, attempts: 3 });
    expect(result.error).toMatch(/request failed: GET .*\/reset\/api\/public\/v1\/vms/);
    expect(result.error).toContain("Hint:");
    expect(result.error).not.toContain(TOKEN);
  });

  it("does not retry a POST after a real connection reset", async () => {
    hits = 0;
    const op = ops.find((o) => o.product === "server" && o.method === "POST" && !o.billable)!;
    const result = await callApi(op, minimalArgs(op), at("reset"), noSleep);
    expect(hits).toBe(1);
    expect(result.attempts).toBe(1);
  });

  it("times out a hanging server", async () => {
    const started = Date.now();
    const result = await callApi(GET_RO, {}, at("hang", { PARSPACK_TIMEOUT_MS: "300" }), noSleep);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(result.error).toContain("timed out after 300 ms");
    expect(result.attempts).toBe(1);
  });

  it("does not follow a real redirect", async () => {
    hits = 0;
    const result = await callApi(GET_RO, {}, at("redirect"), noSleep);
    expect(hits).toBe(1);
    expect(result).toMatchObject({ ok: false, status: 301 });
    expect(result.error).toContain("redirect to http://127.0.0.1:1/elsewhere not followed");
  });

  it("abandons a real 32 MiB body above the byte cap", async () => {
    const result = await callApi(GET_RO, {}, at("huge", { PARSPACK_MAX_RESPONSE_BYTES: "100000" }), noSleep);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("larger than 100000 bytes");
  });

  it("summarizes a real HTML maintenance page after the retries", async () => {
    const result = await callApi(GET_RO, {}, at("html", { PARSPACK_MAX_RETRIES: "1" }), noSleep);
    expect(result).toMatchObject({ ok: false, status: 503, attempts: 2 });
    expect(result.error).toContain('title "Maintenance"');
  });
});
