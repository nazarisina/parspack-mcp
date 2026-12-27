/**
 * Follow-ups from live testing of the published CLI:
 * 1. compact overview error cells in tables (full details in json / yaml / --debug);
 * 2. CLI wording for products skipped by --products / PARSPACK_PRODUCTS;
 * 3. FORCE_COLOR / NO_COLOR / --no-color on every color path;
 * 4. values of misspelled secret options are redacted from parser errors;
 * 5. formatted prices in quotes.
 */
import { accountOverview, loadConfig, operationsByName } from "@parspack/core";
import { describe, expect, it } from "vitest";
import { colorEnabled, stripAnsi } from "../src/colors.js";
import { OVERVIEW_DISABLED, overviewErrorCell } from "../src/commands/generic.js";
import type { Io } from "../src/io.js";
import { run } from "../src/program.js";
import { formatQuoteDetails } from "../src/views.js";
import { fakeApi } from "./fake-api.js";
import { Capture, cli, FakeStdin, tempDir, TOKEN } from "./harness.js";

const ANSI = /\x1b\[[0-9;]*m/;
const PROBE_OPS = {
  server: "server_list_all_vms",
  cdn: "cdn_get_service_list",
  ssl: "ssl_list_all_ssl_orders",
  domain: "domain_list_domains",
  hosting: "hosting_retrieve_client_hosts",
  paas: "paas_list_applications",
} as const;

/** Run with explicit TTY flags and env; output is NOT cleaned of colors. */
async function raw(argv: string[], options: { env?: Record<string, string>; stdoutTTY?: boolean; stderrTTY?: boolean; fetch?: Io["fetch"] } = {}) {
  const stdout = new Capture(Boolean(options.stdoutTTY));
  const stderr = new Capture(Boolean(options.stderrTTY));
  const code = await run(argv, {
    stdout,
    stderr,
    stdin: new FakeStdin(false, [], ""),
    env: { PARSPACK_API_TOKEN: TOKEN, PARSPACK_CONFIG_DIR: tempDir(), ...options.env },
    platform: "linux",
    homedir: tempDir(),
    sleep: async () => {},
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  return { code, stdout: stdout.text, stderr: stderr.text };
}

const longMessage = "x".repeat(400);
const failing = () =>
  fakeApi({
    server_list_all_vms: () => new Response(JSON.stringify({ message: `Unauthenticated. ${longMessage}` }), { status: 401 }),
    cdn_get_service_list: () => new Response(JSON.stringify({ message: "This service hasn't access to this action" }), { status: 403 }),
    ssl_list_all_ssl_orders: () => new Response(JSON.stringify({ message: `Forbidden ${longMessage}` }), { status: 403 }),
    domain_list_domains: () => new Response(`<html><title>Oops</title><body>${longMessage}</body></html>`, { status: 500, headers: { "content-type": "text/html" } }),
    hosting_retrieve_client_hosts: () => new Response(JSON.stringify({ message: "Too Many Attempts." }), { status: 429 }),
  });

describe("1. overview: compact error cells in tables", () => {
  it("shows one short cell per failed product, no message or hint", async () => {
    const res = await cli(["overview", "-o", "table"], { fetch: failing().fetch, env: { PARSPACK_MAX_RETRIES: "0" } });
    expect(res.code, res.stderr).toBe(0);
    const line = (product: string) => res.stdout.split("\n").find((l) => l.includes(product)) ?? "";
    expect(line("Cloud Server")).toContain("unauthorized (401)");
    expect(line("CDN")).toContain("plan limit (403)");
    expect(line("SSL")).toContain("no access (403)");
    expect(line("Domains")).toContain("error 500");
    expect(line("Hosting")).toContain("rate limited (429)");
    expect(line("PaaS")).toContain("ok");
    expect(res.stdout).not.toMatch(/Hint|Unauthenticated|Forbidden|xxxxx|<html|Authentication failed/);
    for (const l of res.stdout.split("\n")) expect(l.length, l).toBeLessThan(120);
    expect(res.stderr).toContain("see the details with -o json (or --debug)");
  });

  it("keeps the full message (and hint) in json and yaml", async () => {
    const json = await cli(["overview", "-o", "json"], { fetch: failing().fetch, env: { PARSPACK_MAX_RETRIES: "0" } });
    const products = json.json().products;
    expect(products.server).toMatchObject({ status: "error", http_status: 401 });
    expect(products.server.error).toContain("Unauthenticated");
    expect(products.server.error).toContain("Hint:");
    expect(products.cdn.error).toContain("CDN plan");
    const yaml = await cli(["overview", "-o", "yaml"], { fetch: failing().fetch, env: { PARSPACK_MAX_RETRIES: "0" } });
    expect(yaml.stdout).toContain("Unauthenticated");
  });

  it("prints the full messages on stderr with --debug, keeping stdout compact", async () => {
    const res = await cli(["overview", "-o", "table", "--debug"], { fetch: failing().fetch, env: { PARSPACK_MAX_RETRIES: "0" } });
    expect(res.code).toBe(0);
    expect(res.stderr).toMatch(/Cloud Server: .*Unauthenticated/);
    expect(res.stderr).toContain("CDN plan");
    expect(res.stdout).not.toContain("Unauthenticated");
    expect(res.stderr).not.toContain(TOKEN);
  });

  it("network failures and timeouts are compact too", async () => {
    const api = fakeApi();
    const fetch: Io["fetch"] = async (url, init) => {
      if (String(url).includes("/cserver/")) throw Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("getaddrinfo ENOTFOUND"), { code: "ENOTFOUND" }) });
      return api.fetch(url, init);
    };
    const res = await cli(["overview", "-o", "table"], { fetch, env: { PARSPACK_MAX_RETRIES: "0" } });
    expect(res.stdout.split("\n").find((l) => l.includes("Cloud Server"))).toContain("unreachable");
  });

  it.each([
    [{ http_status: 401, error: "x" }, "unauthorized (401)"],
    [{ http_status: 403, error: "Hint: Not available on this zone's CDN plan" }, "plan limit (403)"],
    [{ http_status: 403, error: "This service hasn't access to this action" }, "plan limit (403)"],
    [{ http_status: 403, error: "Forbidden" }, "no access (403)"],
    [{ http_status: 404, error: "x" }, "not found (404)"],
    [{ http_status: 429, error: "x" }, "rate limited (429)"],
    [{ http_status: 500, error: "x" }, "error 500"],
    [{ http_status: 503 }, "error 503"],
    [{ http_status: 302, error: "redirect" }, "redirect (302)"],
    [{ http_status: 200, error: "s: the response from x is larger than 16 bytes and was not read." }, "response too large"],
    [{ error: "s: request timed out after 30000 ms. Hint: The API did not answer in time." }, "timeout"],
    [{ error: "s: network error: fetch failed (ECONNREFUSED)" }, "unreachable"],
    [{ error: "something else" }, "error"],
    [{}, "error"],
  ])("cell for %j is %s", (r, cell) => {
    expect(overviewErrorCell(r)).toBe(cell);
  });
});

