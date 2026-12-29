/**
 * MCP protocol over stdio against the BUILT server (dist/index.js), with the
 * Parspack APIs replaced by a local HTTP server (PARSPACK_BASE_URL_*):
 * initialize, tools/list in every mode, tools/call success and error,
 * resources, prompts, and concurrent calls (each API request must carry the
 * right credentials).
 */
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

const ENTRY = fileURLToPath(new URL("../dist/index.js", import.meta.url));
const PKG = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
const TOKEN = "protocol_shared_token_0123456789";
const PAAS_KEY = "protocol_paas_key_0123456789";
const PRODUCTS = ["server", "cdn", "ssl", "domain", "hosting", "paas"];

interface Seen {
  path: string;
  method: string;
  authorization?: string;
  apiKey?: string;
}

let api: Server;
let apiBase = "";
const seen: Seen[] = [];

/** A fake of all six Parspack APIs: each product under its own prefix, with a little latency. */
function respond(req: IncomingMessage): { status: number; body: unknown } {
  const url = new URL(req.url ?? "/", "http://x");
  const p = url.pathname;
  if (p.includes("/missing")) return { status: 404, body: { message: "Not found" } };
  if (p.endsWith("/api/public/v1/vms")) return { status: 200, body: { vms: [{ id: "aaaa-1111-2222-3333", name: "web-1", status: "active", networks: { v4: [{ ip_address: "192.0.2.10", type: "public" }] } }], links: {}, meta: { total: 1 } } };
  if (p.endsWith("/external/api/v1/zones")) return { status: 200, body: { data: [{ uuid: "123e4567-e89b-12d3-a456-426614174000", target_domain: "example.com" }] } };
  if (p.endsWith("/order/index")) return { status: 200, body: { data: [], meta: { total: 0 } } };
  if (p.endsWith("/domain/list")) return { status: 200, body: { data: [{ id: "d1", domain: "example.com" }] } };
  if (p.endsWith("/hosting/hosts")) return { status: 200, body: { data: [] } };
  if (p.endsWith("/all-application-services")) return { status: 200, body: { data: [] } };
  return { status: 200, body: { ok: true, path: p } };
}

beforeAll(async () => {
  api = createServer((req, res) => {
    seen.push({
      path: req.url ?? "",
      method: req.method ?? "",
      ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}),
      ...(req.headers["x-api-key"] ? { apiKey: String(req.headers["x-api-key"]) } : {}),
    });
    const { status, body } = respond(req);
    setTimeout(() => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    }, Math.floor(Math.random() * 25));
  });
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  apiBase = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
});
afterAll(async () => {
  api.closeAllConnections();
  await new Promise<void>((resolve) => api.close(() => resolve()));
});

const open: Client[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
});

/** Each product's API under its own prefix on the fake server. */
function baseUrls(): Record<string, string> {
  return Object.fromEntries(PRODUCTS.map((p) => [`PARSPACK_BASE_URL_${p.toUpperCase()}`, `${apiBase}/${p}`]));
}

async function connect(env: Record<string, string> = {}): Promise<Client> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [ENTRY],
    env: { ...getDefaultEnvironment(), PARSPACK_API_TOKEN: TOKEN, ...baseUrls(), ...env },
    stderr: "pipe",
  });
  const client = new Client({ name: "protocol-tests", version: "0.0.0" });
  await client.connect(transport);
  open.push(client);
  return client;
}

async function allTools(client: Client) {
  const tools = [];
  let cursor: string | undefined;
  do {
    const page = await client.listTools(cursor ? { cursor } : undefined);
    tools.push(...page.tools);
    cursor = page.nextCursor;
  } while (cursor);
  return tools;
}

const text = (result: unknown): string => ((result as { content: { text: string }[] }).content[0]?.text ?? "");

describe("initialize", () => {
  it("reports the server name and package version, the capabilities and the instructions", async () => {
    const client = await connect();
    expect(client.getServerVersion()).toMatchObject({ name: "parspack-mcp", version: PKG.version });
    expect(client.getServerCapabilities()).toMatchObject({ tools: {}, resources: {}, prompts: {} });
    const instructions = client.getInstructions() ?? "";
    expect(instructions).toContain("Unofficial MCP server");
    expect(instructions).toContain("destructive operations disabled");
    expect(instructions).toContain("parspack_account_overview");
  }, 30_000);
});

