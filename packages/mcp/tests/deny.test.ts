import { describe, expect, it } from "vitest";
import { CALL_TOOL, createToolset, SEARCH_TOOL } from "../src/tools.js";
import { config, isGenerated, mockFetch, operations } from "./helpers.js";

const TOKEN = "tok_secret_123456";
const ZONE = "123e4567-e89b-12d3-a456-426614174000";
const parse = (result: { content: { text: string }[] }): any => JSON.parse(result.content[0]!.text);

describe("PARSPACK_DENY_OPERATIONS", () => {
  const allowAll = { PARSPACK_API_TOKEN: TOKEN, PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_ALLOW_BILLING: "true" };

  it("removes denied operations from the generated tools, even when everything else is allowed", () => {
    const names = createToolset(operations, config({ ...allowAll, PARSPACK_DENY_OPERATIONS: "server_destroy_*,cdn_order" })).tools.map((t) => t.name).filter(isGenerated);
    expect(names).not.toContain("server_destroy_an_existing_vm");
    expect(names).not.toContain("cdn_order");
    expect(names).toContain("server_list_all_vms");
    expect(names).toContain("server_create_a_new_vm");
  });

  it("refuses denied calls in full and compact mode without sending anything", async () => {
    const { fetch, calls } = mockFetch();
    const env = { ...allowAll, PARSPACK_DENY_OPERATIONS: "server_destroy_*" };
    const full = createToolset(operations, config(env), fetch);
    const direct = await full.call("server_destroy_an_existing_vm", { id: "1" });
    expect(direct.isError).toBe(true);
    expect(direct.content[0]!.text).toContain("PARSPACK_DENY_OPERATIONS");

    const compact = createToolset(operations, config({ ...env, PARSPACK_TOOL_MODE: "compact" }), fetch);
    const viaCall = await compact.call(CALL_TOOL, { operation: "server_destroy_an_existing_vm", arguments: { id: "1" } });
    expect(viaCall.isError).toBe(true);
    expect(viaCall.content[0]!.text).toContain("PARSPACK_DENY_OPERATIONS");
    expect(calls).toHaveLength(0);

    const search = parse(await compact.call(SEARCH_TOOL, { query: "destroy vm", product: "server" }));
    expect(search.results.map((r: any) => r.operation)).not.toContain("server_destroy_an_existing_vm");
  });

  it("applies to read-only operations and to the steps of curated tools", async () => {
    const { fetch, calls } = mockFetch((call) =>
      call.url.pathname.endsWith("/v1/zones") ? Response.json({ data: [{ uuid: ZONE, target_domain: "example.com" }] }) : Response.json({ success: true, data: [] }),
    );
    const tools = createToolset(operations, config({ PARSPACK_API_TOKEN: TOKEN, PARSPACK_DENY_OPERATIONS: "cdn_store_dns_record,server_list_all_vms" }), fetch);
    expect(tools.tools.map((t) => t.name)).not.toContain("server_list_all_vms");
    const out = await tools.call("parspack_upsert_dns_record", { zone: ZONE, host: "api", type: "A", content: "192.0.2.50" });
    expect(JSON.stringify(out.content)).toContain("PARSPACK_DENY_OPERATIONS");
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("rejects invalid patterns at startup", () => {
    expect(() => config({ PARSPACK_DENY_OPERATIONS: "server destroy" })).toThrow(/PARSPACK_DENY_OPERATIONS/);
  });
});
