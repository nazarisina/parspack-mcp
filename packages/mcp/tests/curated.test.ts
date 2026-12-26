import { describe, expect, it } from "vitest";
import { extractList, pageInfo } from "../src/curated.js";
import { createToolset } from "../src/tools.js";
import { config, mockFetch, operations, type RecordedCall } from "./helpers.js";

const TOKEN = "tok_secret_123456";
const ZONE = "123e4567-e89b-12d3-a456-426614174000";
const parse = (result: { content: { text: string }[] }): any => JSON.parse(result.content[0]!.text);

const vm = (id: string, name: string, ip: string, status = "active") => ({
  id,
  name,
  status,
  memory: 2048,
  vcpus: 1,
  disk: 50,
  size_slug: "g1",
  region: { slug: "frankfurt", name: "Frankfurt" },
  image: { name: "Ubuntu 24.04" },
  networks: { v4: [{ ip_address: ip, type: "public" }, { ip_address: "10.0.0.5", type: "private" }], v6: [] },
});

/** A fake Parspack account: answers by path, records every call. */
function account(overrides: Record<string, (call: RecordedCall) => Response> = {}) {
  const dns: { host: string; type: string; ttl: number; proxy: string | null; records: { content: string }[] }[] = [
    { host: "@", type: "A", ttl: 3600, proxy: "cdn-smart-caching", records: [{ content: "192.0.2.1" }] },
    { host: "www", type: "A", ttl: 600, proxy: "direct", records: [{ content: "192.0.2.1" }, { content: "192.0.2.2" }] },
  ];
  const routes: Record<string, (call: RecordedCall) => Response> = {
    "/cserver/api/public/v1/vms": (call) =>
      call.url.searchParams.get("page") === "2"
        ? Response.json({ vms: [vm("cccc-3333", "web-2", "192.0.2.30")], links: { pages: { first: "p1", prev: "p1" } }, meta: { total: 3 } })
        : Response.json({
            vms: [vm("aaaa-1111", "web-1", "192.0.2.10"), vm("bbbb-2222", "db-1", "192.0.2.20", "off")],
            links: { pages: { next: "https://x/vms?page=2", last: "https://x/vms?page=2" } },
            meta: { total: 3 },
          }),
    "/cserver/api/public/v1/reserved_ips": () =>
      Response.json({ reserved_ips: [{ ip: "198.51.100.7", vm: vm("aaaa-1111", "web-1", "192.0.2.10") }], links: {}, meta: { total: 1 } }),
    "/cdnapi/external/api/v1/zones": () =>
      Response.json({
        success: true,
        data: [
          { id: "Q5", uuid: ZONE, target_domain: "example.com", status: "active", plan: "free", expire_at: "2027-01-01" },
          { id: "R6", uuid: "123e4567-e89b-12d3-a456-426614174001", target_domain: "shop.example.org", status: "active", plan: "standard" },
        ],
      }),
    [`/cdnapi/external/api/v2/zones/${ZONE}/dns-records`]: (call) => {
      if (call.method === "GET") return Response.json({ success: true, data: dns.map((d) => ({ zone: "example.com", ...d })) });
      return Response.json({ success: true, message: "Operation finished successfully.", data: [] });
    },
    "/api/chost/v1/domains/domain/list": () =>
      Response.json({
        data: [{ id: "d1", domain: "example.com", status: "Active", expirydate: "2027-03-01", regtype: "Register" }],
        links: { next: "" },
        meta: { current_page: 1, last_page: 1, total: 1 },
      }),
    "/api/chost/v1/hosting/hosts": () => Response.json({ message: "This action is unauthorized." }, { status: 403 }),
    "/api/paas/public/v2/all-application-services": () =>
      Response.json({
        success: true,
        data: [
          { kind: "DeploymentConfig", metadata: { name: "n8n-1", applicationName: "n8n-1", namespace: "ns", templateSlug: "n8n" }, status: { phase: "Running", ready: true, replicas: 1 } },
          { kind: "DeploymentConfig", metadata: { name: "n8n-1-runner", applicationName: "n8n-1", namespace: "ns" }, status: { phase: "Running", ready: true, replicas: 1 } },
        ],
      }),
    "/sslv2/api/public/v1/order/index": () =>
      Response.json({ message: "success", code: 200, data: { current_page: 1, data: [{ id: "o1", domain: "example.com", status: "active" }], last_page: 1, total: 1 } }),
    ...overrides,
  };
  return mockFetch((call) => {
    const route = routes[call.url.pathname];
    return route ? route(call) : Response.json({ message: `no route for ${call.url.pathname}` }, { status: 404 });
  });
}

