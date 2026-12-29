/**
 * Redaction audit for the MCP server: a canary token (and canary passwords)
 * are pushed through every output path (tool results, errors, dry-run
 * previews, curated tools, resources, debug logs on stderr, internal errors)
 * and must never come back. Runs the real server over an in-memory transport.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { loadConfig, loadOperations, type Env, type FetchLike, type OperationDef } from "@parspack/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createServer } from "../src/server.js";

const CANARY = "CANARY_tok_7f3a9c1e5b2d4f60";
const PAAS_CANARY = "CANARY_paaskey_0a1b2c3d4e5f";
const PASSWORD = "CANARY_pw_Sup3r-S3cret!";

afterEach(() => vi.restoreAllMocks());

/** An API that echoes everything it receives back, in bodies, headers and errors. */
const echoingApi: FetchLike = async (url, init) => {
  const headers = init.headers as Record<string, string>;
  const echo = { url, headers, body: init.body ?? null, auth: headers.Authorization, key: headers["x-api-key"] };
  const path = new URL(url).pathname;
  if (path.endsWith("/vms")) return Response.json({ vms: [{ id: "aaaa-1111-2222-3333", name: `web ${headers.Authorization}` }], echo });
  if (path.includes("/hosting/hosts")) return new Response(`<html><body>Bad token ${headers.Authorization}${" pad".repeat(200)}</body></html>`, { status: 502, headers: { "Content-Type": "text/html" } });
  if (path.endsWith("/zones")) return Response.json({ message: `Unauthenticated: ${headers.Authorization}`, [String(headers.Authorization)]: 1 }, { status: 401 });
  if (path.includes("/order/index")) return new Response(null, { status: 302, headers: { Location: `https://evil.example/?k=${CANARY}` } });
  if (path.includes("/api/paas/")) return Response.json({ echo });
  return Response.json({ echo });
};

async function connect(env: Env, fetch: FetchLike = echoingApi, operations?: OperationDef[]) {
  const config = loadConfig({ PARSPACK_API_TOKEN: CANARY, PARSPACK_PAAS_API_KEY: PAAS_CANARY, PARSPACK_MAX_RETRIES: "0", ...env });
  const { server } = createServer(config, { fetch, sleep: async () => {}, ...(operations ? { operations } : {}) });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "redaction", version: "0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

function captureStderr(): () => string {
  const chunks: string[] = [];
  vi.spyOn(process.stderr, "write").mockImplementation((chunk: unknown) => {
    chunks.push(String(chunk));
    return true;
  });
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => void chunks.push(args.map(String).join(" ")));
  return () => chunks.join("\n");
}

const LEAKS = [CANARY, PAAS_CANARY, PASSWORD];
function expectClean(label: string, value: unknown): void {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  for (const secret of LEAKS) expect(text.includes(secret), `${label} leaks ${secret.slice(0, 14)}…`).toBe(false);
}

