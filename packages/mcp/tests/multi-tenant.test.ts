/**
 * Multi-tenant HTTP mode (DESIGN §4.1): tokens arrive per request in headers,
 * every request gets its own config and server, and nothing of one tenant can
 * reach another. Canary tokens and canary data prove the isolation under
 * interleaved, concurrent requests. The API is a mocked fetch; no live token.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertMultiTenantConfig, ConfigError, type Env } from "@parspack/core";
import { CONFIRM_TOOL } from "../src/confirmation.js";
import { clientIp, startHttpServer, type HttpServerHandle } from "../src/http-server.js";
import { createServer } from "../src/server.js";
import { createSharedDeps } from "../src/tools.js";
import { config, mockFetch, operations, type RecordedCall } from "./helpers.js";

const CANARY = Array.from({ length: 5 }, (_, i) => `canary_tenant_${i}_${(0x5f3a91c7 * (i + 3)).toString(36)}`);
const [A, B] = CANARY as [string, string];
const GATEWAY = "gateway-secret-0123456789abcdef";

const handles: HttpServerHandle[] = [];
let stderr = "";
beforeEach(() => {
  stderr = "";
  vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => {
    stderr += String(chunk);
    return true;
  });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(handles.splice(0).map((h) => h.close()));
});

/** The data a canary token "owns" in the fake API (so cross-tenant data would be visible). */
const dataOf = (authorization: string | undefined) => `vm-of-${(authorization ?? "none").replace(/^Bearer /, "").slice(-6)}`;

/** A fake API that answers after a random delay with the caller's own data and echoes its Authorization header. */
function api(delay = true) {
  return mockFetch(async (call: RecordedCall) => {
    if (delay) await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 15)));
    const auth = call.headers.Authorization;
    if (call.method === "GET" && call.url.pathname.endsWith("/sizes")) return Response.json({ sizes: [{ slug: "S1", price_monthly: 1000 }], meta: { total: 1 } });
    if (call.method === "POST") return Response.json({ vm: { id: dataOf(auth) } }, { status: 202 });
    return Response.json({ vms: [{ id: dataOf(auth), name: dataOf(auth) }], echo: auth, meta: { total: 1 } });
  });
}

async function start(env: Env = {}, mock = api()) {
  const cfg = config({
    PARSPACK_MULTI_TENANT: "true",
    PARSPACK_CONFIRM_MODE: "risky",
    PARSPACK_TRANSPORT: "http",
    PARSPACK_HTTP_PORT: "0",
    PARSPACK_PRODUCTS: "server",
    PARSPACK_MAX_RETRIES: "0",
    ...env,
  });
  assertMultiTenantConfig(cfg, cfg.env);
  const shared = createSharedDeps(cfg);
  const handle = await startHttpServer(
    cfg,
    (ctx) => createServer(ctx.config, { operations, fetch: mock.fetch, sleep: async () => {}, shared, tenantKey: ctx.tenantKey, bucket: ctx.bucket }).server,
    { limiter: shared.limiter, secret: shared.confirmStore.secret },
  );
  handles.push(handle);
  return { handle, mock, shared };
}

let id = 1;
async function rpc(url: string, method: string, params: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: id++, method, params }),
  });
  const raw = await res.text();
  return { status: res.status, headers: res.headers, raw, json: raw ? JSON.parse(raw) : undefined };
}
const call = (url: string, name: string, args: Record<string, unknown>, headers: Record<string, string> = {}) =>
  rpc(url, "tools/call", { name, arguments: args }, headers);
const textOf = (r: Awaited<ReturnType<typeof rpc>>): string => r.json.result.content.map((c: { text: string }) => c.text).join("\n");
const asTenant = (token: string) => ({ "X-Parspack-Token": token });