describe("2. overview: wording for disabled products", () => {
  it("the CLI says the product is disabled by --products / PARSPACK_PRODUCTS", async () => {
    for (const [argv, env] of [
      [["overview", "--products", "server"], {}],
      [["overview"], { PARSPACK_PRODUCTS: "server" }],
    ] as const) {
      const table = await cli([...argv, "-o", "table"], { fetch: fakeApi().fetch, env: { ...env } });
      expect(table.code, table.stderr).toBe(0);
      const ssl = table.stdout.split("\n").find((l) => l.includes("SSL")) ?? "";
      expect(ssl).toContain("skipped");
      expect(ssl).toContain("product disabled (--products / PARSPACK_PRODUCTS)");
      expect(table.stdout).not.toContain("on this server");
      const json = await cli([...argv, "-o", "json"], { fetch: fakeApi().fetch, env: { ...env } });
      expect(json.json().products.ssl).toEqual({ status: "skipped", reason: OVERVIEW_DISABLED });
    }
  });

  it("the shared core keeps the MCP wording by default", async () => {
    const config = { ...loadConfig({ PARSPACK_API_TOKEN: TOKEN, PARSPACK_PRODUCTS: "server" }) };
    const ctx = { config, byName: operationsByName(), deps: { fetch: fakeApi().fetch } };
    const out = (await accountOverview(ctx)) as any;
    expect(out.result.products.ssl.reason).toBe("product not enabled on this server (PARSPACK_PRODUCTS)");
    const custom = (await accountOverview(ctx, { disabledReason: "off" })) as any;
    expect(custom.result.products.ssl.reason).toBe("off");
  });
});

