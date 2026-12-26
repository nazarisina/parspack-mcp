import { afterEach, describe, expect, it, vi } from "vitest";
import { backoffDelay, callApi, executeOperation, isRetryable, parseRetryAfter, statusHint } from "@parspack/core";
import { createToolset } from "../src/tools.js";
import { config, mockFetch, op, operations } from "./helpers.js";

const TOKEN = "tok_secret_123456";
const env = (extra: Record<string, string> = {}): Record<string, string> => ({ PARSPACK_API_TOKEN: TOKEN, ...extra });

/** Answers with the given responses in order (the last one repeats). */
function sequence(...responses: (() => Response)[]) {
  let i = 0;
  return mockFetch(() => responses[Math.min(i++, responses.length - 1)]!());
}

describe("retries", () => {
  const sleeps: number[] = [];
  const sleep = async (ms: number) => {
    sleeps.push(ms);
  };
  afterEach(() => {
    sleeps.length = 0;
  });

  it("retries a read-only GET on 502/503/504 with exponential backoff, then succeeds", async () => {
    const mock = sequence(
      () => new Response("bad gateway", { status: 502 }),
      () => new Response("unavailable", { status: 503 }),
      () => Response.json({ vms: [] }),
    );
    const result = await callApi(op("server_list_all_vms"), {}, config(env({ PARSPACK_RETRY_BASE_MS: "100" })), { fetch: mock.fetch, sleep });
    expect(result).toMatchObject({ ok: true, status: 200, attempts: 3, data: { vms: [] } });
    expect(mock.calls).toHaveLength(3);
    expect(sleeps).toHaveLength(2);
    expect(sleeps[0]).toBeGreaterThanOrEqual(50);
    expect(sleeps[0]).toBeLessThanOrEqual(100);
    expect(sleeps[1]).toBeGreaterThanOrEqual(100);
    expect(sleeps[1]).toBeLessThanOrEqual(200);
  });

  it("honours Retry-After on 429", async () => {
    const mock = sequence(
      () => new Response("slow down", { status: 429, headers: { "Retry-After": "2" } }),
      () => Response.json({ ok: 1 }),
    );
    const result = await callApi(op("cdn_get_service_list"), {}, config(env()), { fetch: mock.fetch, sleep });
    expect(result.ok).toBe(true);
    expect(sleeps).toEqual([2000]);
  });

  it("gives up after PARSPACK_MAX_RETRIES and says how many attempts were made", async () => {
    const mock = sequence(() => new Response("unavailable", { status: 503 }));
    const result = await callApi(op("server_list_all_vms"), {}, config(env({ PARSPACK_MAX_RETRIES: "2" })), { fetch: mock.fetch, sleep });
    expect(result.ok).toBe(false);
    expect(mock.calls).toHaveLength(3);
    expect(result.error).toContain("HTTP 503");
    expect(result.error).toContain("after 3 attempts");
    expect(result.error).toContain("temporarily unavailable");
  });

  it("does not wait longer than PARSPACK_RETRY_MAX_DELAY_MS for Retry-After", async () => {
    const mock = sequence(() => new Response("later", { status: 429, headers: { "Retry-After": "120" } }), () => Response.json({}));
    const result = await callApi(op("server_list_all_vms"), {}, config(env()), { fetch: mock.fetch, sleep });
    expect(result.ok).toBe(false);
    expect(mock.calls).toHaveLength(1);
    expect(result.error).toContain("Retry-After: 120 s");
  });

  it("never retries POST, mutating GETs or billable calls; PUT/DELETE only on 429/503", async () => {
    const unavailable = () => new Response("unavailable", { status: 503 });
    const post = sequence(unavailable, () => Response.json({}));
    await callApi(op("server_create_a_new_firewall"), { name: "fw" }, config(env()), { fetch: post.fetch, sleep });
    expect(post.calls).toHaveLength(1);

    const restore = sequence(unavailable, () => Response.json({}));
    await callApi(op("hosting_restore_backup"), { host_id: "h", backup_id: "b" }, config(env({ PARSPACK_ALLOW_DESTRUCTIVE: "true" })), { fetch: restore.fetch, sleep });
    expect(restore.calls).toHaveLength(1);

    const put502 = sequence(() => new Response("bad gateway", { status: 502 }), () => Response.json({}));
    await callApi(op("server_update_a_firewall"), { firewall_id: "f", name: "fw" }, config(env()), { fetch: put502.fetch, sleep });
    expect(put502.calls).toHaveLength(1);

    const put503 = sequence(unavailable, () => Response.json({}));
    expect((await callApi(op("server_update_a_firewall"), { firewall_id: "f", name: "fw" }, config(env()), { fetch: put503.fetch, sleep })).ok).toBe(true);
    expect(put503.calls).toHaveLength(2);

    expect(isRetryable(op("cdn_delete_dns_record"), 429)).toBe(true);
    expect(isRetryable(op("cdn_delete_dns_record"), 504)).toBe(false);
    expect(isRetryable(op("hosting_modify_host"), 429)).toBe(false); // billable PUT
    expect(isRetryable(op("server_list_all_vms"), 500)).toBe(false);
    expect(isRetryable(op("server_list_all_vms"), 404)).toBe(false);
  });

  it("computes backoff and Retry-After values", () => {
    const cfg = { retryBaseMs: 500, retryMaxDelayMs: 3000 };
    expect(backoffDelay(0, cfg, () => 0)).toBe(250);
    expect(backoffDelay(0, cfg, () => 1)).toBe(500);
    expect(backoffDelay(2, cfg, () => 1)).toBe(2000);
    expect(backoffDelay(10, cfg, () => 1)).toBe(3000); // capped
    expect(parseRetryAfter("3")).toBe(3000);
    expect(parseRetryAfter("0.5")).toBe(500);
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 4_000)).toBe(6000);
    expect(parseRetryAfter("soon")).toBeUndefined();
    expect(parseRetryAfter(null)).toBeUndefined();
  });
});

