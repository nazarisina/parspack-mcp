/** Configuration parsing, gating details, catalog summaries, classification and debug logging. */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  argGateReason,
  blockedArgValues,
  buildRequest,
  callRisk,
  ConfigError,
  debug,
  DEFAULT_MAX_RESPONSE_BYTES,
  effectiveDestructive,
  effectiveInputSchema,
  errorResult,
  executeOperation,
  isBillable,
  isDestructive,
  isMutatingGet,
  isReadOnly,
  isSimulated,
  jsonResult,
  loadCatalog,
  loadConfig,
  loadOperations,
  operationBrief,
  operationDetails,
  operationsByName,
  productSummaries,
  redact,
  redactSecretFields,
  RequestError,
  secretsFromEnv,
  SECRET_FIELD,
  stem,
  tokenize,
  type FetchLike,
} from "../src/index.js";

const op = (name: string) => operationsByName().get(name)!;

describe("loadConfig", () => {
  it("has safe defaults", () => {
    const c = loadConfig({});
    expect(c).toMatchObject({
      allowDestructive: false,
      allowBilling: false,
      readOnly: false,
      toolMode: "auto",
      autoMaxTools: 100,
      timeoutMs: 30_000,
      lang: "en",
      maxResponseChars: 200_000,
      maxResponseBytes: DEFAULT_MAX_RESPONSE_BYTES,
      dryRun: "off",
      debug: false,
      maxRetries: 3,
      transport: "stdio",
      httpHost: "127.0.0.1",
      httpPort: 3000,
      denyOperations: [],
      userAgent: "parspack",
    });
    expect(c.products).toHaveLength(6);
    expect(c.httpAuthToken).toBeUndefined();
  });

  it("parses flags, choices, numbers and products", () => {
    const c = loadConfig(
      {
        PARSPACK_ALLOW_DESTRUCTIVE: " YES ",
        PARSPACK_ALLOW_BILLING: "on",
        PARSPACK_READ_ONLY: "0",
        PARSPACK_PRODUCTS: "CDN, server,,",
        PARSPACK_TOOL_MODE: "Compact",
        PARSPACK_DRY_RUN: "writes",
        PARSPACK_TIMEOUT_MS: "5000",
        PARSPACK_MAX_RESPONSE_BYTES: "1024",
        PARSPACK_HTTP_AUTH_TOKEN: "0123456789abcdef",
        PARSPACK_HTTP_PORT: "0",
        PARSPACK_LANG: "fa",
      },
      { userAgent: "x/1" },
    );
    expect(c).toMatchObject({ allowDestructive: true, allowBilling: true, readOnly: false, products: ["server", "cdn"], toolMode: "compact", dryRun: "writes", timeoutMs: 5000, maxResponseBytes: 1024, httpAuthToken: "0123456789abcdef", httpPort: 0, lang: "fa", userAgent: "x/1" });
    expect(loadConfig({ PARSPACK_DRY_RUN: "all" }).dryRun).toBe("all");
    expect(loadConfig({ PARSPACK_DRY_RUN: "TRUE" }).dryRun).toBe("all");
  });

  it.each([
    ["PARSPACK_ALLOW_DESTRUCTIVE", "maybe", /must be "true" or "false"/],
    ["PARSPACK_PRODUCTS", "server,vps", /unknown product\(s\): vps/],
    ["PARSPACK_TOOL_MODE", "tiny", /must be one of "full", "compact", "auto"/],
    ["PARSPACK_TIMEOUT_MS", "-1", /positive integer/],
    ["PARSPACK_MAX_RESPONSE_BYTES", "1.5", /positive integer/],
    ["PARSPACK_MAX_RETRIES", "11", /between 0 and 10/],
    ["PARSPACK_AUTO_MAX_TOOLS", "-3", />= 0/],
    ["PARSPACK_HTTP_PORT", "70000", /between 0 and 65535/],
    ["PARSPACK_HTTP_AUTH_TOKEN", "short", /at least 16/],
    ["PARSPACK_DRY_RUN", "reads", /"true", "false" or "writes"/],
    ["PARSPACK_DENY_OPERATIONS", "server_*;rm", /invalid pattern/],
  ])("rejects %s=%s with a clear message", (name, value, message) => {
    expect(() => loadConfig({ [name]: value })).toThrow(ConfigError);
    expect(() => loadConfig({ [name]: value })).toThrow(message);
  });

  it("collects secrets from PARSPACK_* tokens, keys, secrets and passwords only", () => {
    expect(
      secretsFromEnv({
        PARSPACK_API_TOKEN: "Bearer tok_1234",
        PARSPACK_PAAS_API_KEY: "key_5678",
        PARSPACK_X_SECRET: "sec_9999",
        PARSPACK_DB_PASSWORD: "pw_0000",
        PARSPACK_LANG: "fa",
        OTHER_TOKEN: "nope_1234",
        PARSPACK_SHORT_TOKEN: "abc",
        PARSPACK_EMPTY_TOKEN: "",
      }).sort(),
    ).toEqual(["key_5678", "pw_0000", "sec_9999", "tok_1234"]);
  });
});

