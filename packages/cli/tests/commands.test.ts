/** In-process command tests: the real commander tree, a mocked fetch, fake TTYs and a temp config dir. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT } from "../src/errors.js";
import { cli, routes, tempDir, TOKEN, vm, ZONE, type RecordedCall } from "./harness.js";

const VMS = [vm("aaaa-1111-2222-3333", "web-1", "192.0.2.10"), vm("bbbb-1111-2222-3333", "db-1", "192.0.2.20", "off")];

function serverAccount(extra: Record<string, (call: RecordedCall) => unknown> = {}) {
  return routes({
    "GET /v1/vms": (call) =>
      call.url.searchParams.get("page") === "2"
        ? { vms: [vm("cccc-1111-2222-3333", "web-2", "192.0.2.30")], links: { pages: { prev: "p1" } }, meta: { total: 3 } }
        : { vms: VMS, links: { pages: { next: "https://x/vms?page=2" } }, meta: { total: 3 } },
    "GET /v1/vms/aaaa-1111-2222-3333": () => ({ vm: VMS[0] }),
    "DELETE /v1/vms/aaaa-1111-2222-3333": () => new Response(null, { status: 204 }),
    "POST /v1/vms": (call) => ({ vm: { id: "dddd-1111-2222-3333", name: (call.body as any).name, status: "new" } }),
    "GET /v1/sizes": () => ({ sizes: [{ slug: "s-1vcpu-1gb", memory: 1024, vcpus: 1, disk: 25, price_monthly: 450000 }], links: {}, meta: { total: 1 } }),
    "POST /v1/vms/aaaa-1111-2222-3333/actions": (call) => ({ action: { id: 77, status: "in-progress", type: (call.body as any).type } }),
    "GET /v1/vms/aaaa-1111-2222-3333/actions/77": () => ({ action: { id: 77, status: "completed" } }),
    "GET /v1/actions/77": () => ({ action: { id: 77, status: "completed" } }),
    ...extra,
  });
}

describe("parspack server", () => {
  it("lists VMs as a table on a TTY and as JSON when piped", async () => {
    const mock = serverAccount();
    const table = await cli(["server", "vm", "list"], { fetch: mock.fetch, tty: true });
    expect(table.code).toBe(EXIT.OK);
    expect(table.stdout).toMatch(/ID\s+NAME\s+STATUS/);
    expect(table.stdout).toContain("web-1");
    expect(table.stdout).toContain("192.0.2.10");
    expect(table.stderr).toContain("add --all");

    const piped = await cli(["server", "vm", "list"], { fetch: mock.fetch });
    expect(piped.json().map((v: any) => v.name)).toEqual(["web-1", "db-1"]);
  });

  it("follows pagination with --all", async () => {
    const mock = serverAccount();
    const res = await cli(["server", "vm", "list", "--all", "-o", "json", "--query", "[*].name"], { fetch: mock.fetch });
    expect(res.code).toBe(0);
    expect(res.json()).toEqual(["web-1", "db-1", "web-2"]);
    expect(mock.calls.map((c) => c.url.searchParams.get("page"))).toEqual(["1", "2"]);
  });

  it("maps --query field paths over list output", async () => {
    const mock = serverAccount();
    for (const q of ["name", "[].name", "[*].name"]) {
      const res = await cli(["server", "vm", "list", "--query", q], { fetch: mock.fetch });
      expect(res.json()).toEqual(["web-1", "db-1"]);
    }
    const first = await cli(["server", "vm", "list", "--query", "[0].name", "-o", "raw"], { fetch: mock.fetch });
    expect(first.stdout.trim()).toBe("web-1");
  });

  it("quotes 'off' in YAML output", async () => {
    const mock = serverAccount();
    const res = await cli(["server", "vm", "list", "-o", "yaml"], { fetch: mock.fetch });
    expect(res.code).toBe(0);
    expect(res.stdout).toContain('status: "off"');
  });

  it("shows network speed, availability and formatted prices for sizes", async () => {
    const mock = serverAccount({
      "GET /v1/sizes": () => ({
        sizes: [
          { slug: "s-2", vcpus: 2, memory: 2048, disk: 40, network_port_speed: "100 Mbps", price_monthly: 1250000, available: true },
          { slug: "s-2-g", vcpus: 2, memory: 2048, disk: 40, network_port_speed: "1 Gbps", price_monthly: 1990000, available: false },
        ],
        links: {},
        meta: { total: 2 },
      }),
    });
    const res = await cli(["server", "size", "list"], { fetch: mock.fetch, tty: true });
    expect(res.stdout).toMatch(/NETWORK\s+PRICE\/MONTH\s+AVAILABLE/);
    expect(res.stdout).toMatch(/1 Gbps\s+1,990,000\s+no/);
  });

  it("resolves a VM name and an IP to its id", async () => {
    const mock = serverAccount();
    const byName = await cli(["server", "vm", "show", "web-1", "-o", "json"], { fetch: mock.fetch });
    expect(byName.code).toBe(0);
    expect(byName.json()).toMatchObject({ id: "aaaa-1111-2222-3333", name: "web-1" });
    const byIp = await cli(["server", "vm", "show", "192.0.2.10", "-o", "json"], { fetch: mock.fetch });
    expect(byIp.json()).toMatchObject({ id: "aaaa-1111-2222-3333" });
    expect(mock.calls.at(-1)!.url.pathname).toMatch(/\/v1\/vms\/aaaa-1111-2222-3333$/);
  });

  it("reports unknown and ambiguous names as usage / API errors", async () => {
    const mock = serverAccount();
    const missing = await cli(["server", "vm", "show", "nope"], { fetch: mock.fetch });
    expect(missing.code).toBe(EXIT.API);
    expect(missing.stderr).toContain('No VM found for "nope"');
    const partial = await cli(["server", "vm", "show", "web"], { fetch: mock.fetch });
    expect(partial.code).toBe(EXIT.USAGE);
    expect(partial.stderr).toContain("Did you mean");
  });

  it("refuses a destructive call without confirmation when not interactive", async () => {
    const mock = serverAccount();
    const res = await cli(["server", "vm", "delete", "aaaa-1111-2222-3333"], { fetch: mock.fetch });
    expect(res.code).toBe(EXIT.SAFETY);
    expect(res.stderr).toContain("--allow-destructive");
    expect(mock.calls.filter((c) => c.method === "DELETE")).toHaveLength(0);

    const yesOnly = await cli(["server", "vm", "delete", "aaaa-1111-2222-3333", "--yes"], { fetch: mock.fetch });
    expect(yesOnly.code).toBe(EXIT.SAFETY);

    const allowed = await cli(["server", "vm", "delete", "aaaa-1111-2222-3333", "--yes", "--allow-destructive"], { fetch: mock.fetch });
    expect(allowed.code).toBe(EXIT.OK);
    expect(mock.calls.filter((c) => c.method === "DELETE")).toHaveLength(1);

    const envAllowed = await cli(["server", "vm", "delete", "aaaa-1111-2222-3333", "--yes"], { fetch: mock.fetch, env: { PARSPACK_ALLOW_DESTRUCTIVE: "true" } });
    expect(envAllowed.code).toBe(EXIT.OK);
  });

  it("asks to type the VM name interactively", async () => {
    const wrong = serverAccount();
    const res = await cli(["server", "vm", "delete", "web-1"], { fetch: wrong.fetch, answers: ["web-2"], tty: true });
    expect(res.code).toBe(EXIT.SAFETY);
    expect(res.stderr).toContain("Type web-1 to confirm");
    expect(wrong.calls.filter((c) => c.method === "DELETE")).toHaveLength(0);

    const right = serverAccount();
    const ok = await cli(["server", "vm", "delete", "web-1"], { fetch: right.fetch, answers: ["web-1"], tty: true });
    expect(ok.code).toBe(EXIT.OK);
    expect(ok.stdout).toContain("VM web-1 deleted");
    expect(right.calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
  });

  it("looks up the VM name by id for the confirmation prompt", async () => {
    const mock = serverAccount();
    const res = await cli(["server", "vm", "delete", "aaaa-1111-2222-3333"], { fetch: mock.fetch, answers: ["web-1"] });
    expect(res.code).toBe(EXIT.OK);
    expect(mock.calls.map((c) => `${c.method} ${c.url.pathname.replace(/^.*\/v1/, "")}`)).toEqual(["GET /vms/aaaa-1111-2222-3333", "DELETE /vms/aaaa-1111-2222-3333"]);
  });

  it("shows a price quote and needs --allow-billing for billable calls", async () => {
    const args = ["server", "vm", "create", "web-9", "--region", "tehran11", "--size", "s-1vcpu-1gb", "--image", "ubuntu24"];
    const refused = serverAccount();
    const res = await cli([...args, "--yes"], { fetch: refused.fetch });
    expect(res.code).toBe(EXIT.SAFETY);
    expect(res.stderr).toContain("Price quote");
    expect(res.stderr).toContain("450,000");
    expect(res.stderr).toContain("--allow-billing");
    expect(refused.calls.filter((c) => c.method === "POST")).toHaveLength(0);

    const allowed = serverAccount();
    const ok = await cli([...args, "--yes", "--allow-billing", "-o", "json"], { fetch: allowed.fetch });
    expect(ok.code).toBe(EXIT.OK);
    expect(allowed.calls.find((c) => c.method === "POST")!.body).toEqual({ name: "web-9", region: "tehran11", size: "s-1vcpu-1gb", image: "ubuntu24" });

    const interactive = serverAccount();
    const yes = await cli(args, { fetch: interactive.fetch, answers: ["y"] });
    expect(yes.code).toBe(EXIT.OK);
    expect(yes.stderr).toContain("BILLABLE");
    const no = await cli(args, { fetch: serverAccount().fetch, answers: ["n"] });
    expect(no.code).toBe(EXIT.SAFETY);
  });

  it("never prompts for read-only calls", async () => {
    const res = await cli(["server", "size", "list", "-o", "json"], { fetch: serverAccount().fetch, answers: [] });
    expect(res.code).toBe(EXIT.OK);
    expect(res.stderr).not.toMatch(/confirm|BILLABLE|DESTRUCTIVE/);
  });

  it("runs an action and waits for it with --wait", async () => {
    const mock = serverAccount();
    const res = await cli(["server", "vm", "reboot", "aaaa-1111-2222-3333", "--wait", "-o", "json"], { fetch: mock.fetch });
    expect(res.code).toBe(EXIT.OK);
    expect(res.json()).toMatchObject({ outcome: "completed" });
    expect(mock.calls.find((c) => c.method === "POST")!.body).toEqual({ type: "reboot" });
  });
});

describe("dry-run", () => {
  it("prints the request and sends nothing (no confirmation needed)", async () => {
    const mock = serverAccount();
    const res = await cli(["server", "vm", "delete", "aaaa-1111-2222-3333", "--dry-run", "-o", "json"], { fetch: mock.fetch });
    expect(res.code).toBe(EXIT.OK);
    expect(res.json()).toMatchObject({ dry_run: true, request: { method: "DELETE" } });
    expect(res.json().request.url).toMatch(/\/v1\/vms\/aaaa-1111-2222-3333$/);
    expect(mock.calls).toHaveLength(0);
    expect(res.stdout).not.toContain(TOKEN);
  });

  it("resolves a name with a real (read-only) lookup, then previews the write with the resolved id", async () => {
    const mock = serverAccount();
    const res = await cli(["server", "vm", "delete", "web-1", "--dry-run"], { fetch: mock.fetch, tty: true });
    expect(res.code).toBe(EXIT.OK);
    expect(res.stdout).toContain("DRY RUN");
    expect(res.stdout).toMatch(/DELETE \S+\/v1\/vms\/aaaa-1111-2222-3333/);
    expect(res.stderr).toContain('Resolved "web-1" to id aaaa-1111-2222-3333');
    expect(mock.calls.length).toBeGreaterThan(0);
    expect(mock.calls.every((c) => c.method === "GET")).toBe(true);
    expect(res.stdout).not.toContain(TOKEN);

    const json = await cli(["server", "vm", "power-off", "web-1", "--dry-run", "-o", "json"], { fetch: mock.fetch });
    expect(json.code).toBe(EXIT.OK);
    expect(json.json().request).toMatchObject({ method: "POST", body: { type: "power_off" } });
    expect(json.json().request.url).toMatch(/\/v1\/vms\/aaaa-1111-2222-3333\/actions$/);
    expect(mock.calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("says clearly when the dry-run lookup fails", async () => {
    const mock = serverAccount();
    const missing = await cli(["server", "vm", "delete", "nope-1", "--dry-run"], { fetch: mock.fetch });
    expect(missing.code).not.toBe(EXIT.OK);
    expect(missing.stderr).toContain('Dry run: could not resolve "nope-1"');
    expect(missing.stdout).toBe("");

    const down = routes({ "GET /v1/vms": () => new Response(JSON.stringify({ message: "boom" }), { status: 500 }) });
    const failed = await cli(["server", "vm", "delete", "web-1", "--dry-run"], { fetch: down.fetch, env: { PARSPACK_MAX_RETRIES: "0" } });
    expect(failed.code).toBe(EXIT.API);
    expect(failed.stderr).toContain('Dry run: could not resolve "web-1"');
    expect(down.calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("previews DNS upsert writes after reading the zone and its records for real", async () => {
    const mock = routes({
      "GET /v1/zones": () => ({ success: true, data: [{ uuid: ZONE, target_domain: "example.com", status: "active" }] }),
      [`GET /v2/zones/${ZONE}/dns-records`]: () => ({ success: true, data: [{ host: "www", type: "A", ttl: 600, proxy: "direct", records: [{ content: "192.0.2.1" }] }] }),
    });
    const res = await cli(["cdn", "dns", "upsert", "example.com", "www", "A", "192.0.2.9", "--dry-run", "-o", "json"], { fetch: mock.fetch });
    expect(res.code).toBe(EXIT.OK);
    expect(mock.calls.map((c) => c.method)).toEqual(["GET", "GET"]);
    const out = res.json();
    expect(out).toMatchObject({ dry_run: true, zone_uuid: ZONE, previous_records: [{ content: "192.0.2.1" }] });
    expect(out.planned_requests.length).toBeGreaterThan(0);
    expect(out.planned_requests.every((r: any) => r.method !== "GET" && r.url.includes(ZONE))).toBe(true);
  });

  it("looks up a host's main domain for real when previewing by host id", async () => {
    const mock = routes({ "GET /v1/hosting/hosts/h4sh1": () => ({ data: { id: "h4sh1", domain: "example.com" } }) });
    const res = await cli(["hosting", "email", "delete", "h4sh1", "old", "--dry-run", "-o", "json"], { fetch: mock.fetch });
    expect(res.code).toBe(EXIT.OK);
    expect(mock.calls.map((c) => c.method)).toEqual(["GET"]);
    expect(res.json().request.method).toBe("DELETE");
    expect(JSON.stringify(res.json().request)).toContain("example.com");

    const down = routes({ "GET /v1/hosting/hosts/h4sh1": () => new Response(JSON.stringify({ message: "not found" }), { status: 404 }) });
    const failed = await cli(["hosting", "email", "delete", "h4sh1", "old", "--dry-run"], { fetch: down.fetch });
    expect(failed.code).not.toBe(EXIT.OK);
    expect(failed.stderr).toContain("Dry run: could not look up host h4sh1");
  });

  it("masks passwords in dry-run previews", async () => {
    const mock = routes({ "GET /v1/hosting/hosts": () => ({ data: [{ id: "h4sh1", domain: "example.com" }] }) });
    const res = await cli(["hosting", "email", "create", "example.com", "info", "--password-stdin", "--dry-run", "-o", "json"], { fetch: mock.fetch, stdin: "S3cret-Pass!\n" });
    expect(res.code).toBe(EXIT.OK);
    expect(res.json().request).toMatchObject({ method: "POST", body: { username: "info", domain: "example.com", password: "[REDACTED]" } });
    expect(res.stdout).not.toContain("S3cret-Pass!");
  });

  it("previews a PaaS env change with the current variables read for real", async () => {
    const mock = routes({
      "/v2/all-application-services": () => ({ data: [{ kind: "DeploymentConfig", metadata: { name: "n8n-1", applicationName: "n8n-1", namespace: "ns" } }] }),
      "GET /v1/application-services/deploymentconfig/n8n-1/env": () => ({ data: { containers: [{ name: "n8n-1", env: [{ name: "A", value: "1" }] }] } }),
    });
    const res = await cli(["paas", "env", "set", "n8n-1", "B=2", "--dry-run", "-o", "json"], { fetch: mock.fetch });
    expect(res.code).toBe(EXIT.OK);
    expect(mock.calls.every((c) => c.method === "GET")).toBe(true);
    expect(res.json().request).toMatchObject({ method: "PUT", body: { containers: [{ name: "n8n-1", env: [{ name: "A", value: "1" }, { name: "B", value: "2" }] }] } });
  });

  it("works for generic calls with --param and --data", async () => {
    const dir = tempDir();
    const file = join(dir, "body.json");
    writeFileSync(file, JSON.stringify({ name: "fw", inbound_rules: [{ protocol: "tcp", ports: 22 }] }));
    const res = await cli(["call", "server_create_a_new_firewall", "--data", `@${file}`, "--dry-run", "-o", "json"]);
    expect(res.code).toBe(EXIT.OK);
    expect(res.json().request).toMatchObject({ method: "POST", body: { name: "fw" } });
    const q = await cli(["call", "server_list_all_vms", "-p", "per_page=5", "--dry-run", "-o", "json"]);
    expect(q.json().request.url).toContain("per_page=5");
  });
});

describe("deny list (PARSPACK_DENY_OPERATIONS)", () => {
  it("blocks matching operations in curated commands, call and dry-run", async () => {
    const env = { PARSPACK_DENY_OPERATIONS: "server_destroy_*,cdn_order" };
    const mock = serverAccount();
    const del = await cli(["server", "vm", "delete", "aaaa-1111-2222-3333", "--yes", "--allow-destructive"], { fetch: mock.fetch, env });
    expect(del.code).toBe(EXIT.SAFETY);
    expect(del.stderr).toContain("PARSPACK_DENY_OPERATIONS");
    const dry = await cli(["call", "server_destroy_an_existing_vm", "-p", "id=aaaa-1111-2222-3333", "--dry-run"], { fetch: mock.fetch, env });
    expect(dry.code).toBe(EXIT.SAFETY);
    const order = await cli(["cdn", "zone", "create", "example.com", "--plan", "free", "--dry-run"], { env });
    expect(order.code).toBe(EXIT.SAFETY);
    expect(mock.calls).toHaveLength(0);
    // Other operations still work.
    const list = await cli(["server", "vm", "list", "-o", "json"], { fetch: mock.fetch, env });
    expect(list.code).toBe(EXIT.OK);
  });

  it("rejects invalid patterns as a usage error", async () => {
    const res = await cli(["server", "vm", "list"], { env: { PARSPACK_DENY_OPERATIONS: "bad pattern!" } });
    expect(res.code).toBe(EXIT.USAGE);
  });
});

describe("exit codes and errors", () => {
  it("maps API failures", async () => {
    const unauthorized = routes({ "/v1/vms": () => Response.json({ message: "Unauthenticated." }, { status: 401 }) });
    expect((await cli(["server", "vm", "list"], { fetch: unauthorized.fetch })).code).toBe(EXIT.AUTH);
    const broken = routes({ "/v1/vms": () => Response.json({ message: "boom" }, { status: 422 }) });
    const res = await cli(["server", "vm", "list"], { fetch: broken.fetch });
    expect(res.code).toBe(EXIT.API);
    expect(res.stderr).toContain("boom");
  });

  it("needs credentials", async () => {
    const res = await cli(["server", "vm", "list"], { token: null, fetch: serverAccount().fetch });
    expect(res.code).toBe(EXIT.AUTH);
    expect(res.stderr).toContain("parspack login");
  });

  it("returns 2 for usage errors and 0 for help / version", async () => {
    expect((await cli(["server", "vm", "show"])).code).toBe(EXIT.USAGE);
    expect((await cli(["nope"])).code).toBe(EXIT.USAGE);
    expect((await cli(["server", "vm", "list", "-o", "xml"])).code).toBe(EXIT.USAGE);
    expect((await cli(["call", "no_such_operation"])).code).toBe(EXIT.USAGE);
    const help = await cli(["server", "vm", "create", "--help"]);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain("Examples:");
    expect(help.stdout).toContain("--dry-run"); // global options are listed
    const version = await cli(["--version"]);
    expect(version.code).toBe(0);
    expect(version.stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("never prints the token, also with --debug and --token", async () => {
    const echo = routes({ "/v1/vms": (call) => Response.json({ message: `bad token ${call.headers.Authorization}` }, { status: 500 }) });
    const res = await cli(["server", "vm", "list", "--debug"], { fetch: echo.fetch });
    expect(res.stdout + res.stderr).not.toContain(TOKEN);
    const flag = await cli(["server", "vm", "list", "--token", "flag_secret_987654"], { fetch: echo.fetch, token: null });
    expect(flag.stderr).toContain("--token is visible");
    expect(flag.stdout + flag.stderr).not.toContain("flag_secret_987654");
  });
});

describe("parspack cdn", () => {
  const dns = [
    { host: "@", type: "A", ttl: 3600, proxy: "cdn-smart-caching", records: [{ content: "192.0.2.1" }] },
    { host: "www", type: "A", ttl: 600, proxy: "direct", records: [{ content: "192.0.2.1" }, { content: "192.0.2.2" }] },
  ];
  const account = () =>
    routes({
      "GET /v1/zones": () => ({ success: true, data: [{ uuid: ZONE, target_domain: "example.com", status: "active", plan: "free" }] }),
      [`GET /v2/zones/${ZONE}/dns-records`]: () => ({ success: true, data: dns }),
      [`/v2/zones/${ZONE}/dns-records`]: () => ({ success: true, message: "ok" }),
      [`POST /v1/zones/${ZONE}/origin-rules`]: () => ({ success: true, message: "created" }),
      [`DELETE /v1/zones/${ZONE}/cache`]: () => ({ success: true }),
    });

  it("lists DNS records by zone domain, one row per value", async () => {
    const mock = account();
    const res = await cli(["cdn", "dns", "list", "example.com"], { fetch: mock.fetch, tty: true });
    expect(res.code).toBe(0);
    expect(res.stdout).toContain("192.0.2.2");
    expect(res.stdout.split("\n").filter((l) => l.includes("www"))).toHaveLength(2);
  });

  it("upserts a record idempotently", async () => {
    const mock = account();
    const res = await cli(["cdn", "dns", "upsert", "example.com", "api", "A", "192.0.2.9", "-o", "json"], { fetch: mock.fetch });
    expect(res.code).toBe(0);
    expect(res.json()).toMatchObject({ action: "created", host: "api", type: "A" });
    const post = mock.calls.find((c) => c.method === "POST")!;
    expect(post.body).toMatchObject({ host: "api", type: "A", record: { content: "192.0.2.9" } });
  });

  it("adds an origin rule with rule_items built from --when", async () => {
    const mock = account();
    const res = await cli(
      ["cdn", "rule", "origin", "add", "example.com", "--name", "api", "--upstream-ip", "203.0.113.20", "--when", "full_url contains /api and country_code equals 105", "--when", "user_agent contains bot"],
      { fetch: mock.fetch },
    );
    expect(res.code).toBe(0);
    expect(mock.calls.find((c) => c.method === "POST")!.body).toEqual({
      name: "api",
      type: "upstream",
      upstream_ip: "203.0.113.20",
      rule_items: [
        [
          { field: "full_url", operation: "contains", value: "/api" },
          { field: "country_code", operation: "equals", value: 105 },
        ],
        [{ field: "user_agent", operation: "contains", value: "bot" }],
      ],
    });
  });

  it("asks for the domain before purging the cache", async () => {
    const mock = account();
    const res = await cli(["cdn", "cache", "purge", "example.com"], { fetch: mock.fetch, answers: ["example.com"] });
    expect(res.code).toBe(0);
    expect(mock.calls.some((c) => c.method === "DELETE")).toBe(true);
  });
});

describe("parspack ssl / domain / hosting / paas", () => {
  it("lists SSL orders", async () => {
    const order = (id: number, domain: string, wildcard: number, created: string) => ({
      id,
      domain,
      sans: [],
      invoice_id: id + 1000,
      invoice_status: "Paid",
      wildcard,
      status: "active",
      documents: [],
      product_group: "LE",
      start_cert: "2026-10-01",
      end_cert: "2026-12-30",
      start_date: "2026-10-01",
      expire_date: "2026-12-30",
      created_at: created,
    });
    const orders = [order(4821, "example.com", 0, "2026-10-01T08:15:00.000000Z"), order(4822, "example.com", 1, "2026-10-02 09:30:00")];
    const mock = routes({ "/v1/order/index": () => ({ code: 200, data: { current_page: 1, last_page: 1, data: orders } }) });
    const res = await cli(["ssl", "order", "list", "-o", "json"], { fetch: mock.fetch });
    expect(res.code).toBe(0);
    expect(res.json()).toEqual(orders);

    const table = await cli(["ssl", "order", "list", "-o", "table"], { fetch: mock.fetch });
    const lines = table.stdout.trimEnd().split("\n");
    expect(lines[0]).toMatch(/^ID\s+DOMAIN\s+STATUS\s+PRODUCT\s+WILDCARD\s+CREATED\s+EXPIRES$/);
    expect(lines[1]).toMatch(/^4821\s+example\.com\s+active\s+LE\s+no\s+2026-10-01\s+2026-12-30$/);
    expect(lines[2]).toMatch(/^4822\s+example\.com\s+active\s+LE\s+yes\s+2026-10-02\s+2026-12-30$/);
  });

  it("checks domain availability", async () => {
    const mock = routes({ "/v1/domains/available/domain": (call) => ({ data: { available: call.url.searchParams.get("domain") === "free.ir", price: 100 } }) });
    const res = await cli(["domain", "check", "free.ir", "taken.ir", "-o", "json"], { fetch: mock.fetch });
    expect(res.code).toBe(0);
    expect(res.json()).toEqual([
      { domain: "free.ir", available: true, price: 100 },
      { domain: "taken.ir", available: false, price: 100 },
    ]);
  });

  it("resolves a hosting service by domain and lists its mailboxes", async () => {
    const mock = routes({
      "GET /v1/hosting/hosts": () => ({ data: [{ id: "h4sh1", domain: "example.com", status: "Active" }] }),
      "GET /v1/hosting/hosts/h4sh1/email-accounts": (call) => ({ data: [{ user: "info", domain: call.url.searchParams.get("domain") }] }),
    });
    const res = await cli(["hosting", "email", "list", "example.com", "-o", "json"], { fetch: mock.fetch });
    expect(res.code).toBe(0);
    expect(res.json()).toEqual([{ user: "info", domain: "example.com" }]);
  });

  it("creates a mailbox with the password from stdin, never from argv", async () => {
    const mock = routes({
      "GET /v1/hosting/hosts": () => ({ data: [{ id: "h4sh1", domain: "example.com" }] }),
      "POST /v1/hosting/hosts/h4sh1/email-accounts": () => ({ message: "created" }),
    });
    const res = await cli(["hosting", "email", "create", "example.com", "info", "--password-stdin"], { fetch: mock.fetch, stdin: "S3cret-Pass!\n" });
    expect(res.code).toBe(0);
    expect(mock.calls.at(-1)!.body).toEqual({ username: "info", password: "S3cret-Pass!", domain: "example.com" });
  });

  it("sets a PaaS environment variable by sending the full list", async () => {
    const mock = routes({
      "/v2/all-application-services": () => ({ data: [{ kind: "DeploymentConfig", metadata: { name: "n8n-1", applicationName: "n8n-1", namespace: "ns", clusterId: 3 } }] }),
      "GET /v1/application-services/deploymentconfig/n8n-1/env": () => ({ data: { containers: [{ name: "n8n-1", env: [{ name: "A", value: "1" }, { name: "B", value: "2" }] }] } }),
      "PUT /v1/application-services/deploymentconfig/n8n-1/env": () => ({ message: "updated" }),
    });
    const res = await cli(["paas", "env", "set", "n8n-1", "B=3", "C=4"], { fetch: mock.fetch });
    expect(res.code).toBe(0);
    const put = mock.calls.find((c) => c.method === "PUT")!;
    expect(put.body).toEqual({
      containers: [
        {
          name: "n8n-1",
          env: [
            { name: "A", value: "1" },
            { name: "B", value: "3" },
            { name: "C", value: "4" },
          ],
        },
      ],
    });
    expect(put.url.searchParams.get("cluster_id")).toBe("3");
    expect(put.headers.namespace ?? put.headers.Namespace).toBe("ns");
  });
});

describe("account commands", () => {
  const probesOk = () => routes({ "*": () => ({ data: [] }) });

  it("logs in with --with-token, saves the profile and never prints the token", async () => {
    const dir = tempDir();
    const login = await cli(["login", "--with-token", "--profile", "work"], { token: null, configDir: dir, stdin: "tok_new_abcdef123456\n", fetch: probesOk().fetch });
    expect(login.code).toBe(0);
    expect(login.json()).toMatchObject({ profile: "work", active: true, token: "tok_…3456" });
    expect(login.stdout + login.stderr).not.toContain("tok_new_abcdef123456");
    const saved = JSON.parse(readFileSync(join(dir, "config.json"), "utf8"));
    expect(saved).toMatchObject({ active: "work", profiles: { work: { token: "tok_new_abcdef123456" } } });

    const who = await cli(["whoami", "--offline", "-o", "json"], { token: null, configDir: dir });
    expect(who.json()).toMatchObject({ profile: "work", token: "tok_…3456" });

    const list = await cli(["profiles", "list", "-o", "json"], { token: null, configDir: dir });
    expect(list.json()).toEqual([expect.objectContaining({ name: "work", active: true })]);
    expect(list.stdout).not.toContain("tok_new_abcdef123456");

    const out = await cli(["logout"], { token: null, configDir: dir });
    expect(out.code).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, "config.json"), "utf8")).profiles).toEqual({});
  });

  it("rejects a token the API refuses", async () => {
    const dir = tempDir();
    const refuse = routes({ "*": () => Response.json({ message: "Unauthenticated." }, { status: 401 }) });
    const res = await cli(["login", "--with-token"], { token: null, configDir: dir, stdin: "tok_bad_abcdef123456\n", fetch: refuse.fetch });
    expect(res.code).toBe(EXIT.AUTH);
  });

  it("uses the active profile when no environment token is set", async () => {
    const dir = tempDir();
    writeFileSync(join(dir, "config.json"), JSON.stringify({ active: "p1", profiles: { p1: { token: "profile_tok_123456" } } }));
    const mock = serverAccount();
    const res = await cli(["server", "vm", "list", "-o", "json"], { token: null, configDir: dir, fetch: mock.fetch });
    expect(res.code).toBe(0);
    expect(mock.calls[0]!.headers.Authorization).toBe("Bearer profile_tok_123456");
  });
});

describe("search and describe", () => {
  it("finds operations offline", async () => {
    const res = await cli(["search", "dns", "record", "-o", "json"], { token: null });
    expect(res.code).toBe(0);
    expect(res.json().map((r: any) => r.operation)).toContain("cdn_store_dns_record");
    const d = await cli(["describe", "cdn_store_dns_record", "-o", "json"], { token: null });
    expect(d.code).toBe(0);
    expect(JSON.stringify(d.json())).toContain("zone_uuid");
  });
});
