/**
 * Curated logic shared by the MCP server and the CLI: account overview,
 * auto-pagination, waiting for actions, VM / zone lookups, DNS upsert and the
 * name resolvers. Every scenario runs against a routed mock fetch.
 */
import { describe, expect, it } from "vitest";
import {
  accountOverview,
  extractList,
  findVms,
  findZone,
  listAll,
  listAllPages,
  loadConfig,
  normalizeDomain,
  operationsByName,
  pageInfo,
  resolveDomain,
  ResolveError,
  resolveFirewall,
  resolveHost,
  resolvePaasApp,
  resolveSshKey,
  resolveVm,
  resolveZone,
  resolveZoneUuid,
  upsertDnsRecord,
  vmNameById,
  vmSummary,
  waitForAction,
  type CuratedContext,
  type Env,
  type FetchLike,
} from "../src/index.js";

const TOKEN = "curated_token_0123456789";
const ZONE = "123e4567-e89b-12d3-a456-426614174000";

interface Call {
  method: string;
  url: URL;
  body: any;
}
type Handler = (call: Call) => unknown;

/** Routes by "METHOD /path-suffix" or "/path-suffix"; the longest matching suffix wins. */
function setup(table: Record<string, Handler>, env: Env = {}) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    const call: Call = { method: String(init.method), url: new URL(url), body: typeof init.body === "string" ? JSON.parse(init.body) : undefined };
    calls.push(call);
    let best: { len: number; h: Handler } | undefined;
    for (const [key, h] of Object.entries(table)) {
      const m = /^(?:(GET|POST|PUT|DELETE) )?(\/.*)$/.exec(key)!;
      if ((m[1] && m[1] !== call.method) || !call.url.pathname.endsWith(m[2]!)) continue;
      const len = m[2]!.length + (m[1] ? 1 : 0);
      if (!best || len > best.len) best = { len, h };
    }
    if (!best) return Response.json({ message: "not found" }, { status: 404 });
    const out = best.h(call);
    return out instanceof Response ? out : Response.json(out);
  };
  let clock = 0;
  const sleeps: number[] = [];
  const ctx: CuratedContext = {
    config: loadConfig({ PARSPACK_API_TOKEN: TOKEN, PARSPACK_MAX_RETRIES: "0", ...env }),
    byName: operationsByName(),
    deps: {
      fetch,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      now: () => clock,
    },
  };
  return { ctx, calls, sleeps };
}

const vm = (id: string, name: string, ip: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  status: "active",
  vcpus: 1,
  memory: 1024,
  disk: 25,
  size_slug: "g1",
  region: { slug: "thr1" },
  image: { name: "Ubuntu" },
  networks: { v4: [{ ip_address: ip, type: "public" }, { ip_address: "10.0.0.5", type: "private" }], v6: [{ ip_address: "2001:db8::1" }] },
  ...extra,
});
const ZONES = { data: [{ uuid: ZONE, target_domain: "example.com", status: "active", plan: "free" }, { uuid: "223e4567-e89b-12d3-a456-426614174000", target_domain: "shop.example.com" }, { uuid: "323e4567-e89b-12d3-a456-426614174000", target_domain: "other.org" }] };

// ------------------------------------------------------------------ helpers