describe("redaction helpers", () => {
  it("replaces every occurrence of every secret of 4+ characters", () => {
    expect(redact("a tok_1 b tok_1", ["tok_1", "xy"])).toBe("a [REDACTED] b [REDACTED]");
  });

  it("masks secret-looking fields at any depth, keeps the rest", () => {
    expect(
      redactSecretFields({
        username: "u",
        password: "p",
        new_password: "p2",
        password_confirmation: "p3",
        ssl_passphrase: "p4",
        client_secret: "s",
        "x-api-key": "k",
        apiKey: "k2",
        private_key: "-----BEGIN",
        token: "",
        bypass: "keep",
        passport: "keep",
        nested: [{ root_password: "r", port: 22, secrets: [{ name: "A", value: "keep-object-entries" }] }],
        maybe: null,
      }),
    ).toEqual({
      username: "u",
      password: "[REDACTED]",
      new_password: "[REDACTED]",
      password_confirmation: "[REDACTED]",
      ssl_passphrase: "[REDACTED]",
      client_secret: "[REDACTED]",
      "x-api-key": "[REDACTED]",
      apiKey: "[REDACTED]",
      private_key: "[REDACTED]",
      token: "",
      bypass: "keep",
      passport: "keep",
      nested: [{ root_password: "[REDACTED]", port: 22, secrets: [{ name: "A", value: "keep-object-entries" }] }],
      maybe: null,
    });
    expect(SECRET_FIELD.test("Password")).toBe(true);
    expect(redactSecretFields("plain")).toBe("plain");
    // A "__proto__" key stays a plain key in the copy.
    const masked = redactSecretFields(JSON.parse('{"__proto__": {"password": "x"}}')) as Record<string, unknown>;
    expect(Object.getPrototypeOf(masked)).toBe(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(masked, "__proto__")?.value).toEqual({ password: "[REDACTED]" });
  });
});

describe("debug logging", () => {
  afterEach(() => vi.restoreAllMocks());

  it("writes to stderr only when enabled, with secrets from the environment redacted", () => {
    const write = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    debug({ debug: false, env: {} }, "hidden");
    expect(write).not.toHaveBeenCalled();
    debug({ debug: true, env: { PARSPACK_API_TOKEN: "tok_abcdef" }, userAgent: "parspack-cli/9" }, "sending tok_abcdef and extra_secret", ["extra_secret"]);
    expect(write).toHaveBeenCalledTimes(1);
    const line = String(write.mock.calls[0]![0]);
    expect(line).toMatch(/^\[parspack-cli \d{4}-.*\] sending \[REDACTED\] and \[REDACTED\]\n$/);
    expect(out).not.toHaveBeenCalled();
  });

  it("logs request bodies with passwords masked", async () => {
    const write = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const fetch: FetchLike = async () => Response.json({ ok: true });
    const create = op("hosting_change_host_password");
    const args = Object.fromEntries((create.inputSchema.required ?? []).map((k) => [k, k.includes("password") ? "Hunter2-Secret!" : "x"]));
    await executeOperation(create, { ...args, password: "Hunter2-Secret!" }, loadConfig({ PARSPACK_API_TOKEN: "tok_abcdef", PARSPACK_DEBUG: "true" }), { fetch });
    const logged = write.mock.calls.map((c) => String(c[0])).join("");
    expect(logged).toContain("body=");
    expect(logged).toContain("[REDACTED]");
    expect(logged).not.toContain("Hunter2-Secret!");
    expect(logged).not.toContain("tok_abcdef");
  });
});

