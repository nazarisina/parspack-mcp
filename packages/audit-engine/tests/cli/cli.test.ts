/** In-process runCli: flags, exit codes, info commands, files and the inventory round trip. */
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT, runCli } from "../../src/cli/main.js";
import { HELP, DOCUMENTED_FLAGS } from "../../src/cli/args.js";
import { RULES } from "../../src/rules/registry.js";
import { validateSchema } from "../../src/report/schema.js";
import { NEVER_CALL } from "../../src/client/allowlist.js";
import { ENGINE_VERSION } from "../../src/version.js";
import { agencyScenario, mockAccount, type Scenario } from "../helpers/account.js";
import { TOKEN } from "../helpers/audit.js";
import { captureIo } from "../helpers/io.js";

async function cli(args: string[], o: { scenario?: Scenario; env?: Record<string, string>; cwd?: string; tty?: boolean } = {}) {
  const account = mockAccount(o.scenario ?? agencyScenario());
  const io = captureIo({ fetch: account.fetch, env: { PARSPACK_API_TOKEN: TOKEN, ...(o.env ?? {}) }, ...(o.cwd ? { cwd: o.cwd } : {}), ...(o.tty ? { tty: o.tty } : {}) });
  const code = await runCli(["--no-config", ...args], io);
  return { code, out: io.stdout.text, err: io.stderr.text, calls: account.calls };
}

const tmp = () => mkdtempSync(join(tmpdir(), "audit-cli-"));

describe("info commands", () => {
  it("--help, --version", async () => {
    expect(await cli(["--help"])).toMatchObject({ code: 0, out: HELP });
    expect(await cli(["-V"])).toMatchObject({ code: 0, out: `${ENGINE_VERSION}\n` });
    for (const flag of DOCUMENTED_FLAGS) expect(HELP, flag).toContain(flag);
  });

  it("--list-rules in every listing format", async () => {
    const json = await cli(["--list-rules", "-f", "json"]);
    expect(json.code).toBe(0);
    const rules = JSON.parse(json.out) as Array<{ id: string }>;
    expect(rules.map((r) => r.id)).toEqual(RULES.map((r) => r.id));
    expect(rules).toHaveLength(36);
    const text = await cli(["--list-rules"]);
    expect(text.out).toContain("36 rules.");
    const md = await cli(["--list-rules", "-f", "markdown", "--lang", "fa"]);
    expect(md.out).toContain('<div dir="rtl">');
    expect(json.calls).toEqual([]);
  });

  it("--explain, case-insensitive, unknown ids are usage errors", async () => {
    const r = await cli(["--explain", "cdn-010"]);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^CDN-010 {2}/);
    expect(r.out).toContain("Remediation");
    const bad = await cli(["--explain", "XYZ-999"]);
    expect(bad.code).toBe(EXIT.usage);
    expect(bad.err).toContain('Unknown rule "XYZ-999"');
  });

  it("--plan lists GET operations only and no never-call operation", async () => {
    const r = await cli(["--plan", "-f", "json"]);
    expect(r.code).toBe(0);
    const plan = JSON.parse(r.out) as Array<{ product: string; operations: Array<{ method: string; operation: string }> }>;
    expect(plan.map((p) => p.product)).toEqual(["server", "cdn", "ssl", "domain"]);
    for (const p of plan) for (const o of p.operations) {
      expect(o.method).toBe("GET");
      expect(NEVER_CALL).not.toContain(o.operation);
    }
    expect((await cli(["--plan", "--products", "cdn"])).out).not.toContain("Cloud Server");
    expect(r.calls).toEqual([]);
  });
});

describe("usage errors exit 2", () => {
  it.each([
    [["--frmat", "json"], /Unknown option --frmat[\s\S]*Did you mean --format\?/],
    [["extra"], /Unexpected argument "extra"/],
    [["--deep"], /not available in this version \(planned for v0\.3\)/],
    [["--baseline", "x.json"], /planned for v0\.2/],
    [["-f", "xml"], /--format/],
    [["--fail-on", "urgent"], /--fail-on/],
    [["--min-score", "101"], /--min-score/],
    [["--products", "hosting"], /hosting/],
    [["--lang", "de"], /--lang/],
    [["--threshold", "nope=1"], /threshold/i],
    [["--concurrency", "0"], /--concurrency/],
  ])("%j", async (args, message) => {
    const r = await cli(args as string[]);
    expect(r.code).toBe(EXIT.usage);
    expect(r.err).toMatch(message);
    expect(r.calls).toEqual([]);
  });
});

