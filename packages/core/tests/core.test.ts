import { describe, expect, it } from "vitest";
import {
  ConfigError,
  deniedBy,
  denyReason,
  gateReason,
  loadCatalog,
  loadConfig,
  matchingNames,
  operationsByName,
  parseDenyList,
  resolveFirewall,
  resolvePaasApp,
  resolveVm,
  resolveZone,
  ResolveError,
  type CuratedContext,
  type Env,
  type FetchLike,
} from "../src/index.js";

const TOKEN = "core_test_token_123456";

function ctx(env: Env, respond: (url: URL) => unknown): { ctx: CuratedContext; urls: string[] } {
  const urls: string[] = [];
  const fetch: FetchLike = async (url) => {
    urls.push(url);
    return Response.json(respond(new URL(url)));
  };
  return { ctx: { config: loadConfig({ PARSPACK_API_TOKEN: TOKEN, ...env }), byName: operationsByName(), deps: { fetch, sleep: async () => {} } }, urls };
}

describe("PARSPACK_DENY_OPERATIONS", () => {
  it("parses names and globs, case-insensitively, without duplicates", () => {
    expect(parseDenyList(undefined)).toEqual([]);
    expect(parseDenyList(" server_destroy_* , CDN_ORDER,cdn_order ,, ")).toEqual(["server_destroy_*", "cdn_order"]);
    expect(() => parseDenyList("rm -rf")).toThrow(ConfigError);
    expect(loadConfig({ PARSPACK_DENY_OPERATIONS: "domain_*" }).denyOperations).toEqual(["domain_*"]);
  });

  it("matches globs anchored to the whole name", () => {
    expect(deniedBy("server_destroy_an_existing_vm", ["server_destroy_*"])).toBe("server_destroy_*");
    expect(deniedBy("server_destroy_an_existing_vm", ["destroy"])).toBeUndefined();
    expect(deniedBy("cdn_order", ["cdn_orde?"])).toBe("cdn_orde?");
    expect(deniedBy("cdn_order", [])).toBeUndefined();
    expect(matchingNames("*_delete_*", [...operationsByName().keys()]).length).toBeGreaterThan(10);
  });

  it("blocks even when destructive and billing calls are allowed, and also read-only calls", () => {
    const config = loadConfig({ PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_ALLOW_BILLING: "true", PARSPACK_DENY_OPERATIONS: "server_destroy_*,server_list_all_vms" });
    const destroy = operationsByName().get("server_destroy_an_existing_vm")!;
    const list = operationsByName().get("server_list_all_vms")!;
    const other = operationsByName().get("server_retrieve_an_existing_vm")!;
    expect(gateReason(destroy, config)).toContain('PARSPACK_DENY_OPERATIONS (matches "server_destroy_*")');
    expect(denyReason(list, config)).toContain("server_list_all_vms");
    expect(gateReason(other, config)).toBeNull();
  });
});

describe("rule_items schema override", () => {
  const RULE_OPS = ["cdn_store_origin_rule", "cdn_update_origin_rule", "cdn_store_transform_rule", "cdn_update_transform_rule"];

  it("describes OR groups of AND items for origin and transform rules", () => {
    for (const name of RULE_OPS) {
      const schema = operationsByName().get(name)!.inputSchema.properties!.rule_items as any;
      expect(schema, name).toMatchObject({ type: "array", minItems: 1, items: { type: "array", minItems: 1, items: { type: "object", required: ["field", "operation"] } } });
      const item = schema.items.items;
      expect(Object.keys(item.properties)).toEqual(["field", "operation", "value"]);
      expect(item.properties.value.type).toEqual(["string", "number", "array"]);
      expect(schema.description).toMatch(/ORed/);
    }
  });

  it("collects the field and operation vocabulary from the spec examples", () => {
    const vocab = loadCatalog().ruleItemVocabulary;
    expect(vocab.fields).toEqual(expect.arrayContaining(["country_code", "full_url", "user_agent"]));
    expect(vocab.operations).toEqual(expect.arrayContaining(["equals", "contains", "list", "from_list"]));
    const desc = (operationsByName().get("cdn_store_origin_rule")!.inputSchema.properties!.rule_items as any).items.items.properties.field.description;
    for (const f of vocab.fields) expect(desc).toContain(f);
  });
});

describe("name resolution", () => {
  const vms = { vms: [{ id: "aaaa-1111-2222-3333", name: "web-1", networks: { v4: [{ ip_address: "192.0.2.10" }] } }, { id: "bbbb-1111-2222-3333", name: "web-10", networks: { v4: [] } }], links: {}, meta: { total: 2 } };

  it("uses ids directly and looks names up", async () => {
    const { ctx: c, urls } = ctx({}, () => vms);
    expect(await resolveVm(c, "aaaa-1111-2222-3333")).toMatchObject({ kind: "resolved", id: "aaaa-1111-2222-3333", lookedUp: false });
    expect(urls).toHaveLength(0);
    expect(await resolveVm(c, "web-1")).toMatchObject({ id: "aaaa-1111-2222-3333", label: "web-1", lookedUp: true });
    expect(await resolveVm(c, "192.0.2.10")).toMatchObject({ id: "aaaa-1111-2222-3333" });
  });

  it("raises not_found / ambiguous with candidates", async () => {
    const { ctx: c } = ctx({}, () => vms);
    await expect(resolveVm(c, "db")).rejects.toMatchObject({ kind: "not_found" });
    const err = (await resolveVm(c, "web").catch((e) => e)) as ResolveError;
    expect(err).toBeInstanceOf(ResolveError);
    expect(err.kind).toBe("ambiguous");
    expect(err.candidates.map((x) => x.name)).toEqual(["web-1", "web-10"]);
  });

  it("returns the lookup request in dry-run mode", async () => {
    const { ctx: c, urls } = ctx({ PARSPACK_DRY_RUN: "true" }, () => vms);
    const out = await resolveZone(c, "example.com");
    expect(out.kind).toBe("dry_run");
    expect(urls).toHaveLength(0);
  });

  it("resolves zones (subdomains to their zone), firewalls and PaaS apps", async () => {
    const { ctx: c } = ctx({}, (url) => {
      if (url.pathname.endsWith("/v1/zones")) return { data: [{ uuid: "123e4567-e89b-12d3-a456-426614174000", target_domain: "example.com" }] };
      if (url.pathname.endsWith("/v1/firewalls")) return { firewalls: [{ id: 7, name: "web" }], links: {}, meta: { total: 1 } };
      return { data: [{ kind: "Deployment", metadata: { name: "app-1", applicationName: "app-1", namespace: "ns", clusterId: 2 } }] };
    });
    expect(await resolveZone(c, "www.example.com")).toMatchObject({ id: "123e4567-e89b-12d3-a456-426614174000", label: "example.com" });
    expect(await resolveFirewall(c, "web")).toMatchObject({ id: "7" });
    expect(await resolveFirewall(c, "12")).toMatchObject({ id: "12", lookedUp: false });
    expect(await resolvePaasApp(c, "app-1")).toMatchObject({ details: { kind: "deployment", name: "app-1", namespace: "ns", clusterId: 2 } });
  });

  it("reports a denied lookup as blocked", async () => {
    const { ctx: c } = ctx({ PARSPACK_DENY_OPERATIONS: "server_list_all_vms" }, () => vms);
    await expect(resolveVm(c, "web-1")).rejects.toMatchObject({ kind: "blocked" });
  });
});