describe("list extraction and paging metadata", () => {
  it("finds the list in the usual envelopes", () => {
    expect(extractList([1])).toEqual({ items: [1], key: "" });
    expect(extractList({ data: [1] })).toEqual({ items: [1], key: "data" });
    expect(extractList({ data: { data: [2] } })).toEqual({ items: [2], key: "data.data" });
    expect(extractList({ data: { hosts: [3], meta: {} } })).toEqual({ items: [3], key: "data.hosts" });
    expect(extractList({ vms: [4], links: [], errors: [] })).toEqual({ items: [4], key: "vms" });
    expect(extractList({ a: [1], b: [2] })).toBeUndefined();
    expect(extractList("text")).toBeUndefined();
  });

  it("reads Laravel / DigitalOcean paging metadata", () => {
    expect(pageInfo({ meta: { current_page: 1, last_page: 3, total: "30" } })).toEqual({ hasMore: true, total: 30 });
    expect(pageInfo({ data: { current_page: 3, last_page: 3 } })).toEqual({ hasMore: false });
    expect(pageInfo({ links: { pages: { next: "x" } }, meta: { total: 5 } })).toEqual({ hasMore: true, total: 5 });
    expect(pageInfo({ links: { next: null } })).toEqual({ hasMore: false });
    expect(pageInfo({ next_page_url: "u" })).toEqual({ hasMore: true });
    expect(pageInfo({ total: 9 })).toEqual({ total: 9 });
    expect(pageInfo([])).toEqual({});
  });

  it("normalizes domains from URLs", () => {
    expect(normalizeDomain(" HTTPS://WWW.Example.com:8443/path?q#f ")).toBe("www.example.com");
    expect(normalizeDomain("example.com.")).toBe("example.com");
  });

  it("summarizes VMs with their addresses", () => {
    expect(vmSummary(vm("a", "web", "192.0.2.1", { locked: true }))).toMatchObject({ public_ipv4: ["192.0.2.1"], private_ipv4: ["10.0.0.5"], ipv6: ["2001:db8::1"], locked: true, size: "g1", region: "thr1" });
    expect(vmSummary("x")).toEqual({ value: "x" });
  });
});

// --------------------------------------------------------------- list all

describe("listAll / listAllPages", () => {
  const vmsOp = operationsByName().get("server_list_all_vms")!;

  it("follows meta.last_page and merges items", async () => {
    const { ctx, calls } = setup({ "/vms": (c) => ({ vms: [vm(`id${c.url.searchParams.get("page")}`, "n", "1.1.1.1")], meta: { current_page: Number(c.url.searchParams.get("page")), last_page: 3, total: 3 } }) });
    const out = await listAllPages(ctx, { operation: "server_list_all_vms", perPage: 50 });
    expect(out).toMatchObject({ status: "ok", result: { pages_fetched: 3, item_count: 3, total_reported: 3, complete: true, list_key: "vms" } });
    expect(calls.map((c) => c.url.searchParams.get("page"))).toEqual(["1", "2", "3"]);
    expect(calls[0]!.url.searchParams.get("per_page")).toBe("50");
  });

  it("stops at max_pages with a hint to continue", async () => {
    const { ctx } = setup({ "/vms": () => ({ vms: [Math.random()], links: { pages: { next: "more" } } }) });
    const out = await listAllPages(ctx, { operation: "server_list_all_vms", maxPages: 2 });
    expect(out).toMatchObject({ status: "ok", result: { pages_fetched: 2, complete: false, next_page: 3 } });
    expect((out as any).result.hint).toContain("arguments.page=3");
  });

  it("detects an API that ignores the page parameter", async () => {
    const { ctx } = setup({ "/vms": () => ({ vms: [1, 2], links: { next: "x" } }) });
    const out = await listAll(ctx, vmsOp, {}, 10);
    expect(out).toMatchObject({ ok: true, pages: 1, complete: true });
    expect(out.note).toMatch(/same page twice/);
  });

  it("uses the total, then the page size, when there is no next-page metadata", async () => {
    const byTotal = setup({ "/vms": (c) => ({ vms: [c.url.searchParams.get("page")], total: 2 }) });
    expect((await listAll(byTotal.ctx, vmsOp, {}, 10)).pages).toBe(2);
    const bySize = setup({ "/vms": (c) => ({ vms: c.url.searchParams.get("page") === "1" ? [1, 2] : [3] }) });
    expect((await listAll(bySize.ctx, vmsOp, { per_page: 2 }, 10)).items).toEqual([1, 2, 3]);
  });

  it("stops at an empty page and keeps the partial result when a later page fails", async () => {
    const empty = setup({ "/vms": (c) => ({ vms: c.url.searchParams.get("page") === "1" ? [1] : [] }) });
    expect(await listAll(empty.ctx, vmsOp, {}, 10)).toMatchObject({ items: [1], complete: true, pages: 2 });
    const failing = setup({ "/vms": (c) => (c.url.searchParams.get("page") === "1" ? { vms: [1], links: { next: "x" } } : Response.json({}, { status: 500 })) });
    const out = await listAllPages(failing.ctx, { operation: "server_list_all_vms" });
    expect(out).toMatchObject({ status: "ok", result: { item_count: 1, complete: false, next_page: 2 } });
    expect((out as any).result.error).toContain("HTTP 500");
  });

  it("returns a response without a list as raw, and reports a first-page failure", async () => {
    const raw = setup({ "/vms": () => ({ hello: "world" }) });
    expect(await listAllPages(raw.ctx, { operation: "server_list_all_vms" })).toMatchObject({ status: "ok", result: { raw: { hello: "world" }, item_count: 0 } });
    const down = setup({ "/vms": () => Response.json({ message: "no" }, { status: 403 }) });
    expect(await listAllPages(down.ctx, { operation: "server_list_all_vms" })).toMatchObject({ status: "error", httpStatus: 403 });
  });

  it("refuses unknown, non-GET, side-effect GET and gated operations, and per_page without a size argument", async () => {
    const { ctx, calls } = setup({});
    expect(await listAllPages(ctx, { operation: "nope" })).toMatchObject({ status: "error" });
    expect((await listAllPages(ctx, { operation: "server_create_a_new_vm" }) as any).message).toContain("is POST");
    expect((await listAllPages(ctx, { operation: "hosting_find_user_cms" }) as any).message).toContain("with side effects");
    expect(await listAllPages(ctx, { operation: "cdn_get_service_list", perPage: 10 })).toMatchObject({ status: "error", message: expect.stringContaining("no page-size") });
    const denied = setup({}, { PARSPACK_DENY_OPERATIONS: "server_list_*" });
    expect(await listAllPages(denied.ctx, { operation: "server_list_all_vms" })).toMatchObject({ status: "error", blocked: true });
    expect(calls).toHaveLength(0);
  });

  it("returns the first request in dry-run mode", async () => {
    const { ctx, calls } = setup({}, { PARSPACK_DRY_RUN: "true" });
    const out = await listAllPages(ctx, { operation: "server_list_all_vms" });
    expect(out.status).toBe("dry_run");
    expect(calls).toHaveLength(0);
  });
});

