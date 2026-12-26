import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { Command } from "commander";
import pc from "picocolors";
import { describe, expect, it } from "vitest";
import { parseLbServer, parseRate, parseWhen } from "../src/commands/cdn.js";
import { parseParams, parseValue } from "../src/commands/common.js";
import { complete } from "../src/commands/completion.js";
import { parseFirewallRule } from "../src/commands/server.js";
import { buildProgram } from "../src/program.js";
import { parseFormat, render, truncate } from "../src/output.js";
import { configDir, maskToken, readConfig, resolveToken, selectedProfile, writeConfig } from "../src/profiles.js";
import { applyQuery } from "../src/query.js";
import { redactBody, unwrap } from "../src/runtime.js";
import { FIREWALL_COLUMNS, flattenDns, SIZE_COLUMNS, thousands } from "../src/views.js";
import { parse as parseYaml } from "yaml";
import { tempDir } from "./harness.js";

const colors = pc.createColors(false);

describe("query (--query)", () => {
  const data = {
    vms: [
      { name: "web-1", status: "active", vcpus: 2, networks: { v4: [{ ip_address: "192.0.2.10" }] } },
      { name: "db-1", status: "off", vcpus: 4, networks: { v4: [{ ip_address: "192.0.2.20" }] } },
    ],
  };
  it("selects fields, indexes and projections", () => {
    expect(applyQuery(data, "vms[0].name")).toBe("web-1");
    expect(applyQuery(data, "vms[*].name")).toEqual(["web-1", "db-1"]);
    expect(applyQuery(data, "vms[*].networks.v4[0].ip_address")).toEqual(["192.0.2.10", "192.0.2.20"]);
    expect(applyQuery(data, "vms[-1].name")).toBe("db-1");
  });
  it("filters and builds objects", () => {
    expect(applyQuery(data, "vms[?status=='active'].name")).toEqual(["web-1"]);
    expect(applyQuery(data, "vms[?vcpus>=`3`].name")).toEqual(["db-1"]);
    expect(applyQuery(data, "vms[*].{n: name, s: status}")).toEqual([
      { n: "web-1", s: "active" },
      { n: "db-1", s: "off" },
    ]);
  });
  it("supports pipes and functions", () => {
    expect(applyQuery(data, "vms | length(@)")).toBe(2);
    expect(applyQuery(data, "vms[*].name | sort(@) | join(', ', @)")).toBe("db-1, web-1");
  });
  it("projects over a top-level array (what list commands print)", () => {
    const list = data.vms;
    expect(applyQuery(list, "name")).toEqual(["web-1", "db-1"]);
    expect(applyQuery(list, "[].name")).toEqual(["web-1", "db-1"]);
    expect(applyQuery(list, "[*].name")).toEqual(["web-1", "db-1"]);
    expect(applyQuery(list, "networks.v4[0].ip_address")).toEqual(["192.0.2.10", "192.0.2.20"]);
    expect(applyQuery(list, "{n: name, cpu: vcpus}")).toEqual([
      { n: "web-1", cpu: 2 },
      { n: "db-1", cpu: 4 },
    ]);
    expect(applyQuery(list, "[?status=='off'].name")).toEqual(["db-1"]);
    expect(applyQuery(list, "name | [0]")).toBe("web-1");
    // indexes and functions still apply to the array itself
    expect(applyQuery(list, "[0].name")).toBe("web-1");
    expect(applyQuery(list, "[-1].vcpus")).toBe(4);
    expect(applyQuery(list, "length(@)")).toBe(2);
    // a field on an object root is unchanged
    expect(applyQuery(data, "vms[].name")).toEqual(["web-1", "db-1"]);
    expect(applyQuery({ name: "x" }, "name")).toBe("x");
  });
  it("leaves data alone without a query and rejects bad expressions", () => {
    expect(applyQuery(data, undefined)).toBe(data);
    expect(() => applyQuery(data, "vms[")).toThrow();
  });
});

