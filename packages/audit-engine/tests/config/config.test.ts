/** Section 12.5: the config file, thresholds, token resolution and flag > env > file precedence. */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseFlags } from "../../src/cli/args.js";
import { resolveOptions } from "../../src/cli/main.js";
import { defaultThresholds } from "../../src/config/defaults.js";
import { loadConfigFile, parseConfigText } from "../../src/config/load.js";
import { applyThresholdFlag, mergeThresholds } from "../../src/config/schema.js";
import { resolveToken } from "../../src/config/token.js";
import { UsageError } from "../../src/types.js";
import { captureIo } from "../helpers/io.js";
import { NOW } from "../helpers/resources.js";

const VALID = `
version: 1
label: Client A
products: [cdn, domain]
rules:
  include: ["product:cdn", "DOM-*"]
  exclude: [CDN-016]
  severity:
    CDN-013: medium
thresholds:
  certExpiryDays: { critical: 5, high: 21 }
  sensitivePorts: [3306, "5432"]
  lockExemptTlds: [".IR", com]
failOn: high
minScore: 70
strict: true
ignore:
  - rule: CDN-016
    reason: mail is sent by the provider with its own domain
    expires: 2027-03-01
waivers:
  - rule: CDN-010
    resource: "cdn.dns_record:example-shop.com/*"
    reason: MX proxied on purpose during the migration
    expires: "2027-01-31"
    approvedBy: ops@example.com
limits: { concurrency: 2, rps: 3, maxRequests: 900, timeoutSeconds: 20, deadlineSeconds: 300 }
`;

const parse = (text: string) => parseConfigText(text, ".parspack-audit.yml", NOW);
const error = (text: string): string => {
  try {
    parse(text);
  } catch (e) {
    expect(e).toBeInstanceOf(UsageError);
    return (e as Error).message;
  }
  throw new Error("expected a config error");
};

describe("config file", () => {
  it("parses a valid file", () => {
    const c = parse(VALID);
    expect(c).toMatchObject({
      version: 1,
      label: "Client A",
      products: ["cdn", "domain"],
      rules: { include: ["product:cdn", "DOM-*"], exclude: ["CDN-016"], severity: { "CDN-013": "medium" } },
      failOn: "high",
      minScore: 70,
      strict: true,
      ignore: [{ rule: "CDN-016", expires: "2027-03-01" }],
      waivers: [{ rule: "CDN-010", resource: "cdn.dns_record:example-shop.com/*", expires: "2027-01-31", approvedBy: "ops@example.com" }],
      limits: { concurrency: 2, rps: 3, maxRequests: 900, timeoutSeconds: 20, deadlineSeconds: 300 },
    });
    const t = mergeThresholds(defaultThresholds(), c.thresholds);
    expect(t.certExpiryDays).toEqual({ critical: 5, high: 21 });
    expect(t.sensitivePorts).toEqual([3306, 5432]);
    expect(t.lockExemptTlds).toEqual(["ir", "com"]);
  });

  it.each([
    ["an unknown top-level key", "version: 1\nfailon: high\n", /Config error at failon: unknown key "failon"/],
    ["an unknown nested key", "version: 1\nthresholds:\n  certExpiryDays: { critical: 5, urgent: 2 }\n", /thresholds\.certExpiryDays\.urgent: unknown key/],
    ["a missing version", "label: x\n", /at version: is required and must be 1/],
    ["a wrong version", "version: 2\n", /must be 1/],
    ["an unknown product", "version: 1\nproducts: [vps]\n", /products\[0\]: unknown product "vps"/],
    ["a product of a later version", "version: 1\nproducts: [hosting]\n", /not audited by this version \(planned for v0\.2\)/],
    ["a bad severity", "version: 1\nfailOn: urgent\n", /failOn: must be one of critical/],
    ["a score out of range", "version: 1\nminScore: 101\n", /minScore: must be between 0 and 100/],
    ["descending tiers", "version: 1\nthresholds:\n  certExpiryDays: { critical: 40, high: 30 }\n", /tiers must be ascending/],
    ["a bad pattern", "version: 1\nthresholds:\n  loginPathPattern: '(login'\n", /loginPathPattern: does not compile/],
    ["a bad port", "version: 1\nthresholds:\n  sensitivePorts: [70000]\n", /sensitivePorts\[0\]: must be a port number/],
    ["an unknown rule in severity", "version: 1\nrules:\n  severity:\n    XYZ-001: low\n", /unknown rule id "XYZ-001"/],
    ["a limit out of range", "version: 1\nlimits: { concurrency: 64 }\n", /limits\.concurrency: must be between 1 and 16/],
    ["a short reason", "version: 1\nignore:\n  - { rule: CDN-016, reason: short, expires: 2027-01-01 }\n", /ignore\[0\]\.reason: must be at least 10 characters/],
    ["no expiry", "version: 1\nignore:\n  - { rule: CDN-016, reason: a long enough reason }\n", /an expiry date is required/],
    ["a bad date", "version: 1\nignore:\n  - { rule: CDN-016, reason: a long enough reason, expires: '2027-02-30' }\n", /is not a valid date/],
    ["an expiry over 366 days", "version: 1\nignore:\n  - { rule: CDN-016, reason: a long enough reason, expires: 2028-06-01 }\n", /more than 366 days away; set allowLongWaivers/],
    ["a glob rule id", "version: 1\nignore:\n  - { rule: 'CDN-*', reason: a long enough reason, expires: 2027-01-01 }\n", /an exact rule id is required/],
    ["a waiver kind mismatch", "version: 1\nwaivers:\n  - { rule: CDN-010, resource: 'cdn.zone:example.com', reason: a long enough reason, expires: 2027-01-01 }\n", /names a cdn\.zone, but CDN-010 checks cdn\.dns_record/],
    ["invalid YAML", "version: 1\nrules: [\n", /Cannot parse \.parspack-audit\.yml/],
    ["an empty file", "", /is empty/],
  ])("rejects %s", (_, text, message) => {
    expect(error(text)).toMatch(message);
  });

  it("allowLongWaivers permits a long expiry", () => {
    expect(parse("version: 1\nallowLongWaivers: true\nignore:\n  - { rule: CDN-016, reason: a long enough reason, expires: 2029-01-01 }\n").ignore).toHaveLength(1);
  });

  it("finds .parspack-audit.yml or .yaml in the working directory, and honours -c and --no-config", () => {
    const dir = mkdtempSync(join(tmpdir(), "audit-cfg-"));
    expect(loadConfigFile({ cwd: dir, now: NOW })).toBeNull();
    writeFileSync(join(dir, ".parspack-audit.yaml"), "version: 1\nlabel: yaml\n");
    expect(loadConfigFile({ cwd: dir, now: NOW })?.config.label).toBe("yaml");
    writeFileSync(join(dir, ".parspack-audit.yml"), "version: 1\nlabel: yml\n");
    expect(loadConfigFile({ cwd: dir, now: NOW })).toMatchObject({ path: ".parspack-audit.yml", config: { label: "yml" } });
    expect(loadConfigFile({ cwd: dir, now: NOW, disabled: true })).toBeNull();
    expect(() => loadConfigFile({ cwd: dir, now: NOW, explicit: "missing.yml" })).toThrow(/Config file not found: missing\.yml/);
  });
});