// --------------------------------------------------------------- overview

describe("accountOverview", () => {
  const routes: Record<string, Handler> = {
    "/vms": () => ({ vms: [vm("a", "web-1", "192.0.2.1"), vm("b", "db-1", "192.0.2.2")], meta: { total: 2 } }),
    "/external/api/v1/zones": () => ZONES,
    "/order/index": () => Response.json({ message: "Forbidden" }, { status: 403 }),
    "/domain/list": () => ({ data: [{ id: "d1", domain: "example.com", expirydate: "2027-01-01" }], meta: { current_page: 1, last_page: 2, total: 150 } }),
    "/hosting/hosts": () => {
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
    },
    "/all-application-services": () => ({
      data: [
        { kind: "Deployment", metadata: { name: "app", applicationName: "app" } },
        { kind: "Deployment", metadata: { name: "app-runner", applicationName: "app" } },
      ],
    }),
  };

  it("queries every product in parallel and tolerates per-product failures", async () => {
    const { ctx, calls } = setup(routes);
    const out = await accountOverview(ctx, { maxItems: 1 });
    expect(out.status).toBe("ok");
    const r = (out as any).result;
    expect(calls).toHaveLength(6);
    expect(r.products.server).toMatchObject({ status: "ok", count: 2, items: [{ name: "web-1" }], items_truncated: "1 of 2 shown" });
    expect(r.products.ssl).toMatchObject({ status: "error", http_status: 403 });
    expect(r.products.hosting).toMatchObject({ status: "error" });
    expect(r.products.hosting.error).toContain("ECONNREFUSED");
    expect(r.products.domain).toMatchObject({ count: 150, more_pages: expect.stringContaining("parspack_list_all") });
    expect(r.products.paas).toMatchObject({ count: 1, deployments: 2 });
    expect(r.summary).toContain("Cloud Server: 2 VMs");
    expect(r.summary).toContain("SSL: error (HTTP 403)");
    expect(r.errors).toBe(2);
  });

  it("explains a 401 on one product when the others accepted the same token", async () => {
    const { ctx } = setup({ ...routes, "/order/index": () => Response.json({ message: "Unauthenticated." }, { status: 401 }) });
    const out = (await accountOverview(ctx, { products: ["server", "ssl"] })) as any;
    expect(out.result.products.ssl).toMatchObject({ status: "error", http_status: 401, note: expect.stringContaining("token itself is valid") });
    const alone = setup({ "/order/index": () => Response.json({}, { status: 401 }) });
    expect(((await accountOverview(alone.ctx, { products: ["ssl"] })) as any).result.products.ssl.note).toBeUndefined();
  });

  it("keeps the API's own message in a product error, on one line (regression: it was cut after the hint)", async () => {
    const { ctx } = setup({ ...routes, "/order/index": () => Response.json({ message: "Token has no SSL scope." }, { status: 403 }) });
    const ssl = ((await accountOverview(ctx, { products: ["ssl"] })) as any).result.products.ssl;
    expect(ssl.error).toContain("Hint:");
    expect(ssl.error).toContain("Token has no SSL scope.");
    expect(ssl.error).not.toContain("\n");
    const huge = setup({ ...routes, "/order/index": () => Response.json({ message: "y".repeat(5000) }, { status: 500 }) });
    const cut = ((await accountOverview(huge.ctx, { products: ["ssl"] })) as any).result.products.ssl.error as string;
    expect(cut.length).toBe(600);
    expect(cut.endsWith("…")).toBe(true);
  });

  it("counts only, skips disabled products, and honours the product filter", async () => {
    const { ctx, calls } = setup(routes, { PARSPACK_PRODUCTS: "server,cdn" });
    const out = (await accountOverview(ctx, { products: ["server", "ssl"], maxItems: 0 })) as any;
    expect(calls).toHaveLength(1);
    expect(out.result.products.server.items).toBeUndefined();
    expect(out.result.products.ssl).toMatchObject({ status: "skipped" });
    expect(out.result.summary).toBe("Cloud Server: 2 VMs · SSL: skipped");
    expect(out.result.products.cdn).toBeUndefined();
  });

  it("returns the planned requests in dry-run mode", async () => {
    const { ctx, calls } = setup(routes, { PARSPACK_DRY_RUN: "true" });
    const out = await accountOverview(ctx);
    expect(out).toMatchObject({ status: "dry_run" });
    expect((out as any).planned).toHaveLength(6);
    expect(calls).toHaveLength(0);
  });
});

