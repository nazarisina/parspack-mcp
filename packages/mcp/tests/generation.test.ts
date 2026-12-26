import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { ALL_OVERRIDE_NAMES, loadCatalog, PRODUCTS, type JsonSchema, type Product } from "@parspack/core";
import { generate } from "@parspack/core/generate";
import { VERSION } from "../src/version.js";
import { op, operations } from "./helpers.js";

const SPEC_PATH = new URL("../../core/specs/all-api.openapi.yaml", import.meta.url);
const spec = parse(readFileSync(SPEC_PATH, "utf8"), { maxAliasCount: -1 }) as Record<string, any>;
const METHODS = ["get", "post", "put", "patch", "delete", "head", "options", "trace"];

const EXPECTED_SERVER: Record<Product, string> = {
  server: "https://my.parspack.com/cserver",
  cdn: "https://my.parspack.com/cdnapi",
  ssl: "https://my.parspack.com/sslv2",
  domain: "https://my.parspack.com",
  hosting: "https://my.parspack.com",
  paas: "https://my.parspack.com/api/paas",
};
const GROUP_PRODUCT: Record<string, Product> = {
  "Cloud Server": "server",
  CDN: "cdn",
  SSL: "ssl",
  Domains: "domain",
  Hosting: "hosting",
  PaaS: "paas",
};

interface SpecOp {
  method: string;
  path: string;
  server: string;
  group: string;
  operationId: string;
}
const tagGroup = new Map<string, string>();
for (const group of spec["x-tagGroups"]) for (const tag of group.tags) tagGroup.set(tag, group.name);
const specOps: SpecOp[] = [];
for (const [path, item] of Object.entries<Record<string, any>>(spec.paths)) {
  for (const method of METHODS) {
    const o = item[method];
    if (!o) continue;
    specOps.push({
      method: method.toUpperCase(),
      path,
      server: (o.servers ?? item.servers ?? spec.servers)[0].url,
      group: tagGroup.get(o.tags[0])!,
      operationId: o.operationId,
    });
  }
}

