/**
 * CLI user experience: help for every command, suggestions and exit codes,
 * output modes, terminal detection and colors, config locations, profiles,
 * completion scripts, and a canary audit that no secret reaches the terminal.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { operationsByName } from "@parspack/core";
import type { Command } from "commander";
import { afterEach, describe, expect, it, vi } from "vitest";
import YAML from "yaml";
import type { CliContext } from "../src/commands/common.js";
import type { Io } from "../src/io.js";
import { buildProgram, run } from "../src/program.js";
import { minimalArgs } from "../../core/tests/schema.js";
import { CANNED, fakeApi, ZONE } from "./fake-api.js";
import { Capture, cli, FakeStdin, tempDir, TOKEN } from "./harness.js";

const ANSI = /\x1b\[[0-9;]*m/;

function allCommands(): { path: string[]; leaf: boolean; cmd: Command }[] {
  const ctx: CliContext = { io: { stdout: { write: () => true }, stderr: { write: () => true }, env: {} } as never, examples: new Map() };
  const program = buildProgram(ctx);
  const out: { path: string[]; leaf: boolean; cmd: Command }[] = [];
  const walk = (cmd: Command, path: string[]): void => {
    for (const c of cmd.commands) {
      const p = [...path, c.name()];
      out.push({ path: p, leaf: c.commands.length === 0, cmd: c });
      walk(c, p);
    }
  };
  walk(program, []);
  return out;
}
const COMMANDS = allCommands();

/** Run with full control of the Io (platform, TTY flags), returning raw (uncleaned) output. */
async function raw(argv: string[], io: Partial<Io> & { env: Record<string, string> }): Promise<{ code: number; stdout: string; stderr: string }> {
  const stdout = (io.stdout as Capture | undefined) ?? new Capture(false);
  const stderr = (io.stderr as Capture | undefined) ?? new Capture(false);
  const home = tempDir();
  const code = await run(argv, {
    stdin: new FakeStdin(false, [], ""),
    platform: "linux",
    homedir: home,
    sleep: async () => {},
    ...io,
    stdout,
    stderr,
  });
  return { code, stdout: stdout.text, stderr: stderr.text };
}

describe("help", () => {
  it("lists every top-level command with examples and exit codes", async () => {
    const res = await cli(["--help"]);
    expect(res.code).toBe(0);
    for (const name of ["login", "overview", "search", "describe", "call", "server", "cdn", "ssl", "domain", "hosting", "paas", "completion"]) expect(res.stdout).toContain(name);
    expect(res.stdout).toContain("Examples:");
    expect(res.stdout).toContain("Exit codes:");
    expect(res.stdout).toContain("Unofficial");
  });

  it.each(COMMANDS.map((c) => [c.path.join(" "), c] as const))("%s --help", async (_name, c) => {
    const res = await cli([...c.path, "--help"]);
    expect(res.code).toBe(0);
    expect(res.stderr).toBe("");
    expect(res.stdout).toContain(`Usage: parspack ${c.path.join(" ")}`);
    // Global options are shown on every command.
    expect(res.stdout).toContain("--dry-run");
    if (c.leaf) {
      expect(res.stdout, "leaf commands show examples").toContain("Examples:\n  $ ");
      for (const line of res.stdout.split("\n").filter((l) => l.startsWith("  $ parspack "))) {
        // Examples name the command they belong to (or a pipeline into it).
        expect(line).toContain(`parspack ${c.path.join(" ")}`);
      }
    } else {
      for (const child of c.cmd.commands) expect(res.stdout).toContain(child.name());
    }
  });

  it("`help <command>` works like --help", async () => {
    const res = await cli(["help", "server"]);
    expect(res.code).toBe(0);
    expect(res.stdout).toContain("Usage: parspack server");
  });

  it("a group without a subcommand shows its help (on stderr) and exits 2", async () => {
    const res = await cli(["server"]);
    expect(res.code).toBe(2);
    expect(res.stdout).toBe("");
    expect(res.stderr).toContain("Usage: parspack server");
  });

  it("prints the version", async () => {
    const { VERSION } = await import("../src/version.js");
    for (const flag of ["--version", "-V"]) {
      const res = await cli([flag]);
      expect(res.code).toBe(0);
      expect(res.stdout.trim()).toBe(VERSION);
    }
  });
});

describe("usage errors (exit 2) with suggestions", () => {
  it.each([
    [["sever"], /unknown command 'sever'[\s\S]*Did you mean server\?/],
    [["server", "vm", "lst"], /unknown command 'lst'[\s\S]*Did you mean list\?/],
    [["cdn", "dsn"], /Did you mean dns\?/],
    [["search", "dns", "--limt", "3"], /unknown option '--limt'[\s\S]*Did you mean --limit\?/],
    [["server", "vm", "list", "--outptu", "json"], /unknown option '--outptu'[\s\S]*Did you mean --output\?/],
    [["--dryrun", "search", "x"], /unknown option '--dryrun'[\s\S]*Did you mean --dry-run\?/],
  ])("%j", async (argv, message) => {
    const res = await cli(argv);
    expect(res.code).toBe(2);
    expect(res.stderr).toMatch(message);
    expect(res.stdout).toBe("");
  });

  it.each([
    [["-o", "xml", "search", "dns"], /argument 'xml' is invalid. Allowed choices are table, json, yaml, raw/],
    [["describe"], /missing required argument 'operation'/],
    [["call", "no_such_operation"], /Unknown operation "no_such_operation"/],
    [["search", "dns", "--limit", "abc"], /--limit/],
    [["search", "dns", "--product", "nope"], /Unknown product "nope"/],
    [["completion", "tcsh"], /Unknown shell "tcsh"/],
    [["call", "server_list_all_vms", "--param", "noequals"], /noequals/],
    [["call", "server_list_all_vms", "--data", "{not json"], /JSON/],
    [["call", "server_list_all_vms", "--data", "[1,2]"], /--data must be a JSON object/],
    [["server", "vm", "list", "--timeout", "-3"], /timeout/i],
  ])("%j", async (argv, message) => {
    const res = await cli(argv, { fetch: fakeApi().fetch });
    expect(res.code, res.stderr).toBe(2);
    expect(res.stderr).toMatch(message);
  });

  it("suggests close operation names for typos in `call` and `describe`", async () => {
    const res = await cli(["describe", "server_list_all_vm"]);
    expect(res.code).toBe(2);
    expect(res.stderr).toContain("server_list_all_vms");
  });
});

