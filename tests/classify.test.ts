import { describe, expect, it } from "vitest";
import { ARG_GATES, isBillable, isDestructive, isReadOnly } from "../src/classify.js";
import { cleanText, describeReturns } from "../scripts/generate.js";
import { createToolset } from "../src/tools.js";
import { config, mockFetch, op, operations } from "./helpers.js";

describe("classification edge cases", () => {
  it("keeps GETs with destructive-sounding names read-only, and flags GETs that change state", () => {
    for (const name of ["hosting_check_delete_cms", "paas_preview_a_restore", "paas_list_delete_reasons", "domain_get_domain_renew_periods"]) {
      expect(op(name), name).toMatchObject({ readOnly: true, destructive: false, billable: false });
    }
    for (const name of ["hosting_find_user_cms", "hosting_active_memcached_extension", "hosting_activate_retailer_hosts"]) {
      expect(op(name), name).toMatchObject({ method: "GET", readOnly: false, destructive: false });
    }
    for (const name of ["hosting_restore_backup", "hosting_suspend_retailer_hosts", "hosting_terminate_retailer_hosts"]) {
      expect(op(name), name).toMatchObject({ method: "GET", readOnly: false, destructive: true });
    }
  });

  it("flags non-obvious destructive operations", () => {
    // Retention limits: lowering them deletes backups / rollback images.
    expect(op("paas_set_the_backup_schedule_count").destructive).toBe(true);
    expect(op("paas_set_image_retention_limit").destructive).toBe(true);
    // A PUT named "delete", a POST that deletes, credential changes, certificate reissue.
    for (const name of ["paas_put_delete_an_application", "hosting_delete_cms", "hosting_change_host_password", "ssl_reissue_certificate_with_new_csr", "paas_sync_persistent_volumes"]) {
      expect(op(name).destructive, name).toBe(true);
    }
    // Disruptive but recoverable actions stay available by default.
    for (const name of ["paas_restart_a_pod", "paas_restart_an_application", "paas_power_on_an_application", "server_initiate_a_vm_action", "cdn_update_maintenance_mode"]) {
      expect(op(name).destructive, name).toBe(false);
    }
  });

  it("separates quotes from orders", () => {
    for (const name of ["hosting_modify_host_cost", "hosting_get_host_order_price", "hosting_get_convert_retailer_host_to_host_order_price", "domain_get_ir_domain_renew_periods", "hosting_check_bulk_promotion_code", "paas_claim_a_gift"]) {
      expect(op(name).billable, name).toBe(false);
    }
    for (const name of ["hosting_modify_host", "domain_retry_register_domain", "hosting_start_new_file_scan", "server_create_new_reserved_ip", "paas_change_replica_count"]) {
      expect(op(name).billable, name).toBe(true);
    }
  });

  it("heuristics behave on synthetic inputs", () => {
    const input = (name: string, method: "GET" | "POST" | "PUT" | "DELETE", tag = "X", path = "/x") => ({ name, method, path, tag });
    expect(isDestructive(input("x_delete_thing", "GET"))).toBe(false);
    expect(isDestructive(input("x_anything", "DELETE"))).toBe(true);
    expect(isDestructive(input("x_power_off_box", "PUT"))).toBe(true);
    expect(isDestructive(input("x_deleted_items_report", "POST"))).toBe(false); // word boundary
    expect(isBillable(input("x_place", "POST", "Orders"))).toBe(true);
    expect(isBillable(input("x_order_cost", "POST", "Orders"))).toBe(false); // quote
    expect(isBillable(input("x_create", "POST", "Other", "/v1/orders/new"))).toBe(true);
    expect(isBillable(input("x_list", "GET", "Orders"))).toBe(false);
    expect(isReadOnly(input("x_list", "GET"))).toBe(true);
    expect(isReadOnly(input("x_create", "POST"))).toBe(false);
  });

  it("gates reserved-IP unassign as destructive, while assign stays available", async () => {
    expect(ARG_GATES.server_initiate_a_reserved_ip_action).toEqual({ arg: "type", destructive: ["unassign"], billable: [] });
    const name = "server_initiate_a_reserved_ip_action";
    const tool = (env: Record<string, string>) => createToolset(operations, config(env)).tools.find((t) => t.name === name)!;
    expect(tool({}).inputSchema.properties!.type!.enum).toEqual(["assign"]);
    expect(tool({}).annotations.destructiveHint).toBe(false);
    expect(tool({ PARSPACK_ALLOW_DESTRUCTIVE: "true" }).inputSchema.properties!.type!.enum).toEqual(["assign", "unassign"]);
    expect(tool({ PARSPACK_ALLOW_DESTRUCTIVE: "true" }).annotations.destructiveHint).toBe(true);

    const mock = mockFetch();
    const tools = createToolset(operations, config({ PARSPACK_API_TOKEN: "tok_secret_123456" }), mock.fetch);
    const blocked = await tools.call(name, { reservedIp: "198.51.100.7", type: "unassign" });
    expect(blocked.isError).toBe(true);
    expect(blocked.content[0]!.text).toContain("PARSPACK_ALLOW_DESTRUCTIVE");
    expect((await tools.call(name, { reservedIp: "198.51.100.7", type: "assign", vm_id: "v" })).isError).toBeUndefined();
    expect(mock.calls).toHaveLength(1);
  });
});