describe("error messages", () => {
  const fail = async (name: string, args: Record<string, unknown>, response: () => Response) =>
    (await executeOperation(op(name), args, config(env({ PARSPACK_MAX_RETRIES: "0" })), sequence(response).fetch)).content[0]!.text;

  it("maps common statuses to actionable hints", async () => {
    expect(await fail("server_list_all_vms", {}, () => Response.json({ message: "Unauthenticated." }, { status: 401 }))).toMatch(/Hint: Authentication failed.*PARSPACK_SERVER_TOKEN/);
    expect(await fail("hosting_retrieve_client_hosts", {}, () => Response.json({}, { status: 403 }))).toContain("Hint: Permission denied");
    expect(await fail("server_retrieve_an_existing_vm", { id: "x" }, () => Response.json({}, { status: 404 }))).toContain("Hint: Not found");
    expect(await fail("server_list_all_vms", {}, () => Response.json({}, { status: 429 }))).toContain("Hint: Rate limited");
  });

  it("lists validation errors from a 422 body", async () => {
    const text = await fail("cdn_store_dns_record", { zone_uuid: "z", host: "@", type: "A", ttl: 60, proxy: "direct", record: { content: "x" } }, () =>
      Response.json({ message: "The given data was invalid.", errors: { "record.content": ["The record.content must be a valid IPv4 address."], ttl: ["Invalid TTL."] } }, { status: 422 }),
    );
    expect(text).toContain("HTTP 422");
    expect(text).toContain("Validation failed. Fix these fields and retry:");
    expect(text).toContain("- record.content: The record.content must be a valid IPv4 address.");
    expect(text).toContain("- ttl: Invalid TTL.");
    expect(statusHint(op("cdn_store_dns_record"), 422, { message: "x" })).toContain("Validation failed");
  });

  it("scrubs the token even when the API echoes it JSON-escaped", async () => {
    const slashToken = "abc/def_secret_99";
    const mock = sequence(() => new Response(`{"message":"bad token abc\\/def_secret_99"}`, { status: 401 }));
    const cfg = config({ PARSPACK_API_TOKEN: slashToken, PARSPACK_MAX_RETRIES: "0" });
    const text = (await executeOperation(op("server_list_all_vms"), {}, cfg, mock.fetch)).content[0]!.text;
    expect(text).not.toContain("def_secret_99");
    expect(text).toContain("[REDACTED]");
  });
});