const toolset = (env: Record<string, string> = {}, mock = account()) => ({
  mock,
  tools: createToolset(operations, config({ PARSPACK_API_TOKEN: TOKEN, ...env }), { fetch: mock.fetch, sleep: async () => {} }),
});

describe("list helpers", () => {
  it("finds the list in the response shapes the APIs use", () => {
    expect(extractList([1, 2])).toEqual({ items: [1, 2], key: "" });
    expect(extractList({ success: true, data: [1] })).toEqual({ items: [1], key: "data" });
    expect(extractList({ data: { current_page: 1, data: [1] } })).toEqual({ items: [1], key: "data.data" });
    expect(extractList({ data: { records: [1], total: 1 } })).toEqual({ items: [1], key: "data.records" });
    expect(extractList({ vms: [1], links: {}, meta: {} })).toEqual({ items: [1], key: "vms" });
    expect(extractList({ data: { id: 1 } })).toBeUndefined();
  });

  it("reads Laravel and DigitalOcean-style paging metadata", () => {
    expect(pageInfo({ meta: { current_page: 1, last_page: 3, total: 50 } })).toEqual({ hasMore: true, total: 50 });
    expect(pageInfo({ data: { current_page: 2, last_page: 2, data: [] } })).toEqual({ hasMore: false });
    expect(pageInfo({ links: { pages: { next: "u" } }, meta: { total: 9 } })).toEqual({ hasMore: true, total: 9 });
    expect(pageInfo({ links: { pages: {} } })).toEqual({ hasMore: false });
    expect(pageInfo({ next_page_url: null })).toEqual({ hasMore: false });
    expect(pageInfo({ data: [] })).toEqual({});
  });
});

describe("parspack_account_overview", () => {
  it("summarises every product and tolerates per-product failures", async () => {
    const { tools, mock } = toolset();
    const result = await tools.call("parspack_account_overview", {});
    expect(result.isError).toBeUndefined();
    const out = parse(result);
    expect(out.products.server).toMatchObject({ status: "ok", count: 3 });
    expect(out.products.server.items[0]).toMatchObject({ id: "aaaa-1111", name: "web-1", public_ipv4: ["192.0.2.10"], region: "frankfurt" });
    expect(out.products.cdn).toMatchObject({ status: "ok", count: 2 });
    expect(out.products.cdn.items[0]).toMatchObject({ uuid: ZONE, domain: "example.com" });
    expect(out.products.domain).toMatchObject({ status: "ok", count: 1 });
    expect(out.products.ssl).toMatchObject({ status: "ok", count: 1 });
    expect(out.products.paas).toMatchObject({ status: "ok", count: 1, deployments: 2 }); // runner row is not an application
    expect(out.products.hosting).toMatchObject({ status: "error", http_status: 403 });
    expect(out.products.hosting.error).toContain("Permission denied");
    expect(out.errors).toBe(1);
    expect(out.summary).toContain("Cloud Server: 3 VMs");
    expect(out.summary).toContain("Hosting: error (HTTP 403)");
    expect(mock.calls.every((c) => c.method === "GET")).toBe(true);
    expect(mock.calls.every((c) => c.headers.Authorization === `Bearer ${TOKEN}`)).toBe(true);
  });

  it("skips products that are not enabled and honours the products argument", async () => {
    const { tools, mock } = toolset({ PARSPACK_PRODUCTS: "server,cdn" });
    const out = parse(await tools.call("parspack_account_overview", { products: ["server", "hosting"], max_items: 0 }));
    expect(out.products.server).toMatchObject({ status: "ok", count: 3 });
    expect(out.products.server.items).toBeUndefined();
    expect(out.products.hosting).toMatchObject({ status: "skipped" });
    expect(out.products.cdn).toBeUndefined();
    expect(mock.calls).toHaveLength(1);
  });

  it("is available in read-only mode", async () => {
    const { tools } = toolset({ PARSPACK_READ_ONLY: "true" });
    expect(tools.tools.map((t) => t.name)).toContain("parspack_account_overview");
  });
});