describe("gates", () => {
  it("exit 0 by default, 10 with --fail-on, 11 with --min-score", async () => {
    const ok = await cli(["-f", "json"]);
    expect(ok.code).toBe(EXIT.ok);
    const report = JSON.parse(ok.out);
    expect(validateSchema(report)).toEqual([]);
    const fail = await cli(["-f", "json", "--fail-on", "high"]);
    expect(fail.code).toBe(EXIT.findings);
    expect(fail.err).toMatch(/^Exit 10: \d+ findings? at or above --fail-on high\.\n$/);
    const score = await cli(["--min-score", "99", "--quiet", "-f", "terminal"]);
    expect(score.code).toBe(EXIT.score);
    expect(score.out).toMatch(/Exit 11: score \d+ is below --min-score 99\./);
    expect((await cli(["--fail-on", "none", "--min-score", "0", "-f", "json"])).code).toBe(EXIT.ok);
  });

  it("--fail-on takes precedence over --min-score; environment defaults apply", async () => {
    const both = await cli(["--fail-on", "low", "--min-score", "99", "-f", "json"]);
    expect(both.code).toBe(EXIT.findings);
    expect((await cli(["-f", "json"], { env: { PARSPACK_AUDIT_FAIL_ON: "critical" } })).code).toBe(EXIT.findings);
    expect((await cli(["-f", "json"], { env: { PARSPACK_AUDIT_MIN_SCORE: "100" } })).code).toBe(EXIT.score);
  });

  it("--strict exits 12 when a product is not audited", async () => {
    const scenario: Scenario = { ...agencyScenario(), ssl: { status: 403 } };
    const loose = await cli(["-f", "json"], { scenario });
    expect(loose.code).toBe(EXIT.ok);
    expect(JSON.parse(loose.out).run.complete).toBe(false);
    const strict = await cli(["-f", "json", "--strict"], { scenario });
    expect(strict.code).toBe(EXIT.incomplete);
    expect(strict.err).toContain("Exit 12: the audit is incomplete (SSL no_access)");
  });

  it("401 on every product exits 4; no token exits 4 without calling the API", async () => {
    const scenario: Scenario = { server: { status: 401 }, cdn: { status: 401 }, ssl: { status: 401 }, domain: { status: 401 } };
    const r = await cli(["-f", "json"], { scenario });
    expect(r.code).toBe(EXIT.auth);
    expect(r.err).toMatch(/^error: /);
    const none = mockAccount(agencyScenario());
    const io = captureIo({ fetch: none.fetch });
    expect(await runCli(["--no-config"], io)).toBe(EXIT.auth);
    expect(none.calls).toEqual([]);
    expect(io.stderr.text).toMatch(/token/i);
  });
});

