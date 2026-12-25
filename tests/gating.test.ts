import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config.js";
import { CALL_TOOL, createToolset, DESCRIBE_TOOL, PRODUCTS_TOOL, SEARCH_TOOL } from "../src/tools.js";
import { config, isGenerated, mockFetch, operations } from "./helpers.js";

const TOKEN = "tok_secret_123456";
/** Generated tool names registered in full mode (curated parspack_* tools are tested in curated.test.ts). */
const names = (env: Record<string, string> = {}): string[] =>
  createToolset(operations, config(env)).tools.map((t) => t.name).filter(isGenerated);

const DESTRUCTIVE = operations.filter((o) => o.destructive).map((o) => o.name);
const BILLABLE = operations.filter((o) => o.billable).map((o) => o.name);

describe("config", () => {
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
      dryRun: "off",
      debug: false,
      maxRetries: 3,
      transport: "stdio",
      httpHost: "127.0.0.1",
      httpPort: 3000,
    });
    expect(c.products).toEqual(["server", "cdn", "ssl", "domain", "hosting", "paas"]);
  });

  it("parses env values and rejects bad ones", () => {
    const c = loadConfig({
      PARSPACK_PRODUCTS: " CDN , server ",
      PARSPACK_TIMEOUT_MS: "5000",
      PARSPACK_LANG: "fa",
      PARSPACK_TOOL_MODE: "compact",
      PARSPACK_ALLOW_DESTRUCTIVE: "TRUE",
      PARSPACK_ALLOW_BILLING: "1",
    });
    expect(c).toMatchObject({ timeoutMs: 5000, lang: "fa", toolMode: "compact", allowDestructive: true, allowBilling: true });
    expect(c.products).toEqual(["server", "cdn"]);
    expect(() => loadConfig({ PARSPACK_PRODUCTS: "cdn,storage" })).toThrow(ConfigError);
    expect(() => loadConfig({ PARSPACK_TOOL_MODE: "tiny" })).toThrow(ConfigError);
    expect(() => loadConfig({ PARSPACK_TIMEOUT_MS: "soon" })).toThrow(ConfigError);
    expect(() => loadConfig({ PARSPACK_READ_ONLY: "maybe" })).toThrow(ConfigError);
  });
});