describe("3. colors: FORCE_COLOR, NO_COLOR, --no-color", () => {
  it.each([
    // env, tty, --no-color, expected
    [{}, true, false, true],
    [{}, false, false, false],
    [{ FORCE_COLOR: "1" }, false, false, true],
    [{ FORCE_COLOR: "" }, false, false, true],
    [{ FORCE_COLOR: "3" }, false, false, true],
    [{ FORCE_COLOR: "true" }, false, false, true],
    [{ FORCE_COLOR: "0" }, true, false, false],
    [{ FORCE_COLOR: "false" }, true, false, false],
    [{ FORCE_COLOR: "1", NO_COLOR: "1" }, false, false, false],
    [{ FORCE_COLOR: "1", NO_COLOR: "1" }, true, false, false],
    [{ FORCE_COLOR: "1" }, false, true, false],
    [{ NO_COLOR: "" }, true, false, true], // an empty NO_COLOR does not count (no-color.org)
    [{ TERM: "dumb" }, true, false, false],
    [{ TERM: "dumb", FORCE_COLOR: "1" }, false, false, true],
  ] as const)("colorEnabled(%j, tty=%s, --no-color=%s) = %s", (env, tty, flag, expected) => {
    expect(colorEnabled({ ...env }, { isTTY: tty }, flag)).toBe(expected);
  });

  /** Every colored output path: table data, write confirmation, dry-run, warnings, error prefix, prompts / quotes. */
  const PATHS: { name: string; argv: string[]; stream: "stdout" | "stderr" }[] = [
    { name: "table (overview)", argv: ["overview", "-o", "table"], stream: "stdout" },
    { name: "key/value table (vm show)", argv: ["server", "vm", "show", "web-1", "-o", "table"], stream: "stdout" },
    { name: "write confirmation", argv: ["server", "vm", "power-on", "web-1", "-o", "table"], stream: "stdout" },
    { name: "dry-run preview", argv: ["call", "server_list_all_vms", "--dry-run", "-o", "table"], stream: "stdout" },
    { name: "warning (--token)", argv: ["--token", "flag-token-123456", "search", "dns"], stream: "stderr" },
    { name: "error prefix", argv: ["call", "nope_op"], stream: "stderr" },
    { name: "price quote", argv: ["server", "vm", "create", "x", "--size", "s-1vcpu-1gb", "--image", "u", "--region", "tehran11"], stream: "stderr" },
  ];

  it.each(PATHS)("$name: FORCE_COLOR colors it when piped; NO_COLOR and --no-color win", async ({ argv, stream }) => {
    const fetch = fakeApi().fetch;
    const forced = await raw(argv, { env: { FORCE_COLOR: "1" }, fetch });
    expect(forced[stream], `${stream}: ${forced.stdout}${forced.stderr}`).toMatch(ANSI);
    const plain = await raw(argv, { fetch });
    expect(plain.stdout + plain.stderr).not.toMatch(ANSI);
    for (const [env, extra] of [
      [{ FORCE_COLOR: "1", NO_COLOR: "1" }, []],
      [{ FORCE_COLOR: "1" }, ["--no-color"]],
    ] as const) {
      const res = await raw([...argv, ...extra], { env: { ...env }, fetch, stdoutTTY: true, stderrTTY: true });
      expect(res.stdout + res.stderr).not.toMatch(ANSI);
    }
  });

  it("each stream decides on its own: piped stdout stays plain while the terminal stderr is colored", async () => {
    const res = await raw(["--token", "flag-token-123456", "overview", "-o", "table"], { stderrTTY: true, fetch: fakeApi().fetch });
    expect(res.stdout).not.toMatch(ANSI);
    expect(res.stderr).toMatch(ANSI); // "warning:"
    const reverse = await raw(["--token", "flag-token-123456", "overview", "-o", "table"], { stdoutTTY: true, fetch: fakeApi().fetch });
    expect(reverse.stdout).toMatch(ANSI);
    expect(reverse.stderr).not.toMatch(ANSI);
    expect(stripAnsi(reverse.stderr)).toContain("warning:");
  });

  it("FORCE_COLOR=0 turns colors off on a terminal", async () => {
    const res = await raw(["overview", "-o", "table"], { env: { FORCE_COLOR: "0" }, stdoutTTY: true, stderrTTY: true, fetch: fakeApi().fetch });
    expect(res.stdout).not.toMatch(ANSI);
  });

  it("commander's help and errors are not affected by the real process streams", async () => {
    for (const env of [{ FORCE_COLOR: "1" }, { NO_COLOR: "1" }, {}]) {
      const help = await raw(["server", "--help"], { env });
      expect(help.code).toBe(0);
      expect(stripAnsi(help.stdout)).toContain("Usage: parspack server");
      const unknown = await raw(["sever"], { env });
      expect(stripAnsi(unknown.stderr)).toContain("Did you mean server?");
    }
  });
});