describe("parspack_list_all", () => {
  it("follows pages until the API says there are no more", async () => {
    const { tools, mock } = toolset();
    const out = parse(await tools.call("parspack_list_all", { operation: "server_list_all_vms", per_page: 2 }));
    expect(out).toMatchObject({ operation: "server_list_all_vms", pages_fetched: 2, item_count: 3, complete: true, list_key: "vms", total_reported: 3 });
    expect(out.items.map((v: any) => v.name)).toEqual(["web-1", "db-1", "web-2"]);
    expect(mock.calls.map((c) => c.url.searchParams.get("page"))).toEqual(["1", "2"]);
    expect(mock.calls[0]!.url.searchParams.get("per_page")).toBe("2");
  });

  it("stops at max_pages and says where to continue", async () => {
    const { tools } = toolset();
    const out = parse(await tools.call("parspack_list_all", { operation: "server_list_all_vms", max_pages: 1 }));
    expect(out).toMatchObject({ pages_fetched: 1, item_count: 2, complete: false, next_page: 2 });
    expect(out.hint).toContain("page=2");
  });

  it("stops when the API ignores the page parameter", async () => {
    const { tools, mock } = toolset({}, account({
      "/cserver/api/public/v1/actions": () => Response.json({ actions: [{ id: 1 }, { id: 2 }] }),
    }));
    const out = parse(await tools.call("parspack_list_all", { operation: "server_list_actions" }));
    expect(out).toMatchObject({ item_count: 2, complete: true });
    expect(out.note).toContain("same page");
    expect(mock.calls).toHaveLength(2);
  });

  it("calls an operation without paging once", async () => {
    const { tools, mock } = toolset();
    const out = parse(await tools.call("parspack_list_all", { operation: "cdn_get_service_list" }));
    expect(out).toMatchObject({ paginated: false, item_count: 2, complete: true });
    expect(mock.calls).toHaveLength(1);
  });

  it("only runs side-effect-free GET operations that are enabled", async () => {
    const { tools, mock } = toolset({ PARSPACK_PRODUCTS: "server,hosting" });
    expect((await tools.call("parspack_list_all", { operation: "server_create_a_new_firewall" })).isError).toBe(true);
    const mutating = await tools.call("parspack_list_all", { operation: "hosting_restore_backup", arguments: { host_id: "h", backup_id: "b" } });
    expect(mutating.isError).toBe(true);
    expect(mutating.content[0]!.text).toContain("side effects");
    const disabled = await tools.call("parspack_list_all", { operation: "cdn_get_service_list" });
    expect(disabled.content[0]!.text).toContain("PARSPACK_PRODUCTS");
    expect((await tools.call("parspack_list_all", { operation: "nope" })).isError).toBe(true);
    expect(mock.calls).toHaveLength(0);
  });

  it("drops items to stay under the response size cap", async () => {
    const big = Array.from({ length: 400 }, (_, i) => ({ id: i, name: `zone-${i}`, padding: "x".repeat(50) }));
    const { tools } = toolset({ PARSPACK_MAX_RESPONSE_CHARS: "5000" }, account({ "/cdnapi/external/api/v1/zones": () => Response.json({ data: big }) }));
    const result = await tools.call("parspack_list_all", { operation: "cdn_get_service_list" });
    expect(result.content[0]!.text.length).toBeLessThanOrEqual(5200);
    const out = parse(result);
    expect(out.item_count).toBe(400);
    expect(out.items_truncated.fetched).toBe(400);
    expect(out.items.length).toBeLessThan(400);
  });
});