describe("output modes", () => {
  /** List commands, their canned operation, and a field every item has. */
  const LISTS: [string[], string, string][] = [
    [["server", "vm", "list"], "server_list_all_vms", "name"],
    [["server", "image", "list"], "server_list_all_images", "slug"],
    [["server", "size", "list"], "server_list_all_vm_sizes", "slug"],
    [["server", "region", "list"], "server_list_all_data_center_regions", "slug"],
    [["server", "firewall", "list"], "server_list_of_all_firewalls_for_a_user", "name"],
    [["server", "ssh-key", "list"], "server_list_all_ssh_keys", "name"],
    [["cdn", "zone", "list"], "cdn_get_service_list", "uuid"],
    [["cdn", "dns", "list", "example.com"], "cdn_index_dns_record", "host"],
    [["ssl", "order", "list"], "ssl_list_all_ssl_orders", "domain"],
    [["domain", "list"], "domain_list_domains", "domain"],
    [["hosting", "list"], "hosting_retrieve_client_hosts", "domain"],
    [["hosting", "email", "list", "example.com"], "hosting_list_email_accounts", "email"],
    [["paas", "app", "list"], "paas_list_applications", "kind"],
  ];

  it.each(LISTS)("%j renders table / json / yaml / raw / --query / --all", async (argv, _op, field) => {
    const api = fakeApi();
    const table = await cli([...argv, "-o", "table"], { fetch: api.fetch });
    expect(table.code, table.stderr).toBe(0);
    expect(table.stdout).toMatch(/[A-Z]{2,}/); // a header row
    expect(() => JSON.parse(table.stdout)).toThrow();

    const json = await cli([...argv, "-o", "json"], { fetch: api.fetch });
    expect(json.code).toBe(0);
    const items = json.json();
    expect(Array.isArray(items)).toBe(true);
    expect(items.length).toBeGreaterThan(0);

    const yaml = await cli([...argv, "-o", "yaml"], { fetch: api.fetch });
    expect(yaml.code).toBe(0);
    expect(YAML.parse(yaml.stdout)).toEqual(items);

    const rawOut = await cli([...argv, "-o", "raw"], { fetch: api.fetch });
    expect(rawOut.code).toBe(0);
    expect(rawOut.stdout.trim().length).toBeGreaterThan(0);

    const query = await cli([...argv, "-o", "json", "--query", field], { fetch: api.fetch });
    expect(query.code, query.stderr).toBe(0);
    expect(query.json()).toEqual(items.map((i: any) => i[field]));

    const all = await cli([...argv, "--all", "-o", "json"], { fetch: api.fetch });
    expect(all.code, all.stderr).toBe(0);
    expect(all.json()).toEqual(items);
  });

  it("raw prints scalars without quotes and lists one per line", async () => {
    const res = await cli(["server", "vm", "list", "-o", "raw", "--query", "name"], { fetch: fakeApi().fetch });
    expect(res.stdout).toBe("web-1\nweb-2\n");
  });

  it("defaults to a table on a terminal and JSON when piped", async () => {
    const api = fakeApi();
    const tty = await cli(["server", "vm", "list"], { fetch: api.fetch, tty: true });
    expect(tty.stdout).toContain("NAME");
    expect(tty.stdout).toContain("web-1");
    const piped = await cli(["server", "vm", "list"], { fetch: api.fetch });
    expect(JSON.parse(piped.stdout)[0].name).toBe("web-1");
  });

  it("prints an empty-list message in tables and [] in JSON", async () => {
    const api = fakeApi({ server_list_all_vms: () => ({ vms: [], meta: { total: 0 } }) });
    expect((await cli(["server", "vm", "list", "-o", "json"], { fetch: api.fetch })).json()).toEqual([]);
    const table = await cli(["server", "vm", "list", "-o", "table"], { fetch: api.fetch });
    expect(table.code).toBe(0);
    expect(table.stdout.trim().length).toBeGreaterThan(0);
  });

  it("follows every page with --all", async () => {
    let page = 0;
    const api = fakeApi({
      domain_list_domains: (call) => {
        page = Number(call.url.searchParams.get("page") ?? 1);
        return { data: [{ id: `d${page}`, domain: `site${page}.ir` }], meta: { current_page: page, last_page: 3, total: 3 } };
      },
    });
    const res = await cli(["domain", "list", "--all", "-o", "json"], { fetch: api.fetch });
    expect(res.code, res.stderr).toBe(0);
    expect(res.json().map((d: any) => d.domain)).toEqual(["site1.ir", "site2.ir", "site3.ir"]);
    expect(page).toBe(3);
  });

  it("`call` with --all pages generic GETs and honours --max-pages", async () => {
    const api = fakeApi({
      domain_list_domains: (call) => {
        const page = Number(call.url.searchParams.get("page") ?? 1);
        return { data: [{ id: `d${page}` }], meta: { current_page: page, last_page: 9, total: 9 } };
      },
    });
    const res = await cli(["call", "domain_list_domains", "--all", "--max-pages", "2", "-o", "json"], { fetch: api.fetch });
    expect(res.code, res.stderr).toBe(0);
    expect(res.json()).toEqual([{ id: "d1" }, { id: "d2" }]);
    expect(api.calls).toHaveLength(2);
  });

  it("`call` prints the list of a GET in table mode and the whole body otherwise", async () => {
    const api = fakeApi();
    const table = await cli(["call", "server_list_all_ssh_keys", "-o", "table"], { fetch: api.fetch });
    expect(table.stdout).toContain("old-laptop");
    const json = await cli(["call", "server_list_all_ssh_keys", "-o", "json"], { fetch: api.fetch });
    expect(json.json().ssh_keys).toHaveLength(2);
  });

  it("`call` reads --data from a file and from stdin; --param overrides it", async () => {
    const dir = tempDir();
    const file = join(dir, "body.json");
    writeFileSync(file, JSON.stringify({ zone_uuid: ZONE, type: "A", host: "www", ttl: 300, proxy: "direct", record: [{ content: "203.0.113.10" }] }));
    const api = fakeApi();
    const fromFile = await cli(["call", "cdn_store_dns_record", "--data", `@${file}`, "--param", "ttl=60", "--dry-run"], { fetch: api.fetch });
    expect(fromFile.code, fromFile.stderr).toBe(0);
    expect(fromFile.stdout).toContain('"ttl": 60');
    expect(fromFile.stdout).toContain('"host": "www"');
    const fromStdin = await cli(["call", "cdn_store_dns_record", "--data", "-", "--dry-run"], { fetch: api.fetch, stdin: JSON.stringify({ zone_uuid: ZONE, host: "x", type: "A", ttl: 120, proxy: "direct", record: [{ content: "203.0.113.10" }] }) });
    expect(fromStdin.code, fromStdin.stderr).toBe(0);
    expect(fromStdin.stdout).toContain('"host": "x"');
    const missing = await cli(["call", "cdn_store_dns_record", "--data", `@${join(dir, "nope.json")}`]);
    expect(missing.code).toBe(2);
  });

  it("describe renders parameters and an example in table mode, and full details as JSON", async () => {
    const table = await cli(["describe", "server_initiate_a_vm_action", "-o", "table"]);
    expect(table.code).toBe(0);
    expect(table.stdout).toContain("Parameters");
    expect(table.stdout).toContain("parspack call server_initiate_a_vm_action --param id=<id>");
    expect(table.stdout).toContain("risky_values");
    const nested = await cli(["describe", "cdn_store_origin_rule", "-o", "table"]);
    expect(nested.stdout).toContain("--data @body.json");
    const json = await cli(["describe", "server_list_all_vms", "-o", "json"]);
    expect(json.json()).toMatchObject({ operation: "server_list_all_vms", read_only: true });
  });

  it("search shows blocked operations and the closest matches", async () => {
    const res = await cli(["search", "delete", "vm", "-o", "table"], { env: { PARSPACK_READ_ONLY: "true" } });
    expect(res.code).toBe(0);
    expect(res.stdout).toContain("blocked");
    const partial = await cli(["search", "vm", "zzzqqq", "-o", "json"]);
    expect(partial.stderr).toContain("closest matches");
    const none = await cli(["search", "zzzqqq", "-o", "table"]);
    expect(none.stdout).toContain("No matching operation.");
    const filtered = await cli(["search", "backup", "--method", "GET", "--product", "hosting", "--limit", "2", "-o", "json"]);
    expect(filtered.json()).toHaveLength(2);
    for (const r of filtered.json()) expect(r.method).toBe("GET");
  });

  it("overview renders one row per product in a table, with errors", async () => {
    const api = fakeApi({ ssl_list_all_ssl_orders: () => new Response(JSON.stringify({ message: "Forbidden" }), { status: 403 }) });
    const res = await cli(["overview", "-o", "table"], { fetch: api.fetch });
    expect(res.code, res.stderr).toBe(0);
    expect(res.stdout).toContain("Cloud Server");
    expect(res.stdout).toContain("web-1, web-2");
    expect(res.stdout).toContain("no access (403)");
    const counts = await cli(["overview", "--max-items", "0", "-o", "json"], { fetch: fakeApi().fetch });
    expect(counts.json().products.server.count).toBe(2);
    expect((await cli(["overview", "--max-items", "-1"])).code).toBe(2);
  });
});

