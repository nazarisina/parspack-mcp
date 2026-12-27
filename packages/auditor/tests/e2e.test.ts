/** The built binary, end to end: info commands, the demo, gates, and every report format against a local mock API. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { REPORT_JSON_SCHEMA, validateSchema } from "@parspack/audit-engine";
import { agencyScenario, type Scenario } from "../../audit-engine/tests/helpers/account.js";
import { BIN, DUMMY_TOKEN, cleanEnv, runBin, serverEnv, startFixtureServer, type FixtureServer } from "./fixture-server.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };

describe("the binary", () => {
  it("is built", () => {
    expect(existsSync(BIN)).toBe(true);
    expect(readFileSync(BIN, "utf8").startsWith("#!/usr/bin/env node")).toBe(true);
  });

  it("--version matches package.json; --help exits 0; unknown flags exit 2", async () => {
    const env = cleanEnv();
    expect(await runBin(["--version"], env)).toMatchObject({ code: 0, stdout: `${pkg.version}\n` });
    const help = await runBin(["--help"], env);
    expect(help.code).toBe(0);
    expect(help.stdout).toMatch(/^Usage: parspack-audit/);
    const bad = await runBin(["--fial-on", "high"], env);
    expect(bad.code).toBe(2);
    expect(bad.stderr).toContain("Did you mean --fail-on?");
  });

  it("--demo -f json is schema-valid; gates exit 10 and 11", async () => {
    const env = cleanEnv();
    const demo = await runBin(["--demo", "-f", "json"], env);
    expect(demo.code).toBe(0);
    const report = JSON.parse(demo.stdout);
    expect(validateSchema(report, REPORT_JSON_SCHEMA)).toEqual([]);
    expect(report.schemaVersion).toBe("1.0");
    expect(report.tool.version).toBe(pkg.version);
    expect((await runBin(["--demo", "--fail-on", "high", "-f", "json"], env)).code).toBe(10);
    expect((await runBin(["--demo", "--fail-on", "critical", "--quiet"], env)).code).toBe(10);
    expect((await runBin(["--demo", "--min-score", "99", "-f", "json"], env)).code).toBe(11);
    const term = await runBin(["--demo", "--no-color", "-f", "terminal"], env);
    expect(term.stdout).toMatch(/Grade\s+D/);
    expect(term.stdout).not.toMatch(/\x1b\[/);
  });

  it("--list-rules -f json lists 36 rules; --plan is GET-only", async () => {
    const env = cleanEnv();
    const list = await runBin(["--list-rules", "-f", "json"], env);
    expect(JSON.parse(list.stdout)).toHaveLength(36);
    const plan = JSON.parse((await runBin(["--plan", "-f", "json"], env)).stdout) as Array<{ operations: Array<{ method: string }> }>;
    expect(plan.flatMap((p) => p.operations).every((o) => o.method === "GET")).toBe(true);
  });

  it("with no token, exits 4 and says how to set one", async () => {
    const r = await runBin(["--no-config", "-f", "json"], cleanEnv());
    expect(r.code).toBe(4);
    expect(r.stderr).toMatch(/PARSPACK_API_TOKEN/);
  });
});

describe("against a mock API over HTTP", () => {
  let api: FixtureServer;
  beforeAll(async () => {
    api = await startFixtureServer(agencyScenario());
  });
  afterAll(() => api.close());

  it("writes every report format; only GETs with the bearer token; the token never appears in output", async () => {
    const env = serverEnv(api.url);
    const dir = env.HOME!;
    const formats: Array<[string, string]> = [["json", "json"], ["sarif", "sarif"], ["junit", "xml"], ["markdown", "md"], ["html", "html"]];
    const args = ["--no-config", "--label", "e2e", ...formats.flatMap(([f, ext]) => ["--report", `${f}=out/report.${ext}`]), "--inventory-out", "out/inventory.json"];
    const r = await runBin(args, env, dir);
    expect(r.stderr).toBe("");
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/Grade\s+[A-F]/);

    const files = Object.fromEntries(formats.map(([, ext]) => [ext, readFileSync(join(dir, `out/report.${ext}`), "utf8")]));
    const report = JSON.parse(files.json!);
    expect(validateSchema(report)).toEqual([]);
    expect(report.run).toMatchObject({ source: "api", complete: true, label: "e2e" });
    const ids = new Set((report.findings as Array<{ ruleId: string }>).map((f) => f.ruleId));
    for (const id of ["SSL-004", "CDN-010", "CDN-005", "CDN-009", "CDN-014", "SRV-008"]) expect(ids, id).toContain(id);
    expect(JSON.parse(files.sarif!).version).toBe("2.1.0");
    expect(files.xml).toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    expect(files.md).toMatch(/^# /);
    expect(files.html).toMatch(/^<!doctype html>/i);

    expect(api.calls.length).toBeGreaterThan(10);
    for (const c of api.calls) {
      expect(c.method).toBe("GET");
      expect(c.body).toBeUndefined();
      expect(c.headers.authorization).toBe(`Bearer ${DUMMY_TOKEN}`);
      expect(c.operation, c.path).toBeDefined();
    }
    for (const text of [r.stdout, r.stderr, ...Object.values(files), readFileSync(join(dir, "out/inventory.json"), "utf8")]) {
      expect(text).not.toContain(DUMMY_TOKEN);
      expect(text).not.toContain("CANARY");
    }
  });

  it("--debug logs requests to stderr without the token", async () => {
    const r = await runBin(["--no-config", "--products", "ssl", "-f", "json", "--debug"], serverEnv(api.url));
    expect(r.code).toBe(0);
    expect(r.stderr.length).toBeGreaterThan(0);
    expect(r.stderr + r.stdout).not.toContain(DUMMY_TOKEN);
  });
});

describe("failure exits over HTTP", () => {
  it("401 everywhere exits 4", async () => {
    const api = await startFixtureServer({ server: { status: 401 }, cdn: { status: 401 }, ssl: { status: 401 }, domain: { status: 401 } });
    try {
      const r = await runBin(["--no-config", "-f", "json"], serverEnv(api.url));
      expect(r.code).toBe(4);
      expect(r.stderr).not.toContain(DUMMY_TOKEN);
    } finally {
      await api.close();
    }
  });

  it("one product 403: exit 0, or 12 with --strict", async () => {
    const scenario: Scenario = { ...agencyScenario(), domain: { status: 403 } };
    const api = await startFixtureServer(scenario);
    try {
      const loose = await runBin(["--no-config", "-f", "json"], serverEnv(api.url));
      expect(loose.code).toBe(0);
      expect(JSON.parse(loose.stdout).coverage.find((c: { product: string }) => c.product === "domain").status).toBe("no_access");
      const strict = await runBin(["--no-config", "-f", "json", "--strict"], serverEnv(api.url));
      expect(strict.code).toBe(12);
    } finally {
      await api.close();
    }
  });
});