// ------------------------------------------------------------ wait for action

describe("waitForAction", () => {
  it("polls until the action completes, with the right endpoint for each kind", async () => {
    let n = 0;
    const { ctx, calls, sleeps } = setup({ "/actions/42": () => ({ action: { id: 42, status: ++n < 3 ? "in-progress" : "completed" } }) });
    const polls: string[] = [];
    const out = await waitForAction(ctx, { actionId: " 42 ", vmId: "aaaa-1111-2222-3333", pollIntervalSeconds: 2, onPoll: (s) => polls.push(s) });
    expect(out).toMatchObject({ status: "ok", result: { outcome: "completed", polls: 3, status_history: ["in-progress", "completed"], operation: "server_retrieve_a_vm_action" } });
    expect(calls[0]!.url.pathname).toContain("/vms/aaaa-1111-2222-3333/actions/42");
    expect(sleeps).toEqual([2000, 2000]);
    expect(polls).toEqual(["in-progress", "in-progress", "completed"]);
  });

  it("reports errored actions and timeouts as failed results", async () => {
    const errored = setup({ "/actions/7": () => ({ data: { status: "Errored" } }) });
    expect(await waitForAction(errored.ctx, { actionId: "7", reservedIp: "192.0.2.9" })).toMatchObject({ status: "ok", failed: true, result: { outcome: "errored", operation: "server_retrieve_a_reserved_ip_action" } });
    const slow = setup({ "/actions/8": () => ({ status: "running" }) });
    const out = await waitForAction(slow.ctx, { actionId: "8", timeoutSeconds: 10, pollIntervalSeconds: 4 });
    expect(out).toMatchObject({ status: "ok", failed: true, result: { outcome: "timeout", status: "running", operation: "server_retrieve_an_action" } });
    expect((out as any).result.hint).toContain("parspack_wait_for_action");
  });

  it("validates its input and passes API errors and dry runs through", async () => {
    const { ctx } = setup({ "/actions/9": () => Response.json({}, { status: 404 }) });
    expect(await waitForAction(ctx, { actionId: "  " })).toMatchObject({ status: "error" });
    expect(await waitForAction(ctx, { actionId: "1", vmId: "a", reservedIp: "b" })).toMatchObject({ status: "error", message: expect.stringContaining("not both") });
    expect(await waitForAction(ctx, { actionId: "9" })).toMatchObject({ status: "error", httpStatus: 404 });
    const dry = setup({}, { PARSPACK_DRY_RUN: "true" });
    expect((await waitForAction(dry.ctx, { actionId: "9" })).status).toBe("dry_run");
  });
});