describe("colors", () => {
  it("colors on a terminal and never when piped, with NO_COLOR or --no-color", async () => {
    const api = fakeApi();
    const ttyIo = () => ({ stdout: new Capture(true), stderr: new Capture(true) });
    const base = { PARSPACK_API_TOKEN: TOKEN, PARSPACK_CONFIG_DIR: tempDir() };
    const colored = await raw(["overview"], { ...ttyIo(), env: base, fetch: api.fetch });
    expect(colored.code).toBe(0);
    expect(colored.stdout).toMatch(ANSI);
    for (const [argv, env] of [
      [["overview"], { ...base, NO_COLOR: "1" }],
      [["overview", "--no-color"], base],
    ] as const) {
      const res = await raw([...argv], { ...ttyIo(), env: { ...env }, fetch: api.fetch });
      expect(res.code).toBe(0);
      expect(res.stdout).not.toMatch(ANSI);
      expect(res.stdout).toContain("ok");
    }
    const piped = await raw(["overview", "-o", "table"], { env: base, fetch: api.fetch });
    expect(piped.stdout).not.toMatch(ANSI);
  });

  it("colors the error prefix only on a terminal", async () => {
    const tty = await raw(["call", "nope_op"], { stdout: new Capture(true), stderr: new Capture(true), env: { PARSPACK_API_TOKEN: TOKEN } });
    expect(tty.stderr).toMatch(ANSI);
    const noColor = await raw(["call", "nope_op"], { stdout: new Capture(true), stderr: new Capture(true), env: { PARSPACK_API_TOKEN: TOKEN, NO_COLOR: "1" } });
    expect(noColor.stderr).not.toMatch(ANSI);
    expect(noColor.stderr).toContain("error:");
  });
});