describe("full mode gating", () => {
  it("registers neither destructive nor billable tools by default", () => {
    const registered = new Set(names());
    for (const n of DESTRUCTIVE) expect(registered.has(n), n).toBe(false);
    for (const n of BILLABLE) expect(registered.has(n), n).toBe(false);
    expect(registered.size).toBe(490 - 71 - 31); // the two sets do not overlap
    expect(registered.has("server_list_all_vms")).toBe(true);
    expect(registered.has("server_create_a_new_firewall")).toBe(true);
  });

  it("PARSPACK_ALLOW_DESTRUCTIVE=true adds the destructive tools only", () => {
    const registered = new Set(names({ PARSPACK_ALLOW_DESTRUCTIVE: "true" }));
    for (const n of DESTRUCTIVE) expect(registered.has(n), n).toBe(true);
    for (const n of BILLABLE) expect(registered.has(n), n).toBe(false);
    expect(registered.size).toBe(490 - 31);
  });

  it("PARSPACK_ALLOW_BILLING=true adds the billable tools only", () => {
    const registered = new Set(names({ PARSPACK_ALLOW_BILLING: "true" }));
    for (const n of BILLABLE) expect(registered.has(n), n).toBe(true);
    for (const n of DESTRUCTIVE) expect(registered.has(n), n).toBe(false);
    expect(registered.size).toBe(490 - 71);
  });

  it("registers all 490 tools when both flags are set", () => {
    expect(names({ PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_ALLOW_BILLING: "true" })).toHaveLength(490);
  });

  it("PARSPACK_READ_ONLY=true registers only side-effect-free GET tools, whatever else is set", () => {
    const registered = names({
      PARSPACK_READ_ONLY: "true",
      PARSPACK_ALLOW_DESTRUCTIVE: "true",
      PARSPACK_ALLOW_BILLING: "true",
    });
    expect(registered).toHaveLength(229);
    for (const n of registered) {
      const o = operations.find((x) => x.name === n)!;
      expect(o.method, n).toBe("GET");
      expect(o.destructive, n).toBe(false);
    }
    // GET endpoints that change state are not read-only.
    expect(registered).not.toContain("hosting_restore_backup");
    expect(registered).not.toContain("hosting_terminate_retailer_hosts");
    expect(operations.filter((o) => o.method === "GET")).toHaveLength(235);
  });

  it("PARSPACK_PRODUCTS selects which products load", () => {
    const registered = names({ PARSPACK_PRODUCTS: "ssl,domain" });
    expect(registered.length).toBeGreaterThan(0);
    for (const n of registered) expect(n).toMatch(/^(ssl|domain)_/);
    expect(names({ PARSPACK_PRODUCTS: "cdn", PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_ALLOW_BILLING: "true" })).toHaveLength(108);
  });

  it("sets readOnlyHint and destructiveHint annotations", () => {
    const tools = createToolset(operations, config({ PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_ALLOW_BILLING: "true" })).tools;
    for (const tool of tools.filter((t) => isGenerated(t.name))) {
      const o = operations.find((x) => x.name === tool.name)!;
      expect(tool.annotations.readOnlyHint, tool.name).toBe(o.method === "GET" && o.readOnly);
      if (o.destructive) expect(tool.annotations.destructiveHint, tool.name).toBe(true);
      if (o.readOnly) expect(tool.annotations.destructiveHint, tool.name).toBe(false);
    }
    const byName = new Map(tools.map((t) => [t.name, t]));
    expect(byName.get("server_list_all_vms")!.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(byName.get("server_destroy_an_existing_vm")!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(byName.get("server_create_a_new_firewall")!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
  });

  it("refuses to call a tool that is not registered", async () => {
    const { fetch, calls } = mockFetch();
    const toolset = createToolset(operations, config({ PARSPACK_API_TOKEN: TOKEN }), fetch);
    const result = await toolset.call("server_destroy_an_existing_vm", { id: "1" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("PARSPACK_ALLOW_DESTRUCTIVE");
    const unknown = await toolset.call("server_nope", {});
    expect(unknown.isError).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("gates the VM action tool by action type", async () => {
    const vmAction = "server_initiate_a_vm_action";
    const enumOf = (env: Record<string, string>): unknown[] =>
      createToolset(operations, config(env)).tools.find((t) => t.name === vmAction)!.inputSchema.properties!.type!.enum!;
    expect(enumOf({})).toEqual(["reboot", "power_on", "rename", "enable_ipv6"]);
    expect(enumOf({ PARSPACK_ALLOW_DESTRUCTIVE: "true" })).toContain("rebuild");
    expect(enumOf({ PARSPACK_ALLOW_DESTRUCTIVE: "true" })).not.toContain("resize");
    expect(enumOf({ PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_ALLOW_BILLING: "true" })).toHaveLength(13);

    const { fetch, calls } = mockFetch();
    const safe = createToolset(operations, config({ PARSPACK_API_TOKEN: TOKEN }), fetch);
    expect(safe.tools.find((t) => t.name === vmAction)!.annotations.destructiveHint).toBe(false);
    for (const type of ["power_off", "rebuild", "restore", "password_reset"]) {
      const blocked = await safe.call(vmAction, { id: "vm-1", type });
      expect(blocked.isError, type).toBe(true);
      expect(blocked.content[0]!.text).toContain("PARSPACK_ALLOW_DESTRUCTIVE");
    }
    const resize = await safe.call(vmAction, { id: "vm-1", type: "resize", size: "g1" });
    expect(resize.content[0]!.text).toContain("PARSPACK_ALLOW_BILLING");
    expect(calls).toHaveLength(0);

    expect((await safe.call(vmAction, { id: "vm-1", type: "reboot" })).isError).toBeUndefined();
    expect(calls).toHaveLength(1);

    const open = createToolset(operations, config({ PARSPACK_API_TOKEN: TOKEN, PARSPACK_ALLOW_DESTRUCTIVE: "true" }), fetch);
    expect(open.tools.find((t) => t.name === vmAction)!.annotations.destructiveHint).toBe(true);
    expect((await open.call(vmAction, { id: "vm-1", type: "power_off" })).isError).toBeUndefined();
    expect(calls).toHaveLength(2);
  });
});

describe("compact mode", () => {
  const compact = (env: Record<string, string> = {}, fetch?: ReturnType<typeof mockFetch>["fetch"]) =>
    createToolset(operations, config({ PARSPACK_TOOL_MODE: "compact", PARSPACK_API_TOKEN: TOKEN, ...env }), fetch);
  const parse = (result: { content: { text: string }[] }): any => JSON.parse(result.content[0]!.text);

  it("exposes the three meta-tools first, then the products tool and the curated tools", () => {
    const listed = compact().tools.map((t) => t.name);
    expect(listed.slice(0, 4)).toEqual([SEARCH_TOOL, DESCRIBE_TOOL, CALL_TOOL, PRODUCTS_TOOL]);
    expect(listed.slice(4)).toEqual([
      "parspack_account_overview",
      "parspack_list_all",
      "parspack_wait_for_action",
      "parspack_find_vm",
      "parspack_find_zone",
      "parspack_upsert_dns_record",
    ]);
    // Read-only mode drops the curated tool that writes.
    expect(compact({ PARSPACK_READ_ONLY: "true" }).tools.map((t) => t.name)).not.toContain("parspack_upsert_dns_record");
  });

  it("searches by keyword and product and hides gated operations", async () => {
    const toolset = compact();
    const found = parse(await toolset.call(SEARCH_TOOL, { query: "dns record", product: "cdn" }));
    const ids = found.results.map((r: any) => r.operation);
    expect(ids).toEqual(expect.arrayContaining(["cdn_index_dns_record", "cdn_store_dns_record", "cdn_update_dns_record"]));
    expect(ids).not.toContain("cdn_delete_dns_record");
    expect(found.hidden_disabled).toBe(2); // cdn_delete_dns_record (destructive) and cdn_order (billable)
    expect(found.results[0]).toMatchObject({ method: expect.any(String), path: expect.any(String), params: expect.any(Array) });
    expect(found.results.find((r: any) => r.operation === "cdn_store_dns_record").params).toContain("zone_uuid*");

    const all = parse(await toolset.call(SEARCH_TOOL, { query: "dns record", product: "cdn", include_disabled: true }));
    const deleted = all.results.find((r: any) => r.operation === "cdn_delete_dns_record");
    expect(deleted).toMatchObject({ enabled: false, destructive: true });

    const listing = parse(await toolset.call(SEARCH_TOOL, { product: "ssl", limit: 100, include_disabled: true }));
    expect(listing.total).toBe(11);
    expect((await toolset.call(SEARCH_TOOL, { product: "storage" })).isError).toBe(true);
    expect(parse(await toolset.call(SEARCH_TOOL, { query: "zzzznotathing" })).total).toBe(0);
  });

  it("describes an operation with its full input schema", async () => {
    const described = parse(await compact().call(DESCRIBE_TOOL, { operation: "cdn_store_dns_record" }));
    expect(described).toMatchObject({
      operation: "cdn_store_dns_record",
      method: "POST",
      path: "/external/api/v2/zones/{zone_uuid}/dns-records",
      server: "https://my.parspack.com/cdnapi",
      enabled: true,
    });
    expect(described.inputSchema.required).toContain("zone_uuid");
    const gated = parse(await compact().call(DESCRIBE_TOOL, { operation: "server_destroy_an_existing_vm" }));
    expect(gated).toMatchObject({ enabled: false, destructive: true });
    expect((await compact().call(DESCRIBE_TOOL, { operation: "nope" })).isError).toBe(true);
  });

  it("calls operations with the same gating as full mode", async () => {
    const { fetch, calls } = mockFetch(() => Response.json({ data: [] }));
    const toolset = compact({}, fetch);

    const ok = await toolset.call(CALL_TOOL, { operation: "server_list_all_vms", arguments: { per_page: 5 } });
    expect(ok.isError).toBeUndefined();
    expect(calls[0]!.url.href).toBe("https://my.parspack.com/cserver/api/public/v1/vms?per_page=5");

    const destructive = await toolset.call(CALL_TOOL, { operation: "server_destroy_an_existing_vm", arguments: { id: "1" } });
    expect(destructive.isError).toBe(true);
    expect(destructive.content[0]!.text).toContain("PARSPACK_ALLOW_DESTRUCTIVE");
    const billable = await toolset.call(CALL_TOOL, { operation: "domain_register_domain", arguments: {} });
    expect(billable.content[0]!.text).toContain("PARSPACK_ALLOW_BILLING");
    const gatedArg = await toolset.call(CALL_TOOL, { operation: "server_initiate_a_vm_action", arguments: { id: "1", type: "rebuild" } });
    expect(gatedArg.isError).toBe(true);
    expect(calls).toHaveLength(1);

    const readOnly = compact({ PARSPACK_READ_ONLY: "true", PARSPACK_ALLOW_DESTRUCTIVE: "true" }, fetch);
    const write = await readOnly.call(CALL_TOOL, { operation: "server_create_a_new_firewall", arguments: { name: "x" } });
    expect(write.isError).toBe(true);
    expect(write.content[0]!.text).toContain("PARSPACK_READ_ONLY");
    expect((await readOnly.call(CALL_TOOL, { operation: "hosting_restore_backup", arguments: { host_id: "h", backup_id: "b" } })).isError).toBe(true);
    expect(calls).toHaveLength(1);

    const allowed = compact({ PARSPACK_ALLOW_DESTRUCTIVE: "true" }, fetch);
    expect((await allowed.call(CALL_TOOL, { operation: "server_destroy_an_existing_vm", arguments: { id: "9" } })).isError).toBeUndefined();
    expect(calls[1]!.method).toBe("DELETE");

    const scoped = compact({ PARSPACK_PRODUCTS: "cdn" }, fetch);
    expect((await scoped.call(CALL_TOOL, { operation: "server_list_all_vms" })).content[0]!.text).toContain("PARSPACK_PRODUCTS");
    expect((await toolset.call(CALL_TOOL, { operation: "server_list_all_vms", arguments: "x" })).isError).toBe(true);
  });
});