describe("output", () => {
  it("-o writes the file and prints the quiet summary", async () => {
    const dir = tmp();
    const r = await cli(["-f", "sarif", "-o", "out/report.sarif"], { cwd: dir });
    expect(r.code).toBe(0);
    const sarif = JSON.parse(readFileSync(join(dir, "out/report.sarif"), "utf8"));
    expect(sarif.version).toBe("2.1.0");
    expect(r.out).toMatch(/Grade\s+[A-F]/);
    expect(r.out.split("\n").length).toBeLessThan(6);
  });

  it("--report writes several formats in one run", async () => {
    const dir = tmp();
    const args = ["json", "html", "md", "sarif", "xml"].flatMap((ext, i) => ["--report", `${["json", "html", "markdown", "sarif", "junit"][i]}=r/report.${ext}`]);
    const r = await cli(args, { cwd: dir });
    expect(r.code).toBe(0);
    for (const ext of ["json", "html", "md", "sarif", "xml"]) expect(existsSync(join(dir, `r/report.${ext}`)), ext).toBe(true);
    expect(validateSchema(JSON.parse(readFileSync(join(dir, "r/report.json"), "utf8")))).toEqual([]);
    expect(readFileSync(join(dir, "r/report.html"), "utf8")).toMatch(/^<!doctype html>/i);
    expect(r.out).toMatch(/Grade/);
    const explicit = await cli(["-f", "json", "--report", "html=x.html"], { cwd: dir });
    expect(() => JSON.parse(explicit.out)).not.toThrow();
  });

  it("--inventory-out then --inventory-in reproduces the report without API calls", async () => {
    const dir = tmp();
    const first = await cli(["-f", "json", "--inventory-out", "inv.json"], { cwd: dir });
    const text = readFileSync(join(dir, "inv.json"), "utf8");
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain("CANARY");
    const account = mockAccount(agencyScenario());
    const io = captureIo({ fetch: account.fetch, cwd: dir });
    expect(await runCli(["--no-config", "-f", "json", "--inventory-in", "inv.json"], io)).toBe(0);
    expect(account.calls).toEqual([]);
    const a = JSON.parse(first.out);
    const b = JSON.parse(io.stdout.text);
    expect(b.findings).toEqual(a.findings);
    expect(b.summary).toEqual(a.summary);
    expect(b.run.source).toBe("inventory");
  });

  it("--inventory-in with a bad file is a usage error", async () => {
    const dir = tmp();
    writeFileSync(join(dir, "bad.json"), "{ not json");
    const r = await cli(["--inventory-in", "bad.json"], { cwd: dir });
    expect(r.code).toBe(EXIT.usage);
    const missing = await cli(["--inventory-in", "nope.json"], { cwd: dir });
    expect([EXIT.usage, EXIT.runtime]).toContain(missing.code);
  });

  it("--demo runs with no token and no API calls", async () => {
    const account = mockAccount(agencyScenario());
    const io = captureIo({ fetch: account.fetch });
    expect(await runCli(["--no-config", "--demo", "-f", "json"], io)).toBe(0);
    expect(account.calls).toEqual([]);
    const report = JSON.parse(io.stdout.text);
    expect(report.run.source).toBe("demo");
    expect(report.summary.grade).toBe("D");
  });

  it("--products, --rules and --exclude-rules narrow the run", async () => {
    const r = await cli(["-f", "json", "--products", "cdn", "--rules", "CDN-01*", "--exclude-rules", "CDN-010"]);
    const report = JSON.parse(r.out);
    expect(r.calls.every((c) => c.operation?.startsWith("cdn_"))).toBe(true);
    const ids = new Set(report.findings.map((f: { ruleId: string }) => f.ruleId));
    expect([...ids].every((id) => /^CDN-01[1-9]$/.test(id as string))).toBe(true);
  });

  it("--lang fa, --min-severity, --max-findings, --no-color and NO_COLOR", async () => {
    const fa = await cli(["-f", "markdown", "--lang", "fa"]);
    expect(fa.out).toContain('dir="rtl"');
    const high = await cli(["--min-severity", "high", "--no-color"], { tty: true });
    expect(high.out).not.toMatch(/\x1b\[/);
    expect(high.out).not.toMatch(/^MEDIUM/m);
    const nc = await cli([], { tty: true, env: { NO_COLOR: "1" } });
    expect(nc.out).not.toMatch(/\x1b\[/);
    const colored = await cli([], { tty: true });
    expect(colored.out).toMatch(/\x1b\[/);
    expect(colored.err).toMatch(/server: audited, \d+ resources/);
  });

  it("--threshold changes a rule's outcome", async () => {
    const base = JSON.parse((await cli(["-f", "json", "--rules", "SSL-001"])).out);
    const relaxed = JSON.parse((await cli(["-f", "json", "--rules", "SSL-001", "--threshold", "sslPendingDays=100000"])).out);
    expect(base.findings.length).toBeGreaterThan(0);
    expect(relaxed.findings).toEqual([]);
  });
});