describe("config location and profiles", () => {
  it("stores profiles under %APPDATA%\\parspack on Windows, or the roaming profile when APPDATA is unset", async () => {
    const appData = tempDir();
    const login = await raw(["login", "--with-token", "--no-verify", "-o", "json"], {
      platform: "win32",
      env: { APPDATA: appData },
      stdin: new FakeStdin(false, [], "win-token-123456\n"),
    });
    expect(login.code, login.stderr).toBe(0);
    expect(JSON.parse(login.stdout).config_file).toBe(join(appData, "parspack", "config.json"));
    expect(existsSync(join(appData, "parspack", "config.json"))).toBe(true);

    const home = tempDir();
    const fallback = await raw(["whoami", "--offline", "-o", "json"], { platform: "win32", homedir: home, env: { PARSPACK_API_TOKEN: TOKEN } });
    expect(JSON.parse(fallback.stdout).config_file).toBe(join(home, "AppData", "Roaming", "parspack", "config.json"));
  });

  it("uses XDG_CONFIG_HOME, then ~/.config on Linux and macOS", async () => {
    const xdg = tempDir();
    const a = await raw(["whoami", "--offline", "-o", "json"], { env: { PARSPACK_API_TOKEN: TOKEN, XDG_CONFIG_HOME: xdg } });
    expect(JSON.parse(a.stdout).config_file).toBe(join(xdg, "parspack", "config.json"));
    const home = tempDir();
    const b = await raw(["whoami", "--offline", "-o", "json"], { platform: "darwin", homedir: home, env: { PARSPACK_API_TOKEN: TOKEN } });
    expect(JSON.parse(b.stdout).config_file).toBe(join(home, ".config", "parspack", "config.json"));
  });

  it("switches between profiles and resolves the right token for each", async () => {
    const dir = tempDir();
    const api = fakeApi();
    const login = (profile: string, token: string) => cli(["login", "--with-token", "--profile", profile, "-o", "json"], { configDir: dir, token: null, stdin: `${token}\n`, fetch: api.fetch });
    expect((await login("work", "work-token-AAAA1111")).code).toBe(0);
    expect((await login("home", "home-token-BBBB2222")).code).toBe(0);

    const list = await cli(["profiles", "list", "-o", "json"], { configDir: dir, token: null });
    expect(list.json().map((p: any) => [p.name, p.active])).toEqual([
      ["work", false],
      ["home", true],
    ]);
    expect(list.stdout).not.toContain("work-token-AAAA1111");
    const listTable = await cli(["profiles", "list", "-o", "table"], { configDir: dir, token: null });
    expect(listTable.stdout).toMatch(/home\s+│?\s*\*/);

    const authOf = async (argv: string[], env: Record<string, string> = {}) => {
      const before = api.calls.length;
      const res = await cli([...argv, "server", "ssh-key", "list", "-o", "json"], { configDir: dir, token: null, env, fetch: api.fetch });
      expect(res.code, res.stderr).toBe(0);
      return api.calls.slice(before).map((c) => c.headers.Authorization);
    };
    expect(await authOf([])).toEqual(["Bearer home-token-BBBB2222"]);
    expect(await authOf(["--profile", "work"])).toEqual(["Bearer work-token-AAAA1111"]);
    expect(await authOf([], { PARSPACK_PROFILE: "work" })).toEqual(["Bearer work-token-AAAA1111"]);
    expect(await authOf(["--token", "flag-token-CCCC3333"])).toEqual(["Bearer flag-token-CCCC3333"]);
    expect(await authOf([], { PARSPACK_API_TOKEN: "env-token-DDDD4444" })).toEqual(["Bearer env-token-DDDD4444"]);

    const use = await cli(["profiles", "use", "work"], { configDir: dir, token: null, tty: true });
    expect(use.code).toBe(0);
    expect(use.stdout).toContain("Active profile: work");
    expect(await authOf([])).toEqual(["Bearer work-token-AAAA1111"]);

    const who = await cli(["whoami", "--offline", "-o", "json"], { configDir: dir, token: null });
    expect(who.json()).toMatchObject({ profile: "work", token_source: 'profile "work"', token: "work…1111" });

    const removed = await cli(["profiles", "remove", "work", "-o", "json"], { configDir: dir, token: null });
    expect(removed.json()).toEqual({ removed: "work", active: "home" });
    const logout = await cli(["logout", "-o", "json"], { configDir: dir, token: null, env: { PARSPACK_API_TOKEN: "still-set-123456" } });
    expect(logout.json()).toEqual({ removed: "home", active: null });
    expect(logout.stderr).toContain("PARSPACK_API_TOKEN is still set");
    const empty = await cli(["profiles", "list", "-o", "table"], { configDir: dir, token: null });
    expect(empty.stdout).toContain("No profiles yet.");
    const none = await cli(["server", "vm", "list"], { configDir: dir, token: null, fetch: api.fetch });
    expect(none.code).toBe(4);
  });

  it("table output for login, use, remove and logout", async () => {
    const dir = tempDir();
    const opts = { configDir: dir, token: null, tty: true } as const;
    const login = await cli(["login", "--with-token", "--no-verify", "--profile", "a"], { ...opts, tty: false, stdin: "Bearer tok-aaaa-1234567\n" });
    expect(login.code).toBe(0);
    expect(JSON.parse(login.stdout).token).not.toContain("1234567");
    expect(JSON.parse(readFileSync(join(dir, "config.json"), "utf8")).profiles.a.token).toBe("tok-aaaa-1234567");
    await cli(["login", "--with-token", "--no-verify", "--profile", "b", "-o", "table"], { configDir: dir, token: null, stdin: "tok-bbbb-1234567\n" });
    expect((await cli(["profiles", "use", "a"], opts)).stdout).toContain("✓ Active profile: a");
    expect((await cli(["profiles", "remove", "b"], opts)).stdout).toContain('Removed profile "b"');
    const out = await cli(["logout"], opts);
    expect(out.stdout).toContain('Removed profile "a"');
    expect(out.stdout).not.toContain("Active profile");
  });

  it("rejects unknown, prototype and invalid profile names", async () => {
    const dir = tempDir();
    await cli(["login", "--with-token", "--no-verify", "--profile", "real"], { configDir: dir, token: null, stdin: "tok-real-1234567\n" });
    for (const name of ["missing", "constructor", "toString", "__proto__", "hasOwnProperty"]) {
      for (const argv of [["profiles", "use", name], ["profiles", "remove", name], ["logout", "--profile", name]]) {
        const res = await cli(argv, { configDir: dir, token: null });
        expect(res.code, `${argv.join(" ")}: ${res.stdout}`).toBe(2);
        expect(res.stderr).toContain(`No saved profile "${name}"`);
      }
    }
    // The config was left alone.
    expect(JSON.parse(readFileSync(join(dir, "config.json"), "utf8")).active).toBe("real");
    const bad = await cli(["login", "--with-token", "--no-verify", "--profile", "../evil"], { configDir: dir, token: null, stdin: "tok-1234567890\n" });
    expect(bad.code).toBe(2);
    expect(bad.stderr).toContain("Invalid profile name");
  });

  it("ignores a __proto__ profile in a hand-edited config (it would lend its token to every name)", async () => {
    const dir = tempDir();
    writeFileSync(join(dir, "config.json"), '{"active":"ghost","profiles":{"__proto__":{"token":"proto-token-123456"}}}');
    const api = fakeApi();
    const res = await cli(["server", "vm", "list"], { configDir: dir, token: null, fetch: api.fetch });
    expect(res.code).toBe(4);
    expect(api.calls).toHaveLength(0);
  });

  it("reports a broken config file as a usage error", async () => {
    const dir = tempDir();
    writeFileSync(join(dir, "config.json"), "{ broken");
    const res = await cli(["profiles", "list"], { configDir: dir, token: null });
    expect(res.code).toBe(2);
    expect(res.stderr).toContain("Cannot read");
  });

  it("login: prompts with hidden input on a terminal, refuses without one, and checks the token", async () => {
    const dir = tempDir();
    const api = fakeApi();
    const prompted = await cli(["login", "-o", "json"], { configDir: dir, token: null, answers: ["typed-token-12345678"], fetch: api.fetch });
    expect(prompted.code, prompted.stderr).toBe(0);
    expect(prompted.stderr).toContain("Parspack API token: ");
    expect(prompted.stderr).not.toContain("typed-token-12345678");
    expect(prompted.json().products).toEqual(["server", "cdn", "ssl", "domain", "hosting", "paas"]);
    // The probe uses only the new token, never one from the environment.
    for (const c of api.calls) expect(c.headers.Authorization ?? c.headers["x-api-key"]).toMatch(/typed-token-12345678/);

    const noTty = await cli(["login"], { configDir: dir, token: null });
    expect(noTty.code).toBe(2);
    expect(noTty.stderr).toContain("--with-token");

    const short = await cli(["login", "--with-token"], { configDir: dir, token: null, stdin: "abc\n" });
    expect(short.code).toBe(2);
    expect((await cli(["login", "--dry-run", "--with-token"], { configDir: dir, token: null, stdin: "tok-12345678\n" })).code).toBe(2);

    const status = (code: number) => fakeApi(Object.fromEntries(["server_list_all_vms", "cdn_get_service_list", "ssl_list_all_ssl_orders", "domain_list_domains", "hosting_retrieve_client_hosts", "paas_list_applications"].map((op) => [op, () => new Response("{}", { status: code })])));
    const rejected = await cli(["login", "--with-token"], { configDir: dir, token: null, stdin: "bad-token-1234567\n", fetch: status(401).fetch });
    expect(rejected.code).toBe(4);
    expect(rejected.stderr).toContain("nothing was saved");
    const forbidden = await cli(["login", "--with-token"], { configDir: dir, token: null, stdin: "bad-token-1234567\n", fetch: status(403).fetch });
    expect(forbidden.code).toBe(4);
    expect(forbidden.stderr).toContain("403 everywhere");
    const offline = await cli(["login", "--with-token"], { configDir: dir, token: null, stdin: "bad-token-1234567\n", fetch: async () => { throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } }); } });
    expect(offline.code).toBe(1);
    expect(offline.stderr).toContain("Could not reach");
    const partial = fakeApi({ paas_list_applications: () => new Response("{}", { status: 403 }) });
    const ok = await cli(["login", "--with-token", "--profile", "part", "-o", "table"], { configDir: dir, token: null, stdin: "part-token-1234567\n", fetch: partial.fetch, tty: true });
    expect(ok.code, ok.stderr).toBe(0);
    expect(ok.stdout).toContain("it can reach: server, cdn, ssl, domain, hosting.");
  });

  it("whoami probes every product and shows the access table", async () => {
    const api = fakeApi({ hosting_retrieve_client_hosts: () => new Response("{}", { status: 401 }), domain_list_domains: () => new Response("{}", { status: 500 }) });
    const res = await cli(["whoami", "-o", "table"], { fetch: api.fetch, env: { PARSPACK_MAX_RETRIES: "0" } });
    expect(res.code, res.stderr).toBe(0);
    expect(res.stdout).toContain("PARSPACK_API_TOKEN");
    expect(res.stdout).toMatch(/hosting\s*│?\s*unauthorized \(401\)/);
    expect(res.stdout).toMatch(/domain\s*│?\s*error \(HTTP 500\)/);
    const json = await cli(["whoami", "--token", "flag-token-12345678", "-o", "json"], { fetch: fakeApi().fetch });
    expect(json.json()).toMatchObject({ token_source: "--token flag", products: { server: "ok", paas: "ok" } });
    const none = await cli(["whoami"], { token: null });
    expect(none.code).toBe(4);
  });
});