describe("generation", () => {
  it("produces exactly one tool per spec operation (490, none skipped)", () => {
    expect(specOps).toHaveLength(490);
    expect(operations).toHaveLength(490);
    expect(loadCatalog().operationCount).toBe(490);
    for (const s of specOps) {
      const matches = operations.filter((o) => o.method === s.method && o.path === s.path);
      expect(matches, `${s.method} ${s.path}`).toHaveLength(1);
      expect(matches[0]!.operationId).toBe(s.operationId);
    }
  });

  it("the shipped catalog is what the generator produces from the bundled spec", () => {
    expect(generate().operations).toEqual(operations);
  });

  it("uses the per-operation server URL from the spec", () => {
    for (const s of specOps) {
      const generated = operations.find((o) => o.method === s.method && o.path === s.path)!;
      expect(generated.server, generated.name).toBe(s.server);
      expect(generated.product, generated.name).toBe(GROUP_PRODUCT[s.group]);
      expect(generated.server, generated.name).toBe(EXPECTED_SERVER[generated.product]);
    }
    expect(new Set(operations.map((o) => o.server))).toEqual(new Set(Object.values(EXPECTED_SERVER)));
  });

  it("has every product prefix, with the expected tool counts", () => {
    const counts = Object.fromEntries(PRODUCTS.map((p) => [p, operations.filter((o) => o.product === p).length]));
    expect(counts).toEqual({ server: 44, cdn: 108, ssl: 11, domain: 34, hosting: 162, paas: 131 });
    for (const o of operations) expect(o.name.startsWith(`${o.product}_`), o.name).toBe(true);
  });

  it("generates unique, valid tool names", () => {
    const names = operations.map((o) => o.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[a-z0-9_]{1,64}$/);
    expect(names).toContain("server_list_all_vms");
    expect(names).toContain("server_list_all_vm_sizes"); // acronym boundaries come from the summary
    expect(names).toContain("cdn_index_min_tls_version");
    expect(names).toContain("paas_list_backups"); // operationId "PaaS_listBackups"
    expect(names).toContain("hosting_list_backups");
    expect(names).toContain("paas_put_delete_an_application"); // summary differs -> operationId
  });

  it("builds well-formed input schemas", () => {
    const validKey = /^[a-zA-Z0-9_.-]{1,64}$/;
    const validTypes = new Set(["string", "integer", "number", "boolean", "object", "array"]);
    const walk = (schema: JsonSchema, where: string): void => {
      expect(JSON.stringify(schema), where).not.toContain("$ref");
      for (const t of [schema.type ?? []].flat()) expect(validTypes.has(t), `${where}: type ${t}`).toBe(true);
      if (schema.type === "array") expect(schema.items, where).toBeDefined();
      for (const r of schema.required ?? []) expect(schema.properties, `${where}: required ${r}`).toHaveProperty([r]);
      for (const [key, child] of Object.entries(schema.properties ?? {})) {
        expect(key, where).toMatch(validKey);
        walk(child, `${where}.${key}`);
      }
      if (schema.items) walk(schema.items, `${where}[]`);
    };
    for (const o of operations) {
      expect(o.inputSchema.type).toBe("object");
      walk(o.inputSchema, o.name);
      // Arguments and params describe the same set.
      expect(o.params.map((p) => p.name).sort(), o.name).toEqual(Object.keys(o.inputSchema.properties).sort());
      // Every path placeholder is a required path argument, and nothing else is a path argument.
      const placeholders = [...o.path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
      expect(o.params.filter((p) => p.in === "path").map((p) => p.wire).sort(), o.name).toEqual(placeholders.sort());
      for (const p of o.params) {
        if (p.in === "path") expect(p.required, `${o.name}.${p.name}`).toBe(true);
        if (p.required) expect(o.inputSchema.required, `${o.name}.${p.name}`).toContain(p.name);
        if (p.in === "body") expect(o.method, o.name).not.toBe("GET");
      }
      expect(o.security.length, o.name).toBeGreaterThan(0);
      expect(o.description, o.name).toContain(`[${o.method} ${o.path}]`);
      expect(o.description.length, o.name).toBeLessThan(600);
      expect(o.description, o.name).not.toMatch(/<[a-z/]/i);
    }
  });

  it("handles the spec's irregularities", () => {
    // "srv" is declared as a path parameter but is not in the URL template.
    expect(Object.keys(op("server_initiate_a_vm_action").inputSchema.properties)).not.toContain("srv");
    // GET with a documented JSON body: the fields become query parameters.
    expect(op("ssl_list_all_ssl_orders").params.find((p) => p.name === "per_page")?.in).toBe("query");
    // Body field repeating a path parameter under another spelling.
    expect(op("server_retrieve_an_action").mirrors).toEqual([{ body: "action_id", path: "actionId", type: "integer" }]);
    expect(Object.keys(op("server_retrieve_an_action").inputSchema.properties)).toEqual(["actionId"]);
    // Scribe bracket keys are folded into nested objects.
    const probe = op("paas_update_application_parameters").inputSchema.properties.readinessProbe!;
    expect(probe.type).toBe("object");
    expect(Object.keys(probe.properties!)).toEqual(expect.arrayContaining(["command", "port"]));
    // PaaS accepts a bearer token or an API key header; the namespace travels as a header.
    expect(op("paas_list_pods").security).toEqual([{ type: "bearer" }, { type: "apiKey", in: "header", name: "x-api-key" }]);
    expect(op("paas_list_pods").params.find((p) => p.name === "namespace")?.in).toBe("header");
    expect(op("server_list_all_vms").security).toEqual([{ type: "bearer" }]);
    expect(op("paas_charge_the_wallet").deprecated).toBe(true);
  });

  it("classifies destructive, billable and read-only operations", () => {
    for (const o of operations) {
      if (o.method === "DELETE") expect(o.destructive, o.name).toBe(true);
      if (o.readOnly) {
        expect(o.method, o.name).toBe("GET");
        expect(o.destructive || o.billable, o.name).toBe(false);
      }
    }
    const destructive = [
      "server_destroy_an_existing_vm",
      "server_reset_vm_password_using_otp",
      "cdn_destroy_cache",
      "cdn_destroy_service",
      "ssl_reissue_certificate_with_new_csr",
      "hosting_restore_backup", // a GET
      "hosting_terminate_retailer_hosts", // a GET
      "hosting_reset_host",
      "hosting_delete_cms", // a POST
      "paas_put_delete_an_application", // a PUT
      "paas_power_off_an_application",
      "paas_restore_a_backup",
    ];
    for (const name of destructive) expect(op(name).destructive, name).toBe(true);
    // GETs whose names contain a destructive word are still read-only.
    for (const name of ["hosting_check_delete_cms", "paas_list_delete_reasons", "paas_preview_a_restore"]) {
      expect(op(name).destructive, name).toBe(false);
      expect(op(name).readOnly, name).toBe(true);
    }
    expect(op("hosting_restore_backup").readOnly).toBe(false);
    expect(op("hosting_activate_retailer_hosts").readOnly).toBe(false);

    const billable = [
      "server_create_a_new_vm",
      "cdn_order",
      "ssl_create_a_new_ssl_order",
      "domain_register_domain",
      "domain_renew_domain",
      "hosting_create_host_order",
      "hosting_generate_host_invoices",
      "paas_create_an_application",
      "paas_charge_the_wallet",
    ];
    for (const name of billable) expect(op(name).billable, name).toBe(true);
    // Quotes, pricing and processing of an existing order do not spend money.
    const free = [
      "hosting_modify_host_cost",
      "hosting_daily_backup_order_cost",
      "hosting_check_bulk_promotion_code",
      "hosting_get_host_order_price",
      "hosting_show_host_pricing",
      "domain_show_tld_pricing",
      "ssl_process_ssl_order_complete_workflow",
      "cdn_index_order_packages",
    ];
    for (const name of free) expect(op(name).billable, name).toBe(false);

    expect(operations.filter((o) => o.destructive)).toHaveLength(71);
    expect(operations.filter((o) => o.billable)).toHaveLength(31);
    expect(operations.filter((o) => o.readOnly)).toHaveLength(229);
  });

  it("override lists only name operations that exist", () => {
    const names = new Set(operations.map((o) => o.name));
    for (const name of ALL_OVERRIDE_NAMES) expect(names.has(name), name).toBe(true);
  });

  it("keeps version.ts in sync with package.json", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    expect(VERSION).toBe(pkg.version);
    expect(pkg.name).toBe("parspack-mcp");
    expect(pkg.bin).toEqual({ "parspack-mcp": "dist/index.js" });
    // The operation catalog is bundled into dist; @parspack/core is never a runtime dependency.
    expect(pkg.files).toEqual(expect.arrayContaining(["dist"]));
    expect(Object.keys(pkg.dependencies ?? {})).not.toContain("@parspack/core");
  });
});