describe("parspack_wait_for_action", () => {
  function clocked(statuses: string[], path = "/cserver/api/public/v1/actions/77") {
    let now = 0;
    let i = 0;
    const mock = account({ [path]: () => Response.json({ action: { id: 77, status: statuses[Math.min(i++, statuses.length - 1)] } }) });
    const tools = createToolset(operations, config({ PARSPACK_API_TOKEN: TOKEN }), {
      fetch: mock.fetch,
      sleep: async (ms) => {
        now += ms;
      },
      now: () => now,
    });
    return { tools, mock, elapsed: () => now };
  }

  it("polls until the action completes", async () => {
    const { tools, mock, elapsed } = clocked(["in-progress", "running", "completed"]);
    const out = parse(await tools.call("parspack_wait_for_action", { action_id: 77, poll_interval_seconds: 2 }));
    expect(out).toMatchObject({ outcome: "completed", status: "completed", polls: 3, operation: "server_retrieve_an_action" });
    expect(out.status_history).toEqual(["in-progress", "running", "completed"]);
    expect(mock.calls).toHaveLength(3);
    expect(elapsed()).toBe(4000);
  });

  it("reports errored actions and timeouts", async () => {
    const errored = parse(await clocked(["running", "errored"]).tools.call("parspack_wait_for_action", { action_id: 77 }));
    expect(errored.outcome).toBe("errored");
    const slow = clocked(["running"]);
    const timeout = parse(await slow.tools.call("parspack_wait_for_action", { action_id: 77, timeout_seconds: 10, poll_interval_seconds: 3 }));
    expect(timeout.outcome).toBe("timeout");
    expect(timeout.hint).toContain("again");
    expect(slow.elapsed()).toBeLessThanOrEqual(10_000);
  });

  it("uses the VM and reserved-IP action endpoints", async () => {
    const vmAction = clocked(["completed"], "/cserver/api/public/v1/vms/aaaa-1111/actions/77");
    expect(parse(await vmAction.tools.call("parspack_wait_for_action", { action_id: "77", vm_id: "aaaa-1111" })).outcome).toBe("completed");
    const ipAction = clocked(["completed"], "/cserver/api/public/v1/reserved_ips/198.51.100.7/actions/77");
    const out = parse(await ipAction.tools.call("parspack_wait_for_action", { action_id: 77, reserved_ip: "198.51.100.7" }));
    expect(out).toMatchObject({ outcome: "completed", operation: "server_retrieve_a_reserved_ip_action" });
    const missing = await vmAction.tools.call("parspack_wait_for_action", { action_id: 99 });
    expect(missing.isError).toBe(true);
    expect(missing.content[0]!.text).toContain("HTTP 404");
  });
});

describe("parspack_find_vm and parspack_find_zone", () => {
  it("finds VMs by name, partial name, id and IP across pages", async () => {
    const { tools } = toolset();
    const byName = parse(await tools.call("parspack_find_vm", { query: "WEB-2" }));
    expect(byName).toMatchObject({ match_count: 1, vms_scanned: 3, complete: true });
    expect(byName.matches[0]).toMatchObject({ match: "name", vm: { id: "cccc-3333" } });
    const partial = parse(await tools.call("parspack_find_vm", { query: "web" }));
    expect(partial.matches.map((m: any) => m.vm.name)).toEqual(["web-1", "web-2"]);
    expect(parse(await tools.call("parspack_find_vm", { query: "192.0.2.20" })).matches[0]).toMatchObject({ match: "ip", vm: { name: "db-1" } });
    expect(parse(await tools.call("parspack_find_vm", { query: "bbbb-2222" })).matches[0].match).toBe("id");
    const reserved = parse(await tools.call("parspack_find_vm", { query: "198.51.100.7" }));
    expect(reserved.matches[0]).toMatchObject({ match: "reserved_ip", vm: { name: "web-1" } });
    expect(parse(await tools.call("parspack_find_vm", { query: "nothing-like-this" })).match_count).toBe(0);
  });

  it("resolves a domain, subdomain or URL to its zone", async () => {
    const { tools } = toolset();
    expect(parse(await tools.call("parspack_find_zone", { query: "example.com" }))).toMatchObject({ zone_uuid: ZONE, match_count: 1 });
    const sub = parse(await tools.call("parspack_find_zone", { query: "https://www.Example.com/path?q=1" }));
    expect(sub).toMatchObject({ zone_uuid: ZONE });
    expect(sub.matches[0].match).toBe("parent_zone");
    expect(parse(await tools.call("parspack_find_zone", { query: ZONE })).matches[0].match).toBe("uuid");
    const none = parse(await tools.call("parspack_find_zone", { query: "unknown.net" }));
    expect(none.match_count).toBe(0);
    expect(none.zone_uuid).toBeUndefined();
  });
});