describe("shell completion", () => {
  it.each(["bash", "zsh", "fish", "powershell"])("prints a %s script that calls back into __complete", async (shell) => {
    const res = await cli(["completion", shell]);
    expect(res.code).toBe(0);
    expect(res.stdout).toContain("parspack __complete");
  });

  it("the bash script is valid bash (bash -n)", async () => {
    const bash = spawnSync("bash", ["--version"], { encoding: "utf8" });
    if (bash.status !== 0) return; // no bash on this machine
    const res = await cli(["completion", "bash"]);
    const dir = tempDir();
    const file = join(dir, "parspack.bash");
    writeFileSync(file, res.stdout);
    const check = spawnSync("bash", ["-n", file], { encoding: "utf8" });
    expect(check.status, check.stderr).toBe(0);
    // And it defines the completion function when sourced.
    const sourced = spawnSync("bash", ["-c", `complete() { :; }; source "${file.replace(/\\/g, "/")}" && declare -F _parspack_complete`], { encoding: "utf8" });
    expect(sourced.stdout.trim(), sourced.stderr).toBe("_parspack_complete");
  });

  it("completes commands, subcommands, options and option values", async () => {
    const at = async (index: number, ...words: string[]) => (await cli(["__complete", String(index), ...words])).stdout.trim().split("\n");
    expect(await at(0, "se")).toEqual(["search", "server"]);
    expect(await at(1, "server", "")).toEqual(expect.arrayContaining(["vm", "image", "firewall"]));
    expect(await at(2, "server", "vm", "l")).toEqual(["list"]);
    expect(await at(3, "server", "vm", "list", "--out")).toEqual(["--output"]);
    expect(await at(4, "server", "vm", "list", "-o", "")).toEqual(["table", "json", "yaml", "raw"]);
    expect(await at(5, "--profile", "x", "server", "vm", "list", "")).toEqual(expect.arrayContaining([]));
    expect(await at(1, "-o=json", "")).toEqual(expect.arrayContaining(["server"]));
    // A missing / bad index completes the word after the last one.
    expect((await cli(["__complete", "x", "server"])).stdout).toContain("vm\n");
  });
});