describe("4. misspelled secret options are redacted from parser errors", () => {
  const SECRET = "Sup3r-Secret-Value-42";
  it.each([
    [[`--tokn=${SECRET}`, "server", "vm", "list"], "--tokn"],
    [["--tokn", SECRET, "server", "vm", "list"], "--tokn"],
    [["server", "vm", "list", `--api-key=${SECRET}`], "--api-key"],
    [["server", "vm", "list", "--apikey", SECRET], "--apikey"],
    [["login", `--password=${SECRET}`], "--password"],
    [["search", "dns", `--secret=${SECRET}`], "--secret"],
    [["search", "dns", `--auth=${SECRET}`], "--auth"],
    [[`--PARSPACK_TOKEN=${SECRET}`, "search", "dns"], "--PARSPACK_TOKEN"],
    [["call", "server_list_all_vms", `--private-key=${SECRET}`], "--private-key"],
  ])("%j", async (argv, option) => {
    const res = await cli(argv, { fetch: fakeApi().fetch });
    expect(res.code).toBe(2);
    expect(res.stderr).toContain(`unknown option '${option}`);
    expect(res.stdout + res.stderr).not.toContain(SECRET);
  });

  it("keeps the suggestion and leaves other unknown options readable", async () => {
    const res = await cli([`--tokn=${SECRET}`, "search", "dns"]);
    expect(res.stderr).toContain("unknown option '--tokn=[REDACTED]'");
    // Commander suggests only for the "--option value" form.
    const spaced = await cli(["--tokn", SECRET, "search", "dns"]);
    expect(spaced.stderr).toContain("Did you mean --token?");
    expect(spaced.stderr).not.toContain(SECRET);
    const other = await cli(["search", "dns", "--outptu=yaml"]);
    expect(other.stderr).toContain("unknown option '--outptu=yaml'");
  });

  it("known options with secret-like names are not treated as secrets", async () => {
    // --public-key is a known option: its value is not a secret and stays visible in errors.
    const res = await cli(["server", "ssh-key", "add", "laptop", "--public-key", "ssh-ed25519 AAAA", "--bogus"]);
    expect(res.code).toBe(2);
    expect(res.stderr).toContain("unknown option '--bogus'");
  });
});

describe("5. price quote formatting", () => {
  it.each([
    [{ price: 990000 }, { price: "990,000" }],
    [{ price: "990000", currency: "IRR" }, { price: "990,000 IRR" }],
    // Toman in any spelling is shown as "T".
    [{ price_monthly: 3500000, memory: 4096, disk: 80, vcpus: 2, transfer: 4, slug: "s", currency: "Toman" }, { price_monthly: "3,500,000 T", memory: 4096, disk: 80, vcpus: 2, transfer: 4, slug: "s" }],
    [{ price: 5000, currency: "IRT" }, { price: "5,000 T" }],
    // Every billing-cycle key is a price (regression: quarterly was printed raw).
    [
      { plan: "standard", prices: { currency: "T", monthly: 150000, quarterly: 405000, semiannually: 765000, annually: 1440000, biennially: 2600000 } },
      { plan: "standard", "prices.monthly": "150,000 T", "prices.quarterly": "405,000 T", "prices.semiannually": "765,000 T", "prices.annually": "1,440,000 T", "prices.biennially": "2,600,000 T" },
    ],
    [{ "example.ir": { register: 100000, renew: 120000, transfer: 90000 } }, { "example.ir.register": "100,000", "example.ir.renew": "120,000", "example.ir.transfer": "90,000" }],
    [{ currency: "IRR", tld: { ir: { register: 100000 } } }, { "tld.ir.register": "100,000 IRR" }],
    [{ items: [{ cost: 1500, product_id: 12345 }] }, { "items.0.cost": "1,500", "items.0.product_id": 12345 }],
    [{ plan: "pro", price: 0, billing_cycle: "monthly" }, { plan: "pro", price: "0", billing_cycle: "monthly" }],
    [{ total: "n/a" }, { total: "n/a" }],
    [1234567, { price: "1,234,567" }],
    ["free", { price: "free" }],
  ])("%j -> %j", (details, expected) => {
    expect(formatQuoteDetails(details)).toEqual(expected);
  });
});