describe("tools/list", () => {
  it("full mode: one tool per enabled operation plus the curated tools, with annotations", async () => {
    const tools = await allTools(await connect({ PARSPACK_TOOL_MODE: "full" }));
    const generated = tools.filter((t) => !t.name.startsWith("parspack_"));
    expect(generated).toHaveLength(388);
    for (const t of tools) {
      expect(t.inputSchema.type, t.name).toBe("object");
      expect(t.description, t.name).toBeTruthy();
      expect(typeof t.annotations?.readOnlyHint, t.name).toBe("boolean");
    }
    expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
  }, 30_000);

  it("compact mode: the four meta tools first, then the curated tools, then the confirmation tools", async () => {
    const tools = await allTools(await connect({ PARSPACK_TOOL_MODE: "compact" }));
    expect(tools.map((t) => t.name)).toEqual([
      "parspack_search_operations",
      "parspack_describe_operation",
      "parspack_call_operation",
      "parspack_list_products_and_tags",
      "parspack_account_overview",
      "parspack_list_all",
      "parspack_wait_for_action",
      "parspack_find_vm",
      "parspack_find_zone",
      "parspack_upsert_dns_record",
      "parspack_confirm",
      "parspack_cancel",
    ]);
    const off = await allTools(await connect({ PARSPACK_TOOL_MODE: "compact", PARSPACK_CONFIRM_MODE: "off" }));
    expect(off.map((t) => t.name)).not.toContain("parspack_confirm");
  }, 30_000);

  it("auto mode: compact for the whole catalog, full for a small product set", async () => {
    // 4 meta + 6 curated + 2 confirmation tools (the chat-harness shape of DESIGN §4.1.6).
    expect((await allTools(await connect())).length).toBe(12);
    const small = await allTools(await connect({ PARSPACK_PRODUCTS: "ssl", PARSPACK_READ_ONLY: "true" }));
    expect(small.map((t) => t.name)).toContain("ssl_list_all_ssl_orders");
    expect(small.every((t) => t.annotations?.readOnlyHint)).toBe(true);
  }, 30_000);
});

describe("tools/call", () => {
  it("returns the API response on success, sent with the token", async () => {
    const client = await connect({ PARSPACK_TOOL_MODE: "full" });
    const before = seen.length;
    const result = await client.callTool({ name: "server_list_all_vms", arguments: { per_page: 5 } });
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(text(result)).vms[0].name).toBe("web-1");
    const req = seen.slice(before).find((s) => s.path.startsWith("/server/api/public/v1/vms"))!;
    expect(req.path).toContain("per_page=5");
    expect(req.authorization).toBe(`Bearer ${TOKEN}`);
  }, 30_000);

  it("returns tool errors (not protocol errors) for API failures, blocked and unknown tools and bad arguments", async () => {
    const client = await connect({ PARSPACK_TOOL_MODE: "full" });
    const notFound = await client.callTool({ name: "server_retrieve_an_existing_vm", arguments: { id: "missing" } });
    expect(notFound.isError).toBe(true);
    expect(text(notFound)).toContain("HTTP 404");
    expect(text(notFound)).toContain("Hint: Not found");
    expect(text(notFound)).not.toContain(TOKEN);

    const blocked = await client.callTool({ name: "server_destroy_an_existing_vm", arguments: { id: "x" } });
    expect(blocked.isError).toBe(true);
    expect(text(blocked)).toContain("PARSPACK_ALLOW_DESTRUCTIVE");

    const unknown = await client.callTool({ name: "no_such_tool", arguments: {} });
    expect(unknown.isError).toBe(true);
    expect(text(unknown)).toContain("Unknown tool");

    const missing = await client.callTool({ name: "server_retrieve_an_existing_vm", arguments: {} });
    expect(missing.isError).toBe(true);
    expect(text(missing)).toContain("Missing required argument(s): id");

    const badPath = await client.callTool({ name: "server_retrieve_an_existing_vm", arguments: { id: { nested: true } } });
    expect(text(badPath)).toContain('Path parameter "id" must be a string or number');
  }, 30_000);

  it("runs the compact meta tools end to end", async () => {
    const client = await connect({ PARSPACK_TOOL_MODE: "compact" });
    const described = JSON.parse(text(await client.callTool({ name: "parspack_describe_operation", arguments: { operation: "cdn_get_service_list" } })));
    expect(described).toMatchObject({ operation: "cdn_get_service_list", method: "GET", read_only: true });
    const called = await client.callTool({ name: "parspack_call_operation", arguments: { operation: "cdn_get_service_list", arguments: {} } });
    expect(JSON.parse(text(called)).data[0].target_domain).toBe("example.com");
    // Regression: a query word that is an Object.prototype key used to crash the search.
    const search = await client.callTool({ name: "parspack_search_operations", arguments: { query: "constructor" } });
    expect(search.isError).toBeFalsy();
  }, 30_000);
});