describe("gating details", () => {
  const all = loadConfig({});
  const permissive = loadConfig({ PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_ALLOW_BILLING: "true" });
  const action = op("server_initiate_a_vm_action");

  it("removes gated values from the advertised enum and blocks them at call time", () => {
    const blocked = blockedArgValues(action, all);
    expect([...blocked.keys()]).toEqual(expect.arrayContaining(["power_off", "rebuild", "resize", "snapshot"]));
    const schema = effectiveInputSchema(action, all);
    expect(schema.properties.type!.enum).not.toContain("power_off");
    expect(schema.properties.type!.enum).toContain("reboot");
    expect(effectiveInputSchema(action, permissive)).toBe(action.inputSchema);
    expect(argGateReason(action, { type: " Power_Off " }, all)).toMatch(/destructive; set PARSPACK_ALLOW_DESTRUCTIVE=true to enable it/);
    expect(argGateReason(action, { type: "resize" }, all)).toMatch(/billable/);
    expect(argGateReason(action, { type: "reboot" }, all)).toBeNull();
    expect(argGateReason(action, { type: 5 }, all)).toBeNull();
    expect(argGateReason(op("server_list_all_vms"), { type: "power_off" }, all)).toBeNull();
    expect(blockedArgValues(op("server_list_all_vms"), all).size).toBe(0);
  });

  it("computes the risk of one concrete call", () => {
    expect(callRisk(action, { type: "power_off" })).toMatchObject({ destructive: true, billable: false });
    expect(callRisk(action, { type: "snapshot" })).toMatchObject({ destructive: false, billable: true });
    expect(callRisk(action, { type: "reboot" })).toMatchObject({ destructive: false, billable: false });
    expect(callRisk(op("server_destroy_an_existing_vm"), {})).toMatchObject({ destructive: true });
  });

  it("marks argument-gated tools destructive only when those values are allowed", () => {
    expect(effectiveDestructive(action, all)).toBe(false);
    expect(effectiveDestructive(action, permissive)).toBe(true);
    expect(effectiveDestructive(op("server_destroy_an_existing_vm"), all)).toBe(true);
  });

  it("simulates by dry-run mode", () => {
    expect(isSimulated(op("server_list_all_vms"), loadConfig({ PARSPACK_DRY_RUN: "writes" }))).toBe(false);
    expect(isSimulated(op("hosting_find_user_cms"), loadConfig({ PARSPACK_DRY_RUN: "writes" }))).toBe(true);
    expect(isSimulated(op("server_list_all_vms"), loadConfig({ PARSPACK_DRY_RUN: "true" }))).toBe(true);
    expect(isSimulated(op("server_list_all_vms"), all)).toBe(false);
  });
});