describe("multi-tenant isolation", () => {
  it("tools/list needs no token, sends nothing, and lists the confirm tool", async () => {
    const { handle, mock } = await start();
    const list = await rpc(handle.url, "tools/list", {});
    expect(list.status).toBe(200);
    expect(list.json.result.tools.map((t: { name: string }) => t.name)).toContain(CONFIRM_TOOL);
    expect(list.headers.get("cache-control")).toBe("no-store");
    const noToken = await call(handle.url, "server_list_all_vms", {});
    expect(noToken.json.result.isError).toBe(true);
    expect(textOf(noToken)).toMatch(/No Parspack token for the server API/);
    expect(mock.calls).toEqual([]);
  });

  it("each tenant's request carries its own token and gets its own data; echoed tokens are redacted", async () => {
    const { handle, mock } = await start();
    const a = await call(handle.url, "server_list_all_vms", {}, asTenant(A));
    const b = await call(handle.url, "server_list_all_vms", {}, asTenant(B));
    expect(mock.calls.map((c) => c.headers.Authorization)).toEqual([`Bearer ${A}`, `Bearer ${B}`]);
    expect(a.raw).toContain(dataOf(A));
    expect(a.raw).not.toContain(dataOf(B));
    expect(b.raw).toContain(dataOf(B));
    for (const raw of [a.raw, b.raw]) for (const token of [A, B]) expect(raw).not.toContain(token);
    expect(a.raw).toContain("[REDACTED]");
  });

  it("interleaved concurrent calls of 2 to 5 tenants never cross (property)", async () => {
    const { handle, mock } = await start({ PARSPACK_DEBUG: "true", PARSPACK_RATE_CALLS_PER_MIN: "0", PARSPACK_MAX_CONCURRENT_PER_TENANT: "0", PARSPACK_MAX_CONCURRENT: "0" });
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 2, max: 5 }), fc.array(fc.nat({ max: 4 }), { minLength: 4, maxLength: 16 }), async (n, picks) => {
        const tenants = CANARY.slice(0, n);
        const order = picks.map((p) => tenants[p % n]!);
        const before = mock.calls.length;
        const results = await Promise.all(order.map((token) => call(handle.url, "server_list_all_vms", {}, asTenant(token)).then((r) => ({ token, r }))));
        for (const { token, r } of results) {
          expect(r.raw).toContain(dataOf(token));
          for (const other of CANARY) {
            expect(r.raw).not.toContain(other);
            if (other !== token) expect(r.raw).not.toContain(dataOf(other));
          }
        }
        const sent = mock.calls.slice(before).map((c) => c.headers.Authorization);
        for (const token of tenants) expect(sent.filter((h) => h === `Bearer ${token}`).length).toBe(order.filter((t) => t === token).length);
      }),
      { numRuns: 15 },
    );
    expect(stderr).toContain("[tenant ");
    for (const token of CANARY) expect(stderr).not.toContain(token);
  }, 60_000);

  it("errors of one tenant do not leak its token (API error echoing the token, DEBUG on)", async () => {
    const mock = mockFetch((c) => Response.json({ message: `invalid token ${c.headers.Authorization}` }, { status: 401 }));
    const { handle } = await start({ PARSPACK_DEBUG: "true" }, mock);
    const a = await call(handle.url, "server_list_all_vms", {}, asTenant(A));
    expect(a.json.result.isError).toBe(true);
    expect(a.raw).not.toContain(A);
    expect(stderr).not.toContain(A);
  });

  it("a token prepared by A cannot be confirmed by B over HTTP; A can", async () => {
    const { handle, mock, shared } = await start({ PARSPACK_ALLOW_BILLING: "true", PARSPACK_CONFIRM_MIN_AGE_MS: "0" });
    const args = { name: "web-1", region: "r", size: "S1", image: "ubuntu" };
    const preview = JSON.parse(textOf(await call(handle.url, "server_create_a_new_vm", args, asTenant(A))));
    expect(preview.confirmation_required).toBe(true);
    const confirmArgs = { confirmation_token: preview.confirmation_token, user_approval_quote: "yes" };
    const b = await call(handle.url, CONFIRM_TOOL, confirmArgs, asTenant(B));
    expect(textOf(b)).toMatch(/Unknown or expired/);
    expect(mock.calls.filter((c) => c.method === "POST")).toEqual([]);
    const a = await call(handle.url, CONFIRM_TOOL, confirmArgs, asTenant(A));
    expect(JSON.parse(textOf(a)).result.vm.id).toBe(dataOf(A));
    expect(mock.calls.filter((c) => c.method === "POST").map((c) => c.headers.Authorization)).toEqual([`Bearer ${A}`]);
    expect(shared.confirmStore.size()).toBe(0);
  });

  it("X-Parspack-Read-Only: true narrows; any other value does not", async () => {
    const { handle } = await start();
    const names = async (value: string) =>
      (await rpc(handle.url, "tools/list", {}, { ...asTenant(A), "X-Parspack-Read-Only": value })).json.result.tools.map((t: { name: string }) => t.name);
    expect(await names("true")).not.toContain("server_create_a_new_firewall");
    expect(await names("true")).not.toContain(CONFIRM_TOOL);
    for (const v of ["false", "1", "garbage"]) expect(await names(v)).toContain("server_create_a_new_firewall");
  });

  it("per-product headers fill their own slot", async () => {
    const { handle, mock } = await start();
    await call(handle.url, "server_list_all_vms", {}, { "X-Parspack-Token-Server": A, "X-Parspack-Token-Cdn": B });
    expect(mock.calls[0]!.headers.Authorization).toBe(`Bearer ${A}`);
  });

  it("bad token headers are a 400 that names the header, not the value", async () => {
    const { handle, mock } = await start();
    const long = await call(handle.url, "server_list_all_vms", {}, { "X-Parspack-Token": "x".repeat(5000) });
    expect(long.status).toBe(400);
    expect(long.raw).toMatch(/x-parspack-token is longer than 4096/);
    expect(long.raw).not.toContain("xxxxxxxxxx");
    const placeholder = await call(handle.url, "server_list_all_vms", {}, { "X-Parspack-Token": "{{PARSPACK_TOKEN}}" });
    expect(textOf(placeholder)).toMatch(/No Parspack token/);
    expect(mock.calls).toEqual([]);
  });

  it("open deployment: Authorization: Bearer is a token alias; gateway deployment: it is the gateway secret only", async () => {
    const open = await start();
    await call(open.handle.url, "server_list_all_vms", {}, { Authorization: `Bearer ${A}` });
    expect(open.mock.calls[0]!.headers.Authorization).toBe(`Bearer ${A}`);

    const gw = await start({ PARSPACK_HTTP_AUTH_TOKEN: GATEWAY });
    expect((await call(gw.handle.url, "server_list_all_vms", {}, asTenant(A))).status).toBe(401);
    const noTenant = await call(gw.handle.url, "server_list_all_vms", {}, { Authorization: `Bearer ${GATEWAY}` });
    expect(textOf(noTenant)).toMatch(/No Parspack token/);
    expect(gw.mock.calls).toEqual([]);
    await call(gw.handle.url, "server_list_all_vms", {}, { Authorization: `Bearer ${GATEWAY}`, ...asTenant(B) });
    expect(gw.mock.calls.map((c) => c.headers.Authorization)).toEqual([`Bearer ${B}`]);
  });
});