describe("dry run", () => {
  it("PARSPACK_DRY_RUN=true returns the request with credentials redacted and sends nothing", async () => {
    const mock = mockFetch();
    const tools = createToolset(operations, config(env({ PARSPACK_DRY_RUN: "true" })), mock.fetch);
    const result = await tools.call("server_create_a_new_firewall", { name: "web", inbound_rules: [{ protocol: "tcp", ports: "22" }] });
    expect(mock.calls).toHaveLength(0);
    expect(result.isError).toBeUndefined();
    const out = JSON.parse(result.content[0]!.text);
    expect(out).toMatchObject({
      dry_run: true,
      operation: "server_create_a_new_firewall",
      request: {
        method: "POST",
        url: "https://my.parspack.com/cserver/api/public/v1/firewalls",
        headers: { Authorization: "Bearer [REDACTED]", "Content-Type": "application/json" },
        body: { name: "web", inbound_rules: [{ protocol: "tcp", ports: "22" }] },
      },
    });
    expect(result.content[0]!.text).not.toContain(TOKEN);

    // GETs are simulated too, and the API-key header is redacted.
    const paas = createToolset(operations, config({ PARSPACK_PAAS_API_KEY: "key_abcdef123", PARSPACK_DRY_RUN: "1" }), mock.fetch);
    const pods = JSON.parse((await paas.call("paas_list_pods", { applicationServiceKind: "deployment", deploymentConfig: "app", namespace: "ns" })).content[0]!.text);
    expect(pods.request.headers["x-api-key"]).toBe("[REDACTED]");
    expect(pods.request.headers.namespace).toBe("ns");
    expect(mock.calls).toHaveLength(0);
  });

  it("works without a token, with a warning header", async () => {
    const result = await createToolset(operations, config({ PARSPACK_DRY_RUN: "true" })).call("server_list_all_vms", { per_page: 5 });
    const out = JSON.parse(result.content[0]!.text);
    expect(out.request.url).toBe("https://my.parspack.com/cserver/api/public/v1/vms?per_page=5");
    expect(out.request.headers["X-Dry-Run-Warning"]).toContain("PARSPACK_API_TOKEN");
  });

  it("keeps the safety gates: a blocked operation is still blocked", async () => {
    const tools = createToolset(operations, config(env({ PARSPACK_DRY_RUN: "true", PARSPACK_TOOL_MODE: "compact" })));
    const blocked = await tools.call("parspack_call_operation", { operation: "server_destroy_an_existing_vm", arguments: { id: "1" } });
    expect(blocked.isError).toBe(true);
    expect(blocked.content[0]!.text).toContain("PARSPACK_ALLOW_DESTRUCTIVE");
  });

  it("PARSPACK_DRY_RUN=writes sends side-effect-free GETs and simulates the rest", async () => {
    const mock = mockFetch(() => Response.json({ vms: [] }));
    const tools = createToolset(operations, config(env({ PARSPACK_DRY_RUN: "writes" })), mock.fetch);
    expect(JSON.parse((await tools.call("server_list_all_vms", {})).content[0]!.text)).toEqual({ vms: [] });
    expect(mock.calls).toHaveLength(1);
    const write = JSON.parse((await tools.call("server_create_ssh_key", { name: "k", public_key: "ssh-ed25519 AAAA" })).content[0]!.text);
    expect(write.dry_run).toBe(true);
    expect(mock.calls).toHaveLength(1);
  });
});