describe("resources and prompts", () => {
  it("lists and reads resources, and rejects unknown URIs with a protocol error", async () => {
    const client = await connect();
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toEqual(expect.arrayContaining(["parspack://products", "parspack://operations/server"]));
    const { resourceTemplates } = await client.listResourceTemplates();
    expect(resourceTemplates.map((t) => t.uriTemplate)).toEqual(expect.arrayContaining(["parspack://operation/{id}"]));
    const products = await client.readResource({ uri: "parspack://products" });
    expect(JSON.parse(String((products.contents[0] as { text: string }).text)).products).toHaveLength(6);
    const op = await client.readResource({ uri: "parspack://operation/server_initiate_a_vm_action" });
    expect(JSON.parse(String((op.contents[0] as { text: string }).text)).blocked_values.type.power_off).toBeTruthy();
    await expect(client.readResource({ uri: "parspack://operation/nope" })).rejects.toThrow(/Unknown operation/);
    await expect(client.readResource({ uri: "parspack://operations/vps" })).rejects.toThrow(/Unknown product/);
  }, 30_000);

  it("lists prompts and renders one; missing required arguments are a protocol error", async () => {
    const client = await connect();
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(expect.arrayContaining(["setup_dns_for_domain", "create_vm"]));
    const got = await client.getPrompt({ name: "setup_dns_for_domain", arguments: { domain: "example.com", target: "192.0.2.1" } });
    expect(JSON.stringify(got.messages)).toContain("example.com");
    await expect(client.getPrompt({ name: "setup_dns_for_domain", arguments: {} })).rejects.toThrow(/Missing required prompt argument/);
    await expect(client.getPrompt({ name: "nope", arguments: {} })).rejects.toThrow(/Unknown prompt/);
  }, 30_000);
});

describe("concurrency", () => {
  it("10 parallel tool calls (overview included) all succeed, each request with the right credentials", async () => {
    // PaaS gets its own API key; every other product uses the shared token.
    const client = await connect({ PARSPACK_TOOL_MODE: "full", PARSPACK_PAAS_API_KEY: PAAS_KEY, PARSPACK_PRODUCTS: "server,cdn,ssl,domain,hosting,paas", PARSPACK_DEBUG: "true" });
    const before = seen.length;
    const calls = [
      client.callTool({ name: "parspack_account_overview", arguments: {} }),
      client.callTool({ name: "parspack_account_overview", arguments: { products: ["server", "paas"] } }),
      client.callTool({ name: "server_list_all_vms", arguments: {} }),
      client.callTool({ name: "cdn_get_service_list", arguments: {} }),
      client.callTool({ name: "ssl_list_all_ssl_orders", arguments: {} }),
      client.callTool({ name: "domain_list_domains", arguments: {} }),
      client.callTool({ name: "hosting_retrieve_client_hosts", arguments: {} }),
      client.callTool({ name: "paas_list_applications", arguments: {} }),
      client.callTool({ name: "parspack_find_vm", arguments: { query: "web-1" } }),
      client.callTool({ name: "parspack_find_zone", arguments: { query: "www.example.com" } }),
    ];
    const results = await Promise.all(calls);
    for (const r of results) expect(r.isError, text(r)).toBeFalsy();
    const overview = JSON.parse(text(results[0]));
    expect(overview.errors).toBeUndefined();
    expect(Object.values(overview.products).every((p) => (p as { status: string }).status === "ok")).toBe(true);

    const requests = seen.slice(before);
    expect(requests.length).toBeGreaterThanOrEqual(6 + 2 + 6 + 2);
    for (const r of requests) {
      if (r.path.startsWith("/paas/")) {
        expect(r.apiKey, r.path).toBe(PAAS_KEY);
        expect(r.authorization, r.path).toBeUndefined();
      } else {
        expect(r.authorization, r.path).toBe(`Bearer ${TOKEN}`);
        expect(r.apiKey, r.path).toBeUndefined();
      }
    }
  }, 60_000);
});