describe("multi-tenant limits", () => {
  it("anonymous requests are limited per address with 429 and Retry-After", async () => {
    const { handle } = await start({ PARSPACK_RATE_ANON_PER_MIN: "2" });
    expect((await rpc(handle.url, "tools/list", {})).status).toBe(200);
    expect((await rpc(handle.url, "tools/list", {})).status).toBe(200);
    const third = await rpc(handle.url, "tools/list", {});
    expect(third.status).toBe(429);
    expect(Number(third.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await rpc(handle.url, "tools/list", {}, asTenant(A))).status).toBe(200);
  });

  it("tool calls are limited per tenant; another tenant is unaffected", async () => {
    const { handle } = await start({ PARSPACK_RATE_CALLS_PER_MIN: "2" });
    for (let i = 0; i < 2; i++) expect(textOf(await call(handle.url, "server_list_all_vms", {}, asTenant(A)))).not.toMatch(/Rate limit/);
    expect(textOf(await call(handle.url, "server_list_all_vms", {}, asTenant(A)))).toMatch(/^Rate limit: too many calls from this session; wait \d+ s\.$/);
    expect(textOf(await call(handle.url, "server_list_all_vms", {}, asTenant(B)))).not.toMatch(/Rate limit/);
    // X-Parspack-User splits one token into separate buckets.
    expect(textOf(await call(handle.url, "server_list_all_vms", {}, { ...asTenant(A), "X-Parspack-User": "u2" }))).not.toMatch(/Rate limit/);
  });

  it("per-tenant and process concurrency caps", async () => {
    let releaseAll!: () => void;
    const gate = new Promise<void>((r) => (releaseAll = r));
    const slow = mockFetch(async () => {
      await gate;
      return Response.json({ vms: [] });
    });
    const { handle } = await start({ PARSPACK_MAX_CONCURRENT_PER_TENANT: "1", PARSPACK_MAX_CONCURRENT: "2" }, slow);
    const first = call(handle.url, "server_list_all_vms", {}, asTenant(A));
    await vi.waitFor(() => expect(slow.calls).toHaveLength(1));
    expect(textOf(await call(handle.url, "server_list_all_vms", {}, asTenant(A)))).toMatch(/still running/);
    const second = call(handle.url, "server_list_all_vms", {}, asTenant(B));
    await vi.waitFor(() => expect(slow.calls).toHaveLength(2));
    const busy = await rpc(handle.url, "tools/list", {}, asTenant(CANARY[2]!));
    expect(busy.status).toBe(503);
    expect(busy.headers.get("retry-after")).toBe("1");
    releaseAll();
    await Promise.all([first, second]);
  });

  it("client IP: socket address, or the proxy headers only when trusted", () => {
    const req = (headers: Record<string, string>) => ({ headers, socket: { remoteAddress: "10.0.0.1" } }) as never;
    expect(clientIp(req({ "x-real-ip": "1.1.1.1" }), false)).toBe("10.0.0.1");
    expect(clientIp(req({ "x-real-ip": "1.1.1.1" }), true)).toBe("1.1.1.1");
    expect(clientIp(req({ "x-forwarded-for": "9.9.9.9, 2.2.2.2" }), true)).toBe("2.2.2.2");
    expect(clientIp(req({}), true)).toBe("10.0.0.1");
    expect(clientIp({ headers: {}, socket: {} } as never, false)).toBe("unknown");
  });
});