// ----------------------------------------------------------------- lookups

describe("findVms / findZone", () => {
  const vms = { vms: [vm("aaaa-1111-2222-3333", "web-1", "192.0.2.10"), vm("bbbb-1111-2222-3333", "web-10", "192.0.2.11"), vm("cccc-1111-2222-3333", "db", "192.0.2.12")], meta: { total: 3 } };

  it("ranks id, IP, exact name, then partial matches", async () => {
    const { ctx } = setup({ "/vms": () => vms });
    expect(((await findVms(ctx, { query: "web-1" })) as any).result.matches.map((m: any) => m.match)).toEqual(["name", "name_partial"]);
    expect(((await findVms(ctx, { query: "2001:DB8::1" })) as any).result.matches).toHaveLength(3);
    expect(((await findVms(ctx, { query: "CCCC-1111-2222-3333" })) as any).result.matches[0].match).toBe("id");
    expect(await findVms(ctx, { query: " " })).toMatchObject({ status: "error" });
  });

  it("falls back to reserved IPs for an unknown address", async () => {
    const { ctx } = setup({ "/vms": () => vms, "/reserved_ips": () => ({ reserved_ips: [{ ip: "198.51.100.7", vm: vm("dddd-1111-2222-3333", "lb", "192.0.2.99") }, { ip: "198.51.100.8" }] }) });
    expect(((await findVms(ctx, { query: "198.51.100.7" })) as any).result.matches[0]).toMatchObject({ match: "reserved_ip", vm: { name: "lb" } });
    expect(((await findVms(ctx, { query: "198.51.100.8" })) as any).result.matches[0]).toMatchObject({ vm: { reserved_ip: "198.51.100.8", assigned: false } });
    const none = (await findVms(ctx, { query: "203.0.113.1" })) as any;
    expect(none.result.match_count).toBe(0);
    expect(none.result.hint).toContain("parspack_account_overview");
  });

  it("finds a zone by uuid, domain, parent zone and part of a name", async () => {
    const { ctx } = setup({ "/zones": () => ZONES });
    expect(await findZone(ctx, { query: ZONE })).toMatchObject({ status: "ok", result: { zone_uuid: ZONE } });
    expect(await findZone(ctx, { query: "https://a.shop.example.com/x" })).toMatchObject({ result: { zone_uuid: "223e4567-e89b-12d3-a456-426614174000", match_count: 2 } });
    const partial = (await findZone(ctx, { query: "othe" })) as any;
    expect(partial.result.zone_uuid).toBeUndefined();
    expect(partial.result.matches[0].match).toBe("partial");
    expect(((await findZone(ctx, { query: "nothing.net" })) as any).result.hint).toMatch(/No CDN zone matched/);
    expect(await findZone(ctx, { query: "" })).toMatchObject({ status: "error" });
  });

  it("resolves a zone uuid for upsert, including errors", async () => {
    const { ctx } = setup({ "/zones": () => ZONES });
    expect(await resolveZoneUuid(ctx, "www.example.com")).toEqual({ uuid: ZONE, domain: "example.com" });
    expect(await resolveZoneUuid(ctx, "missing.io")).toMatchObject({ status: "error" });
    const down = setup({ "/zones": () => Response.json({}, { status: 401 }) });
    expect(await resolveZoneUuid(down.ctx, "example.com")).toMatchObject({ status: "error", httpStatus: 401 });
  });
});