describe("output formatting", () => {
  it("defaults to table on a terminal and json when piped", () => {
    expect(parseFormat(undefined, true)).toBe("table");
    expect(parseFormat(undefined, false)).toBe("json");
    expect(parseFormat("YAML", true)).toBe("yaml");
    expect(() => parseFormat("xml", true)).toThrow(/table, json, yaml, raw/);
  });
  it("renders tables with the chosen columns and truncates long cells on a TTY", () => {
    const rows = [{ id: 1, name: "a".repeat(200), status: "active" }];
    const text = render(rows, { format: "table", colors, width: 60, columns: [{ header: "ID", get: "id" }, { header: "NAME", get: "name" }, { header: "STATUS", get: "status" }] });
    expect(text).toContain("ID");
    expect(text).toContain("STATUS");
    expect(text).toContain("…");
    expect(text.split("\n").every((l) => l.length <= 60)).toBe(true);
    expect(truncate("abcdef", 4)).toBe("abc…");
  });
  it("renders json, yaml and raw", () => {
    expect(JSON.parse(render({ a: 1 }, { format: "json", colors }))).toEqual({ a: 1 });
    expect(render({ a: 1, b: [1, 2] }, { format: "yaml", colors })).toContain("a: 1");
    expect(render("plain", { format: "raw", colors })).toBe("plain");
    expect(render([{ a: 1 }, { a: 2 }], { format: "raw", colors })).toBe('{"a":1}\n{"a":2}');
  });
  it("quotes YAML strings that YAML 1.1 / 1.2 parsers would turn into booleans, nulls or numbers", () => {
    const text = render({ status: "off", flags: ["on", "yes", "no", "y", "n", "Off", "~", "null", "123", "1.5", "0o17", "1e3"], name: "web-1", n: 5, ok: true, none: null }, { format: "yaml", colors });
    expect(text).toContain('status: "off"');
    for (const s of ["on", "yes", "no", "y", "n", "Off", "~", "null", "123", "1.5", "0o17", "1e3"]) expect(text).toContain(`- "${s}"`);
    expect(text).toContain("name: web-1");
    expect(text).toMatch(/^"?n"?: 5$/m);
    expect(text).toContain("ok: true");
    expect(text).toContain("none: null");
    expect(text).not.toContain("%YAML");
    // round-trips as strings with a YAML 1.1 parser
    const back = parseYaml(text, { version: "1.1" });
    expect(back.status).toBe("off");
    expect(back.flags).toEqual(["on", "yes", "no", "y", "n", "Off", "~", "null", "123", "1.5", "0o17", "1e3"]);
    expect(parseYaml(text).flags[10]).toBe("0o17");
  });
  it("shows DNS record extras only when set", () => {
    const rows = flattenDns([
      { type: "A", host: "www", ttl: 600, records: [{ content: "203.0.113.75", priority: null, port: null, weight: null }] },
      { type: "MX", host: "@", ttl: 3600, records: [{ content: "mail.example.ir.", priority: 10, port: null, weight: null }] },
      { type: "SRV", host: "_sip._tcp", ttl: 3600, records: [{ content: "sip.example.ir.", priority: 10, weight: 5, port: 5060 }] },
    ]);
    expect(rows.map((r) => r.value)).toEqual(["203.0.113.75", "mail.example.ir. (prio 10)", "sip.example.ir. (prio 10, weight 5, port 5060)"]);
  });
  it("shows the fields that tell VM sizes apart, with readable prices", () => {
    const sizes = [
      { slug: "g1-2", vcpus: 2, memory: 2048, disk: 40, network_port_speed: "100 Mbps", price_monthly: 1250000, available: true },
      { slug: "g1-2-1g", vcpus: 2, memory: 2048, disk: 40, network_port_speed: "1 Gbps", price_monthly: 1990000, available: false },
    ];
    const text = render(sizes, { format: "table", colors, columns: SIZE_COLUMNS });
    expect(text).toMatch(/NETWORK/);
    expect(text).toMatch(/AVAILABLE/);
    expect(text).toContain("1,250,000");
    expect(text).toContain("1 Gbps");
    expect(text.split("\n")[2]).toMatch(/\bno\b/);
    // optional columns with no data are hidden
    expect(text).not.toContain("PRICE/HOUR");
    expect(text).not.toContain("REGIONS");
    expect(thousands(65000)).toBe("65,000");
    expect(thousands("1234.5")).toBe("1,234.5");
    expect(thousands("n/a")).toBe("n/a");
  });
  it("tells firewall rules apart by their addresses", () => {
    const text = render(
      [{ id: "1", name: "fw", status: "succeeded", inbound_rules: [{ protocol: "tcp", ports: "22", sources: { addresses: ["198.51.100.0/24"] } }, { protocol: "udp", ports: "", sources: {} }], outbound_rules: [] }],
      { format: "table", colors, columns: FIREWALL_COLUMNS },
    );
    expect(text).toContain("tcp:22 ← 198.51.100.0/24");
    expect(text).toContain("udp:all");
  });
  it("masks secrets in dry-run bodies", () => {
    expect(redactBody({ username: "info", password: "x", nested: [{ api_key: "k", ports: 22 }], token: "" })).toEqual({
      username: "info",
      password: "[REDACTED]",
      nested: [{ api_key: "[REDACTED]", ports: 22 }],
      token: "",
    });
  });
  it("prints an empty text for empty lists in table mode", () => {
    expect(render([], { format: "table", colors, emptyText: "No VMs." })).toBe("No VMs.");
  });
  it("unwraps API envelopes", () => {
    expect(unwrap({ success: true, data: { id: 1 } })).toEqual({ id: 1 });
    expect(unwrap({ vm: { id: "a" }, links: {} })).toEqual({ id: "a" });
    expect(unwrap({ message: "ok" })).toEqual({ message: "ok" });
  });
});