describe("tables for every curated read command", () => {
  /** Read commands whose table renderers are not exercised elsewhere. */
  const READS = [
    ["server", "vm", "show", "web-1"],
    ["server", "firewall", "show", "web"],
    ["cdn", "zone", "show", "example.com"],
    ["cdn", "ssl", "show", "example.com"],
    ["cdn", "ddos", "show", "example.com"],
    ["cdn", "cache", "settings", "example.com"],
    ["cdn", "rule", "origin", "list", "example.com"],
    ["cdn", "rule", "page", "list", "example.com"],
    ["cdn", "lb", "list", "example.com"],
    ["ssl", "products"],
    ["domain", "check", "example.ir"],
    ["domain", "pricing"],
    ["hosting", "show", "example.com"],
    ["hosting", "db", "list", "example.com"],
    ["hosting", "cron", "list", "example.com"],
    ["hosting", "ssl", "status", "example.com"],
    ["hosting", "backup", "list", "example.com"],
    ["paas", "env", "get", "my-n8n"],
    ["paas", "backup", "list", "my-n8n"],
  ];
  const RICH = {
    ...CANNED,
    cdn_index_origin_rules: () => ({ data: [{ id: 1, name: "api", operator: "eq", upstream_ip: "192.0.2.1", status: true, priority: 1 }] }),
    cdn_index_page_rules: () => ({ data: [{ id: 2, name: "static", type: "cache", value: "1d", enabled: true, priority: 2 }] }),
    cdn_index_load_balance: () => ({ data: [{ id: 3, name: "pool", method: "round_robin", enabled: true, servers: [{ ip: "192.0.2.5" }, { name: "b" }] }, { id: 4, name: "p2", servers_count: 2 }] }),
    hosting_list_backups: () => ({ data: [{ id: 345, backup_name: "daily", backup_type: "full", size: 10, date: "2026-01-01" }, { name: "weekly", creationTimestamp: "2026-01-02" }] }),
  };

  it.each(READS.map((a) => [a.join(" "), a] as const))("%s", async (_name, argv) => {
    const api = fakeApi(RICH);
    const res = await cli([...argv, "-o", "table"], { fetch: api.fetch, tty: true });
    expect(res.stderr, res.stderr).not.toMatch(/TypeError|Cannot read|undefined is not/);
    expect(res.code, res.stderr).toBe(0);
    expect(res.stdout.trim().length).toBeGreaterThan(0);
    expect(res.stdout).not.toContain("[object Object]");
  });
});

/** `call <op>` with the operation's required arguments filled in, plus overrides. */
function withMinimal(name: string, overrides: Record<string, unknown>): string[] {
  const op = operationsByName().get(name)!;
  return ["call", name, "--data", JSON.stringify({ ...minimalArgs(op), ...overrides })];
}