describe("--threshold", () => {
  it("sets tiers, numbers, ports, patterns and lists", () => {
    let t = defaultThresholds();
    t = applyThresholdFlag(t, "domainExpiryDays.high=45");
    t = applyThresholdFlag(t, "stoppedVmDays=30");
    t = applyThresholdFlag(t, "sensitivePorts=22,8080");
    t = applyThresholdFlag(t, "lockExemptTlds=");
    t = applyThresholdFlag(t, "loginPathPattern=(login|/dashboard)");
    expect(t).toMatchObject({ domainExpiryDays: { critical: 7, high: 45, medium: 60 }, stoppedVmDays: 30, sensitivePorts: [22, 8080], lockExemptTlds: [], loginPathPattern: "(login|/dashboard)" });
  });

  it.each([
    ["nonsense", /expects key=value/],
    ["certExpiryDays=5", /needs a tier/],
    ["stoppedVmDays.high=5", /has no tiers/],
    ["stoppedVmDays=ten", /must be a non-negative integer/],
    ["noSuchThing=1", /Unknown threshold "noSuchThing"/],
    ["domainExpiryDays.high=90", /tiers must be ascending/],
  ])("rejects %s", (flag, message) => {
    expect(() => applyThresholdFlag(defaultThresholds(), flag)).toThrow(message);
  });
});

