import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { CURATED_TOOLS } from "../src/curated.js";
import { PROMPTS, referencedNames } from "../src/prompts.js";
import { OperationIndex, stem, tokenize } from "@parspack/core";
import { createServer } from "../src/server.js";
import { createToolset, PRODUCTS_TOOL, SEARCH_TOOL } from "../src/tools.js";
import { config, operations } from "./helpers.js";

const parse = (result: { content: unknown }): any => JSON.parse((result.content as { text: string }[])[0]!.text);
const index = new OperationIndex(operations);
const top = (query: string, filters = {}, n = 3) => index.search(query, filters).hits.slice(0, n).map((h) => h.op.name);

describe("compact search ranking", () => {
  it("tokenizes and stems", () => {
    expect(tokenize("listAllVMSizes dns-records")).toEqual(["list", "all", "vm", "size", "dns", "record"]);
    expect(stem("policies")).toBe("policy");
    expect(stem("records")).toBe("record");
    expect(stem("address")).toBe("address");
    expect(stem("status")).toBe("status");
  });

  it("puts the obvious operation first", () => {
    expect(top("list vms", {}, 1)).toEqual(["server_list_all_vms"]);
    expect(top("vm sizes", {}, 1)).toEqual(["server_list_all_vm_sizes"]);
    expect(top("dns records", { product: "cdn" }, 1)).toEqual(["cdn_index_dns_record"]);
    expect(top("domain availability", {}, 1)).toEqual(["domain_domain_availability_check"]);
    expect(top("hosting backups", {}, 3)).toContain("hosting_list_backups");
    expect(top("ssl certificate", { product: "ssl" }, 3)).toContain("ssl_get_ssl_certificate");
    expect(top("pod logs", {}, 1)).toEqual(["paas_get_pod_logs"]);
  });

  it("matches synonyms and parameter names", () => {
    // "delete" finds the "destroy" operation; "machine" finds VMs.
    expect(top("delete vm", { product: "server" }, 3)).toContain("server_destroy_an_existing_vm");
    expect(top("reboot", { product: "server" }, 1)).toEqual(["server_initiate_a_vm_action"]);
    // zone_uuid is a parameter name.
    expect(index.search("zone_uuid", { product: "cdn" }).hits.length).toBeGreaterThan(50);
  });

  it("filters by product, tag and method", () => {
    const tagged = index.search("", { product: "cdn", tag: "Firewall" }).hits.map((h) => h.op);
    expect(tagged.length).toBe(9);
    expect(tagged.every((o) => o.tag === "Firewall")).toBe(true);
    const gets = index.search("firewall", { product: "server", method: "GET" }).hits.map((h) => h.op);
    expect(gets.length).toBeGreaterThan(0);
    expect(gets.every((o) => o.method === "GET" && o.product === "server")).toBe(true);
  });

  it("falls back to partial matches when no operation has every word", () => {
    const outcome = index.search("vm snapshot qwertyuiop");
    expect(outcome.partial).toBe(true);
    expect(outcome.hits[0]!.op.name).toMatch(/snapshot/);
    expect(index.search("please show me my vms").partial).toBe(false); // stopwords are ignored
  });

  it("is exposed through parspack_search_operations with tag filtering and partial flag", async () => {
    const tools = createToolset(operations, config({ PARSPACK_TOOL_MODE: "compact" }));
    const out = parse(await tools.call(SEARCH_TOOL, { query: "rate limit", product: "cdn", limit: 3 }));
    expect(out.results[0].operation).toBe("cdn_index_rate_limit_rule");
    const byTag = parse(await tools.call(SEARCH_TOOL, { tag: "vms", limit: 100 }));
    expect(byTag.results.every((r: any) => r.tag === "Cloud Server / VMs")).toBe(true);
    expect((await tools.call(SEARCH_TOOL, { tag: "Not a tag" })).isError).toBe(true);
    const partial = parse(await tools.call(SEARCH_TOOL, { query: "firewall xyzzyplugh" }));
    expect(partial.match).toBe("partial");
    expect(parse(await tools.call(SEARCH_TOOL, { query: "list vms" })).results[0]).toMatchObject({ operation: "server_list_all_vms", paginated: true });
  });

  it("lists products and tags", async () => {
    const tools = createToolset(operations, config({ PARSPACK_TOOL_MODE: "compact", PARSPACK_PRODUCTS: "server,ssl" }));
    const out = parse(await tools.call(PRODUCTS_TOOL, {}));
    const server = out.products.find((p: any) => p.product === "server");
    expect(server).toMatchObject({ name: "Cloud Server", enabled: true, operations: 44, enabled_operations: 33 });
    expect(server.tags).toContain("VMs (5/7)"); // destroy (destructive) and create (billable) are gated
    expect(out.products.find((p: any) => p.product === "cdn")).toMatchObject({ enabled: false, enabled_operations: 0, tags: [] });
    expect(out.curated_tools.map((t: any) => t.name)).toContain("parspack_find_vm");
    expect(out.safety).toEqual({ read_only: false, allow_destructive: false, allow_billing: false, dry_run: "off", confirm_mode: "off" });
  });
});