describe("tool descriptions", () => {
  it("are clean, bounded and carry product, tag, method and path", () => {
    for (const o of operations) {
      expect(o.description.length, o.name).toBeLessThan(600);
      expect(o.description, o.name).toContain(`[${o.method} ${o.path}]`);
      expect(o.description, o.name).toContain(o.group);
      expect(o.description, o.name).not.toMatch(/\*\*|&[a-z]+;|<\/?[a-z]+[ >]|\s{2,}|```/i);
    }
  });

  it("name required params, what comes back, pagination and safety", () => {
    expect(op("server_initiate_a_vm_action").description).toContain("Required: id, type.");
    expect(op("server_list_all_vms").description).toContain("Returns a list under `vms` (paginated)");
    expect(op("server_list_all_vms").description).toContain("Paginated (page, per_page); parspack_list_all fetches every page.");
    expect(op("server_list_all_vms").pagination).toEqual({ page: "page", perPage: "per_page" });
    expect(op("domain_list_domains").pagination).toEqual({ page: "page", perPage: "perpage" });
    // Paging only visible in the response: the page argument is passed through.
    expect(op("ssl_list_all_ssl_orders").pagination).toEqual({ page: "page", perPage: "per_page" });
    expect(op("server_destroy_an_existing_vm").description).toContain("DESTRUCTIVE.");
    expect(op("domain_register_domain").description).toContain("BILLABLE (spends money).");
    expect(op("hosting_restore_backup").description).toContain("Has side effects despite GET.");
    expect(op("server_initiate_a_vm_action").description).toContain("Some type values are destructive or billable.");
    // The summary is not repeated when the description continues it.
    expect(op("cdn_index_access_log").description.startsWith("Index access logs for a specific zone.")).toBe(true);
  });

  it("put enums, defaults and examples into parameter descriptions", () => {
    const ttl = op("cdn_store_dns_record").inputSchema.properties.ttl!;
    expect(ttl.description).toContain("One of: 1, 2, 5");
    expect(ttl.description).toContain("(25 values)");
    expect(op("server_list_all_vms").inputSchema.properties.per_page!.description).toContain("Default is 20");
    expect(op("server_list_all_vms").inputSchema.properties.name!.description).toContain("Example: my-vm");
    // When the prose already lists the values, they are not repeated.
    const type = op("cdn_store_dns_record").inputSchema.properties.type!;
    expect(type.description).not.toContain("One of");
    expect(type.enum).toEqual(["A", "CNAME", "NS", "MX", "TXT", "SRV", "CAA"]);
  });

  it("cleanText strips HTML and markdown noise", () => {
    expect(cleanText("<aside>Note</aside>\nThis **endpoint** uses `<name>` and [docs](https://x.y).")).toBe("Note. This endpoint uses {name} and docs.");
    expect(cleanText("## Heading\n- one\n- two &amp; three &laquo;x&raquo;")).toBe("Heading: one two & three «x»");
    expect(cleanText("| a | b |\n|---|---|\n| 1 | 2 |")).toBe("a b 1 2");
    expect(cleanText(undefined)).toBe("");
  });

  it("describeReturns summarises response shapes", () => {
    expect(describeReturns({ success: true, data: [{ id: 1 }] })).toBe("a list under `data`");
    expect(describeReturns({ data: [], meta: { current_page: 1, last_page: 2 } })).toBe("a list under `data` (paginated)");
    expect(describeReturns({ data: [] }, "POST")).toBe("a status message");
    expect(describeReturns({ action: { id: 1, status: "x" } })).toBe("`action` (id, status)");
    expect(describeReturns({ success: true, message: "ok" })).toBe("a status message");
    expect(describeReturns({ data: { current_page: 1, data: [], last_page: 1 } })).toBe("a list under `data.data` (paginated)");
  });
});