describe("debug logging", () => {
  it("writes to stderr only, with the token redacted", async () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const stdout = vi.spyOn(process.stdout, "write");
    try {
      const mock = mockFetch(() => Response.json({ echoed: TOKEN }));
      const cfg = config(env({ PARSPACK_DEBUG: "true", PARSPACK_CDN_TOKEN: "cdn_token_abcdef" }));
      await executeOperation(op("server_create_a_new_firewall"), { name: `fw-${TOKEN}` }, cfg, mock.fetch);
      const logged = stderr.mock.calls.map((c) => String(c[0])).join("");
      expect(logged).toContain("server_create_a_new_firewall POST https://my.parspack.com/cserver/api/public/v1/firewalls");
      expect(logged).toContain("HTTP 200");
      expect(logged).not.toContain(TOKEN);
      expect(logged).toContain("[REDACTED]");
      expect(stdout).not.toHaveBeenCalled();
    } finally {
      stderr.mockRestore();
      stdout.mockRestore();
    }
  });

  it("is silent when PARSPACK_DEBUG is off", async () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      await executeOperation(op("server_list_all_vms"), {}, config(env()), mockFetch().fetch);
      expect(stderr).not.toHaveBeenCalled();
    } finally {
      stderr.mockRestore();
    }
  });
});

describe("configuration", () => {
  it("parses the new settings and rejects bad values", () => {
    const c = config({
      PARSPACK_DRY_RUN: "writes",
      PARSPACK_DEBUG: "yes",
      PARSPACK_MAX_RETRIES: "0",
      PARSPACK_TOOL_MODE: "auto",
      PARSPACK_AUTO_MAX_TOOLS: "50",
      PARSPACK_TRANSPORT: "http",
      PARSPACK_HTTP_PORT: "8080",
      PARSPACK_HTTP_HOST: "0.0.0.0",
      PARSPACK_HTTP_AUTH_TOKEN: "a-long-enough-secret",
    });
    expect(c).toMatchObject({ dryRun: "writes", debug: true, maxRetries: 0, toolMode: "auto", autoMaxTools: 50, transport: "http", httpPort: 8080, httpHost: "0.0.0.0" });
    expect(config({ PARSPACK_DRY_RUN: "on" }).dryRun).toBe("all");
    expect(config({ PARSPACK_DRY_RUN: "false" }).dryRun).toBe("off");
    for (const bad of [
      { PARSPACK_DRY_RUN: "maybe" },
      { PARSPACK_MAX_RETRIES: "11" },
      { PARSPACK_TRANSPORT: "sse" },
      { PARSPACK_HTTP_PORT: "70000" },
      { PARSPACK_HTTP_AUTH_TOKEN: "short" },
      { PARSPACK_AUTO_MAX_TOOLS: "-1" },
    ]) {
      expect(() => config(bad), JSON.stringify(bad)).toThrow();
    }
  });

  it("auto mode picks full mode for small selections and compact mode otherwise", () => {
    const mode = (env: Record<string, string>) => createToolset(operations, config({ PARSPACK_TOOL_MODE: "auto", ...env })).mode;
    expect(mode({})).toBe("compact"); // 388 tools
    expect(mode({ PARSPACK_PRODUCTS: "server" })).toBe("full");
    expect(mode({ PARSPACK_PRODUCTS: "cdn" })).toBe("full"); // 94
    expect(mode({ PARSPACK_PRODUCTS: "hosting" })).toBe("compact"); // 122
    expect(mode({ PARSPACK_PRODUCTS: "hosting", PARSPACK_READ_ONLY: "true" })).toBe("full"); // 73
    expect(mode({ PARSPACK_AUTO_MAX_TOOLS: "1000" })).toBe("full");
    expect(mode({ PARSPACK_AUTO_MAX_TOOLS: "0", PARSPACK_PRODUCTS: "ssl" })).toBe("compact");
  });
});