describe("resources and prompts", () => {
  const clients: Client[] = [];
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((c) => c.close()));
  });
  async function connect(env: Record<string, string> = {}): Promise<Client> {
    const { server } = createServer(config(env), { operations });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(clientTransport);
    clients.push(client);
    return client;
  }

  it("lists and reads the catalog resources", async () => {
    const client = await connect({ PARSPACK_PRODUCTS: "server,cdn" });
    expect(client.getServerCapabilities()).toMatchObject({ tools: {}, resources: {}, prompts: {} });
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toEqual(["parspack://products", "parspack://operations/server", "parspack://operations/cdn"]);
    const { resourceTemplates } = await client.listResourceTemplates();
    expect(resourceTemplates.map((t) => t.uriTemplate)).toEqual(["parspack://operations/{product}", "parspack://operation/{id}"]);

    const read = async (uri: string) => JSON.parse(((await client.readResource({ uri })).contents[0] as { text: string }).text);
    const products = await read("parspack://products");
    expect(products.products).toHaveLength(6);
    expect(products.products.find((p: any) => p.product === "ssl")).toMatchObject({ enabled: false, operations: 11 });

    const cdn = await read("parspack://operations/cdn");
    expect(cdn).toMatchObject({ product: "cdn", count: 108, enabled: true });
    expect(cdn.operations.find((o: any) => o.operation === "cdn_delete_dns_record")).toMatchObject({ destructive: true, enabled: false });

    // Operations of a disabled product are still browsable, marked disabled.
    expect((await read("parspack://operations/ssl")).enabled).toBe(false);

    const one = await read("parspack://operation/server_initiate_a_vm_action");
    expect(one).toMatchObject({ operation: "server_initiate_a_vm_action", method: "POST", enabled: true });
    expect(one.inputSchema.properties.type.enum).not.toContain("rebuild");
    expect(Object.keys(one.blocked_values.type)).toContain("rebuild");

    await expect(client.readResource({ uri: "parspack://operation/nope" })).rejects.toThrow(/Unknown operation/);
    await expect(client.readResource({ uri: "parspack://operations/storage" })).rejects.toThrow(/Unknown product/);
    await expect(client.readResource({ uri: "https://example.com" })).rejects.toThrow(/Unknown resource/);
  });

  it("lists prompts for enabled products and renders them with arguments", async () => {
    const client = await connect();
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(["audit_cdn_security", "create_vm", "setup_dns_for_domain", "check_hosting_backups"]);

    const audit = await client.getPrompt({ name: "audit_cdn_security", arguments: { domain: "example.com" } });
    const text = (audit.messages[0]!.content as { text: string }).text;
    expect(audit.messages[0]!.role).toBe("user");
    expect(text).toContain('parspack_find_zone {"query": "example.com"}');
    expect(text).toContain("cdn_index_min_tls_version");
    expect(text).toContain("read-only");

    const dns = await client.getPrompt({ name: "setup_dns_for_domain", arguments: { domain: "example.com", target: "192.0.2.10" } });
    expect((dns.messages[0]!.content as { text: string }).text).toContain("A 192.0.2.10");
    await expect(client.getPrompt({ name: "setup_dns_for_domain", arguments: {} })).rejects.toThrow(/domain/);
    await expect(client.getPrompt({ name: "nope" })).rejects.toThrow(/Unknown prompt/);

    const scoped = await connect({ PARSPACK_PRODUCTS: "server" });
    expect((await scoped.listPrompts()).prompts.map((p) => p.name)).toEqual(["create_vm"]);
  });

  it("adapts prompt text to compact mode", async () => {
    const client = await connect({ PARSPACK_TOOL_MODE: "compact" });
    const vm = await client.getPrompt({ name: "create_vm", arguments: { name: "web-1" } });
    expect((vm.messages[0]!.content as { text: string }).text).toContain("parspack_call_operation");
  });

  it("prompts only mention operations and tools that exist", () => {
    const known = new Set([
      ...operations.map((o) => o.name),
      ...CURATED_TOOLS.map((t) => t.definition.name),
      "parspack_call_operation",
      "parspack_search_operations",
      "parspack_confirm",
      "parspack_cancel",
    ]);
    for (const prompt of PROMPTS) {
      for (const mode of ["full", "compact"] as const) {
        const text = prompt.render({ domain: "example.com", target: "192.0.2.1", host: "h", name: "n", mail: "MX" }, mode);
        for (const name of referencedNames(text)) expect(known.has(name), `${prompt.name}: ${name}`).toBe(true);
      }
    }
  });

  it("reports the resolved mode and curated tools in the server instructions", async () => {
    const client = await connect({ PARSPACK_TOOL_MODE: "auto", PARSPACK_DRY_RUN: "true" });
    const instructions = client.getInstructions() ?? "";
    expect(instructions).toContain("Compact mode");
    expect(instructions).toContain("parspack_account_overview");
    expect(instructions).toContain("DRY RUN");
  });
});