describe("buildRequest edge cases", () => {
  const cfg = loadConfig({ PARSPACK_API_TOKEN: "tok_123456" });

  it("passes unknown arguments through (query for GET, body otherwise) and skips undefined", () => {
    const get = buildRequest(op("server_list_all_vms"), { extra: [1, 2], filter: { a: true, b: null }, gone: undefined }, cfg);
    expect(decodeURIComponent(get.url)).toContain("extra[]=1&extra[]=2&filter[a]=1");
    const post = buildRequest(op("server_create_a_new_vm"), { name: "x", size: "s", image: "i", region: "r", custom: { a: 1 } }, cfg);
    expect(JSON.parse(post.body!)).toMatchObject({ custom: { a: 1 } });
  });

  it("sends no body for a DELETE without fields, a JSON object for POST/PUT", () => {
    const del = buildRequest(op("server_destroy_an_existing_vm"), { id: "aaaa-1111-2222-3333" }, cfg);
    expect(del.body).toBeUndefined();
    expect(del.headers["Content-Type"]).toBeUndefined();
  });

  it("validates base URL overrides and header defaults", () => {
    expect(() => buildRequest(op("server_list_all_vms"), {}, loadConfig({ PARSPACK_API_TOKEN: "t_1234", PARSPACK_BASE_URL_SERVER: "ftp://x" }))).toThrow(/must be an http\(s\) URL/);
    const paas = loadOperations().find((o) => o.product === "paas" && o.params.some((p) => p.in === "header"))!;
    const args = Object.fromEntries(paas.params.filter((p) => p.required).map((p) => [p.name, "a"]));
    const req = buildRequest(paas, args, loadConfig({ PARSPACK_API_TOKEN: "t_1234", PARSPACK_PAAS_NAMESPACE: " team-ns " }));
    expect(req.headers.namespace).toBe("team-ns");
    expect(buildRequest(paas, { ...args, namespace: "explicit" }, loadConfig({ PARSPACK_API_TOKEN: "t_1234", PARSPACK_PAAS_NAMESPACE: "team-ns" })).headers.namespace).toBe("explicit");
    expect(() => buildRequest(paas, args, loadConfig({ PARSPACK_API_TOKEN: "t_1234", PARSPACK_PAAS_NAMESPACE: "bad\nns" }))).toThrow(RequestError);
  });

  it("reports missing credentials, or carries them as a dry-run warning", () => {
    expect(() => buildRequest(op("server_list_all_vms"), {}, loadConfig({}))).toThrow(/No credentials for the server API. Set PARSPACK_API_TOKEN or PARSPACK_SERVER_TOKEN/);
    const paas = loadOperations().find((o) => o.product === "paas" && o.params.every((p) => !p.required))!;
    expect(() => buildRequest(paas, {}, loadConfig({}))).toThrow(/PARSPACK_PAAS_API_KEY/);
    expect(buildRequest(op("server_list_all_vms"), {}, loadConfig({}), { allowMissingCredentials: true }).missingCredentials).toMatch(/No credentials/);
  });

  it("wraps results for MCP", () => {
    expect(errorResult("x")).toEqual({ content: [{ type: "text", text: "x" }], isError: true });
    expect(jsonResult({ a: 1 }, 3).content[0]!.text).toMatch(/^\{\n \n… \[truncated 9 characters/);
    expect(jsonResult({ a: 1 }).content[0]!.text).toBe('{\n  "a": 1\n}');
  });
});

describe("catalog summaries", () => {
  it("summarizes products and tags under a config", () => {
    const ops = loadOperations();
    const summaries = productSummaries(ops, loadConfig({ PARSPACK_PRODUCTS: "server" }));
    const server = summaries.find((s) => s.product === "server")!;
    expect(server).toMatchObject({ name: "Cloud Server", prefix: "server_", base_url: "https://my.parspack.com/cserver", enabled: true, operations: 44 });
    expect(server.enabled_operations).toBeLessThan(44);
    expect(server.tags.reduce((n, t) => n + t.operations, 0)).toBe(44);
    expect(summaries.find((s) => s.product === "cdn")).toMatchObject({ enabled: false, enabled_operations: 0 });
    expect(loadCatalog().operationCount).toBe(490);
  });

  it("describes operations briefly and in full", () => {
    const cfg = loadConfig({});
    expect(operationBrief(op("server_destroy_an_existing_vm"), cfg)).toMatchObject({ destructive: true, enabled: false, params: ["id*"] });
    expect(operationBrief(op("server_list_all_vms"), cfg)).toMatchObject({ read_only: true });
    expect(operationBrief(op("domain_register_domain"), cfg)).toMatchObject({ billable: true });
    const details = operationDetails(op("server_initiate_a_vm_action"), cfg, { type: { power_off: "x" } });
    expect(details).toMatchObject({ enabled: true, blocked_values: { type: { power_off: "x" } }, tag: "Cloud Server / VM Actions" });
    expect(operationDetails(op("server_list_all_vms"), cfg)).toMatchObject({ pagination: { page: "page", perPage: "per_page" }, returns: expect.any(String) });
  });
});

describe("classification", () => {
  const input = (name: string, method: "GET" | "POST" | "PUT" | "DELETE", path = "/x", tag = "T") => ({ name, method, path, tag });
  it("applies the heuristics and the reviewed override lists", () => {
    expect(isReadOnly(input("a_list", "GET"))).toBe(true);
    expect(isMutatingGet(input("hosting_restore_backup", "GET"))).toBe(true);
    expect(isReadOnly(input("hosting_restore_backup", "GET"))).toBe(false);
    expect(isDestructive(input("hosting_restore_backup", "GET"))).toBe(true);
    expect(isDestructive(input("x_get", "GET"))).toBe(false);
    expect(isDestructive(input("x_anything", "DELETE"))).toBe(true);
    expect(isDestructive(input("x_power_off_vm", "PUT"))).toBe(true);
    expect(isDestructive(input("x_update", "PUT"))).toBe(false);
    expect(isBillable(input("server_create_a_new_vm", "POST"))).toBe(true);
    expect(isBillable(input("paas_claim_a_gift", "POST", "/orders/x"))).toBe(false);
    expect(isBillable(input("x_order", "POST", "/api/orders"))).toBe(true);
    expect(isBillable(input("x_order_price", "POST", "/api/orders"))).toBe(false);
    expect(isBillable(input("x", "POST", "/a", "Invoices"))).toBe(true);
    expect(isBillable(input("x", "GET", "/orders"))).toBe(false);
    expect(isBillable(input("x", "POST", "/a", "Other"))).toBe(false);
  });

  it("matches the generated flags for every operation", () => {
    for (const o of loadOperations()) {
      expect(o.readOnly, o.name).toBe(isReadOnly(o));
      expect(o.destructive, o.name).toBe(isDestructive(o));
      expect(o.billable, o.name).toBe(isBillable(o));
    }
  });
});

describe("tokenizer", () => {
  it("splits camelCase and stems plurals", () => {
    // Regression: plural acronyms stay one word ("VMs" was split into "v" + "ms"), matching
    // the "vms" token of names such as server_list_all_vms.
    expect(tokenize("VMSizes listAllVMs")).toEqual(["vm", "size", "list", "all", "vms"]);
    expect(tokenize("List all VMs and IPs")).toEqual(tokenize("list_all_vms and ips"));
    expect(stem("policies")).toBe("policy");
    expect(stem("matches")).toBe("match");
    expect(stem("status")).toBe("status");
    expect(stem("class")).toBe("class");
  });
});