// --------------------------------------------------------------- DNS upsert

describe("upsertDnsRecord", () => {
  const records = (entries: unknown[]) => ({ "/zones": () => ZONES, "GET /dns-records": () => ({ data: entries }), "POST /dns-records": () => ({ ok: 1 }), "PUT /dns-records": () => ({ ok: 1 }), "DELETE /dns-records": () => ({ ok: 1 }) });
  const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET").map((c) => `${c.method} ${JSON.stringify(c.body)}`);

  it("creates records when none exist", async () => {
    const { ctx, calls } = setup(records([]));
    const out = (await upsertDnsRecord(ctx, { zone: "example.com", host: "www", type: "a", records: [{ content: "192.0.2.1" }, { content: "192.0.2.2", port: "" }] })) as any;
    expect(out.result).toMatchObject({ action: "created", ttl: 3600, proxy: "direct", type: "A" });
    expect(writes(calls)).toHaveLength(2);
    expect(calls.find((c) => c.method === "POST")!.body).toMatchObject({ host: "www", type: "A", ttl: 3600, proxy: "direct", record: { content: "192.0.2.1" } });
  });

  it("leaves identical records alone and updates in place otherwise", async () => {
    const existing = [{ host: "www", type: "A", ttl: 300, proxy: "direct", records: [{ content: "192.0.2.1" }] }];
    const same = setup(records(existing));
    expect(((await upsertDnsRecord(same.ctx, { zone: ZONE, host: "WWW.", type: "A", content: "192.0.2.1" })) as any).result.action).toBe("unchanged");
    expect(writes(same.calls)).toEqual([]);
    const changed = setup(records(existing));
    const out = (await upsertDnsRecord(changed.ctx, { zone: ZONE, host: "www", type: "A", records: [{ content: "192.0.2.5" }, { content: "192.0.2.6" }], ttl: 600 })) as any;
    expect(out.result).toMatchObject({ action: "updated", ttl: 600, previous_records: [{ content: "192.0.2.1" }] });
    expect(writes(changed.calls).map((w) => w.split(" ")[0])).toEqual(["PUT", "POST"]);
  });

  it("appends only missing contents, and updates settings when they change", async () => {
    const existing = [{ host: "@", type: "TXT", ttl: 300, proxy: "direct", records: [{ content: "a" }] }];
    const { ctx, calls } = setup(records(existing));
    expect(((await upsertDnsRecord(ctx, { zone: ZONE, host: "@", type: "TXT", records: [{ content: "a" }, { content: "b" }], mode: "append" })) as any).result.action).toBe("appended");
    expect(writes(calls)).toHaveLength(1);
    const settings = setup(records(existing));
    expect(((await upsertDnsRecord(settings.ctx, { zone: ZONE, host: "@", type: "TXT", content: "a", mode: "append", proxy: "cdn-no-caching" })) as any).result.action).toBe("updated");
    const nothing = setup(records(existing));
    expect(((await upsertDnsRecord(nothing.ctx, { zone: ZONE, host: "@", type: "TXT", content: "a", mode: "append" })) as any).result.action).toBe("unchanged");
  });

  it("needs destructive permission to replace with fewer records", async () => {
    const existing = [{ host: "www", type: "A", ttl: 300, proxy: "direct", records: [{ content: "1.1.1.1" }, { content: "2.2.2.2" }] }];
    const blocked = setup(records(existing));
    const out = await upsertDnsRecord(blocked.ctx, { zone: ZONE, host: "www", type: "A", content: "1.1.1.1" });
    expect(out).toMatchObject({ status: "error", blocked: true });
    expect((out as any).message).toContain("2.2.2.2");
    expect(writes(blocked.calls)).toEqual([]);
    const allowed = setup(records(existing), { PARSPACK_ALLOW_DESTRUCTIVE: "true" });
    expect(((await upsertDnsRecord(allowed.ctx, { zone: ZONE, host: "www", type: "A", content: "1.1.1.1" })) as any).result.action).toBe("replaced");
    expect(writes(allowed.calls).map((w) => w.split(" ")[0])).toEqual(["DELETE", "PUT"]);
  });

  it("reports a failed write step as a failed result", async () => {
    const { ctx } = setup({ ...records([]), "POST /dns-records": () => Response.json({ errors: { content: ["bad"] } }, { status: 422 }) });
    const out = await upsertDnsRecord(ctx, { zone: ZONE, host: "www", type: "A", content: "x" });
    expect(out).toMatchObject({ status: "ok", failed: true });
    expect((out as any).result.steps[0]).toMatchObject({ ok: false, error: expect.stringContaining("HTTP 422") });
  });

  it("validates its input before any request", async () => {
    const { ctx, calls } = setup(records([]));
    expect(await upsertDnsRecord(ctx, { zone: "", host: "a", type: "A" })).toMatchObject({ status: "error" });
    expect(await upsertDnsRecord(ctx, { zone: ZONE, host: "a", type: "PTR", content: "x" })).toMatchObject({ status: "error", message: expect.stringContaining("type must be") });
    expect(await upsertDnsRecord(ctx, { zone: ZONE, host: "a", type: "A" })).toMatchObject({ status: "error", message: expect.stringContaining("records") });
    expect(await upsertDnsRecord(ctx, { zone: ZONE, host: "a", type: "A", content: "x", ttl: 7 })).toMatchObject({ status: "error", message: expect.stringContaining("ttl") });
    expect(await upsertDnsRecord(ctx, { zone: ZONE, host: "a", type: "A", content: "x", proxy: "on" })).toMatchObject({ status: "error", message: expect.stringContaining("proxy") });
    expect(calls).toHaveLength(0);
  });

  it("previews in dry-run mode without writing", async () => {
    const { ctx, calls } = setup(records([]), { PARSPACK_DRY_RUN: "true" });
    expect(await upsertDnsRecord(ctx, { zone: ZONE, host: "www", type: "A", content: "x" })).toMatchObject({ status: "dry_run" });
    expect(await upsertDnsRecord(ctx, { zone: "example.com", host: "www", type: "A", content: "x" })).toMatchObject({ status: "dry_run" });
    expect(calls).toHaveLength(0);
    const writesOnly = setup(records([]), { PARSPACK_DRY_RUN: "writes" });
    const out = (await upsertDnsRecord(writesOnly.ctx, { zone: "example.com", host: "www", type: "A", content: "x" })) as any;
    expect(out.result).toMatchObject({ dry_run: true, planned_requests: [expect.objectContaining({ method: "POST" })] });
    expect(writes(writesOnly.calls)).toEqual([]);
  });
});