describe("argument parsing", () => {
  it("parses --param values", () => {
    expect(parseValue("12")).toBe(12);
    expect(parseValue("true")).toBe(true);
    expect(parseValue("[1,2]")).toEqual([1, 2]);
    expect(parseValue("web-1")).toBe("web-1");
    expect(parseParams(["a=1", "b.c=x", "d:=007", 'e={"k":1}'])).toEqual({ a: 1, b: { c: "x" }, d: "007", e: { k: 1 } });
    expect(() => parseParams(["novalue"])).toThrow(/key=value/);
  });
  it("parses rule conditions into OR groups of AND items", () => {
    expect(parseWhen(["full_url contains /api and country_code equals 105", "user_agent list bot,crawler"])).toEqual([
      [
        { field: "full_url", operation: "contains", value: "/api" },
        { field: "country_code", operation: "equals", value: 105 },
      ],
      [{ field: "user_agent", operation: "list", value: ["bot", "crawler"] }],
    ]);
    expect(() => parseWhen(["nonsense"])).toThrow(/field> <operation> <value/);
  });
  it("parses rates, load-balancer servers and firewall rules", () => {
    expect(parseRate("100/10s", "--limit")).toEqual({ requests: 100, interval: 10, type: "second" });
    expect(parseRate("600/m", "--limit")).toEqual({ requests: 600, interval: 1, type: "minute" });
    expect(() => parseRate("5/2s", "--limit")).toThrow(/at least 10s/);
    expect(parseLbServer("api=203.0.113.5:8080:8443,20", 0, "primary")).toMatchObject({ name: "api", ip: "203.0.113.5", http_port: 8080, https_port: 8443, weight: 20, group: "primary" });
    expect(parseLbServer("203.0.113.6", 1, "backup")).toMatchObject({ name: "server-2", http_port: 80, https_port: 443, group: "backup" });
    expect(parseFirewallRule("tcp:22:203.0.113.0/24", "inbound")).toEqual({ protocol: "tcp", ports: 22, sources: { addresses: ["203.0.113.0/24"] } });
    expect(parseFirewallRule("icmp", "outbound")).toEqual({ protocol: "icmp", destinations: { addresses: ["0.0.0.0/0", "::/0"] } });
    expect(() => parseFirewallRule("gre:1", "inbound")).toThrow(/tcp, udp or icmp/);
  });
});