describe("canary token never appears in MCP output", () => {
  it("tool results, API errors, HTML pages, redirects, curated tools and debug logs", async () => {
    const stderr = captureStderr();
    const client = await connect({ PARSPACK_TOOL_MODE: "full", PARSPACK_DEBUG: "true" });
    const outputs: unknown[] = [];
    const calls: [string, Record<string, unknown>][] = [
      ["server_list_all_vms", {}],
      ["cdn_get_service_list", {}],
      ["hosting_retrieve_client_hosts", {}],
      ["ssl_list_all_ssl_orders", {}],
      ["paas_list_applications", {}],
      ["parspack_account_overview", {}],
      ["parspack_find_vm", { query: "web" }],
      ["parspack_find_zone", { query: "example.com" }],
      ["parspack_list_all", { operation: "server_list_all_vms" }],
      ["server_retrieve_an_existing_vm", {}],
      ["no_such_tool", {}],
    ];
    for (const [name, args] of calls) outputs.push(await client.callTool({ name, arguments: args }));
    outputs.push(await client.readResource({ uri: "parspack://products" }));
    outputs.push(await client.listTools());
    for (const [i, out] of outputs.entries()) expectClean(`output ${i}`, out);
    // The echoing API did put the token in its responses: it was scrubbed, not absent.
    expect(JSON.stringify(outputs)).toContain("[REDACTED]");
    const logs = stderr();
    expect(logs).toContain("server_list_all_vms");
    expectClean("debug log", logs);
  });

  it("dry-run previews mask the token and password fields; debug logs mask request bodies", async () => {
    const stderr = captureStderr();
    const client = await connect({ PARSPACK_TOOL_MODE: "full", PARSPACK_DRY_RUN: "true", PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_DEBUG: "true" });
    const outputs = [
      await client.callTool({ name: "hosting_change_host_password", arguments: { host_id: "h1", password: PASSWORD } }),
      await client.callTool({ name: "paas_list_applications", arguments: {} }),
      await client.callTool({ name: "parspack_upsert_dns_record", arguments: { zone: "123e4567-e89b-12d3-a456-426614174000", host: "www", type: "A", content: "192.0.2.1" } }),
    ];
    for (const out of outputs) expectClean("dry run", out);
    expect(JSON.stringify(outputs[0])).toContain('\\"password\\": \\"[REDACTED]\\"');
    expect(JSON.stringify(outputs[1])).toContain('\\"x-api-key\\": \\"[REDACTED]\\"');
    expectClean("debug log", stderr());

    // Live mode with --debug: the body of a password change is logged masked.
    const live = captureStderr();
    const sent: string[] = [];
    // 0.1.x behaviour (no prepare step), so the request is sent on the first call.
    const client2 = await connect({ PARSPACK_TOOL_MODE: "full", PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_DEBUG: "true", PARSPACK_CONFIRM_MODE: "off" }, async (url, init) => {
      sent.push(String(init.body));
      return Response.json({ ok: true });
    });
    await client2.callTool({ name: "hosting_change_host_password", arguments: { host_id: "h1", password: PASSWORD } });
    expect(sent[0]).toContain(PASSWORD); // the API itself gets the real value
    expect(live()).toContain("body=");
    expectClean("live debug log", live());
  });

  it("internal errors are reported without a stack and without secrets", async () => {
    const stderr = captureStderr();
    // A malformed operation definition makes the request builder throw an unexpected TypeError.
    const base = loadOperations().find((o) => o.name === "server_list_all_vms")!;
    const broken = { ...base, name: "server_broken", params: undefined } as unknown as OperationDef;
    // An unexpected exception whose message carries the token must be scrubbed too.
    const leaky = Object.defineProperty({ ...base, name: "server_leaky" }, "path", {
      get() {
        throw new Error(`unexpected failure near Bearer ${CANARY}`);
      },
    }) as OperationDef;
    const client = await connect({ PARSPACK_TOOL_MODE: "full", PARSPACK_DEBUG: "true" }, async () => {
      throw new Error(`boom with ${CANARY}`);
    }, [...loadOperations(), broken, leaky]);
    const result = await client.callTool({ name: "server_broken", arguments: {} });
    expect(result.isError).toBe(true);
    const text = JSON.stringify(result.content);
    expect(text).toContain("Internal error:");
    expect(text).not.toMatch(/\n\s+at /);
    expectClean("internal error", result);
    const leakyResult = await client.callTool({ name: "server_leaky", arguments: {} });
    expect(JSON.stringify(leakyResult.content)).toContain("Internal error: unexpected failure near Bearer [REDACTED]");
    const failed = await client.callTool({ name: "server_list_all_vms", arguments: {} });
    expect(JSON.stringify(failed.content)).toContain("[REDACTED]");
    expectClean("network error", failed);
    expectClean("debug log", stderr());
  });
});

describe("curated tool edge paths", () => {
  it("returns curated dry runs as planned requests", async () => {
    const client = await connect({ PARSPACK_DRY_RUN: "true" });
    const out = JSON.parse(((await client.callTool({ name: "parspack_account_overview", arguments: {} })).content as { text: string }[])[0]!.text);
    expect(out).toMatchObject({ dry_run: true, tool: "parspack_account_overview" });
    expect(out.planned_requests).toHaveLength(6);
  });

  it("shrinks per-product item lists to fit the response cap", async () => {
    const many = { vms: Array.from({ length: 200 }, (_, i) => ({ id: `id-${i}`, name: `vm-${i}-${"x".repeat(40)}` })), meta: { total: 200 } };
    const client = await connect({ PARSPACK_MAX_RESPONSE_CHARS: "6000", PARSPACK_PRODUCTS: "server" }, async () => Response.json(many));
    const text = ((await client.callTool({ name: "parspack_account_overview", arguments: { max_items: 500 } })).content as { text: string }[])[0]!.text;
    const out = JSON.parse(text);
    expect(text.length).toBeLessThanOrEqual(6000);
    expect(out.products.server.count).toBe(200);
    expect(out.products.server.items_truncated).toMatch(/of 200 shown \(response size cap\)/);
  });

  it("validates parspack_list_all arguments and reports curated tools that cannot run", async () => {
    const client = await connect({});
    const bad = await client.callTool({ name: "parspack_list_all", arguments: { operation: "server_list_all_vms", arguments: [1] } });
    expect(bad.isError).toBe(true);
    expect(JSON.stringify(bad.content)).toContain('\\"arguments\\" must be an object');
    const ops = loadOperations().filter((o) => o.name !== "cdn_get_service_list");
    const partial = await connect({ PARSPACK_TOOL_MODE: "compact" }, echoingApi, ops);
    const missing = await partial.callTool({ name: "parspack_find_zone", arguments: { query: "x" } });
    expect(JSON.stringify(missing.content)).toContain("operation missing from the catalog");
    const unknown = await partial.callTool({ name: "not_a_tool", arguments: {} });
    expect(JSON.stringify(unknown.content)).toContain("Unknown tool: not_a_tool");
  });
});