// ---------------------------------------------------------------- resolvers

describe("resolvers", () => {
  it("resolves hosting services, SSH keys, domains and firewalls, with ambiguity and not-found errors", async () => {
    const { ctx, calls } = setup({
      "/hosting/hosts": () => ({ data: [{ id: "h1", domain: "example.com", status: "Active" }, { id: "h2", domain: "example.com.tr" }] }),
      "/account/keys": () => ({ ssh_keys: [{ id: 5, name: "laptop", fingerprint: "aa" }, { id: 6, name: "laptop-old" }] }),
      "/domain/list": () => ({ data: [{ id: "dom1", domain: "example.com" }] }),
      "/firewalls": () => ({ firewalls: [{ id: 1, name: "web" }, { id: 2, name: "web" }] }),
    });
    expect(await resolveHost(ctx, "abc123")).toMatchObject({ id: "abc123", lookedUp: false });
    expect(await resolveHost(ctx, "https://Example.com/")).toMatchObject({ id: "h1", label: "example.com" });
    expect(await resolveSshKey(ctx, "laptop")).toMatchObject({ id: "5" });
    expect(await resolveSshKey(ctx, "12:34:56:78:9a:bc:de:f0:12:34:56:78:9a:bc:de:f0")).toMatchObject({ lookedUp: false });
    await expect(resolveSshKey(ctx, "lap")).rejects.toMatchObject({ kind: "ambiguous" });
    expect(await resolveDomain(ctx, "example.com")).toMatchObject({ id: "dom1" });
    expect(await resolveDomain(ctx, "hash123")).toMatchObject({ id: "hash123", lookedUp: false });
    const err = (await resolveFirewall(ctx, "web").catch((e) => e)) as ResolveError;
    expect(err.kind).toBe("ambiguous");
    expect(err.message).toContain("matches 2 firewalls");
    await expect(resolveDomain(ctx, "nope.ir")).rejects.toMatchObject({ kind: "not_found" });
    expect(calls.length).toBeGreaterThan(0);
  });

  it("prefers an application's main deployment and reads its cluster", async () => {
    const { ctx } = setup({
      "/all-application-services": () => ({
        data: [
          { kind: "DeploymentConfig", metadata: { name: "shop", applicationName: "shop", namespace: "ns", cluster_id: "4" } },
          { kind: "Deployment", metadata: { name: "shop-runner", applicationName: "shop" } },
        ],
      }),
    });
    expect(await resolvePaasApp(ctx, "shop")).toMatchObject({ details: { kind: "deploymentconfig", name: "shop", clusterId: 4, application: "shop" } });
    expect(await resolvePaasApp(ctx, "shop-runner")).toMatchObject({ details: { kind: "deployment" } });
    await expect(resolvePaasApp(ctx, "sho")).rejects.toMatchObject({ kind: "ambiguous" });
  });

  it("maps API failures and dry runs", async () => {
    const down = setup({ "/hosting/hosts": () => Response.json({}, { status: 500 }), "/vms": () => Response.json({}, { status: 403 }), "/zones": () => Response.json({}, { status: 502 }) });
    await expect(resolveHost(down.ctx, "example.com")).rejects.toMatchObject({ kind: "api", httpStatus: 500 });
    await expect(resolveVm(down.ctx, "web")).rejects.toMatchObject({ kind: "api", httpStatus: 403 });
    await expect(resolveZone(down.ctx, "example.com")).rejects.toMatchObject({ kind: "api" });
    const dry = setup({}, { PARSPACK_DRY_RUN: "true" });
    expect(await resolveHost(dry.ctx, "example.com")).toMatchObject({ kind: "dry_run" });
    expect(await resolveVm(dry.ctx, "web")).toMatchObject({ kind: "dry_run" });
    expect(await resolvePaasApp(dry.ctx, "x")).toMatchObject({ kind: "dry_run" });
  });

  it("resolves a zone to the most specific match and reads a VM name by id", async () => {
    const { ctx } = setup({ "/zones": () => ZONES, "/vms/aaaa-1111-2222-3333": () => ({ vm: { name: "web-1" } }) });
    // Regression: two parent zones (shop.example.com, example.com) -> the most specific wins, not "ambiguous".
    expect(await resolveZone(ctx, "a.shop.example.com")).toMatchObject({ id: "223e4567-e89b-12d3-a456-426614174000", label: "shop.example.com" });
    const dup = setup({ "/zones": () => ({ data: [{ uuid: ZONE, target_domain: "example.com" }, { uuid: "423e4567-e89b-12d3-a456-426614174000", target_domain: "example.com" }] }) });
    await expect(resolveZone(dup.ctx, "www.example.com")).rejects.toMatchObject({ kind: "ambiguous" });
    expect(await resolveZone(ctx, ZONE)).toMatchObject({ lookedUp: false });
    await expect(resolveZone(ctx, "exam")).rejects.toMatchObject({ kind: "ambiguous" });
    expect(await vmNameById(ctx, "aaaa-1111-2222-3333")).toBe("web-1");
    expect(await vmNameById(ctx, "ffff-1111-2222-3333")).toBeUndefined();
  });
});