describe("price quotes", () => {
  it.each([
    [["server", "vm", "create", "web-3", "--size", "s-2vcpu-4gb", "--image", "ubuntu24-cloudinit-qcow2", "--region", "tehran11"], /price_monthly\s+3,500,000\n/],
    [["call", "domain_register_domain", "--param", "data.domain=shop.example.ir", "--param", "data.period=1"], /shop\.example\.ir\.register\s+100,000\n/],
    [withMinimal("ssl_create_a_new_ssl_order", { product_slug: "DV", domain: "example.com" }), /price\s+100,000\n/],
    [withMinimal("cdn_order", { domain: "example.com", plan: "pro", billing_cycle: "monthly" }), /price\s+990,000 IRR\n/],
    [withMinimal("hosting_modify_host", { host_id: "h1abc" }), /cost\s+120,000 T\n/],
  ])("%j shows the price (formatted) before asking", async (argv, price) => {
    const api = fakeApi({
      cdn_index_order_packages: () => ({ data: [{ slug: "pro", price: 990000, currency: "IRR" }, { slug: "free", price: 0, currency: "IRR" }] }),
      hosting_modify_host_cost: () => ({ data: { currency: "Toman", cost: 120000 } }),
    });
    const res = await cli(argv, { fetch: api.fetch, answers: ["n"] });
    expect(res.code, res.stderr).toBe(3);
    expect(res.stderr).toMatch(price);
    expect(res.stderr).not.toMatch(/\b(3500000|100000|990000|120000)\b/); // no unformatted price left
  });

  it("formats prices with thousands separators and the API's currency unit (regression)", async () => {
    const sizes = fakeApi({
      server_list_all_vm_sizes: () => ({ sizes: [{ slug: "s-2vcpu-4gb", vcpus: 2, memory: 4096, disk: 80, transfer: 2, price_monthly: 3500000, price_hourly: "4861.5", currency: "IRR" }] }),
    });
    const res = await cli(["server", "vm", "resize", "web-1", "--size", "s-2vcpu-4gb"], { fetch: sizes.fetch, answers: ["n"] });
    expect(res.stderr).toMatch(/price_monthly\s+3,500,000 IRR\n/);
    expect(res.stderr).toMatch(/price_hourly\s+4,861\.5 IRR\n/);
    // Not prices: no separators, no unit.
    expect(res.stderr).toMatch(/memory\s+4096\n/);
    expect(res.stderr).toMatch(/transfer\s+2\n/);
    expect(res.stderr).not.toMatch(/currency\s/);
  });

  it("formats every price of the live cdn_index_order_packages shape, quarterly included (regression)", async () => {
    const prices = { currency: "T", monthly: 1500000, quarterly: 4050000, semiannually: 7650000, annually: 14400000 };
    const api = fakeApi({
      cdn_index_order_packages: () => ({
        success: true,
        data: {
          package_periods: [{ title: "monthly" }, { title: "quarterly" }, { title: "semiannually" }, { title: "annually" }],
          packages: [{ plan: "free", prices: { ...prices, monthly: 0, quarterly: 0, semiannually: 0, annually: 0 } }, { plan: "standard", prices }],
        },
      }),
    });
    const res = await cli(withMinimal("cdn_order", { domain: "example.com", plan: "standard", billing_cycle: "quarterly" }), { fetch: api.fetch, answers: ["n"] });
    expect(res.code, res.stderr).toBe(3);
    // The chosen cycle's price first, then the whole table of the chosen plan only.
    expect(res.stderr).toMatch(/\bprice\s+4,050,000 T\n/);
    expect(res.stderr).toMatch(/prices\.quarterly\s+4,050,000 T\n/);
    expect(res.stderr).toMatch(/prices\.semiannually\s+7,650,000 T\n/);
    expect(res.stderr).toMatch(/prices\.annually\s+14,400,000 T\n/);
    expect(res.stderr).not.toMatch(/\b(1500000|4050000|7650000|14400000)\b/);
    expect(res.stderr).not.toContain("package_periods");
  });

  it("falls back gracefully when the quote cannot be narrowed or fetched", async () => {
    const plans = fakeApi({ cdn_index_order_packages: () => ({ data: { pro: 990000, free: 0 } }), domain_show_tld_pricing: () => ({ data: { tld: { com: 1 } } }) });
    const byKey = await cli(withMinimal("cdn_order", { domain: "example.com", plan: "pro" }), { fetch: plans.fetch, answers: ["n"] });
    expect(byKey.stderr).toMatch(/price\s+990,000\n/);
    const noTld = await cli(["call", "domain_register_domain", "--param", "data.domain=shop.example.xyz"], { fetch: plans.fetch, answers: ["n"] });
    expect(noTld.code).toBe(3);
    const broken = fakeApi({ server_list_all_vm_sizes: () => new Response("{}", { status: 500 }) });
    const res = await cli(["server", "vm", "resize", "web-1", "--size", "s-2vcpu-4gb"], { fetch: broken.fetch, answers: ["n"], env: { PARSPACK_MAX_RETRIES: "0" } });
    expect(res.code, res.stderr).toBe(3);
  });
});

describe("interactive prompts", () => {
  it("destructive calls need the exact name typed; Ctrl-C aborts; backspace edits", async () => {
    const api = fakeApi();
    const remove = (answer: string) => cli(["server", "ssh-key", "remove", "old-laptop"], { fetch: api.fetch, answers: [answer] });
    expect((await remove("old-laptop")).code).toBe(0);
    const wrong = await remove("laptop");
    expect(wrong.code).toBe(3);
    expect(wrong.stderr).toContain("did not match");
    const abort = await remove("\u0003");
    expect(abort.code).toBe(3);
    expect(abort.stderr).toContain("Aborted.");
    const edited = await remove("old-laptopx\u007f");
    expect(edited.code, edited.stderr).toBe(0);
    expect(api.calls.filter((c) => c.method === "DELETE")).toHaveLength(2);
  });

  it("billable calls accept y / yes only", async () => {
    const order = (answer: string) => cli(["domain", "check", "example.ir"], { fetch: fakeApi().fetch, answers: [answer] });
    // Read-only: never asks.
    expect((await order("n")).code).toBe(0);
    for (const [answer, code] of [["y", 0], ["YES", 0], ["n", 3], ["", 3], ["sure", 3]] as const) {
      const api = fakeApi();
      const res = await cli(["call", "domain_register_domain", "--param", "data.domain=shop.example.ir", "--param", "data.period=1"], { fetch: api.fetch, answers: [answer] });
      expect(res.code, `${answer}: ${res.stderr}`).toBe(code);
      expect(api.calls.some((c) => c.op?.name === "domain_register_domain")).toBe(code === 0);
    }
  });

  it("checks arguments and credentials before quoting a price or asking to confirm (regression)", async () => {
    const api = fakeApi();
    const missing = await cli(["call", "domain_register_domain", "--param", "domain=shop.example.ir"], { fetch: api.fetch, answers: ["y"] });
    expect(missing.code).toBe(2);
    expect(missing.stderr).toContain("Missing required argument(s): data");
    expect(missing.stderr).not.toContain("BILLABLE");
    expect(missing.stderr).not.toContain("Price quote");
    expect(api.calls).toHaveLength(0);
    const noToken = await cli(["server", "ssh-key", "remove", "5"], { fetch: api.fetch, answers: ["5"], token: null });
    expect(noToken.code).toBe(4);
    expect(noToken.stderr).not.toContain("to confirm");
  });
});