describe("parspack_upsert_dns_record", () => {
  const writes = (calls: RecordedCall[]) => calls.filter((c) => c.method !== "GET").map((c) => ({ method: c.method, body: c.body }));

  it("creates a record that does not exist yet, resolving the zone by domain", async () => {
    const { tools, mock } = toolset();
    const out = parse(await tools.call("parspack_upsert_dns_record", { zone: "example.com", host: "api", type: "A", content: "192.0.2.50" }));
    expect(out).toMatchObject({ action: "created", zone_uuid: ZONE, ttl: 3600, proxy: "direct" });
    expect(writes(mock.calls)).toEqual([
      { method: "POST", body: { host: "api", type: "A", ttl: 3600, proxy: "direct", record: { content: "192.0.2.50" } } },
    ]);
  });

  it("updates existing records, keeping their TTL and proxy mode", async () => {
    const { tools, mock } = toolset();
    const out = parse(await tools.call("parspack_upsert_dns_record", { zone: ZONE, host: "@", type: "A", records: [{ content: "192.0.2.9" }] }));
    expect(out).toMatchObject({ action: "updated", previous_records: [{ content: "192.0.2.1" }] });
    expect(writes(mock.calls)).toEqual([
      { method: "PUT", body: { host: "@", type: "A", ttl: 3600, proxy: "cdn-smart-caching", records: [{ content: "192.0.2.9" }] } },
    ]);
    expect(mock.calls.some((c) => c.url.pathname.endsWith("/zones"))).toBe(false); // a uuid needs no lookup
  });

  it("leaves identical records alone and appends only missing values", async () => {
    const { tools, mock } = toolset();
    const same = parse(await tools.call("parspack_upsert_dns_record", { zone: ZONE, host: "www", type: "A", records: [{ content: "192.0.2.2" }, { content: "192.0.2.1" }] }));
    expect(same.action).toBe("unchanged");
    const appended = parse(await tools.call("parspack_upsert_dns_record", { zone: ZONE, host: "www", type: "A", mode: "append", records: [{ content: "192.0.2.1" }, { content: "192.0.2.3" }] }));
    expect(appended.action).toBe("appended");
    expect(writes(mock.calls)).toEqual([
      { method: "POST", body: { host: "www", type: "A", ttl: 600, proxy: "direct", record: { content: "192.0.2.3" } } },
    ]);
  });

  it("grows a record set with update + store", async () => {
    const { tools, mock } = toolset();
    await tools.call("parspack_upsert_dns_record", { zone: ZONE, host: "@", type: "A", ttl: 300, records: [{ content: "192.0.2.1" }, { content: "192.0.2.5" }] });
    expect(writes(mock.calls).map((w) => w.method)).toEqual(["PUT", "POST"]);
    expect(writes(mock.calls)[0]!.body).toMatchObject({ ttl: 300, records: [{ content: "192.0.2.1" }] });
  });

  it("needs destructive operations to shrink a record set", async () => {
    const blocked = toolset();
    const result = await blocked.tools.call("parspack_upsert_dns_record", { zone: ZONE, host: "www", type: "A", content: "192.0.2.1" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("PARSPACK_ALLOW_DESTRUCTIVE");
    expect(writes(blocked.mock.calls)).toEqual([]);

    const allowed = toolset({ PARSPACK_ALLOW_DESTRUCTIVE: "true" });
    expect(allowed.tools.tools.find((t) => t.name === "parspack_upsert_dns_record")!.annotations.destructiveHint).toBe(true);
    const out = parse(await allowed.tools.call("parspack_upsert_dns_record", { zone: ZONE, host: "www", type: "A", content: "192.0.2.1" }));
    expect(out.action).toBe("replaced");
    expect(writes(allowed.mock.calls)).toEqual([
      { method: "DELETE", body: { host: "www", type: "A", record: { content: "192.0.2.2" } } },
      { method: "PUT", body: { host: "www", type: "A", ttl: 600, proxy: "direct", records: [{ content: "192.0.2.1" }] } },
    ]);
  });

  it("is not registered in read-only mode, and validates its input", async () => {
    const readOnly = toolset({ PARSPACK_READ_ONLY: "true" });
    expect(readOnly.tools.tools.map((t) => t.name)).not.toContain("parspack_upsert_dns_record");
    const refused = await readOnly.tools.call("parspack_upsert_dns_record", { zone: ZONE, host: "@", type: "A", content: "1.2.3.4" });
    expect(refused.isError).toBe(true);
    expect(refused.content[0]!.text).toContain("PARSPACK_READ_ONLY");

    const { tools, mock } = toolset();
    expect((await tools.call("parspack_upsert_dns_record", { zone: ZONE, host: "@", type: "AAAA", content: "::1" })).isError).toBe(true);
    expect((await tools.call("parspack_upsert_dns_record", { zone: ZONE, host: "@", type: "A" })).isError).toBe(true);
    expect((await tools.call("parspack_upsert_dns_record", { zone: ZONE, host: "@", type: "A", content: "1.2.3.4", ttl: 7 })).isError).toBe(true);
    expect((await tools.call("parspack_upsert_dns_record", { zone: "nope.example", host: "@", type: "A", content: "1.2.3.4" })).isError).toBe(true);
    expect(writes(mock.calls)).toEqual([]);
  });

  it("in writes-only dry-run mode reads for real and returns the planned writes", async () => {
    const { tools, mock } = toolset({ PARSPACK_DRY_RUN: "writes" });
    const out = parse(await tools.call("parspack_upsert_dns_record", { zone: "example.com", host: "api", type: "A", content: "192.0.2.50" }));
    expect(out.dry_run).toBe(true);
    expect(out.planned_requests[0]).toMatchObject({ method: "POST", body: { host: "api", record: { content: "192.0.2.50" } } });
    expect(out.planned_requests[0].headers.Authorization).toBe("Bearer [REDACTED]");
    expect(writes(mock.calls)).toEqual([]);
    expect(mock.calls.length).toBeGreaterThan(0); // the reads were sent
  });
});

describe("curated tool gating", () => {
  it("registers curated tools only when the operations they need are enabled", () => {
    const names = (env: Record<string, string>) => createToolset(operations, config(env)).tools.map((t) => t.name).filter((n) => n.startsWith("parspack_"));
    expect(names({ PARSPACK_PRODUCTS: "ssl" })).toEqual(["parspack_account_overview", "parspack_list_all"]);
    expect(names({ PARSPACK_PRODUCTS: "server" })).toEqual(["parspack_account_overview", "parspack_list_all", "parspack_wait_for_action", "parspack_find_vm"]);
    expect(names({ PARSPACK_PRODUCTS: "cdn" })).toEqual(["parspack_account_overview", "parspack_list_all", "parspack_find_zone", "parspack_upsert_dns_record"]);
  });

  it("explains why an unregistered curated tool is unavailable", async () => {
    const tools = createToolset(operations, config({ PARSPACK_PRODUCTS: "ssl" }));
    const result = await tools.call("parspack_find_vm", { query: "x" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("server_list_all_vms");
    expect(result.content[0]!.text).toContain("PARSPACK_PRODUCTS");
  });
});