const ENTRY = fileURLToPath(new URL("../dist/index.js", import.meta.url));

/** Run the built CLI to completion; returns its exit code and output. */
function runCli(args: string[], env: Env): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [ENTRY, ...args], { env: { PATH: process.env.PATH ?? "", ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let err = "";
    child.stdout.on("data", (c) => (stdout += c));
    child.stderr.on("data", (c) => (err += c));
    child.on("exit", (code) => resolve({ code, stdout, stderr: err }));
  });
}

describe("multi-tenant startup", () => {
  it("the CLI refuses a server-side token, stdio, CONFIRM_MODE=off and SHOW_SECRETS (built binary)", async () => {
    const cases: [string[], Env, RegExp][] = [
      [["--http", "--multi-tenant", "--port", "0"], { PARSPACK_API_TOKEN: "x" }, /remove PARSPACK_API_TOKEN/],
      [["--multi-tenant"], {}, /needs the HTTP transport/],
      [["--http", "--multi-tenant", "--port", "0"], { PARSPACK_CONFIRM_MODE: "off" }, /CONFIRM_MODE=off/],
      [["--http", "--multi-tenant", "--port", "0"], { PARSPACK_SHOW_SECRETS: "true" }, /SHOW_SECRETS/],
      [["--http", "--multi-tenant", "--host", "0.0.0.0", "--port", "0"], {}, /refuses to listen on 0\.0\.0\.0/],
    ];
    for (const [args, env, pattern] of cases) {
      const out = await runCli(args, env);
      expect(out.code, out.stderr).toBe(1);
      expect(out.stderr).toMatch(pattern);
      expect(out.stdout).toBe("");
    }
  }, 30_000);

  it("--catalog prints every operation with its classification and needs no token", async () => {
    const out = await runCli(["--catalog"], {});
    expect(out.code).toBe(0);
    const catalog = JSON.parse(out.stdout) as { name: string; billable: boolean; destructive: boolean; readOnly: boolean }[];
    expect(catalog).toHaveLength(operations.length);
    expect(catalog.find((o) => o.name === "server_create_a_new_vm")).toMatchObject({ billable: true, readOnly: false });
  }, 15_000);

  it("refuses a non-loopback address without a gateway secret or explicit open mode", async () => {
    await expect(start({ PARSPACK_HTTP_HOST: "0.0.0.0" })).rejects.toThrow(ConfigError);
    const cfg = config({ PARSPACK_MULTI_TENANT: "true", PARSPACK_HTTP_HOST: "0.0.0.0", PARSPACK_HTTP_PORT: "0" });
    await expect(startHttpServer(cfg, () => createServer(cfg).server)).rejects.toThrow(/multi-tenant mode without PARSPACK_HTTP_AUTH_TOKEN/);
    const open = config({ PARSPACK_MULTI_TENANT: "true", PARSPACK_HTTP_ALLOW_OPEN: "true", PARSPACK_HTTP_HOST: "127.0.0.1", PARSPACK_HTTP_PORT: "0" });
    handles.push(await startHttpServer(open, () => createServer(open).server));
  });
});
