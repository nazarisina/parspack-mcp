import { spawn, type ChildProcess } from "node:child_process";
import { request as httpRequest } from "node:http";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";
import { ConfigError } from "../src/config.js";
import { isLoopbackHost, startHttpServer, type HttpServerHandle } from "../src/http-server.js";
import { createServer } from "../src/server.js";
import { config, operations } from "./helpers.js";

const ENTRY = fileURLToPath(new URL("../dist/index.js", import.meta.url));
const AUTH = "test-http-auth-token-0123456789";

const handles: HttpServerHandle[] = [];
const clients: Client[] = [];
const children: ChildProcess[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
  await Promise.all(handles.splice(0).map((h) => h.close()));
  for (const child of children.splice(0)) child.kill();
});

async function start(env: Record<string, string> = {}): Promise<HttpServerHandle> {
  const cfg = config({ PARSPACK_HTTP_PORT: "0", ...env });
  const handle = await startHttpServer(cfg, () => createServer(cfg, { operations }).server);
  handles.push(handle);
  return handle;
}

async function connect(url: string, token?: string): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(url), token ? { requestInit: { headers: { Authorization: `Bearer ${token}` } } } : {});
  const client = new Client({ name: "http-test", version: "0.0.0" });
  await client.connect(transport);
  clients.push(client);
  return client;
}

/** Raw HTTP request with full control over headers (fetch does not allow overriding Host). */
function raw(url: string, options: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(url, { method: options.method ?? "POST", headers: options.headers ?? {} }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end(options.body);
  });
}

const INIT = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "raw", version: "0" } },
});
const JSON_HEADERS = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };

describe("Streamable HTTP transport", () => {
  it("serves MCP on 127.0.0.1 by default", async () => {
    const handle = await start({ PARSPACK_PRODUCTS: "ssl" });
    expect(handle.host).toBe("127.0.0.1");
    expect(handle.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
    const client = await connect(handle.url);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain("ssl_list_all_ssl_orders");
    const result = await client.callTool({ name: "ssl_list_all_ssl_orders", arguments: {} });
    expect(result.isError).toBe(true); // no token configured: a tool error, not a transport failure
    expect((await client.listResources()).resources[0]!.uri).toBe("parspack://products");
  });

  it("requires the bearer token when PARSPACK_HTTP_AUTH_TOKEN is set", async () => {
    const handle = await start({ PARSPACK_HTTP_AUTH_TOKEN: AUTH });
    expect((await raw(handle.url, { headers: JSON_HEADERS, body: INIT })).status).toBe(401);
    expect((await raw(handle.url, { headers: { ...JSON_HEADERS, Authorization: "Bearer wrong-token-xxxxxxxx" }, body: INIT })).status).toBe(401);
    const ok = await raw(handle.url, { headers: { ...JSON_HEADERS, Authorization: `Bearer ${AUTH}` }, body: INIT });
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body).result.serverInfo.name).toBe("parspack-mcp");
    await expect(connect(handle.url)).rejects.toThrow();
    const client = await connect(handle.url, AUTH);
    expect((await client.listTools()).tools.length).toBeGreaterThan(0);
  });

  it("rejects DNS-rebinding attempts, wrong methods, paths and bodies", async () => {
    const handle = await start();
    expect((await raw(handle.url, { headers: { ...JSON_HEADERS, Host: "evil.example:80" }, body: INIT })).status).toBe(403);
    expect((await raw(handle.url, { headers: { ...JSON_HEADERS, Origin: "https://evil.example" }, body: INIT })).status).toBe(403);
    expect((await raw(handle.url, { headers: { ...JSON_HEADERS, Origin: "http://localhost:5173" }, body: INIT })).status).toBe(200);
    expect((await raw(handle.url, { method: "GET" })).status).toBe(405);
    expect((await raw(handle.url, { method: "DELETE" })).status).toBe(405);
    expect((await raw(handle.url.replace("/mcp", "/other"), { method: "GET" })).status).toBe(404);
    expect((await raw(handle.url.replace("/mcp", "/healthz"), { method: "GET" })).body).toBe('{"status":"ok"}');
    expect((await raw(handle.url, { headers: JSON_HEADERS, body: "{not json" })).status).toBe(400);
  });

  it("refuses to listen on a non-loopback address without an auth token", async () => {
    await expect(startHttpServer(config({ PARSPACK_HTTP_HOST: "0.0.0.0", PARSPACK_HTTP_PORT: "0" }), () => createServer(config()).server)).rejects.toThrow(ConfigError);
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isLoopbackHost("[::1]")).toBe(true);
    expect(isLoopbackHost("localhost")).toBe(true);
    expect(isLoopbackHost("0.0.0.0")).toBe(false);
    expect(isLoopbackHost("192.168.1.5")).toBe(false);
  });

  it("starts from the CLI with --http --port 0 and logs only to stderr", async () => {
    const child = spawn(process.execPath, [ENTRY, "--http", "--port", "0"], {
      env: { PATH: process.env.PATH ?? "", PARSPACK_PRODUCTS: "server" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.push(child);
    let stdout = "";
    child.stdout!.on("data", (c) => (stdout += c));
    const url = await new Promise<string>((resolve, reject) => {
      let stderr = "";
      const timer = setTimeout(() => reject(new Error(`no listening line: ${stderr}`)), 15_000);
      child.stderr!.on("data", (c) => {
        stderr += c;
        const match = /listening on (http:\/\/\S+)/.exec(stderr);
        if (match) {
          clearTimeout(timer);
          resolve(match[1]!);
        }
      });
      child.on("exit", (code) => reject(new Error(`exited with ${code}: ${stderr}`)));
    });
    const client = await connect(url);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toContain("server_list_all_vms");
    expect(names).toContain("parspack_find_vm");
    expect(stdout).toBe("");
  }, 30_000);

  it("rejects unknown CLI arguments", async () => {
    const child = spawn(process.execPath, [ENTRY, "--bogus"], { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr!.on("data", (c) => (stderr += c));
    const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
    expect(code).toBe(1);
    expect(stderr).toContain('Unknown argument "--bogus"');
  }, 15_000);
});