describe("profiles and token resolution", () => {
  const stored = { active: "work", profiles: { work: { token: "work-token-1234" }, home: { token: "home-token-5678" } } };
  it("prefers --token, then PARSPACK_API_TOKEN, then the selected profile", () => {
    expect(resolveToken({ flag: "flag-token", env: { PARSPACK_API_TOKEN: "env-token" }, stored, profile: "work" })).toEqual({ token: "flag-token", source: "flag" });
    expect(resolveToken({ env: { PARSPACK_API_TOKEN: "Bearer env-token" }, stored, profile: "work" })).toEqual({ token: "env-token", source: "env" });
    expect(resolveToken({ env: {}, stored, profile: "work" })).toEqual({ token: "work-token-1234", source: "profile", profile: "work" });
    expect(resolveToken({ env: {}, stored, profile: "missing" })).toBeUndefined();
  });
  it("selects the profile from --profile, PARSPACK_PROFILE, the active one, then default", () => {
    expect(selectedProfile("home", { PARSPACK_PROFILE: "x" }, stored)).toBe("home");
    expect(selectedProfile(undefined, { PARSPACK_PROFILE: "x" }, stored)).toBe("x");
    expect(selectedProfile(undefined, {}, stored)).toBe("work");
    expect(selectedProfile(undefined, {}, { profiles: {} })).toBe("default");
  });
  it("uses XDG / APPDATA locations", () => {
    expect(configDir({ env: { XDG_CONFIG_HOME: "/x" }, platform: "linux", homedir: "/home/u" })).toBe(join("/x", "parspack"));
    expect(configDir({ env: {}, platform: "darwin", homedir: "/home/u" })).toBe(join("/home/u", ".config", "parspack"));
    expect(configDir({ env: { APPDATA: "C:\\Users\\u\\AppData\\Roaming" }, platform: "win32", homedir: "C:\\Users\\u" })).toBe(join("C:\\Users\\u\\AppData\\Roaming", "parspack"));
    expect(configDir({ env: { PARSPACK_CONFIG_DIR: "/tmp/p" }, platform: "win32", homedir: "/h" })).toBe("/tmp/p");
  });
  it("writes the config file atomically with mode 0600", () => {
    const dir = join(tempDir(), "nested", "parspack");
    const file = join(dir, "config.json");
    writeConfig(file, stored);
    expect(readConfig(file)).toEqual(stored);
    if (process.platform !== "win32") {
      expect(statSync(file).mode & 0o777).toBe(0o600);
      expect(statSync(dir).mode & 0o777).toBe(0o700);
    }
    expect(existsSync(`${file}.${process.pid}.tmp`)).toBe(false);
    expect(readFileSync(file, "utf8")).toContain('"active": "work"');
  });
  it("masks tokens", () => {
    expect(maskToken("abcdefghijklmnop")).toBe("abcd…mnop");
    expect(maskToken("short123")).toBe("******23");
    expect(maskToken("abcdefghijklmnop")).not.toContain("efgh");
  });
});

describe("shell completion", () => {
  const program = (): Command => buildProgram({ io: { stdout: { write: () => true }, stderr: { write: () => true } } as never, examples: new Map() });
  it("completes commands, subcommands and options from the commander tree", () => {
    const p = program();
    expect(complete(p, 0, ["se"])).toEqual(expect.arrayContaining(["search", "server"]));
    expect(complete(p, 1, ["server", "v"])).toEqual(["vm"]);
    expect(complete(p, 2, ["server", "vm", ""])).toEqual(expect.arrayContaining(["list", "show", "create", "delete", "power-on", "resize"]));
    expect(complete(p, 0, ["--ou"])).toEqual(["--output"]);
    expect(complete(p, 1, ["-o", ""])).toEqual(["table", "json", "yaml", "raw"]);
    expect(complete(p, 3, ["cdn", "dns", "add", "--pr"])).toEqual(expect.arrayContaining(["--proxy", "--priority", "--products"]));
  });
});