describe("token resolution", () => {
  const io = (env: Record<string, string>, profiles?: object) => {
    const dir = mkdtempSync(join(tmpdir(), "audit-tok-"));
    if (profiles) writeFileSync(join(dir, "config.json"), JSON.stringify(profiles));
    return { env: { PARSPACK_CONFIG_DIR: dir, ...env }, platform: "linux" as const, homedir: dir };
  };
  const stored = { active: "work", profiles: { work: { token: "tok-work" }, home: { token: "Bearer tok-home" } } };

  it("PARSPACK_API_TOKEN wins over every profile", () => {
    expect(resolveToken(io({ PARSPACK_API_TOKEN: "tok-env" }, stored), "home").token).toEqual({ token: "tok-env", source: "env" });
  });
  it("then --profile, PARSPACK_PROFILE, the active profile", () => {
    expect(resolveToken(io({}, stored), "home").token).toEqual({ token: "tok-home", source: "profile", profile: "home" });
    expect(resolveToken(io({ PARSPACK_PROFILE: "home" }, stored)).token?.token).toBe("tok-home");
    expect(resolveToken(io({}, stored)).token?.token).toBe("tok-work");
  });
  it("an unknown --profile is a usage error; no token at all is not", () => {
    expect(() => resolveToken(io({}, stored), "missing")).toThrow(/Profile "missing" not found/);
    expect(resolveToken(io({})).token).toBeUndefined();
  });
  it("a corrupt config file is a usage error", () => {
    const dir = mkdtempSync(join(tmpdir(), "audit-tok-"));
    writeFileSync(join(dir, "config.json"), "{nope");
    expect(() => resolveToken({ env: { PARSPACK_CONFIG_DIR: dir }, platform: "linux", homedir: dir })).toThrow(/Cannot read/);
  });
});

describe("precedence: flag > env > file > default", () => {
  const setup = (file: string, env: Record<string, string> = {}) => {
    const dir = mkdtempSync(join(tmpdir(), "audit-prec-"));
    mkdirSync(join(dir, "sub"));
    writeFileSync(join(dir, ".parspack-audit.yml"), file);
    return captureIo({ cwd: dir, env: { PARSPACK_API_TOKEN: "tok", ...env } });
  };
  const resolve = (argv: string[], io: ReturnType<typeof setup>) => resolveOptions(parseFlags(argv), io, NOW);
  const FILE = "version: 1\nfailOn: low\nminScore: 50\nproducts: [ssl]\nlimits: { rps: 2, timeoutSeconds: 12 }\n";

  it("uses the file when nothing else is set", () => {
    const r = resolve([], setup(FILE));
    expect(r.options.gates).toEqual({ failOn: "low", minScore: 50, strict: false });
    expect(r.options.products).toEqual(["ssl"]);
    expect(r.options.limits).toMatchObject({ rps: 2, timeoutMs: 12_000, concurrency: 4 });
    expect(r.options.configFile).toBe(".parspack-audit.yml");
  });

  it("env overrides the file", () => {
    const r = resolve([], setup(FILE, { PARSPACK_AUDIT_FAIL_ON: "critical", PARSPACK_AUDIT_MIN_SCORE: "80", PARSPACK_PRODUCTS: "cdn,hosting" }));
    expect(r.options.gates).toMatchObject({ failOn: "critical", minScore: 80 });
    expect(r.options.products).toEqual(["cdn"]);
  });

  it("flags override env and file", () => {
    const r = resolve(["--fail-on", "none", "--min-score", "90", "--products", "domain", "--rps", "7", "--timeout", "5"], setup(FILE, { PARSPACK_AUDIT_FAIL_ON: "critical" }));
    expect(r.options.gates).toMatchObject({ failOn: "none", minScore: 90 });
    expect(r.options.products).toEqual(["domain"]);
    expect(r.options.limits).toMatchObject({ rps: 7, timeoutMs: 5000 });
  });

  it("PARSPACK_TIMEOUT_MS is used when neither the flag nor the file set a timeout", () => {
    expect(resolve([], setup("version: 1\n", { PARSPACK_TIMEOUT_MS: "45000" })).options.limits.timeoutMs).toBe(45_000);
    expect(resolve(["--timeout", "9"], setup("version: 1\n", { PARSPACK_TIMEOUT_MS: "45000" })).options.limits.timeoutMs).toBe(9000);
  });

  it.each([
    [["--products", "hosting"], /planned for v0\.2/],
    [["--products", "vps"], /unknown product "vps"/],
    [["--fail-on", "urgent"], /--fail-on must be one of/],
    [["--min-score", "120"], /--min-score must be an integer between 0 and 100/],
    [["--concurrency", "0"], /--concurrency must be an integer between 1 and 16/],
    [["-f", "pdf"], /--format must be one of/],
    [["--lang", "de"], /--lang must be en or fa/],
    [["--report", "json"], /--report expects format=path/],
    [["--demo", "--inventory-in", "x.json"], /cannot be combined/],
    [["--inventory-in", "missing.json"], /Cannot read --inventory-in/],
  ])("rejects %j", (argv, message) => {
    expect(() => resolve(argv as string[], setup("version: 1\n"))).toThrow(message);
  });

  it("the format defaults to terminal on a TTY and json when piped", () => {
    expect(resolve([], setup("version: 1\n")).output.format).toBe("json");
    const tty = setup("version: 1\n");
    tty.stdout.isTTY = true;
    expect(resolve([], tty).output.format).toBe("terminal");
  });
});