describe("regressions", () => {
  it("--param __proto__ / constructor keys are refused instead of polluting Object.prototype", async () => {
    for (const key of ["__proto__.polluted", "constructor.prototype.polluted", "a.__proto__.polluted", "prototype", "a..b"]) {
      const res = await cli(["call", "server_list_all_vms", "--param", `${key}=1`, "--dry-run"]);
      expect(res.code, key).toBe(2);
      expect(res.stderr).toContain("Invalid parameter name");
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("--query does not read inherited properties", async () => {
    const res = await cli(["server", "vm", "list", "-o", "json", "--query", "constructor"], { fetch: fakeApi().fetch });
    expect(res.code).toBe(0);
    // A projection drops missing values (JMESPath): nothing inherited leaks in.
    expect(res.json()).toEqual([]);
  });

  it("search for a prototype key does not crash", async () => {
    for (const word of ["constructor", "__proto__", "toString"]) {
      const res = await cli(["search", word, "-o", "json"]);
      expect(res.code, res.stderr).toBe(0);
    }
  });

  it("CDN commands resolve a host in a nested zone to the most specific zone", async () => {
    const parent = "11111111-1111-1111-1111-111111111111";
    const api = fakeApi({
      cdn_get_service_list: () => ({ data: [{ uuid: parent, target_domain: "example.com" }, { uuid: ZONE, target_domain: "shop.example.com" }] }),
    });
    const res = await cli(["cdn", "dns", "list", "a.shop.example.com", "-o", "json"], { fetch: api.fetch });
    expect(res.code, res.stderr).toBe(0);
    expect(api.calls.at(-1)!.url.pathname).toContain(ZONE);
  });
});

describe("secrets never reach the terminal (canary)", () => {
  const CANARY = "CANARY-tok-9f8e7d6c5b4a";
  const PAAS_KEY = "CANARY-paas-key-0a1b2c3d";
  const PASSWORD = "CANARY-pass-Zx9!Zx9!";
  let stderrSpy: ReturnType<typeof vi.spyOn> | undefined;
  afterEach(() => stderrSpy?.mockRestore());

  /** Everything written to the CLI streams and to process.stderr (core's --debug log). */
  async function audit(argv: string[], options: Parameters<typeof cli>[1] = {}): Promise<string> {
    let processErr = "";
    stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(((chunk: string | Uint8Array) => {
      processErr += String(chunk);
      return true;
    }) as never);
    const res = await cli(argv, { token: CANARY, ...options, env: { PARSPACK_PAAS_API_KEY: PAAS_KEY, ...options.env } });
    stderrSpy.mockRestore();
    return `${res.stdout}\n${res.stderr}\n${processErr}`;
  }

  const echoing = (status: number) => (call: { headers: Record<string, string>; body: unknown }) =>
    new Response(JSON.stringify({ message: `rejected ${call.headers.Authorization ?? ""} ${call.headers["x-api-key"] ?? ""} ${JSON.stringify(call.body ?? {})}` }), { status });

  const CASES: [string, string[], Parameters<typeof cli>[1]?][] = [
    ["list with --debug", ["server", "vm", "list", "--debug"]],
    ["paas with --debug", ["paas", "app", "list", "--debug", "-o", "table"]],
    ["whoami", ["whoami", "-o", "json"]],
    ["overview --debug", ["overview", "--debug", "-o", "json"]],
    ["dry-run write", ["call", "hosting_create_email_account", "--param", "host_id=h1abc", "--param", "username=a", "--param", `password=${PASSWORD}`, "--param", "domain=example.com", "--dry-run"]],
    ["dry-run with --debug", ["call", "cdn_store_dns_record", "--param", `zone_uuid=${ZONE}`, "--param", "host=www", "--param", "type=A", "--param", "ttl=60", "--param", "proxy=direct", "--param", `record=[{"content":"${CANARY}"}]`, "--debug", "--dry-run"]],
    ["password from stdin", ["hosting", "email", "create", "example.com", "info", "--password-stdin", "--yes", "--debug"], { stdin: PASSWORD }],
    ["--token flag and --debug", ["--token", CANARY, "server", "ssh-key", "list", "--debug"], { token: null }],
    ["--token= flag", [`--token=${CANARY}`, "--tokn=x", "server", "vm", "list"], { token: null }],
    ["unknown option echo", ["server", "vm", "list", `--nope=${CANARY}`]],
    ["bad header value error", ["call", "paas_list_applications", "--param", `namespace=${CANARY}\n`]],
  ];

  it.each(CASES)("%s", async (name, argv, options) => {
    const out = await audit(argv, { fetch: fakeApi().fetch, ...options });
    if (name.startsWith("dry-run")) expect(out).toContain('"dry_run": true');
    expect(out).not.toContain(CANARY);
    expect(out).not.toContain(PAAS_KEY);
    expect(out).not.toContain(PASSWORD);
  });

  it("API errors that echo the credentials and body are scrubbed (also with --debug)", async () => {
    for (const status of [400, 401, 403, 422, 500]) {
      const api = fakeApi({
        server_list_all_vms: echoing(status),
        paas_list_applications: echoing(status),
        hosting_create_email_account: echoing(status),
      });
      const opts = { fetch: api.fetch, env: { PARSPACK_MAX_RETRIES: "0" } };
      for (const argv of [
        ["server", "vm", "list", "--debug"],
        ["paas", "app", "list", "--debug", "-o", "yaml"],
        ["call", "hosting_create_email_account", "--param", "host_id=h1abc", "--param", "username=a", "--param", `password=${PASSWORD}`, "--param", "domain=example.com", "--yes", "--debug"],
      ]) {
        const out = await audit(argv, opts);
        expect(out, `${status} ${argv.join(" ")}`).toContain("rejected");
        expect(out).not.toContain(CANARY);
        expect(out).not.toContain(PAAS_KEY);
      }
    }
  });

  it("a stored profile token is masked everywhere", async () => {
    const dir = tempDir();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "config.json"), JSON.stringify({ active: "p", profiles: { p: { token: CANARY } } }));
    const api = fakeApi({ server_list_all_vms: echoing(401) });
    for (const argv of [["profiles", "list", "-o", "yaml"], ["whoami", "--offline", "-o", "json"], ["server", "vm", "list", "--debug"], ["server", "vm", "list", "-o", "raw"]]) {
      const out = await audit(argv, { configDir: dir, token: null, fetch: api.fetch, env: { PARSPACK_MAX_RETRIES: "0" } });
      expect(out, argv.join(" ")).not.toContain(CANARY);
    }
  });

  it("network errors and thrown errors with --debug stacks are scrubbed", async () => {
    const out = await audit(["server", "vm", "list", "--debug"], {
      fetch: async (_url, init) => {
        throw new Error(`socket hang up while sending ${(init.headers as Record<string, string>).Authorization}`);
      },
      env: { PARSPACK_MAX_RETRIES: "0" },
    });
    expect(out).toContain("socket hang up");
    expect(out).not.toContain(CANARY);
  });
});
