import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterEach, describe, expect, it } from "vitest";

const ENTRY = fileURLToPath(new URL("../dist/index.js", import.meta.url));

const open: Client[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((client) => client.close()));
});

/** Spawn the built server over stdio with a clean PARSPACK_* environment. */
async function connect(env: Record<string, string> = {}): Promise<Client> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [ENTRY],
    env: { ...getDefaultEnvironment(), ...env },
    stderr: "ignore",
  });
  const client = new Client({ name: "parspack-mcp-tests", version: "0.0.0" });
  await client.connect(transport);
  open.push(client);
  return client;
}

async function listAll(client: Client) {
  const tools = [];
  let cursor: string | undefined;
  do {
    const page = await client.listTools(cursor ? { cursor } : undefined);
    tools.push(...page.tools);
    cursor = page.nextCursor;
  } while (cursor);
  return tools;
}

describe("end to end over stdio (built server)", () => {
  it("has been built", () => {
    expect(existsSync(ENTRY), "run `npm run build` first").toBe(true);
  });

  it("answers tools/list without a token and gates risky tools by default", async () => {
    const client = await connect({ PARSPACK_TOOL_MODE: "full" });
    expect(client.getServerVersion()?.name).toBe("parspack-mcp");
    const all = await listAll(client);
    const tools = all.filter((t) => !t.name.startsWith("parspack_"));
    expect(tools).toHaveLength(388);
    expect(all.length - tools.length).toBe(8); // 6 curated tools + parspack_confirm and parspack_cancel (confirmation is on by default)
    expect(all.find((t) => t.name === "parspack_confirm")!.annotations).toMatchObject({ destructiveHint: true, readOnlyHint: false });
    const names = new Set(tools.map((t) => t.name));
    for (const prefix of ["server_", "cdn_", "ssl_", "domain_", "hosting_", "paas_"]) {
      expect([...names].some((n) => n.startsWith(prefix)), prefix).toBe(true);
    }
    expect(names.has("server_list_all_vms")).toBe(true);
    expect(names.has("server_destroy_an_existing_vm")).toBe(false);
    expect(names.has("domain_register_domain")).toBe(false);

    const listVms = tools.find((t) => t.name === "server_list_all_vms")!;
    expect(listVms.inputSchema.type).toBe("object");
    expect(listVms.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(listVms.description).toContain("[GET /api/public/v1/vms]");

    // Calling without a token is a tool error, not a crash.
    const result = await client.callTool({ name: "server_list_all_vms", arguments: {} });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("PARSPACK_API_TOKEN");
  }, 30_000);

  it("registers everything when both safety flags are on, and only GETs in read-only mode", async () => {
    const generated = (tools: Awaited<ReturnType<typeof listAll>>) => tools.filter((t) => !t.name.startsWith("parspack_"));
    const all = generated(await listAll(await connect({ PARSPACK_TOOL_MODE: "full", PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_ALLOW_BILLING: "true" })));
    expect(all).toHaveLength(490);
    // Confirmation on (the 0.2.0 default): a destructive tool only prepares; parspack_confirm carries the hint.
    expect(all.find((t) => t.name === "server_destroy_an_existing_vm")!.annotations?.destructiveHint).toBe(false);
    const off = generated(
      await listAll(await connect({ PARSPACK_TOOL_MODE: "full", PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_ALLOW_BILLING: "true", PARSPACK_CONFIRM_MODE: "off" })),
    );
    expect(off.find((t) => t.name === "server_destroy_an_existing_vm")!.annotations?.destructiveHint).toBe(true);

    // 73 read-only tools for server + cdn: auto mode picks full mode (<= 100).
    const readOnly = await listAll(await connect({ PARSPACK_READ_ONLY: "true", PARSPACK_PRODUCTS: "server,cdn" }));
    expect(generated(readOnly)).toHaveLength(24 + 49);
    for (const tool of readOnly) expect(tool.annotations?.readOnlyHint, tool.name).toBe(true);
  }, 30_000);

  it("auto mode (the default) switches to compact mode when many tools are enabled", async () => {
    const tools = await listAll(await connect());
    expect(tools.map((t) => t.name).slice(0, 4)).toEqual([
      "parspack_search_operations",
      "parspack_describe_operation",
      "parspack_call_operation",
      "parspack_list_products_and_tags",
    ]);
    const small = await listAll(await connect({ PARSPACK_PRODUCTS: "ssl" }));
    expect(small.map((t) => t.name)).toContain("ssl_list_all_ssl_orders");
  }, 30_000);

  it("compact mode exposes the meta-tools and curated tools, and they work end to end", async () => {
    const client = await connect({ PARSPACK_TOOL_MODE: "compact" });
    const tools = await listAll(client);
    expect(tools.map((t) => t.name).slice(0, 3)).toEqual([
      "parspack_search_operations",
      "parspack_describe_operation",
      "parspack_call_operation",
    ]);
    expect(tools.map((t) => t.name)).toContain("parspack_account_overview");
    const search = await client.callTool({ name: "parspack_search_operations", arguments: { query: "snapshot", product: "server" } });
    const found = JSON.parse((search.content as { text: string }[])[0]!.text);
    expect(found.results.map((r: { operation: string }) => r.operation)).toContain("server_list_all_snapshots");

    const blocked = await client.callTool({
      name: "parspack_call_operation",
      arguments: { operation: "server_delete_snapshot", arguments: { snapshotId: "1" } },
    });
    expect(blocked.isError).toBe(true);
    expect(JSON.stringify(blocked.content)).toContain("PARSPACK_ALLOW_DESTRUCTIVE");
  }, 30_000);
});
